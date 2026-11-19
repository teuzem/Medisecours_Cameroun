<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Partenaires publics de la plateforme (vitrine).
 *
 * Retourne les établissements de santé rattachés à un compte manager validé :
 * une ligne EtablissementEquipe (rôle DIRECTEUR) active relie le compte
 * établissement au centre qu'il gère. Uniquement les données nécessaires
 * à l'annonce publique des partenaires (nom, ville, type, logo) — rien de
 * personnel, rien de privé.
 */
#[Route('/api/public/partenaires', name: 'api_public_partenaires_')]
class PublicPartnersController extends AbstractController
{
    #[Route('', name: 'list', methods: ['GET'])]
    public function list(EntityManagerInterface $entityManager): JsonResponse
    {
        // On récupère d'abord les IDs distincts (DISTINCT c casse sur les
        // colonnes JSON en PostgreSQL), puis on charge les centres.
        $ids = $entityManager->createQueryBuilder()
            ->select('DISTINCT c.id')
            ->from(CentreDeSante::class, 'c')
            ->join('c.equipes', 'e')
            ->where('e.role = :role')
            ->andWhere('e.statut = :statut')
            ->andWhere('c.estActif = true')
            ->setParameter('role', 'DIRECTEUR')
            ->setParameter('statut', 'ACTIF')
            ->getQuery()
            ->getSingleColumnResult();

        $centres = $ids === []
            ? []
            : $entityManager->createQueryBuilder()
                ->select('c')
                ->from(CentreDeSante::class, 'c')
                ->where('c.id IN (:ids)')
                ->setParameter('ids', $ids)
                ->orderBy('c.nom', 'ASC')
                ->getQuery()
                ->getResult();

        $partenaires = array_map(
            static fn (CentreDeSante $centre): array => [
                'id' => $centre->getId(),
                'nom' => $centre->getNom(),
                'ville' => $centre->getVille(),
                'type' => $centre->getType(),
                'logoUrl' => $centre->getLogoUrl(),
            ],
            $centres,
        );

        return new JsonResponse([
            'total' => count($partenaires),
            'partenaires' => $partenaires,
        ]);
    }
}
