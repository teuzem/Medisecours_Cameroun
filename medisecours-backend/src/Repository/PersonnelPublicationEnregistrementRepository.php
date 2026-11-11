<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\PersonnelPublication;
use App\Entity\PersonnelPublicationEnregistrement;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<PersonnelPublicationEnregistrement>
 */
class PersonnelPublicationEnregistrementRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PersonnelPublicationEnregistrement::class);
    }

    public function findOneByPublicationAndUser(PersonnelPublication $publication, User $user): ?PersonnelPublicationEnregistrement
    {
        return $this->findOneBy(['publication' => $publication, 'user' => $user]);
    }

    /**
     * @param int[] $publicationIds
     *
     * @return array<int, true>
     */
    public function savedPublicationIdsForUser(array $publicationIds, User $user): array
    {
        if ($publicationIds === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('e')
            ->select('IDENTITY(e.publication) AS publicationId')
            ->andWhere('e.publication IN (:ids)')
            ->andWhere('e.user = :user')
            ->setParameter('ids', $publicationIds)
            ->setParameter('user', $user)
            ->getQuery()
            ->getArrayResult();

        $saved = [];
        foreach ($rows as $row) {
            $saved[(int) $row['publicationId']] = true;
        }

        return $saved;
    }
}
