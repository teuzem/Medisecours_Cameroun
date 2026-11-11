<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\AnnonceEtablissement;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<AnnonceEtablissement>
 */
class AnnonceEtablissementRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, AnnonceEtablissement::class);
    }

    /**
     * Annonces visibles publiquement : non expirées, les plus récentes d'abord.
     *
     * @return AnnonceEtablissement[]
     */
    public function findActiveForCentre(int $centreId, int $limit = 6): array
    {
        return $this->createQueryBuilder('a')
            ->where('a.etablissement = :centre')
            ->setParameter('centre', $centreId)
            ->andWhere('a.expireAt IS NULL OR a.expireAt > :now')
            ->setParameter('now', new \DateTimeImmutable())
            ->orderBy('a.createdAt', 'DESC')
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();
    }

    /**
     * Toutes les annonces d'un établissement (espace de gestion).
     *
     * @return AnnonceEtablissement[]
     */
    public function findForCentre(int $centreId, int $limit = 30): array
    {
        return $this->createQueryBuilder('a')
            ->where('a.etablissement = :centre')
            ->setParameter('centre', $centreId)
            ->orderBy('a.createdAt', 'DESC')
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();
    }
}
