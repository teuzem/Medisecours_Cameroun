<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\PersonnelPublication;
use App\Entity\PersonnelPublicationCommentaire;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<PersonnelPublicationCommentaire>
 */
class PersonnelPublicationCommentaireRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PersonnelPublicationCommentaire::class);
    }

    /**
     * @return PersonnelPublicationCommentaire[]
     */
    public function findPageForPublication(PersonnelPublication $publication, int $page, int $limit): array
    {
        return $this->createQueryBuilder('c')
            ->andWhere('c.publication = :publication')
            ->setParameter('publication', $publication)
            ->orderBy('c.createdAt', 'ASC')
            ->addOrderBy('c.id', 'ASC')
            ->setFirstResult(max(0, ($page - 1) * $limit))
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();
    }

    public function countForPublication(PersonnelPublication $publication): int
    {
        return (int) $this->createQueryBuilder('c')
            ->select('COUNT(c.id)')
            ->andWhere('c.publication = :publication')
            ->setParameter('publication', $publication)
            ->getQuery()
            ->getSingleScalarResult();
    }

    /**
     * Compteurs de commentaires pour une page de publications, en une requête.
     *
     * @param int[] $publicationIds
     *
     * @return array<int, int>
     */
    public function countsForPublications(array $publicationIds): array
    {
        if ($publicationIds === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('c')
            ->select('IDENTITY(c.publication) AS publicationId, COUNT(c.id) AS total')
            ->andWhere('c.publication IN (:ids)')
            ->setParameter('ids', $publicationIds)
            ->groupBy('c.publication')
            ->getQuery()
            ->getArrayResult();

        $counts = [];
        foreach ($rows as $row) {
            $counts[(int) $row['publicationId']] = (int) $row['total'];
        }

        return $counts;
    }

    /**
     * Derniers commentaires d'une publication, remis dans l'ordre
     * chronologique pour rester lisibles dans le fil.
     *
     * @return PersonnelPublicationCommentaire[]
     */
    public function findLatestForPublication(PersonnelPublication $publication, int $limit = 3): array
    {
        $comments = $this->createQueryBuilder('c')
            ->andWhere('c.publication = :publication')
            ->setParameter('publication', $publication)
            ->orderBy('c.createdAt', 'DESC')
            ->addOrderBy('c.id', 'DESC')
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();

        return array_reverse($comments);
    }
}
