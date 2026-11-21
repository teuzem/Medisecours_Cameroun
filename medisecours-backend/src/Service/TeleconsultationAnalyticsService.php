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
        $params = ['since' => $since];
        if ($centre !== null) {
            $where[] = 'c.etablissement = :centre';
            $params['centre'] = $centre;
        }
        if ($medecin !== null) {
            $where[] = 'c.medecin = :medecin';
            $params['medecin'] = $medecin;
        }
        $clause = implode(' AND ', $where);

        $rows = $this->em->createQueryBuilder()
            ->select('c.statutRendezVous AS statut', 'COUNT(c.id) AS total', 'SUM(c.montant) AS montant')
            ->from(Consultation::class, 'c')
            ->where($clause)
            ->groupBy('c.statutRendezVous')
            ->setParameters(new \Doctrine\Common\Collections\ArrayCollection($params))
            ->getQuery()
            ->getArrayResult();

        $byStatus = [];
        $total = 0;
        $revenue = 0.0;
        foreach ($rows as $row) {
            $byStatus[$row['statut']] = (int) $row['total'];
            $total += (int) $row['total'];
            $revenue += (float) ($row['montant'] ?? 0);
        }

        $paid = $this->em->createQueryBuilder()
            ->select('COUNT(p.id) AS total', 'SUM(p.montant) AS montant')
            ->from(PaymentTransaction::class, 'p')
            ->join('p.consultation', 'c')
            ->where($clause)
            ->andWhere('p.statut = :succes')
            ->setParameters(new \Doctrine\Common\Collections\ArrayCollection($params + ['succes' => PaymentTransaction::STATUT_SUCCES]))
            ->getQuery()
            ->getArrayResult()[0] ?? [];

        $byDay = $this->em->createQueryBuilder()
            ->select('SUBSTRING(c.dateDebut, 1, 10) AS jour', 'COUNT(c.id) AS total')
            ->from(Consultation::class, 'c')
            ->where($clause)
            ->groupBy('jour')
            ->orderBy('jour', 'ASC')
            ->setParameters(new \Doctrine\Common\Collections\ArrayCollection($params))
            ->getQuery()
            ->getArrayResult();

        $byDoctor = $this->em->createQueryBuilder()
            ->select('m.id AS medecinId', 'm.nom AS nom', 'm.prenom AS prenom', 'COUNT(c.id) AS total', 'SUM(c.montant) AS montant')
            ->from(Consultation::class, 'c')
            ->join('c.medecin', 'm')
            ->where($clause)
            ->groupBy('m.id', 'm.nom', 'm.prenom')
            ->orderBy('total', 'DESC')
            ->setMaxResults(20)
            ->setParameters(new \Doctrine\Common\Collections\ArrayCollection($params))
            ->getQuery()
            ->getArrayResult();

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
}
