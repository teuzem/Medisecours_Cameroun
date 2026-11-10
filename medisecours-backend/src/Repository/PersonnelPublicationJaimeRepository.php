<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\PersonnelPublication;
use App\Entity\PersonnelPublicationJaime;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<PersonnelPublicationJaime>
 */
class PersonnelPublicationJaimeRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PersonnelPublicationJaime::class);
    }

    public function findOneByPublicationAndUser(PersonnelPublication $publication, User $user): ?PersonnelPublicationJaime
    {
        return $this->findOneBy(['publication' => $publication, 'user' => $user]);
    }

    public function countForPublication(PersonnelPublication $publication): int
    {
        return (int) $this->createQueryBuilder('j')
            ->select('COUNT(j.id)')
            ->andWhere('j.publication = :publication')
            ->setParameter('publication', $publication)
            ->getQuery()
            ->getSingleScalarResult();
    }

    /**
     * Compteurs de plusieurs publications en une seule requête.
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

        $rows = $this->createQueryBuilder('j')
            ->select('IDENTITY(j.publication) AS publicationId, COUNT(j.id) AS total')
            ->andWhere('j.publication IN (:ids)')
            ->setParameter('ids', $publicationIds)
            ->groupBy('j.publication')
            ->getQuery()
            ->getArrayResult();

        $counts = [];
        foreach ($rows as $row) {
            $counts[(int) $row['publicationId']] = (int) $row['total'];
        }

        return $counts;
    }

    /**
     * Identifiants des publications aimées par un utilisateur dans une page.
     *
     * @param int[] $publicationIds
     *
     * @return array<int, true>
     */
    public function likedPublicationIdsForUser(array $publicationIds, User $user): array
    {
        if ($publicationIds === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('j')
            ->select('IDENTITY(j.publication) AS publicationId')
            ->andWhere('j.publication IN (:ids)')
            ->andWhere('j.user = :user')
            ->setParameter('ids', $publicationIds)
            ->setParameter('user', $user)
            ->getQuery()
            ->getArrayResult();

        $liked = [];
        foreach ($rows as $row) {
            $liked[(int) $row['publicationId']] = true;
        }

        return $liked;
    }
}
