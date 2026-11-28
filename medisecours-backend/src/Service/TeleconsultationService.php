<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\CentreDeSante;
use App\Entity\Consultation;
use App\Entity\ConsultationTarif;
use App\Entity\Medecin;
use App\Entity\MeetingConnection;
use App\Entity\Patient;
use App\Entity\PaymentTransaction;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/** Circuit complet de réservation, paiement et réunion. */
final class TeleconsultationService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly TeleconsultationAvailabilityService $availability,
        private readonly PaymentService $payments,
        private readonly MeetingService $meetings,
        private readonly NotificationService $notifications,
        private readonly TeleconsultationMailerService $mailer,
        private readonly ConsultationReminderService $reminders,
        private readonly InvoiceService $invoices,
        private readonly TeleconsultationRevenueService $revenue,
        private readonly LoggerInterface $logger,
    ) {
    }

    /** @param array<string, mixed> $data */
    public function book(Patient $patient, array $data): Consultation
    {
        $medecin = $this->em->getRepository(Medecin::class)->find((string) ($data['medecinId'] ?? ''));
        if (!$medecin instanceof Medecin || !$medecin->isEstValide()) {
            throw new NotFoundHttpException('Médecin indisponible.');
        }
        $centre = null;
        if (!empty($data['centreId'])) {
            $centre = $this->em->getRepository(CentreDeSante::class)->find((int) $data['centreId']);
            if (!$centre instanceof CentreDeSante) {
                throw new NotFoundHttpException('Établissement introuvable.');
            }
        }
        $specialite = trim((string) ($data['specialite'] ?? $medecin->getSpecialite() ?? ''));
        $tarif = $this->em->getRepository(ConsultationTarif::class)->findOneBy([
            'centre' => $centre,
            'specialite' => $specialite,
            'actif' => true,
        ]);
        if (!$tarif instanceof ConsultationTarif || $tarif->getMontant() <= 0) {
            throw new BadRequestHttpException('Le tarif de cette consultation n\'est pas encore renseigné par l\'établissement.');
        }

        $base = (int) $tarif->getMontant();
        $marge = TeleconsultationRevenueService::margeFrom($base);
        $total = $base + $marge;

        $start = $this->date((string) ($data['debut'] ?? ''));
        $end = $start->modify('+' . $tarif->getDureeMinutes() . ' minutes');
        $provider = (string) ($data['meetingProvider'] ?? MeetingConnection::PROVIDER_JITSI);
        if (!in_array($provider, MeetingConnection::PROVIDERS, true)) {
            throw new BadRequestHttpException('Choisissez Jitsi, Google Meet ou Zoom.');
        }
        // Jitsi fonctionne sans compte ni OAuth : aucun rattachement à activer.
        if ($provider !== MeetingConnection::PROVIDER_JITSI) {
            $connection = $this->em->getRepository(MeetingConnection::class)->findOneBy([
                'user' => $medecin,
                'provider' => $provider,
                'actif' => true,
            ]);
            if (!$connection instanceof MeetingConnection) {
                throw new BadRequestHttpException('Le médecin n\'a pas encore activé ' . ($provider === MeetingConnection::PROVIDER_ZOOM ? 'Zoom' : 'Google Meet') . '.');
            }
        }

        $created = null;
        if ($centre !== null) {
            $details = $centre->getHorairesDetails();
            $names = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
            $day = $names[(int) $start->format('w')];
            $weekly = is_array($details) && is_array($details['weekly'] ?? null) ? $details['weekly'] : null;
            if (is_array($weekly) && isset($weekly[$day]) && is_array($weekly[$day])) {
                $row = $weekly[$day];
                if (!empty($row['closed'])) {
                    throw new BadRequestHttpException('L\'établissement est fermé ce jour-là.');
                }
                $open = (string) ($row['open'] ?? '');
                $close = (string) ($row['close'] ?? '');
                if ($open !== '' && $close !== ''
                    && ($start->format('H:i') < $open || $end->format('H:i') > $close)) {
                    throw new BadRequestHttpException('Ce créneau est en dehors des horaires d\'ouverture.');
                }
            }
        }

        $this->em->wrapInTransaction(function () use (&$created, $patient, $medecin, $centre, $tarif, $specialite, $start, $end, $provider, $data, $base, $marge, $total): void {
            $this->availability->assertFree($medecin, $start, $end);

            $consultation = (new Consultation())
                ->setPatient($patient)
                ->setMedecin($medecin)
                ->setEtablissement($centre)
                ->setMotif(substr(trim((string) ($data['motif'] ?? 'Consultation de télémédecine')), 0, 255))
                ->setMode(Consultation::MODE_TELECONSULTATION)
                ->setStatut(Consultation::STATUT_OUVERTE)
                ->setStatutRendezVous('EN_ATTENTE_PAIEMENT')
                ->setSpecialite($specialite)
                ->setMontant($base)
                ->setMontantMarge($marge)
                ->setMontantTotal($total)
                ->setGroupeRef(isset($data['groupeRef']) && is_string($data['groupeRef'])
                    ? substr($data['groupeRef'], 0, 80) : null)
                ->setDevise('XAF')
                ->setDateConsultation($start)
                ->setDateDebut($start)
                ->setDateFin($end)
                ->setMeetingProvider($provider)
                ->setPaymentStatus('EN_ATTENTE');
            $this->em->persist($consultation);
            $this->em->flush();

            $this->reminders->plan($consultation);
            $this->notify($consultation, 'Votre consultation est réservée', 'Le paiement doit être effectué pour confirmer le rendez-vous.');
            $this->mailer->sendPendingPayment($consultation, $patient);
            $created = $consultation;
        });

        if (!$created instanceof Consultation) {
            throw new \RuntimeException('La réservation n\'a pas pu être enregistrée.');
        }

        return $created;
    }

    /** @return array{reference: string, url: ?string, transactionId: int} */
    public function initiatePayment(Consultation $consultation, Patient $patient, string $provider, string $phone, string $callbackUrl): array
    {
        if ($consultation->getPaymentStatus() === 'PAYE') {
            throw new BadRequestHttpException('Cette consultation est déjà payée.');
        }
        if (!in_array($provider, PaymentTransaction::PROVIDERS, true)) {
            throw new BadRequestHttpException('Fournisseur de paiement inconnu.');
        }
        $reference = $provider === PaymentTransaction::PROVIDER_PAWAPAY
            ? sprintf('%04x%04x-%04x-4%03x-%04x-%04x%04x%04x',
                random_int(0, 0xffff), random_int(0, 0xffff), random_int(0, 0xffff),
                random_int(0, 0x0fff), random_int(0, 0x3fff) | 0x8000,
                random_int(0, 0xffff), random_int(0, 0xffff), random_int(0, 0xffff))
            : 'MSC-' . $consultation->getId() . '-' . strtoupper(bin2hex(random_bytes(6)));
        $transaction = (new PaymentTransaction())
            ->setConsultation($consultation)
            ->setPayeur($patient)
            ->setProvider($provider)
            ->setReference($reference)
            ->setMontant($consultation->getMontantTotal() > 0
                ? $consultation->getMontantTotal()
                : $consultation->getMontant())
            ->setDevise('XAF')
            ->setNumeroPayeur($phone !== '' ? $phone : null);
        $this->em->persist($transaction);

        $result = $this->payments->initiate($transaction, $phone, (string) $patient->getEmail(), $callbackUrl);
        $transaction->setUrlPaiement($result['url']);
        $consultation->setPaymentProvider($provider)->setPaymentReference($transaction->getReference());
        $this->em->flush();

        return [
            'reference' => $transaction->getReference(),
            'url' => $result['url'],
            'transactionId' => (int) $transaction->getId(),
        ];
    }

    /** @return array{succes: bool, statut: string} */
    public function checkPayment(int $transactionId): array
    {
        $transaction = $this->em->getRepository(PaymentTransaction::class)->find($transactionId);
        if (!$transaction instanceof PaymentTransaction) {
            throw new NotFoundHttpException('Transaction introuvable.');
        }
        $result = $this->payments->verify($transaction);
        if ($result['succes']) {
            $this->confirmPayment($transaction);
        }

        return ['succes' => $result['succes'], 'statut' => $result['statut']];
    }

    /**
     * @param array<string, array<int, string>> $headers
     * @param array<string, mixed>              $query
     */
    public function handlePaymentWebhook(string $provider, string $rawBody, array $headers, array $query = []): void
    {
        if (!$this->payments->verifyWebhook($provider, $rawBody, $headers, $query)) {
            throw new BadRequestHttpException('Signature de paiement invalide.');
        }
        $event = $this->payments->parseWebhook($provider, $rawBody);
        $seen = $this->em->getRepository(\App\Entity\PaymentWebhookEvent::class)->findOneBy([
            'provider' => $provider,
            'eventId' => $event['eventId'],
        ]);
        if ($seen instanceof \App\Entity\PaymentWebhookEvent) {
            return;
        }
        $record = (new \App\Entity\PaymentWebhookEvent())
            ->setProvider($provider)
            ->setEventId($event['eventId'])
            ->setPayloadHash(hash('sha256', $rawBody));
        $this->em->persist($record);
        $this->em->flush();

        $transaction = $this->em->getRepository(PaymentTransaction::class)->findOneBy(['reference' => $event['reference']]);
        if (!$transaction instanceof PaymentTransaction || $transaction->getProvider() !== $provider) {
            return;
        }
        if ($event['montant'] > 0 && abs($event['montant'] - $transaction->getMontant()) >= 0.5) {
            $this->logger->warning('Montant de webhook incohérent', ['reference' => $event['reference']]);

            return;
        }
        $result = $this->payments->verify($transaction);
        if ($result['succes'] && $transaction->getStatut() !== PaymentTransaction::STATUT_SUCCES) {
            $this->confirmPayment($transaction);
        } elseif (!$result['succes'] && in_array($result['statut'], ['FAILED', 'CANCELLED'], true)) {
            $transaction->setStatut(PaymentTransaction::STATUT_ECHEC);
            $consultation = $transaction->getConsultation();
            if ($consultation instanceof Consultation) {
                $consultation->setPaymentStatus('ECHEC')->setStatutRendezVous('ANNULE');
                $this->reminders->cancelPending($consultation);
                $this->notify($consultation, 'Paiement non abouti', 'La réservation a été annulée.');
            }
            $this->em->flush();
        }
    }

    /** Paiement validé : génère le lien, prévient les deux parties et planifie les rappels. */
    public function confirmPayment(PaymentTransaction $transaction): void
    {
        $consultation = $transaction->getConsultation();
        $doctor = $consultation?->getMedecin();
        if (!$consultation instanceof Consultation || !$doctor instanceof Medecin) {
            return;
        }

        $transaction->setStatut(PaymentTransaction::STATUT_SUCCES)->setValideeAt(new \DateTimeImmutable());
        $consultation->setPaymentStatus('PAYE')->setStatutRendezVous('CONFIRME');

        if ($consultation->getMeetingUrl() === null || $consultation->getMeetingUrl() === '') {
            $meeting = $this->meetings->create($consultation, $doctor, (string) $consultation->getMeetingProvider());
            $consultation->setMeetingUrl($meeting['url'])
                ->setMeetingId($meeting['id'])
                ->setGoogleEventId($meeting['googleEventId']);
        }

        $this->revenue->creditConsultation($consultation);
        $this->em->flush();
        $this->reminders->plan($consultation);
        $this->notify($consultation, 'Consultation confirmée', 'Le lien de réunion est disponible dans votre consultation.', true);
        $this->mailer->sendConfirmation($consultation, $consultation->getPatient(), 'patient');
        $this->mailer->sendConfirmation($consultation, $doctor, 'medecin');

        $invoice = $this->invoices->generate($transaction);
        if ($invoice !== null && $invoice['pdf'] !== '') {
            $this->mailer->sendPaymentConfirmation($consultation, $consultation->getPatient(), $invoice['numero'], $invoice['pdf']);
        }
    }

    public function cancel(Consultation $consultation): void
    {
        $consultation->setStatut(Consultation::STATUT_ANNULEE)->setStatutRendezVous('ANNULE')->setTermineeAt(new \DateTimeImmutable());
        $this->reminders->cancelPending($consultation);
        $this->em->flush();
        $this->notify($consultation, 'Consultation annulée', 'Le rendez-vous a été annulé.');
    }

    private function notify(Consultation $consultation, string $title, string $body, bool $withMeeting = false): void
    {
        $doctor = $consultation->getMedecin();
        $recipients = [$consultation->getPatient()];
        if ($doctor instanceof User) {
            $recipients[] = $doctor;
        }
        $text = $withMeeting && $consultation->getMeetingUrl() !== null
            ? $body . ' ' . $consultation->getMeetingUrl()
            : $body;
        foreach ($recipients as $recipient) {
            if (!$recipient instanceof User) {
                continue;
            }
            $isDoctor = $recipient === $doctor;
            $link = $isDoctor ? '/medecin/consultations' : '/patient/consultations';
            $this->notifications->create($recipient, 'consultation_reservation', $title, $text, $link, [
                'tag' => 'consultation-' . $consultation->getId() . '-' . md5($title),
                'url' => $link,
                'requireInteraction' => $withMeeting,
            ]);
        }
    }

    private function date(string $value): \DateTimeImmutable
    {
        try {
            return (new \DateTimeImmutable($value))->setTimezone(new \DateTimeZone('UTC'));
        } catch (\Throwable) {
            throw new BadRequestHttpException('Date de consultation invalide.');
        }
    }
}
