<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\User;
use App\Service\SecurityAuditService;
use App\Service\UserSerializer;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Promotion d'administrateurs.
 *
 * Le super administrateur (ROLE_SUPER_ADMIN) est le seul habilité à promouvoir
 * un utilisateur en administrateur ou à révoquer cette promotion, depuis le
 * portail d'administration. Un super administrateur ne peut pas être démis de
 * son rôle par ce mécanisme, et personne ne peut se révoquer soi-même.
 *
 * Les administrateurs et le super administrateur sont tous des administrateurs
 * (ROLE_ADMIN) ; la promotion supplémentaire ne donne accès à rien d'autre
 * que ROLE_ADMIN.
 */
#[Route('/api/admin/promotions', name: 'api_admin_promotions_')]
class AdminPromotionController extends AbstractController
{
    public function __construct(
        private readonly SecurityAuditService $securityAudit,
        private readonly UserSerializer $userSerializer,
        private readonly string $adminEmailDomain,
    ) {
    }

    /** Liste des comptes disposant du rôle administrateur. */
    #[Route('', name: 'list', methods: ['GET'])]
    public function list(EntityManagerInterface $entityManager): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_SUPER_ADMIN');

        // DQL ne sait pas filtrer une colonne JSON de façon fiable :
        // on charge tous les comptes et on filtre côté PHP (petit volume).
        $users = $entityManager->getRepository(User::class)->findBy([], ['createdAt' => 'ASC']);
        $admins = array_values(array_filter($users, static function (User $user): bool {
            $roles = $user->getRoles();

            return in_array('ROLE_ADMIN', $roles, true) || in_array('ROLE_SUPER_ADMIN', $roles, true);
        }));

        $currentUserId = (string) $this->getUser()?->getId();

        return new JsonResponse([
            'promotions' => array_map(
                fn (User $user): array => $this->serialize($user, $currentUserId),
                $admins,
            ),
        ]);
    }

    /** Promeut un utilisateur existant au rôle administrateur. */
    #[Route('', name: 'promote', methods: ['POST'])]
    public function promote(
        Request $request,
        EntityManagerInterface $entityManager
    ): JsonResponse {
        $this->denyAccessUnlessGranted('ROLE_SUPER_ADMIN');

        $data = json_decode($request->getContent(), true);
        $email = strtolower(trim((string) ($data['email'] ?? '')));
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return new JsonResponse(['error' => 'Adresse email invalide.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Domaine interne uniquement : les administrateurs ne sont pas
        // promus depuis le domaine externe.
        $emailDomain = strtolower((string) substr(strrchr($email, '@') ?: '', 1));
        if ($emailDomain === '' || !hash_equals(strtolower(trim($this->adminEmailDomain)), $emailDomain)) {
            return new JsonResponse(['error' => 'Seuls les comptes du domaine interne peuvent être promus.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user = $entityManager->getRepository(User::class)->findOneBy(['email' => $email]);
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Aucun compte trouvé pour cette adresse.'], Response::HTTP_NOT_FOUND);
        }

        $roles = $user->getRoles();
        if (in_array('ROLE_ADMIN', $roles, true) || in_array('ROLE_SUPER_ADMIN', $roles, true)) {
            return new JsonResponse(['error' => 'Ce compte est déjà administrateur.'], Response::HTTP_CONFLICT);
        }

        $roles[] = 'ROLE_ADMIN';
        $user->setRoles(array_values(array_unique($roles)));
        $this->securityAudit->log($user, 'admin_promoted', $request, ['promotedBy' => (string) $this->getUser()?->getId()]);
        $entityManager->flush();

        return new JsonResponse([
            'message' => 'Le compte est désormais administrateur.',
            'promotion' => $this->serialize($user, (string) $this->getUser()?->getId()),
        ]);
    }

    /** Révoque la promotion administrateur d'un utilisateur. */
    #[Route('/{id}/revoke', name: 'revoke', methods: ['POST'])]
    public function revoke(
        string $id,
        Request $request,
        EntityManagerInterface $entityManager
    ): JsonResponse {
        $this->denyAccessUnlessGranted('ROLE_SUPER_ADMIN');

        $currentUser = $this->getUser();
        if (!$currentUser instanceof User) {
            return new JsonResponse(['error' => 'Utilisateur non authentifié.'], Response::HTTP_UNAUTHORIZED);
        }

        $target = $entityManager->getRepository(User::class)->find($id);

        if (!$target instanceof User) {
            return new JsonResponse(['error' => 'Compte introuvable.'], Response::HTTP_NOT_FOUND);
        }

        if ((string) $target->getId() === (string) $currentUser->getId()) {
            return new JsonResponse(['error' => 'Vous ne pouvez pas révoquer votre propre rôle.'], Response::HTTP_FORBIDDEN);
        }

        $roles = $target->getRoles();
        if (in_array('ROLE_SUPER_ADMIN', $roles, true)) {
            return new JsonResponse(['error' => 'Le super administrateur ne peut pas être rétrogradé depuis ce panneau.'], Response::HTTP_FORBIDDEN);
        }

        if (!in_array('ROLE_ADMIN', $roles, true)) {
            return new JsonResponse(['error' => 'Ce compte n’est pas administrateur.'], Response::HTTP_CONFLICT);
        }

        $roles = array_values(array_filter($roles, static fn (string $role): bool => $role !== 'ROLE_ADMIN'));
        $target->setRoles($roles);
        $this->securityAudit->log($target, 'admin_revoked', $request, ['revokedBy' => (string) $currentUser->getId()]);
        $entityManager->flush();

        return new JsonResponse([
            'message' => 'La promotion administrateur a été révoquée.',
            'promotion' => $this->serialize($target, (string) $currentUser->getId()),
        ]);
    }

    /** @return array<string, mixed> */
    private function serialize(User $user, string $currentUserId): array
    {
        $roles = $user->getRoles();
        $isSuper = in_array('ROLE_SUPER_ADMIN', $roles, true);

        return [
            'id' => $user->getId(),
            'email' => $user->getEmail(),
            'nom' => $user->getNom(),
            'prenom' => $user->getPrenom(),
            'roles' => $roles,
            'isSuperAdmin' => $isSuper,
            'isSelf' => (string) $user->getId() === $currentUserId,
            'createdAt' => $user->getCreatedAt()?->format('c'),
        ];
    }
}
