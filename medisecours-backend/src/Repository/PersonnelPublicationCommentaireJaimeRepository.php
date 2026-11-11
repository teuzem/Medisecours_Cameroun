<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\PersonnelPublicationCommentaire;
use App\Entity\PersonnelPublicationCommentaireJaime;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<PersonnelPublicationCommentaireJaime>
 */
class PersonnelPublicationCommentaireJaimeRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PersonnelPublicationCommentaireJaime::class);
    }

    public function findOneByCommentaireAndUser(PersonnelPublicationCommentaire $commentaire, User $user): ?PersonnelPublicationCommentaireJaime
    {
        return $this->findOneBy(['commentaire' => $commentaire, 'user' => $user]);
    }

    public function countForCommentaire(PersonnelPublicationCommentaire $commentaire): int
    {
        return (int) $this->createQueryBuilder('j')
            ->select('COUNT(j.id)')
            ->andWhere('j.commentaire = :commentaire')
            ->setParameter('commentaire', $commentaire)
            ->getQuery()
            ->getSingleScalarResult();
    }

    /**
     * @param int[] $commentaireIds
     *
     * @return array<int, int>
     */
    public function countsForCommentaires(array $commentaireIds): array
    {
        if ($commentaireIds === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('j')
            ->select('IDENTITY(j.commentaire) AS commentaireId, COUNT(j.id) AS total')
            ->andWhere('j.commentaire IN (:ids)')
            ->setParameter('ids', $commentaireIds)
            ->groupBy('j.commentaire')
            ->getQuery()
            ->getArrayResult();

        $counts = [];
        foreach ($rows as $row) {
            $counts[(int) $row['commentaireId']] = (int) $row['total'];
        }

        return $counts;
    }

    /**
     * Réaction de l'utilisateur pour chaque commentaire demandé.
     *
     * @param int[] $commentaireIds
     *
     * @return array<int, string>
     */
    public function reactionsForUser(array $commentaireIds, User $user): array
    {
        if ($commentaireIds === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('j')
            ->select('IDENTITY(j.commentaire) AS commentaireId, j.reaction AS reaction')
            ->andWhere('j.commentaire IN (:ids)')
            ->andWhere('j.user = :user')
            ->setParameter('ids', $commentaireIds)
            ->setParameter('user', $user)
            ->getQuery()
            ->getArrayResult();

        $reactions = [];
        foreach ($rows as $row) {
            $reactions[(int) $row['commentaireId']] = (string) $row['reaction'];
        }

        return $reactions;
    }
}
