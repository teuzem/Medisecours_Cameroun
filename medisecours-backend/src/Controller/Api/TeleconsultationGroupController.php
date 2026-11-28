<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Patient;
use App\Entity\User;
use App\Service\TeleconsultationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Demande d'avis à plusieurs spécialistes, potentiellement dans des
 * établissements différents. Chaque consultation garde son propre paiement
 * et sa propre facture : aucun montant ne peut être compté deux fois.
 */
#[Route('/api/teleconsultation/groupes')]
#[IsGranted('ROLE_USER')]
class TeleconsultationGroupController extends AbstractController
{
    public function __construct(
        private readonly TeleconsultationService $booking,
        private readonly EntityManagerInterface $em,
    ) {
    }

    #[Route('', name: 'api_tlc_group_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof Patient) {
            throw new AccessDeniedHttpException('Réservé aux patients.');
        }
        $data = $request->toArray();
        $items = $data['consultations'] ?? null;
        if (!is_array($items) || count($items) < 2 || count($items) > 5) {
            throw new BadRequestHttpException('Veuillez sélectionner entre 2 et 5 spécialistes.');
        }

        $groupRef = 'GRP-' . strtoupper(bin2hex(random_bytes(8)));
        $created = [];
        foreach ($items as $item) {
            if (!is_array($item)) {
                continue;
            }
            $consultation = $this->booking->book($user, array_merge($item, ['groupeRef' => $groupRef]));
            $created[] = [
                'id' => $consultation->getId(),
                'medecinId' => $consultation->getMedecin()?->getId(),
                'specialite' => $consultation->getSpecialite(),
                'etablissementId' => $consultation->getEtablissement()?->getId(),
                'dateDebut' => $consultation->getDateDebut()?->format(DATE_ATOM),
                'montantTotal' => $consultation->getMontantTotal(),
                'statut' => $consultation->getStatutRendezVous(),
            ];
        }
        $this->em->flush();

        return $this->json([
            'groupeRef' => $groupRef,
            'consultations' => $created,
        ], JsonResponse::HTTP_CREATED);
    }
}
