<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\HospitalisationConfig;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<HospitalisationConfig>
 */
final class HospitalisationConfigRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, HospitalisationConfig::class);
    }
}
