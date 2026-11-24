<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\User;
use App\Repository\DemandeIntegrationEtablissementRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

final class DemandeIntegrationController extends AbstractController
{
    public function __construct(
        private readonly DemandeIntegrationEtablissementRepository $repository
    ) {
    }

    /** Demandes d'intégration soumises par le médecin connecté. */
    #[Route('/api/medecin/demandes-integration', name: 'api_medecin_demandes_integration', methods: ['GET'])]
    #[IsGranted('ROLE_MEDECIN')]
    public function mesDemandes(): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return $this->json([], 401);
        }

        $rows = $this->repository->findBy(['medecin' => $user], ['createdAt' => 'DESC']);

        return $this->json([
            'demandes' => array_map(static function ($item): array {
                return [
                    'id' => $item->getId(),
                    'nom' => $item->getNom(),
                    'ville' => $item->getVille(),
                    'type' => $item->getType(),
                    'statut' => $item->getStatut(),
                    'createdAt' => $item->getCreatedAt()->format(\DATE_ATOM),
                ];
            }, $rows),
        ]);
    }
}
