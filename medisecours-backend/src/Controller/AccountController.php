<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\Notification;
use App\Entity\PushSubscription;
use App\Entity\RefreshToken;
use App\Entity\User;
use App\Service\NotificationService;
use App\Service\SecurityAuditService;
use App\Service\UserSerializer;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Cycle de vie du compte : export, désactivation, fermeture et demande de
 * suppression. Les données de santé restent conservées selon les obligations
 * légales ; la suppression demandée est traitée par anonymisation, pas par
 * effacement immédiat des dossiers médicaux.
 */
#[Route('/api/account')]
#[IsGranted('ROLE_USER')]
class AccountController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly UserSerializer $serializer,
        private readonly NotificationService $notifications,
        private readonly SecurityAuditService $audit,
        private readonly UserPasswordHasherInterface $passwordHasher,
    ) {
    }

    /** Export des données personnelles au format JSON. */
    #[Route('/export', name: 'api_account_export', methods: ['GET'])]
    public function export(): JsonResponse
    {
        $user = $this->currentUser();
        $data = $this->serializer->serialize($user);
        $data['exportedAt'] = (new \DateTimeImmutable())->format('c');
        $data['compteFermeAt'] = $user->getCompteFermeAt()?->format('c');
        $data['suppressionDemandeeAt'] = $user->getSuppressionDemandeeAt()?->format('c');

        $notifications = $this->em->getRepository(Notification::class)->findBy(['recipient' => $user], ['id' => 'DESC'], 500);
        $data['notifications'] = array_map(static function (Notification $item): array {
            return [
                'title' => $item->getTitle(),
                'body' => $item->getBody(),
                'link' => $item->getLink(),
                'createdAt' => $item->getCreatedAt()?->format('c'),
            ];
        }, $notifications);

        $sessions = $this->em->getRepository(RefreshToken::class)->findBy(['user' => $user], ['createdAt' => 'DESC'], 100);
        $data['devices'] = array_map(static function (RefreshToken $token): array {
            return [
                'browser' => $token->getBrowser(),
                'os' => $token->getOs(),
                'deviceType' => $token->getDeviceType(),
                'city' => $token->getCity(),
                'country' => $token->getCountry(),
                'createdAt' => $token->getCreatedAt()->format('c'),
                'revokedAt' => $token->getRevokedAt()?->format('c'),
            ];
        }, $sessions);

        $subscriptions = $this->em->getRepository(PushSubscription::class)->findBy(['user' => $user]);
        $data['pushDevices'] = array_map(static function (PushSubscription $subscription): array {
            return [
                'host' => (string) (parse_url($subscription->getEndpoint(), PHP_URL_HOST) ?? ''),
                'userAgent' => $subscription->getUserAgent(),
                'lastSuccessAt' => $subscription->getLastSuccessAt()?->format('c'),
            ];
        }, $subscriptions);

        $this->audit->log($user, 'account_data_exported', $this->request());

        $response = new JsonResponse($data, Response::HTTP_OK, [
            'Content-Disposition' => 'attachment; filename="medisecours-mes-donnees.json"',
        ]);
        return $response;
    }

    #[Route('/deactivate', name: 'api_account_deactivate', methods: ['POST'])]
    public function deactivate(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$this->validatePassword($user, $request)) {
            return new JsonResponse(['error' => 'Mot de passe incorrect.'], Response::HTTP_FORBIDDEN);
        }
        if ($user->getCompteFermeAt() !== null) {
            return new JsonResponse(['error' => 'Ce compte est fermé.'], Response::HTTP_CONFLICT);
        }

        $user->setActif(false);
        $this->revokeSessions($user);
        $this->em->flush();
        $this->notify($user, 'Votre compte a été désactivé', 'Vous pouvez le réactiver à tout moment en vous connectant.');
        $this->audit->log($user, 'account_deactivated', $request);

        return new JsonResponse(['ok' => true, 'actif' => false]);
    }

    #[Route('/reactivate', name: 'api_account_reactivate', methods: ['POST'])]
    public function reactivate(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if ($user->getCompteFermeAt() !== null) {
            return new JsonResponse(['error' => 'Ce compte est fermé. Contactez le support.'], Response::HTTP_CONFLICT);
        }

        $user->setActif(true);
        $this->em->flush();
        $this->notify($user, 'Votre compte est de nouveau actif', 'Vous pouvez utiliser MediSecours+ normalement.');
        $this->audit->log($user, 'account_reactivated', $request);

        return new JsonResponse(['ok' => true, 'actif' => true]);
    }

    /** Fermeture définitive du compte, réversible uniquement par le support. */
    #[Route('/close', name: 'api_account_close', methods: ['POST'])]
    public function close(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$this->validatePassword($user, $request)) {
            return new JsonResponse(['error' => 'Mot de passe incorrect.'], Response::HTTP_FORBIDDEN);
        }
        if ($user->getCompteFermeAt() !== null) {
            return new JsonResponse(['error' => 'Ce compte est déjà fermé.'], Response::HTTP_CONFLICT);
        }

        $now = new \DateTimeImmutable();
        $user->setCompteFermeAt($now)->setActif(false);
        $this->revokeSessions($user);
        $this->em->flush();
        $this->notify($user, 'Votre compte a été fermé', 'L’accès est définitivement clos. Contactez le support si vous pensez qu’il s’agit d’une erreur.');
        $this->audit->log($user, 'account_closed', $request);

        return new JsonResponse(['ok' => true, 'closedAt' => $now->format('c')]);
    }

    /** Demande de suppression des données, traitée sous 30 jours. */
    #[Route('/delete-request', name: 'api_account_delete_request', methods: ['POST'])]
    public function requestDeletion(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$this->validatePassword($user, $request)) {
            return new JsonResponse(['error' => 'Mot de passe incorrect.'], Response::HTTP_FORBIDDEN);
        }
        if ($user->getSuppressionDemandeeAt() !== null) {
            return new JsonResponse(['error' => 'Une demande est déjà enregistrée.'], Response::HTTP_CONFLICT);
        }

        $now = new \DateTimeImmutable();
        $user->setSuppressionDemandeeAt($now);
        $this->em->flush();
        $this->notify($user, 'Demande de suppression reçue', 'Votre demande est enregistrée. Les données de santé conservées par obligation légale seront anonymisées.');
        $this->audit->log($user, 'account_deletion_requested', $request);

        return new JsonResponse(['ok' => true, 'requestedAt' => $now->format('c')]);
    }

    private function currentUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw $this->createAccessDeniedException();
        }
        return $user;
    }

    private function request(): Request
    {
        return $this->container->get('request_stack')->getCurrentRequest() ?? new Request();
    }

    private function validatePassword(User $user, Request $request): bool
    {
        $data = json_decode($request->getContent(), true);
        $password = is_array($data) && isset($data['password']) && is_string($data['password']) ? $data['password'] : '';
        return $password !== '' && $this->passwordHasher->isPasswordValid($user, $password);
    }

    private function revokeSessions(User $user): void
    {
        $tokens = $this->em->getRepository(RefreshToken::class)->findBy(['user' => $user, 'revokedAt' => null]);
        foreach ($tokens as $token) {
            $token->revoke();
        }
    }

    private function notify(User $user, string $title, string $body): void
    {
        try {
            $this->notifications->create($user, 'security_account', $title, $body, '/profil', [
                'tag' => 'account-lifecycle',
                'requireInteraction' => true,
            ]);
        } catch (\Throwable) {
            // La notification ne bloque jamais l'action sur le compte.
        }
    }
}
