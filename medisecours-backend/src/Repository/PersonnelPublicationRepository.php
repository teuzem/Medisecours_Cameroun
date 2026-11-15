<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\CentreDeSante;
use App\Entity\PersonnelPublication;
use App\Entity\PersonnelSante;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<PersonnelPublication>
 */
class PersonnelPublicationRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PersonnelPublication::class);
    }

    /**
     * Page de publications d'un profil, de la plus récente à la plus ancienne.
     *
     * @return PersonnelPublication[]
     */
    public function findPageForPersonnel(User $personnel, int $page, int $limit): array
    {
        return $this->createQueryBuilder('p')
            ->andWhere($personnel instanceof PersonnelSante ? 'p.personnel = :personnel' : 'p.auteur = :personnel AND p.auNomEtablissement = false')
            ->setParameter('personnel', $personnel)
            ->orderBy('p.createdAt', 'DESC')
            ->addOrderBy('p.id', 'DESC')
            ->setFirstResult(max(0, ($page - 1) * $limit))
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();
    }

    public function countForPersonnel(User $personnel): int
    {
        return (int) $this->createQueryBuilder('p')
            ->select('COUNT(p.id)')
            ->andWhere($personnel instanceof PersonnelSante ? 'p.personnel = :personnel' : 'p.auteur = :personnel AND p.auNomEtablissement = false')
            ->setParameter('personnel', $personnel)
            ->getQuery()
            ->getSingleScalarResult();
    }

    /**
     * Page du fil d'un établissement : posts signés par la structure et posts
     * déposés par ses membres actifs.
     *
     * @return PersonnelPublication[]
     */
    public function findPageForEtablissement(CentreDeSante $centre, int $page, int $limit): array
    {
        return $this->createQueryBuilder('p')
            ->andWhere('p.etablissement = :centre')
            ->setParameter('centre', $centre)
            ->orderBy('p.createdAt', 'DESC')
            ->addOrderBy('p.id', 'DESC')
            ->setFirstResult(max(0, ($page - 1) * $limit))
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();
    }

    public function countForEtablissement(CentreDeSante $centre): int
    {
        return (int) $this->createQueryBuilder('p')
            ->select('COUNT(p.id)')
            ->andWhere('p.etablissement = :centre')
            ->setParameter('centre', $centre)
            ->getQuery()
            ->getSingleScalarResult();
    }
}
