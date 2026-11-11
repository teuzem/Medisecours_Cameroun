<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\PersonnelPublication;
use App\Entity\PersonnelPublicationPartage;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<PersonnelPublicationPartage>
 */
class PersonnelPublicationPartageRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PersonnelPublicationPartage::class);
    }

    public function findOneByPublicationAndUser(PersonnelPublication $publication, User $user): ?PersonnelPublicationPartage
    {
        return $this->findOneBy(['publication' => $publication, 'user' => $user]);
    }

    public function countForPublication(PersonnelPublication $publication): int
    {
        return (int) $this->createQueryBuilder('s')
            ->select('COUNT(s.id)')
            ->andWhere('s.publication = :publication')
            ->setParameter('publication', $publication)
            ->getQuery()
            ->getSingleScalarResult();
    }

    /**
     * @param int[] $publicationIds
     *
     * @return array<int, int>
     */
    public function countsForPublications(array $publicationIds): array
    {
        if ($publicationIds === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('s')
            ->select('IDENTITY(s.publication) AS publicationId, COUNT(s.id) AS total')
            ->andWhere('s.publication IN (:ids)')
            ->setParameter('ids', $publicationIds)
            ->groupBy('s.publication')
            ->getQuery()
            ->getArrayResult();

        $counts = [];
        foreach ($rows as $row) {
            $counts[(int) $row['publicationId']] = (int) $row['total'];
        }

        return $counts;
    }

    /**
     * @param int[] $publicationIds
     *
     * @return array<int, true>
     */
    public function sharedPublicationIdsForUser(array $publicationIds, User $user): array
    {
        if ($publicationIds === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('s')
            ->select('IDENTITY(s.publication) AS publicationId')
            ->andWhere('s.publication IN (:ids)')
            ->andWhere('s.user = :user')
            ->setParameter('ids', $publicationIds)
            ->setParameter('user', $user)
            ->getQuery()
            ->getArrayResult();

        $shared = [];
        foreach ($rows as $row) {
            $shared[(int) $row['publicationId']] = true;
        }

        return $shared;
    }
}
