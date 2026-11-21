<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\CentreDeSante;
use App\Entity\Hospitalisation;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Hospitalisation>
 */
final class HospitalisationRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Hospitalisation::class);
    }

    /** Normalise une chaîne pour la recherche insensible aux accents et à la casse. */
    public static function normalize(string $value): string
    {
        $value = mb_strtolower(trim($value), 'UTF-8');
        $translit = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $value);
        if (is_string($translit) && $translit !== '') {
            $value = $translit;
        }
        $value = str_replace(['’', "'", '-', '_', '/', '.'], ' ', $value);

        return preg_replace('/\s+/u', ' ', $value) ?? '';
    }

    /**
     * @param array<string, mixed> $filters
     * @return array{items: list<Hospitalisation>, total: int}
     */
    public function search(?CentreDeSante $centre, array $filters, int $page, int $limit): array
    {
        $qb = $this->createQueryBuilder('h');
        $this->applyFilters($qb, $filters, $centre);

        $total = (int) (clone $qb)->select('COUNT(h.id)')->getQuery()->getSingleScalarResult();

        $items = $qb->orderBy('h.dateAdmission', 'DESC')
            ->setFirstResult(max(0, ($page - 1) * $limit))
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();

        return ['items' => $items, 'total' => $total];
    }

    /** @param array<string, mixed> $filters */
    private function applyFilters(QueryBuilder $qb, array $filters, ?CentreDeSante $centre): void
    {
        if ($centre !== null) {
            $qb->andWhere('h.centre = :centre')->setParameter('centre', $centre);
        } elseif (!empty($filters['centre'])) {
            $qb->andWhere('h.centre = :centre')->setParameter('centre', (int) $filters['centre']);
        }

        $q = trim((string) ($filters['q'] ?? ''));
        if ($q !== '') {
            $normalized = self::normalize($q);
            $qb->andWhere('h.searchNorm LIKE :search')
                ->setParameter('search', '%' . mb_substr($normalized, 0, 80) . '%');
        }

        $statut = trim((string) ($filters['statut'] ?? ''));
        if ($statut !== '') {
            $qb->andWhere('h.statut = :statut')->setParameter('statut', $statut);
        }

        if (!empty($filters['service'])) {
            $qb->andWhere('h.service = :service')->setParameter('service', (int) $filters['service']);
        }

        if (!empty($filters['modeEntree'])) {
            $qb->andWhere('h.modeEntree = :modeEntree')->setParameter('modeEntree', $filters['modeEntree']);
        }

        if (!empty($filters['typeSortie'])) {
            $qb->andWhere('h.typeSortie = :typeSortie')->setParameter('typeSortie', $filters['typeSortie']);
        }

        if (!empty($filters['archiveStatut'])) {
            $qb->andWhere('h.archiveStatut = :archiveStatut')->setParameter('archiveStatut', $filters['archiveStatut']);
        }

        if (!empty($filters['gardeMalade'])) {
            $qb->andWhere('h.gardeMaladePresent = :garde')->setParameter('garde', $filters['gardeMalade'] === 'oui');
        }

        if (!empty($filters['soldeOuvert'])) {
            $qb->andWhere('h.montantTotal > h.avance')->andWhere('h.regle = false');
        }

        if (!empty($filters['dateFrom'])) {
            $qb->andWhere('h.dateAdmission >= :dateFrom')->setParameter('dateFrom', new \DateTimeImmutable((string) $filters['dateFrom'] . ' 00:00:00'));
        }

        if (!empty($filters['dateTo'])) {
            $qb->andWhere('h.dateAdmission <= :dateTo')->setParameter('dateTo', new \DateTimeImmutable((string) $filters['dateTo'] . ' 23:59:59'));
        }

        if (!empty($filters['chambre'])) {
            $qb->andWhere('h.room = :chambre')->setParameter('chambre', (int) $filters['chambre']);
        }
    }

    /**
     * Recherche instantanée pour la barre de recherche : peu de colonnes, une
     * seule requête, résultat plafonné.
     *
     * @return list<Hospitalisation>
     */
    public function quickSearch(?CentreDeSante $centre, string $query, int $limit = 12): array
    {
        $normalized = self::normalize($query);
        if ($normalized === '') {
            return [];
        }

        $qb = $this->createQueryBuilder('h')
            ->select('h', 'p')
            ->leftJoin('h.patient', 'p')
            ->where('h.searchNorm LIKE :search')
            ->setParameter('search', '%' . mb_substr($normalized, 0, 80) . '%')
            ->orderBy('h.dateAdmission', 'DESC')
            ->setMaxResults($limit);

        if ($centre !== null) {
            $qb->andWhere('h.centre = :centre')->setParameter('centre', $centre);
        }

        /** @var list<Hospitalisation> $rows */
        $rows = $qb->getQuery()->getResult();

        return $rows;
    }

    /**
     * Compteurs d'un établissement, calculés en une seule passe.
     *
     * @return array<string, int>
     */
    public function counters(?CentreDeSante $centre): array
    {
        $qb = $this->createQueryBuilder('h')
            ->select('h.statut', 'COUNT(h.id) AS total')
            ->groupBy('h.statut');
        if ($centre !== null) {
            $qb->where('h.centre = :centre')->setParameter('centre', $centre);
        }

        $rows = $qb->getQuery()->getArrayResult();
        $result = [
            'actifs' => 0, 'enAttente' => 0, 'sorties' => 0, 'archives' => 0,
            'gardeMalade' => 0, 'soldeOuvert' => 0, 'total' => 0,
        ];
        foreach ($rows as $row) {
            $result['total'] += (int) $row['total'];
            if (in_array($row['statut'], Hospitalisation::STATUTS_ACTIFS, true)) {
                $result['actifs'] += (int) $row['total'];
            }
            if ($row['statut'] === Hospitalisation::STATUT_EN_ATTENTE) {
                $result['enAttente'] += (int) $row['total'];
            }
            if (in_array($row['statut'], [Hospitalisation::STATUT_SORTI, Hospitalisation::STATUT_DECES, Hospitalisation::STATUT_CONTRE_AVIS], true)) {
                $result['sorties'] += (int) $row['total'];
            }
        }

        $extra = $this->createQueryBuilder('h')
            ->select('SUM(CASE WHEN h.gardeMaladePresent = true THEN 1 ELSE 0 END) AS garde, SUM(CASE WHEN h.montantTotal > h.avance AND h.regle = false THEN 1 ELSE 0 END) AS solde');
        if ($centre !== null) {
            $extra->where('h.centre = :centre')->setParameter('centre', $centre);
        }
        $counts = $extra->getQuery()->getArrayResult()[0] ?? [];
        $result['gardeMalade'] = (int) ($counts['garde'] ?? 0);
        $result['soldeOuvert'] = (int) ($counts['solde'] ?? 0);

        $archives = $this->createQueryBuilder('h')
            ->select('COUNT(h.id)')
            ->where('h.archiveStatut = :statut')
            ->setParameter('statut', 'ARCHIVE');
        if ($centre !== null) {
            $archives->andWhere('h.centre = :centre')->setParameter('centre', $centre);
        }
        $result['archives'] = (int) $archives->getQuery()->getSingleScalarResult();

        return $result;
    }
}
