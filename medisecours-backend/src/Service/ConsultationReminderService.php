<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Consultation;
use App\Entity\ConsultationReminder;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;

/** Rappels échelonnés, envoyés en même temps au patient et au médecin. */
final class ConsultationReminderService
{
    public const OFFSETS = [1440, 120, 60, 30, 15];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NotificationService $notifications,
        private readonly TeleconsultationMailerService $mailer,
        private readonly LoggerInterface $logger,
    ) {
    }

    /** @return list<int> */
    public function offsetsFor(\DateTimeImmutable $start, ?\DateTimeImmutable $now = null): array
    {
        $now = $now ?? new \DateTimeImmutable();
        $offsets = [];
        foreach (self::OFFSETS as $offset) {
            $fireAt = $start->modify('-' . $offset . ' minutes');
            if ($fireAt > $now) {
                $offsets[] = $offset;
            }
        }

        return $offsets;
    }

    /** Crée les rappels des deux participants, une seule fois chacun. */
    public function plan(Consultation $consultation): void
    {
        $start = $consultation->getDateDebut();
        $patient = $consultation->getPatient();
        $medecin = $consultation->getMedecin();
        if ($start === null || !$patient instanceof User) {
            return;
        }
        $offsets = $this->offsetsFor($start);
        $consultation->setReminderOffsets($offsets);

        $recipients = [$patient];
        if ($medecin instanceof User) {
            $recipients[] = $medecin;
        }
        foreach ($recipients as $recipient) {
            foreach ($offsets as $offset) {
                $existing = $this->em->getRepository(ConsultationReminder::class)->findOneBy([
                    'consultation' => $consultation,
                    'destinataire' => $recipient,
                    'offsetMinutes' => $offset,
                ]);
                if ($existing instanceof ConsultationReminder) {
                    continue;
                }
                $reminder = (new ConsultationReminder())
                    ->setConsultation($consultation)
                    ->setDestinataire($recipient)
                    ->setOffsetMinutes($offset)
                    ->setFireAt($start->modify('-' . $offset . ' minutes'));
                $this->em->persist($reminder);
            }
        }
        $this->em->flush();
    }

    /** Annule les rappels restants lors d'une annulation ou d'un déplacement. */
    public function cancelPending(Consultation $consultation): void
    {
        $rows = $this->em->getRepository(ConsultationReminder::class)->findBy([
            'consultation' => $consultation,
            'statut' => ConsultationReminder::STATUT_EN_ATTENTE,
        ]);
        foreach ($rows as $row) {
            if ($row instanceof ConsultationReminder) {
                $row->setStatut(ConsultationReminder::STATUT_ANNULE);
            }
        }
        $this->em->flush();
    }

    /** @return list<ConsultationReminder> */
    public function dueReminders(?\DateTimeImmutable $now = null): array
    {
        $now = $now ?? new \DateTimeImmutable();

        return $this->em->createQueryBuilder()
            ->select('r')
            ->from(ConsultationReminder::class, 'r')
            ->where('r.statut = :statut')
            ->andWhere('r.fireAt <= :now')
            ->setParameter('statut', ConsultationReminder::STATUT_EN_ATTENTE)
            ->setParameter('now', $now)
            ->orderBy('r.fireAt', 'ASC')
            ->setMaxResults(200)
            ->getQuery()
            ->getResult();
    }

    /** @return array{total: int, envoyes: int} */
    public function sendDue(?\DateTimeImmutable $now = null): array
    {
        $rows = $this->dueReminders($now);

        $sent = 0;
        foreach ($rows as $row) {
            if (!$row instanceof ConsultationReminder) {
                continue;
            }
            $consultation = $row->getConsultation();
            $recipient = $row->getDestinataire();
            if (!$consultation instanceof Consultation || !$recipient instanceof User) {
                $row->setStatut(ConsultationReminder::STATUT_ANNULE);
                continue;
            }
            if (in_array($consultation->getStatutRendezVous(), ['ANNULE', 'TERMINE'], true)) {
                $row->setStatut(ConsultationReminder::STATUT_ANNULE);
                continue;
            }
            try {
                $offset = $row->getOffsetMinutes();
                $label = $offset >= 1440 ? 'demain' : 'dans ' . $offset . ' minutes';
                $this->notifications->create(
                    $recipient,
                    'consultation_rappel',
                    'Votre consultation ' . $label,
                    'Rendez-vous à ' . ($consultation->getDateDebut()?->format('H:i') ?? '') . '. Le lien de réunion est dans votre consultation.',
                    $recipient instanceof \App\Entity\Medecin ? '/medecin/consultations' : '/patient/consultations',
                    [
                        'tag' => 'consultation-' . $consultation->getId() . '-rappel-' . $offset . '-' . $recipient->getId(),
                        'url' => $recipient instanceof \App\Entity\Medecin ? '/medecin/consultations' : '/patient/consultations',
                        'requireInteraction' => $offset <= 60,
                    ],
                );
                $this->mailer->sendReminder($consultation, $recipient, $offset);
                $row->setStatut(ConsultationReminder::STATUT_ENVOYE)->setSentAt(new \DateTimeImmutable());
                $sent++;
            } catch (\Throwable $e) {
                $this->logger->error('Rappel de consultation impossible', ['error' => $e->getMessage()]);
            }
        }
        $this->em->flush();

        return ['total' => count($rows), 'envoyes' => $sent];
    }
}
