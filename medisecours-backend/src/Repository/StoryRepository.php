<?php

namespace App\Repository;

use App\Entity\Story;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Story>
 */
class StoryRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Story::class);
    }

    /** @return Story[] */
    public function findRecentPublished(int $limit = 20): array
    {
        return $this->createQueryBuilder('s')
            ->andWhere('s.statut = :statut')
            ->setParameter('statut', Story::STATUT_PUBLIE)
            ->orderBy('s.publishedAt', 'DESC')
            ->addOrderBy('s.id', 'DESC')
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();
    }

    public function countPublished(): int
    {
        return (int) $this->createQueryBuilder('s')
            ->select('COUNT(s.id)')
            ->andWhere('s.statut = :statut')
            ->setParameter('statut', Story::STATUT_PUBLIE)
            ->getQuery()
            ->getSingleScalarResult();
    }

    public function findOnePublishedBySlug(string $slug): ?Story
    {
        return $this->findOneBy(['slug' => $slug, 'statut' => Story::STATUT_PUBLIE]);
    }

    /** @return Story[] */
    public function findByAuthor(string $userId, int $limit = 50): array
    {
        return $this->createQueryBuilder('s')
            ->andWhere('s.auteur = :auteur')
            ->setParameter('auteur', $userId)
            ->orderBy('s.updatedAt', 'DESC')
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();
    }
}
