<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\PersonnelSante;
use App\Entity\PersonnelSuivi;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<PersonnelSuivi>
 */
class PersonnelSuiviRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PersonnelSuivi::class);
    }

    public function findOneByPersonnelAndUser(PersonnelSante $personnel, User $user): ?PersonnelSuivi
    {
        return $this->findOneBy(['personnel' => $personnel, 'user' => $user]);
    }

    public function countForPersonnel(PersonnelSante $personnel): int
    {
        return (int) $this->createQueryBuilder('s')
            ->select('COUNT(s.id)')
            ->andWhere('s.personnel = :personnel')
            ->setParameter('personnel', $personnel)
            ->getQuery()
            ->getSingleScalarResult();
    }

    /**
     * Profils suivis par un utilisateur, du plus récent au plus ancien.
     *
     * @return PersonnelSante[]
     */
    public function suivisParUtilisateur(User $user): array
    {
        $rows = $this->createQueryBuilder('s')
            ->select('IDENTITY(s.personnel) AS personnelId')
            ->andWhere('s.user = :user')
            ->setParameter('user', $user)
            ->orderBy('s.createdAt', 'DESC')
            ->getQuery()
            ->getArrayResult();

        $ids = array_map(static fn (array $row): string => (string) $row['personnelId'], $rows);
        if ($ids === []) {
            return [];
        }

        return $this->getEntityManager()->getRepository(PersonnelSante::class)
            ->createQueryBuilder('p')
            ->andWhere('p.id IN (:ids)')
            ->setParameter('ids', $ids)
            ->getQuery()
            ->getResult();
    }
}
