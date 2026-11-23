<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Consultation;
use App\Entity\User;
use App\Service\Mailer\EmailBrand;
use App\Service\Mailer\Greeting;
use App\Service\Mailer\MailEnabled;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;

/** Emails de consultation, avec place et lien de réunion. */
final class TeleconsultationMailerService
{
    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        private readonly IcsService $ics,
        private readonly string $appUrl,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly string $mailEnabledFlag = '',
        private readonly string $brevoApiKey = '',
        private readonly string $resendApiKey = '',
    ) {
    }

    /** Accusé de réservation avant paiement : aucun lien de réunion n'existe encore. */
    public function sendPendingPayment(Consultation $consultation, User $recipient): bool
    {
        if (!$this->enabled() || !$recipient->getEmail()) {
            return false;
        }
        $doctor = $consultation->getMedecin();
        $doctorName = $doctor !== null ? trim($doctor->getPrenom() . ' ' . $doctor->getNom()) : 'Médecin à confirmer';
        $when = $consultation->getDateDebut() !== null
            ? $consultation->getDateDebut()->format('d/m/Y à H:i')
            : 'à confirmer';

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($recipient) . '</p>'
            . '<p>Votre demande de consultation a bien été enregistrée.</p>'
            . EmailBrand::callout(
                'Date : <strong>' . EmailBrand::escape($when) . '</strong><br>'
                . 'Médecin : <strong>' . EmailBrand::escape($doctorName) . '</strong><br>'
                . 'Motif : ' . EmailBrand::escape((string) ($consultation->getMotif() ?? '')) . '<br>'
                . 'Montant à régler : <strong>' . EmailBrand::escape(number_format($consultation->getMontant(), 0, ',', ' ') . ' FCFA') . '</strong>'
            )
            . '<p>Le lien de réunion vous sera envoyé après validation du paiement.</p>'
            . EmailBrand::ctaButton(rtrim($this->appUrl, '/') . '/patient/teleconsultation#reservations', 'Suivre ma réservation');

        $html = EmailBrand::layout(
            'Votre demande de consultation est enregistrée',
            'Le lien de réunion sera envoyé après le paiement.',
            $body,
            'Vous recevez cet email parce qu’une consultation vous concernant a été réservée.',
            $this->appUrl,
            $consultation->getEtablissement(),
        );

        return $this->send($recipient, 'Votre demande de consultation est enregistrée', $html, $consultation, 'reservation');
    }

    public function sendConfirmation(Consultation $consultation, User $recipient, string $role): bool
    {
        if (!$this->enabled() || !$recipient->getEmail()) {
            return false;
        }
        $doctor = $consultation->getMedecin();
        $doctorName = $doctor !== null ? trim($doctor->getPrenom() . ' ' . $doctor->getNom()) : 'Médecin à confirmer';
        $when = $consultation->getDateDebut() !== null
            ? $consultation->getDateDebut()->format('d/m/Y à H:i')
            : 'à confirmer';
        $meeting = $consultation->getMeetingUrl();
        $meetingLabel = $consultation->getMeetingProvider() === 'ZOOM' ? 'Zoom' : 'Google Meet';
        $linkPath = $role === 'medecin' ? '/medecin/consultations' : '/patient/consultations';

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($recipient) . '</p>'
            . '<p>Your consultation est confirmée.</p>'
            . EmailBrand::callout(
                'Date : <strong>' . EmailBrand::escape($when) . '</strong><br>'
                . 'Médecin : <strong>' . EmailBrand::escape($doctorName) . '</strong><br>'
                . 'Motif : ' . EmailBrand::escape((string) ($consultation->getMotif() ?? '')) . '<br>'
                . 'Montant : <strong>' . EmailBrand::escape(number_format($consultation->getMontant(), 0, ',', ' ') . ' FCFA') . '</strong>'
            );

        if ($meeting !== null && $meeting !== '') {
            $body .= '<p>La réunion ' . EmailBrand::escape($meetingLabel) . ' est prête. Elle s\'ouvre à l\'heure prévue.</p>'
                . EmailBrand::ctaButton($meeting, 'Ouvrir la réunion ' . $meetingLabel);
        }
        $body .= EmailBrand::ctaButton(rtrim($this->appUrl, '/') . $linkPath, 'Voir la consultation');

        $html = EmailBrand::layout(
            'Votre consultation est confirmée',
            'Votre rendez-vous de télémédecine est enregistré.',
            $body,
            'Vous recevez cet email parce qu\'une consultation vous concernant a été réservée.',
            $this->appUrl,
            $consultation->getEtablissement(),
        );

        return $this->send($recipient, 'Votre consultation est confirmée', $html, $consultation, 'confirmation');
    }

    public function sendReminder(Consultation $consultation, User $recipient, int $offsetMinutes): bool
    {
        if (!$this->enabled() || !$recipient->getEmail()) {
            return false;
        }
        $when = $consultation->getDateDebut()?->format('d/m/Y à H:i') ?? '';
        $label = $offsetMinutes >= 1440 ? 'demain' : 'dans ' . $this->delayLabel($offsetMinutes);
        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($recipient) . '</p>'
            . '<p>Votre consultation est prévue ' . EmailBrand::escape($label) . '.</p>'
            . EmailBrand::callout('Heure : <strong>' . EmailBrand::escape($when) . '</strong><br>Motif : ' . EmailBrand::escape((string) ($consultation->getMotif() ?? '')));
        if ($consultation->getMeetingUrl() !== null && $consultation->getMeetingUrl() !== '') {
            $body .= EmailBrand::ctaButton($consultation->getMeetingUrl(), 'Rejoindre la consultation');
        }
        $html = EmailBrand::layout(
            'Rappel de consultation',
            'Votre consultation approche.',
            $body,
            'Vous recevez ce rappel parce qu\'une consultation vous concernant est programmée.',
            $this->appUrl,
            $consultation->getEtablissement(),
        );

        return $this->send($recipient, 'Rappel de consultation', $html, $consultation, 'rappel-' . $offsetMinutes);
    }

    public function sendPaymentConfirmation(Consultation $consultation, User $recipient, string $invoiceNumber, string $pdfBytes): bool
    {
        if (!$this->enabled() || !$recipient->getEmail()) {
            return false;
        }
        $etablissement = $consultation->getEtablissement();
        $nomEtablissement = $etablissement?->getNom() ?? 'l’établissement';
        $when = $consultation->getDateDebut()?->format('d/m/Y à H:i') ?? '';
        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($recipient) . '</p>'
            . '<p>Le paiement de votre consultation est confirmé. La facture est jointe à ce message.</p>'
            . EmailBrand::callout(
                'Facture : <strong>' . EmailBrand::escape($invoiceNumber) . '</strong><br>'
                . 'Date : <strong>' . EmailBrand::escape($when) . '</strong><br>'
                . 'Montant : <strong>' . EmailBrand::escape(number_format($consultation->getMontant(), 0, ',', ' ') . ' FCFA') . '</strong><br>'
                . 'Établissement : <strong>' . EmailBrand::escape($nomEtablissement) . '</strong>'
            );
        if ($consultation->getMeetingUrl() !== null && $consultation->getMeetingUrl() !== '') {
            $body .= EmailBrand::ctaButton($consultation->getMeetingUrl(), 'Ouvrir la réunion');
        }
        $html = EmailBrand::layout(
            'Paiement confirmé et facture',
            'Votre consultation est payée. La facture officielle est en pièce jointe.',
            $body,
            'Vous recevez cet email parce que le paiement de votre consultation a été validé.',
            $this->appUrl,
            $etablissement,
        );

        try {
            $email = (new Email())
                ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
                ->to((string) $recipient->getEmail())
                ->subject('Votre consultation est payée - facture ' . $invoiceNumber)
                ->html($html)
                ->attach($pdfBytes, 'facture-' . preg_replace('/[^A-Za-z0-9_-]/', '', $invoiceNumber) . '.pdf', 'application/pdf');
            $this->mailer->send($email);

            return true;
        } catch (\Throwable $e) {
            $this->logger->error('Email de confirmation de paiement impossible', ['error' => $e->getMessage()]);

            return false;
        }
    }

    private function send(User $recipient, string $subject, string $html, Consultation $consultation, string $tag): bool
    {
        try {
            $email = (new Email())
                ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
                ->to((string) $recipient->getEmail())
                ->subject($subject)
                ->html($html);
            if ($consultation->getDateDebut() !== null && $consultation->getDateFin() !== null) {
                $ics = $this->ics->calendar([[
                    'uid' => 'medisecours-consultation-' . $consultation->getId() . '@medisecours.cm',
                    'summary' => 'Consultation MediSecours+',
                    'description' => (string) ($consultation->getMotif() ?? ''),
                    'start' => $consultation->getDateDebut(),
                    'end' => $consultation->getDateFin(),
                    'url' => $consultation->getMeetingUrl(),
                ]], 'Consultations MediSecours+');
                $email->attach($ics, 'consultation.ics', 'text/calendar');
            }
            $this->mailer->send($email);

            return true;
        } catch (\Throwable $e) {
            $this->logger->error('Email de consultation impossible', ['error' => $e->getMessage(), 'tag' => $tag]);

            return false;
        }
    }

    private function enabled(): bool
    {
        return MailEnabled::isEnabled($this->mailEnabledFlag, $this->brevoApiKey, $this->resendApiKey);
    }

    private function delayLabel(int $minutes): string
    {
        if ($minutes >= 1440) {
            return '24 heures';
        }
        if ($minutes >= 60) {
            return ($minutes / 60) . ' heures';
        }

        return $minutes . ' minutes';
    }
}
