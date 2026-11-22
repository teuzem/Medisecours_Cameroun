<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\CentreDeSante;
use App\Entity\Consultation;
use App\Entity\Medecin;
use App\Entity\PaymentTransaction;
use Doctrine\ORM\EntityManagerInterface;

/** Chiffres de la télémédecine, par établissement, médecin et au global. */
final class TeleconsultationAnalyticsService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
    ) {
    }

    /** @return array<string, mixed> */
    public function build(?CentreDeSante $centre = null, ?Medecin $medecin = null, int $days = 30): array
    {
        $since = (new \DateTimeImmutable())->modify('-' . max(1, min(365, $days)) . ' days');
        $where = ['c.dateDebut >= :since'];
        if ($centre !== null) {
            $where[] = 'c.etablissement = :centre';
        }
        if ($medecin !== null) {
            $where[] = 'c.medecin = :medecin';
        }
        $clause = implode(' AND ', $where);

        $rowsQuery = $this->em->createQueryBuilder()
            ->select('c.statutRendezVous AS statut', 'COUNT(c.id) AS total', 'SUM(c.montant) AS montant')
            ->from(Consultation::class, 'c')
            ->where($clause)
            ->groupBy('c.statutRendezVous')
            ->setParameter('since', $since);
        $this->scope($rowsQuery, $centre, $medecin);
        $rows = $rowsQuery->getQuery()->getArrayResult();

        $byStatus = [];
        $total = 0;
        $revenue = 0.0;
        foreach ($rows as $row) {
            $byStatus[$row['statut']] = (int) $row['total'];
            $total += (int) $row['total'];
            $revenue += (float) ($row['montant'] ?? 0);
        }

        $paidQuery = $this->em->createQueryBuilder()
            ->select('COUNT(p.id) AS total', 'SUM(p.montant) AS montant')
            ->from(PaymentTransaction::class, 'p')
            ->join('p.consultation', 'c')
            ->where($clause)
            ->andWhere('p.statut = :succes')
            ->setParameter('succes', PaymentTransaction::STATUT_SUCCES)
            ->setParameter('since', $since);
        $this->scope($paidQuery, $centre, $medecin);
        $paid = $paidQuery->getQuery()->getArrayResult()[0] ?? [];

        $sql = "SELECT SUBSTRING(date_debut::text, 1, 10) AS jour, COUNT(*) AS total FROM consultation WHERE date_debut >= :since";
        $sqlParams = ['since' => $since->format('Y-m-d H:i:s')];
        if ($centre !== null) {
            $sql .= ' AND etablissement_id = :centre';
            $sqlParams['centre'] = $centre->getId();
        }
        if ($medecin !== null) {
            $sql .= ' AND medecin_id = :medecin';
            $sqlParams['medecin'] = $medecin->getId();
        }
        $sql .= ' GROUP BY jour ORDER BY jour ASC';
        $byDay = $this->em->getConnection()->executeQuery($sql, $sqlParams)->fetchAllAssociative();

        $doctorQuery = $this->em->createQueryBuilder()
            ->select('m.id AS medecinId', 'm.nom AS nom', 'm.prenom AS prenom', 'COUNT(c.id) AS total', 'SUM(c.montant) AS montant')
            ->from(Consultation::class, 'c')
            ->join('c.medecin', 'm')
            ->where($clause)
            ->groupBy('m.id', 'm.nom', 'm.prenom')
            ->orderBy('total', 'DESC')
            ->setMaxResults(20)
            ->setParameter('since', $since);
        $this->scope($doctorQuery, $centre, $medecin);
        $byDoctor = $doctorQuery->getQuery()->getArrayResult();

        return [
            'periodeJours' => $days,
            'consultations' => $total,
            'parStatut' => $byStatus,
            'chiffreAffaires' => round($revenue, 2),
            'paiementsReussis' => (int) ($paid['total'] ?? 0),
            'encaisse' => round((float) ($paid['montant'] ?? 0), 2),
            'parJour' => $byDay,
            'parMedecin' => $byDoctor,
        ];
    }

    private function scope(\Doctrine\ORM\QueryBuilder $query, ?CentreDeSante $centre, ?Medecin $medecin): void
    {
        if ($centre !== null) {
            $query->setParameter('centre', $centre);
        }
        if ($medecin !== null) {
            $query->setParameter('medecin', $medecin);
        }
    }
}
