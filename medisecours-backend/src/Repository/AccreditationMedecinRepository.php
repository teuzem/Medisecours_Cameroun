<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\AccreditationMedecin;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<AccreditationMedecin> */
final class AccreditationMedecinRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, AccreditationMedecin::class);
    }
}
