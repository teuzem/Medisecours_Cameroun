<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\CentreDeSante;
use App\Entity\Consultation;
use App\Entity\Medecin;
use App\Entity\MedecinDisponibilite;
use App\Entity\MedecinIndisponibilite;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/** Calcul des créneaux et contrôle des chevauchements. */
final class TeleconsultationAvailabilityService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
    ) {
    }

    /**
     * Blocs [début, fin) d'une date, fusionnés quand ils se touchent.
     * Une date précise remplace les créneaux hebdomadaires du même jour.
     *
     * @return list<array{0: \DateTimeImmutable, 1: \DateTimeImmutable}>
     */
    public function blocksFor(Medecin $medecin, \DateTimeImmutable $date, ?CentreDeSante $centre = null): array
    {
        $all = $this->em->getRepository(MedecinDisponibilite::class)->findBy([
            'medecin' => $medecin,
            'actif' => true,
        ]);

        $exact = [];
        $weekly = [];
        foreach ($all as $block) {
            if (!$block instanceof MedecinDisponibilite) {
                continue;
            }
            if ($centre !== null && $block->getCentre() !== null && $block->getCentre()->getId() !== $centre->getId()) {
                continue;
            }
            if ($block->getDateExacte() !== null) {
                if ($block->getDateExacte()->format('Y-m-d') === $date->format('Y-m-d')) {
                    $exact[] = $block;
                }
                continue;
            }
            if ($block->getJourSemaine() === (int) $date->format('w')) {
                $weekly[] = $block;
            }
        }

        $selected = $exact !== [] ? $exact : $weekly;
        $blocks = [];
        foreach ($selected as $block) {
            $start = $this->at($date, $block->getHeureDebut());
            $end = $this->at($date, $block->getHeureFin());
            if ($end > $start) {
                $blocks[] = [$start, $end];
            }
        }

        return $this->merge($blocks);
    }

    /**
     * @param list<array{0: \DateTimeImmutable, 1: \DateTimeImmutable}> $blocks
     * @return list<array{0: \DateTimeImmutable, 1: \DateTimeImmutable}>
     */
    public function merge(array $blocks): array
    {
        if ($blocks === []) {
            return [];
        }
        usort($blocks, static fn (array $a, array $b) => $a[0] <=> $b[0]);
        $merged = [[$blocks[0][0], $blocks[0][1]]];
        for ($i = 1, $count = count($blocks); $i < $count; $i++) {
            $last = count($merged) - 1;
            if ($blocks[$i][0] <= $merged[$last][1]) {
                $merged[$last][1] = max($merged[$last][1], $blocks[$i][1]);
            } else {
                $merged[] = [$blocks[$i][0], $blocks[$i][1]];
            }
        }

        return $merged;
    }

    /**
     * Créneaux disponibles et occupés d'une journée.
     *
     * @param list<array{0: string, 1: string}> $busy intervalles externes ISO 8601
     * @return list<array{start: string, end: string, disponible: bool, motif: string}>
     */
    public function slots(Medecin $medecin, \DateTimeImmutable $date, int $minutes, ?CentreDeSante $centre = null, array $busy = []): array
    {
        $minutes = max(1, min(240, $minutes));
        $now = new \DateTimeImmutable();
        $occupied = $this->occupiedIntervals($medecin, $date, $busy);
        $result = [];

        foreach ($this->blocksFor($medecin, $date, $centre) as [$from, $to]) {
            $cursor = $from;
            while ($cursor < $to) {
                $end = $cursor->modify('+' . $minutes . ' minutes');
                if ($end > $to) {
                    break;
                }
                $conflict = null;
                foreach ($occupied as $item) {
                    if ($cursor < $item[1] && $end > $item[0]) {
                        $conflict = $item[2];
                        break;
                    }
                }
                $reason = 'libre';
                if ($cursor <= $now) {
                    $reason = 'passe';
                } elseif ($this->isBlockedDay($medecin, $date)) {
                    $reason = 'indisponible';
                } elseif ($conflict !== null) {
                    $reason = $conflict;
                }
                $result[] = [
                    'start' => $cursor->format(\DateTimeInterface::ATOM),
                    'end' => $end->format(\DateTimeInterface::ATOM),
                    'disponible' => $reason === 'libre',
                    'motif' => $reason,
                ];
                $cursor = $end;
            }
        }

        return $result;
    }

    /**
     * Vérification autoritaire avant réservation, à l'intérieur d'une
     * transaction. Deux requêtes simultanées ne peuvent pas réserver le même
     * créneau : le verrou SELECT FOR UPDATE porte sur les réservations du
     * médecin pour la date.
     *
     * @param list<array{0: string, 1: string}> $busy
     */
    public function assertFree(Medecin $medecin, \DateTimeImmutable $start, \DateTimeImmutable $end, array $busy = []): void
    {
        $this->em->getConnection()->executeStatement(
            'SELECT id FROM consultation WHERE medecin_id = ? AND date_debut IS NOT NULL AND date_fin IS NOT NULL AND date_fin > ? AND date_debut < ? FOR UPDATE',
            [$medecin->getId(), $start->format('Y-m-d H:i:s'), $end->format('Y-m-d H:i:s')],
        );

        if ($this->isBlockedDay($medecin, \DateTimeImmutable::createFromFormat('Y-m-d H:i:s', $start->format('Y-m-d H:i:s')) ?: $start)) {
            throw new ConflictHttpException('Le médecin est indisponible ce jour-là.');
        }

        foreach ($this->occupiedIntervals($medecin, $start, $busy) as [$from, $to, $reason]) {
            if ($start < $to && $end > $from) {
                throw new ConflictHttpException('Ce créneau est déjà occupé (' . $reason . ').');
            }
        }

        $covered = false;
        foreach ($this->blocksFor($medecin, $start) as [$from, $to]) {
            if ($start >= $from && $end <= $to) {
                $covered = true;
                break;
            }
        }
        if (!$covered) {
            throw new ConflictHttpException('Ce créneau ne correspond pas à une disponibilité du médecin.');
        }
    }

    /** @param list<array{0: string, 1: string}> $busy */
    private function occupiedIntervals(Medecin $medecin, \DateTimeImmutable $date, array $busy): array
    {
        $dayStart = $date->setTime(0, 0);
        $dayEnd = $dayStart->modify('+1 day');
        $items = [];

        $bookings = $this->em->createQueryBuilder()
            ->select('c')
            ->from(Consultation::class, 'c')
            ->where('c.medecin = :medecin')
            ->andWhere('c.dateDebut >= :from')
            ->andWhere('c.dateDebut < :to')
            ->andWhere('c.statutRendezVous != :annule')
            ->setParameter('medecin', $medecin)
            ->setParameter('from', $dayStart)
            ->setParameter('to', $dayEnd)
            ->setParameter('annule', 'ANNULE')
            ->getQuery()
            ->getResult();

        foreach ($bookings as $booking) {
            if (!$booking instanceof Consultation || $booking->getDateDebut() === null || $booking->getDateFin() === null) {
                continue;
            }
            $items[] = [$booking->getDateDebut(), $booking->getDateFin(), 'réservé'];
        }

        foreach ($busy as $interval) {
            try {
                $items[] = [new \DateTimeImmutable($interval[0]), new \DateTimeImmutable($interval[1]), 'agenda externe'];
            } catch (\Throwable) {
                // Intervalle invalide : on l'ignore plutôt que de bloquer un créneau.
            }
        }

        return $items;
    }

    private function isBlockedDay(Medecin $medecin, \DateTimeImmutable $date): bool
    {
        $rows = $this->em->getRepository(MedecinIndisponibilite::class)->findBy(['medecin' => $medecin]);
        foreach ($rows as $row) {
            if (!$row instanceof MedecinIndisponibilite) {
                continue;
            }
            $day = $date->format('Y-m-d');
            if ($day >= $row->getDateDebut()->format('Y-m-d') && $day <= $row->getDateFin()->format('Y-m-d')) {
                return true;
            }
        }

        return false;
    }

    private function at(\DateTimeImmutable $date, string $time): \DateTimeImmutable
    {
        return $date->setTime((int) substr($time, 0, 2), (int) substr($time, 3, 2), 0);
    }
}
