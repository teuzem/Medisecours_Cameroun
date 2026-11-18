<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;
use App\Service\Mailer\EmailBrand;
use App\Service\Mailer\Greeting;
use App\Service\Mailer\MailEnabled;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;

/**
 * Emails liés aux événements cliniques de la plateforme : résultats
 * d'analyses et d'imagerie, ordonnances en pharmacie, naissance et
 * calendrier vaccinal, alerte SOS.
 *
 * Chaque envoi est best-effort : un échec n'interrompt jamais le workflow
 * métier. L'appelant décide de la pertinence clinique.
 */
final class ClinicalMailerService
{
    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        private readonly string $appUrl,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly string $mailEnabledFlag = '',
        private readonly string $brevoApiKey = '',
        private readonly string $resendApiKey = '',
    ) {
    }

    public function isEnabled(): bool
    {
        return MailEnabled::isEnabled($this->mailEnabledFlag, $this->brevoApiKey, $this->resendApiKey);
    }

    /** Convocation à un examen (imagerie ou autre rendez-vous planifié). */
    public function sendAppointmentScheduledEmail(User $patient, string $label, string $when, ?string $salle, string $linkPath = '/patient/dossier', ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$patient->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $salleHtml = $salle !== null && $salle !== ''
            ? '<br>Salle : ' . EmailBrand::escape($salle)
            : '';

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($patient) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Votre convocation :') . '</p>'
            . EmailBrand::callout(EmailBrand::strong(EmailBrand::escape($label)) . '<br>Date : ' . EmailBrand::strong(EmailBrand::escape($when)) . $salleHtml)
            . '<p style="margin:0 0 12px 0">Présentez-vous à l’heure indiquée avec votre carnet de soins. En cas d’empêchement, contactez votre établissement pour reprogrammer.</p>'
            . EmailBrand::ctaButton($appUrl . $linkPath, 'Voir ma convocation');

        $html = EmailBrand::layout(
            'Convocation : ' . $label,
            'Votre examen ' . $label . ' est programmé le ' . $when . '.',
            $body,
            'Vous recevez cet email parce qu’un examen vous concernant vient d’être programmé sur MediSecours+.',
            $appUrl,
            $establishment,
        );

        $salleText = $salle !== null && $salle !== '' ? "\nSalle : " . $salle : '';

        return $this->sendRaw((string) $patient->getEmail(), 'Convocation : ' . $label, $html,
            'Bonjour,\n\nVotre examen (' . $label . ') est programmé le ' . $when . $salleText . '.\nPrésentez-vous à l’heure indiquée avec votre carnet de soins.\n\n' . $appUrl . $linkPath . '\n\nMediSecours+ · support@medisecours.batirlepays.com');
    }

    /** Résultats d'analyses ou d'imagerie publiés : le patient est notifié. */
    public function sendResultsAvailableEmail(User $patient, string $documentLabel, string $numero, string $linkPath = '/patient/dossier', ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$patient->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($patient) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Vos résultats sont disponibles :') . '</p>'
            . EmailBrand::callout(EmailBrand::strong(EmailBrand::escape($documentLabel)) . '<br>Référence : ' . EmailBrand::strong(EmailBrand::escape($numero)))
            . '<p style="margin:0 0 12px 0">Le document signé est désormais consultable dans votre dossier médical.</p>'
            . EmailBrand::ctaButton($appUrl . $linkPath, 'Voir mes résultats');

        $html = EmailBrand::layout(
            'Vos résultats sont disponibles',
            'Vos résultats ' . $documentLabel . ' sont disponibles dans votre dossier.',
            $body,
            'Vous recevez cet email parce que des résultats vous concernant viennent d’être publiés sur MediSecours+.',
            $appUrl,
            $establishment,
        );

        return $this->sendRaw((string) $patient->getEmail(), 'Vos résultats sont disponibles', $html,
            'Bonjour,\n\nVos résultats (' . $documentLabel . ') sont disponibles dans votre dossier :\n' . $appUrl . $linkPath . '\n\nMediSecours+ · support@medisecours.batirlepays.com');
    }

    /** Ordonnance transmise par un médecin au patient : il est notifié. */
    public function sendOrdonnanceTransmittedEmail(User $patient, string $doctorName, string $reference, string $linkPath = '/patient/prescriptions', ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$patient->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($patient) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Nouvelle ordonnance reçue') . ' du ' . EmailBrand::strong(EmailBrand::escape($doctorName)) . '.</p>'
            . EmailBrand::callout('Référence : ' . EmailBrand::strong(EmailBrand::escape($reference)))
            . '<p style="margin:0 0 12px 0">Votre ordonnance est disponible dans votre espace. Vous pouvez la présenter à la pharmacie pour retrait ou administration.</p>'
            . EmailBrand::ctaButton($appUrl . $linkPath, 'Voir mon ordonnance');

        $html = EmailBrand::layout(
            'Nouvelle ordonnance reçue',
            'Le ' . $doctorName . ' vient de vous transmettre une ordonnance.',
            $body,
            'Vous recevez cet email parce que votre médecin vient de vous transmettre une ordonnance.',
            $appUrl,
            $establishment,
        );

        return $this->sendRaw((string) $patient->getEmail(), 'Nouvelle ordonnance reçue', $html,
            'Bonjour,\n\nLe Dr ' . $doctorName . ' vient de vous transmettre une ordonnance (réf. ' . $reference . ').\n\n' . $appUrl . $linkPath . '\n\nMediSecours+ · support@medisecours.batirlepays.com');
    }

    /** Ordonnance arrivée à la pharmacie : le patient peut se présenter. */
    public function sendOrdonnanceReadyEmail(User $patient, string $reference, string $centreNom, string $statutLabel, ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$patient->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($patient) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Votre ordonnance est en pharmacie :') . '</p>'
            . EmailBrand::callout('Référence : ' . EmailBrand::strong(EmailBrand::escape($reference)) . '<br>Pharmacie : ' . EmailBrand::escape($centreNom) . '<br>Statut : ' . EmailBrand::escape($statutLabel))
            . '<p style="margin:0 0 12px 0">Présentez-vous à la pharmacie avec votre téléphone ou votre carte pour retirer vos médicaments.</p>'
            . EmailBrand::ctaButton($appUrl . '/patient/prescriptions', 'Voir mon ordonnance');

        $html = EmailBrand::layout(
            'Votre ordonnance est prête',
            'Votre ordonnance ' . $reference . ' est en attente à la pharmacie.',
            $body,
            'Vous recevez cet email parce qu’une ordonnance vous concernant est disponible en pharmacie.',
            $appUrl,
            $establishment,
        );

        return $this->sendRaw((string) $patient->getEmail(), 'Votre ordonnance est prête', $html,
            'Bonjour,\n\nVotre ordonnance (' . $reference . ') est en attente à la pharmacie ' . $centreNom . '.\nStatut : ' . $statutLabel . '\n\n' . $appUrl . '/patient/prescriptions\n\nMediSecours+ · support@medisecours.batirlepays.com');
    }

    /** Accouchement enregistré : la maman est notifiée avec le calendrier vaccinal. */
    public function sendBirthRegisteredEmail(User $patient, string $dateAccouchement, int $dosesCreees, ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$patient->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $calendrierLine = $dosesCreees > 0
            ? '<p style="margin:0 0 12px 0">Le calendrier vaccinal de votre enfant est prêt : ' . EmailBrand::strong($dosesCreees . ' doses') . ' sont prévues au calendrier EPI. Vous serez rappelée à chaque échéance.</p>'
            : '';

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($patient) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Félicitations pour la naissance de votre enfant.') . ' Votre accouchement du ' . EmailBrand::strong(EmailBrand::escape($dateAccouchement)) . ' a été enregistré dans votre dossier médical.</p>'
            . $calendrierLine
            . EmailBrand::ctaButton($appUrl . '/patient/vaccination-enfant', 'Voir le calendrier vaccinal');

        $html = EmailBrand::layout(
            'Votre accouchement a été enregistré',
            'Votre accouchement du ' . $dateAccouchement . ' est enregistré dans votre dossier.',
            $body,
            'Vous recevez cet email parce que votre accouchement vient d’être enregistré dans votre dossier médical.',
            $appUrl,
            $establishment,
        );

        return $this->sendRaw((string) $patient->getEmail(), 'Votre accouchement a été enregistré', $html,
            'Bonjour,\n\nFélicitations pour la naissance de votre enfant. Votre accouchement du ' . $dateAccouchement . ' a été enregistré.\n' . ($dosesCreees > 0 ? "Le calendrier vaccinal ({$dosesCreees} doses) est disponible dans votre espace.\n" : '') . '\n' . $appUrl . '/patient/vaccination-enfant\n\nMediSecours+ · support@medisecours.batirlepays.com');
    }

    /** Dose de vaccin administrée : le parent reçoit la confirmation. */
    public function sendDoseAdministeredEmail(User $parent, string $enfantLabel, string $vaccinLabel, string $dateAdministration, ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$parent->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($parent) . '</p>'
            . '<p style="margin:0 0 12px 0">La dose de vaccin ' . EmailBrand::strong(EmailBrand::escape($vaccinLabel)) . ' a bien été administrée à ' . EmailBrand::strong(EmailBrand::escape($enfantLabel)) . ' le ' . EmailBrand::strong(EmailBrand::escape($dateAdministration)) . '.</p>'
            . '<p style="margin:0 0 12px 0">Le carnet de vaccination de votre enfant est à jour. Vous serez rappelé à la prochaine échéance.</p>'
            . EmailBrand::ctaButton($appUrl . '/patient/vaccination-enfant', 'Voir le carnet de vaccination');

        $html = EmailBrand::layout(
            'Vaccin enregistré au carnet',
            'La dose ' . $vaccinLabel . ' a été enregistrée pour ' . $enfantLabel . '.',
            $body,
            'Vous recevez cet email parce qu’une dose de vaccin vient d’être administrée à votre enfant.',
            $appUrl,
            $establishment,
        );

        return $this->sendRaw((string) $parent->getEmail(), 'Vaccin enregistré au carnet', $html,
            'Bonjour,\n\nLa dose ' . $vaccinLabel . ' a été administrée à ' . $enfantLabel . ' le ' . $dateAdministration . '.\nLe carnet de vaccination est à jour.\n\n' . $appUrl . '/patient/vaccination-enfant\n\nMediSecours+ · support@medisecours.batirlepays.com');
    }

    /**
     * Alerte SOS urgente : email direct aux membres de l'établissement
     * ciblé (ou aux admins pour le canal national).
     *
     * @param array{id: int, nom: ?string, telephone: ?string, description: ?string, latitude: ?float, longitude: ?float, gravite: ?string} $sos
     */
    public function sendSosAlertEmail(User $recipient, array $sos, string $recipientKind = 'etablissement', string $centreNom = '', ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$recipient->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $gravite = strtoupper((string) ($sos['gravite'] ?? 'URGENTE'));
        $linkPath = $recipientKind === 'admin' ? '/admin/sos' : '/espace-etablissement';
        $where = $centreNom !== '' ? EmailBrand::strong(EmailBrand::escape($centreNom)) : 'Directement signalé';
        $position = isset($sos['latitude'], $sos['longitude']) && $sos['latitude'] !== null && $sos['longitude'] !== null
            ? '<br>Position : <a href="https://www.google.com/maps?q=' . $sos['latitude'] . ',' . $sos['longitude'] . '" style="color:' . EmailBrand::NAVY . ';font-weight:700;text-decoration:none">' . $sos['latitude'] . ', ' . $sos['longitude'] . '</a>'
            : '';

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($recipient) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Alerte SOS URGENTE') . ' reçue sur la plateforme :</p>'
            . EmailBrand::callout(
                'Référence : ' . EmailBrand::strong('#' . (int) $sos['id']) . '<br>Graveté : ' . EmailBrand::escape($gravite) . '<br>Nom : ' . EmailBrand::escape((string) ($sos['nom'] ?? 'Inconnu')) . '<br>Téléphone : ' . EmailBrand::escape((string) ($sos['telephone'] ?? 'Inconnu')) . '<br>Cible : ' . $where
                . (isset($sos['description']) && $sos['description'] ? '<br>Description : ' . EmailBrand::escape(mb_substr((string) $sos['description'], 0, 200)) : '')
                . $position,
                'warning'
            )
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Action requise :') . ' la personne a besoin d’aide immédiatement. Prenez contact et déclenchez la chaîne de secours si nécessaire.</p>'
            . EmailBrand::ctaButton($appUrl . $linkPath, 'Ouvrir la console');

        $html = EmailBrand::layout(
            'Alerte SOS URGENTE #' . (int) $sos['id'],
            'Alerte SOS URGENTE #' . (int) $sos['id'] . ' reçue sur la plateforme.',
            $body,
            'Vous recevez cet email parce que vous faites partie du dispositif d’alerte SOS de MediSecours+.',
            $appUrl,
            $establishment,
        );

        $positionText = isset($sos['latitude'], $sos['longitude']) && $sos['latitude'] !== null && $sos['longitude'] !== null
            ? 'Position : https://www.google.com/maps?q=' . $sos['latitude'] . ',' . $sos['longitude'] . "\n"
            : '';

        return $this->sendRaw((string) $recipient->getEmail(), 'Alerte SOS URGENTE #' . (int) $sos['id'], $html,
            "Alerte SOS URGENTE #" . (int) $sos['id'] . "\nNom : " . ($sos['nom'] ?? 'Inconnu') . "\nTéléphone : " . ($sos['telephone'] ?? 'Inconnu') . "\n" . $positionText . "\nOuvrir : {$appUrl}{$linkPath}\n\nMediSecours+ · Cameroun");
    }

    private function sendRaw(string $to, string $subject, string $html, string $text): bool
    {
        if ($to === '') {
            return false;
        }
        try {
            $email = (new Email())
                ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
                ->to($to)
                ->subject($subject)
                ->html($html)
                ->text($text)
                ->priority(Email::PRIORITY_HIGH);
            $this->mailer->send($email);

            return true;
        } catch (\Throwable $e) {
            $this->logger->warning('Envoi de l’email clinique impossible : ' . $e->getMessage());

            return false;
        }
    }
}
