<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\EtablissementEquipe;
use App\Repository\EtablissementEquipeRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Validation administrative des rattachements d'établissement.
 *
 * Une revendication d'un centre existant crée une équipe INVITE : aucun
 * droit de gestion n'est accordé tant que l'administration n'a pas vérifié
 * le rattachement.
 */
#[Route('/api/admin')]
#[IsGranted('ROLE_ADMIN')]
class AdminEtablissementEquipeController extends AbstractController
{
    #[Route('/etablissements/{id}/equipes', name: 'api_admin_etablissement_equipes', methods: ['GET'])]
    public function list(int $id, EtablissementEquipeRepository $repository): JsonResponse
    {
        $rows = array_map(static fn (EtablissementEquipe $m): array => [
            'id' => $m->getId(),
            'userId' => $m->getUser()->getId(),
            'role' => $m->getRole(),
            'statut' => $m->getStatut(),
            'createdAt' => $m->getCreatedAt()->format(DATE_ATOM),
        ], $repository->findBy(['etablissement' => $id], ['id' => 'ASC']));

        return $this->json(['items' => $rows]);
    }

    #[Route('/equipes/{id}/statut', name: 'api_admin_equipe_statut', methods: ['PATCH'])]
    public function changeStatus(
        int $id,
        Request $request,
        EntityManagerInterface $em,
        EtablissementEquipeRepository $repository,
    ): JsonResponse {
        $member = $repository->find($id);
        if (!$member instanceof EtablissementEquipe) {
            throw new NotFoundHttpException('Rattachement introuvable.');
        }

        $data = $request->toArray();
        $statut = strtoupper(trim((string) ($data['statut'] ?? '')));
        if (!in_array($statut, ['ACTIF', 'REVOQUE', 'INVITE'], true)) {
            throw new BadRequestHttpException('Statut invalide.');
        }

        if ($statut === 'ACTIF') {
            if (in_array($member->getRole(), ['DIRECTEUR', 'GESTIONNAIRE'], true)) {
                $current = $repository->findActiveDirector($member->getEtablissement());
                if ($current !== null && $current->getId() !== $member->getId()) {
                    throw new ConflictHttpException('Ce centre a déjà un responsable actif.');
                }
                $other = $repository->findOneBy(['user' => $member->getUser()->getId(), 'statut' => 'ACTIF']);
                if ($other !== null
                    && $other->getId() !== $member->getId()
                    && $other->getEtablissement()->getId() !== $member->getEtablissement()->getId()) {
                    throw new ConflictHttpException('Ce compte gère déjà un autre établissement.');
                }
            }
        }

        $member->setStatut($statut)->setUpdatedAt(new \DateTimeImmutable());
        $em->flush();

        return $this->json([
            'id' => $member->getId(),
            'statut' => $member->getStatut(),
            'role' => $member->getRole(),
            'etablissementId' => $member->getEtablissement()->getId(),
            'userId' => $member->getUser()->getId(),
        ]);
    }
}
