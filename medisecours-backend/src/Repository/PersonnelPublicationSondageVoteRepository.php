<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\PersonnelPublication;
use App\Entity\PersonnelPublicationSondageVote;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<PersonnelPublicationSondageVote>
 */
class PersonnelPublicationSondageVoteRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PersonnelPublicationSondageVote::class);
    }

    public function findOneByPublicationAndUser(PersonnelPublication $publication, User $user): ?PersonnelPublicationSondageVote
    {
        return $this->findOneBy(['publication' => $publication, 'user' => $user]);
    }

    /**
     * Votes agrégés par publication, puis par index d'option.
     *
     * @param int[] $publicationIds
     *
     * @return array<int, array<int, int>>
     */
    public function countsForPublications(array $publicationIds): array
    {
        if ($publicationIds === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('v')
            ->select('IDENTITY(v.publication) AS publicationId', 'v.optionIndex AS optionIndex', 'COUNT(v.id) AS total')
            ->andWhere('v.publication IN (:ids)')
            ->setParameter('ids', $publicationIds)
            ->groupBy('v.publication', 'v.optionIndex')
            ->getQuery()
            ->getArrayResult();

        $counts = [];
        foreach ($rows as $row) {
            $publicationId = (int) $row['publicationId'];
            $counts[$publicationId][(int) $row['optionIndex']] = (int) $row['total'];
        }

        return $counts;
    }

    public function countForPublication(PersonnelPublication $publication): int
    {
        return (int) $this->createQueryBuilder('v')
            ->select('COUNT(v.id)')
            ->andWhere('v.publication = :publication')
            ->setParameter('publication', $publication)
            ->getQuery()
            ->getSingleScalarResult();
    }

    /**
     * Option choisie par l'utilisateur pour chaque publication demandée.
     *
     * @param int[] $publicationIds
     *
     * @return array<int, int>
     */
    public function votesForUser(array $publicationIds, User $user): array
    {
        if ($publicationIds === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('v')
            ->select('IDENTITY(v.publication) AS publicationId', 'v.optionIndex AS optionIndex')
            ->andWhere('v.publication IN (:ids)')
            ->andWhere('v.user = :user')
            ->setParameter('ids', $publicationIds)
            ->setParameter('user', $user)
            ->getQuery()
            ->getArrayResult();

        $votes = [];
        foreach ($rows as $row) {
            $votes[(int) $row['publicationId']] = (int) $row['optionIndex'];
        }

        return $votes;
    }
}
