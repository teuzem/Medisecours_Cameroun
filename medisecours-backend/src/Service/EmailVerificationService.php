<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;
use App\Service\Mailer\EmailBrand;
use App\Service\Mailer\MailEnabled;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Emails de transaction : vérification d'adresse (inscription), validation
 * ou refus d'un compte médecin, réinitialisation de mot de passe.
 *
 * Quand l'envoi est désactivé, l'inscription reste fonctionnelle : le
 * compte est marqué vérifié (bypass), conformément au comportement documenté.
 */
class EmailVerificationService
{
    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly EntityManagerInterface $entityManager,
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

    /**
     * Génère un token de vérification d'email et envoie l'email de confirmation.
     *
     * Si le service email est désactivé, le compte est marqué vérifié
     * immédiatement afin que l'inscription ne soit jamais bloquée.
     */
    public function sendVerificationEmail(User $user): void
    {
        if (!$this->isEnabled()) {
            $user->setEmailVerified(true);
            $user->setEmailVerificationToken(null);
            $user->setEmailVerificationTokenExpiresAt(null);
            $this->logger->info('Service email désactivé : compte marqué vérifié (bypass).', ['email' => $user->getEmail()]);

            return;
        }

        $token = bin2hex(random_bytes(32));
        $user->setEmailVerificationToken(hash('sha256', $token));
        $user->setEmailVerificationTokenExpiresAt(new \DateTimeImmutable('+24 hours'));
        $user->setEmailVerified(false);

        $verificationUrl = sprintf('%s/verify-email?token=%s', rtrim($this->appUrl, '/'), $token);
        $prenom = trim((string) ($user->getPrenom() ?? ''));
        $greeting = $prenom !== '' ? EmailBrand::escape($prenom) : 'Bonjour';

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '"><strong>' . $greeting . '</strong></p>'
            . '<p style="margin:0 0 12px 0">Bienvenue sur MediSecours+. Votre compte a bien été créé, il ne reste qu’à confirmer votre adresse email pour l’activer.</p>'
            . '<p style="margin:0">Cliquez sur le bouton ci-dessous :</p>'
            . EmailBrand::ctaButton($verificationUrl, 'Activer mon compte')
            . EmailBrand::rawLinkFallback($verificationUrl)
            . '<p style="margin:16px 0 0 0;font-size:13px;color:' . EmailBrand::MUTED . '">Ce lien reste valable 24 heures. Si vous n’êtes pas à l’origine de la création de ce compte, ignorez simplement cet email : aucune activation n’aura lieu.</p>';

        $html = EmailBrand::layout(
            'Activez votre compte MediSecours+',
            'Confirmez votre adresse email pour activer votre compte MediSecours+.',
            $body,
            'Vous recevez cet email parce qu’un compte MediSecours+ a été créé avec cette adresse.',
        );

        $prenomText = $prenom !== '' ? $prenom : 'utilisateur';
        $text = "Bonjour {$prenomText},\n\nBienvenue sur MediSecours+. Votre compte a bien été créé.\nPour l'activer, confirmez votre adresse email ici (lien valable 24 h) :\n{$verificationUrl}\n\nSi vous n'êtes pas à l'origine de la création de ce compte, ignorez cet email.\n\nMediSecours+ · support@medisecours.batirlepays.com";

        $email = (new Email())
            ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
            ->to((string) $user->getEmail())
            ->subject('Activez votre compte MediSecours+')
            ->html($html)
            ->text($text);

        try {
            $this->mailer->send($email);
            $this->logger->info('Email de vérification envoyé.', ['email' => $user->getEmail()]);
        } catch (\Throwable $e) {
            $this->logger->error('Échec envoi email de vérification.', [
                'email'   => $user->getEmail(),
                'message' => $e->getMessage(),
            ]);
            $user->setEmailVerificationToken('delivery_unavailable');
            $user->setEmailVerificationTokenExpiresAt(null);
            $this->logger->warning('Compte créé sans validation email après échec du transport.', [
                'email' => $user->getEmail(),
            ]);
            // L'appelant gère la tolérance aux pannes (inscription non bloquante) ;
            // la levée permet aux appelants et aux tests de détecter l'échec.
            throw $e;
        }
    }

    /**
     * Envoie un email de validation du compte médecin (compte approuvé).
     */
    public function sendMedecinValidatedEmail(User $user): void
    {
        if (!$this->isEnabled()) {
            $this->logger->info('Service email désactivé : notification de validation médecin ignorée.', ['email' => $user->getEmail()]);

            return;
        }

        $prenom = EmailBrand::escape(trim((string) ($user->getPrenom() ?? '')) ?: 'Docteur');
        $nom = EmailBrand::escape(trim((string) ($user->getNom() ?? '')));
        $fullName = $nom !== '' ? $prenom . ' ' . $nom : $prenom;
        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '"><strong>Dr ' . $fullName . '</strong></p>'
            . '<p style="margin:0 0 12px 0">Bonne nouvelle : votre compte médecin MediSecours+ vient d’être validé par notre équipe.</p>'
            . '<p style="margin:0 0 12px 0">Vous pouvez dès maintenant recevoir des messages de patients, gérer vos consultations et apparaître dans l’annuaire des médecins de la plateforme.</p>'
            . EmailBrand::ctaButton($appUrl . '/medecin', 'Ouvrir mon espace médecin')
            . EmailBrand::callout('Pensez à compléter votre profil public : photo, spécialité, langues parlées et établissement. Un profil complet inspire confiance aux patients qui cherchent un médecin.', 'success');

        $html = EmailBrand::layout(
            'Votre compte médecin est validé',
            'Votre compte médecin MediSecours+ est validé. Vous pouvez ouvrir votre espace.',
            $body,
            'Vous recevez cet email parce que votre compte médecin MediSecours+ vient d’être validé.',
        );

        $text = "Bonjour Dr {$fullName},\n\nBonne nouvelle : votre compte médecin MediSecours+ vient d'être validé par notre équipe.\nVous pouvez dès maintenant recevoir des messages de patients, gérer vos consultations et apparaître dans l'annuaire des médecins.\n\nOuvrir votre espace : {$appUrl}/medecin\n\nMediSecours+ · support@medisecours.batirlepays.com";

        $email = (new Email())
            ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
            ->to((string) $user->getEmail())
            ->replyTo($this->senderEmail)
            ->subject('Votre compte médecin MediSecours+ est validé')
            ->html($html)
            ->text($text)
            ->priority(Email::PRIORITY_HIGH);

        try {
            $this->mailer->send($email);
            $this->logger->info('Email validation médecin envoyé.', ['email' => $user->getEmail()]);
        } catch (\Throwable $e) {
            $this->logger->error('Échec envoi email validation médecin.', ['email' => $user->getEmail(), 'message' => $e->getMessage()]);
            throw $e;
        }
    }

    /**
     * Envoie un email de refus de validation du compte médecin avec motif.
     */
    public function sendMedecinRejectedEmail(User $user, string $motif): void
    {
        if (!$this->isEnabled()) {
            $this->logger->info('Service email désactivé : notification de refus médecin ignorée.', ['email' => $user->getEmail()]);

            return;
        }

        $prenom = EmailBrand::escape(trim((string) ($user->getPrenom() ?? '')) ?: 'Docteur');
        $nom = EmailBrand::escape(trim((string) ($user->getNom() ?? '')));
        $fullName = $nom !== '' ? $prenom . ' ' . $nom : $prenom;
        $motifHtml = nl2br(EmailBrand::escape($motif));
        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '"><strong>Dr ' . $fullName . '</strong></p>'
            . '<p style="margin:0 0 12px 0">Après examen de votre dossier, nous ne sommes pas en mesure de valider votre compte médecin pour le motif suivant :</p>'
            . EmailBrand::callout($motifHtml, 'warning')
            . '<p style="margin:0 0 12px 0">Si vous pensez qu’il s’agit d’une erreur, ou si vous souhaitez fournir des informations complémentaires, vous pouvez :</p>'
            . '<ul style="margin:0 0 6px 0;padding-left:20px"><li>compléter votre dossier depuis votre profil (diplômes, numéro d’ordre) ;</li><li>ou nous écrire à <a href="mailto:support@medisecours.batirlepays.com" style="color:' . EmailBrand::NAVY . '">support@medisecours.batirlepays.com</a>.</li></ul>'
            . EmailBrand::ctaButton($appUrl . '/medecin/profil', 'Compléter mon dossier');

        $html = EmailBrand::layout(
            'Votre dossier médecin n’a pas été validé',
            'Votre demande de validation n’a pas été accordée. Voici le motif retenu.',
            $body,
            'Vous recevez cet email parce que votre demande de validation médecin a été examinée par notre équipe.',
        );

        $text = "Bonjour Dr {$fullName},\n\nAprès examen de votre dossier, nous ne sommes pas en mesure de valider votre compte médecin.\n\nMotif : {$motif}\n\nVous pouvez compléter votre dossier depuis votre profil sur {$appUrl}, ou écrire à support@medisecours.batirlepays.com.\n\nMediSecours+ · Cameroun";

        $email = (new Email())
            ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
            ->to((string) $user->getEmail())
            ->replyTo($this->senderEmail)
            ->subject('Votre dossier médecin MediSecours+')
            ->html($html)
            ->text($text)
            ->priority(Email::PRIORITY_HIGH);

        try {
            $this->mailer->send($email);
            $this->logger->info('Email refus validation médecin envoyé.', ['email' => $user->getEmail()]);
        } catch (\Throwable $e) {
            $this->logger->error('Échec envoi email refus médecin.', ['email' => $user->getEmail(), 'message' => $e->getMessage()]);
            throw $e;
        }
    }

    /**
     * Génère un token de réinitialisation de mot de passe (valide 1h) et envoie l'email.
     */
    public function sendPasswordResetEmail(User $user): void
    {
        if (!$this->isEnabled()) {
            $this->logger->warning('Service email désactivé : réinitialisation de mot de passe impossible.', ['email' => $user->getEmail()]);
            throw new \RuntimeException('Service email désactivé : réinitialisation impossible pour le moment.');
        }

        $token = bin2hex(random_bytes(32));
        $user->setPasswordResetToken(hash('sha256', $token));
        $user->setPasswordResetTokenExpiresAt(new \DateTimeImmutable('+1 hour'));

        $resetUrl = sprintf('%s/reset-password?token=%s', rtrim($this->appUrl, '/'), $token);
        $prenom = trim((string) ($user->getPrenom() ?? ''));
        $greeting = $prenom !== '' ? EmailBrand::escape($prenom) : 'Bonjour';

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '"><strong>' . $greeting . '</strong></p>'
            . '<p style="margin:0 0 12px 0">Vous avez demandé la réinitialisation de votre mot de passe MediSecours+. Cliquez sur le bouton ci-dessous pour en choisir un nouveau.</p>'
            . EmailBrand::ctaButton($resetUrl, 'Choisir un nouveau mot de passe')
            . EmailBrand::rawLinkFallback($resetUrl)
            . '<p style="margin:16px 0 0 0;font-size:13px;color:' . EmailBrand::MUTED . '">Ce lien reste valable 1 heure. Si vous n’êtes pas à l’origine de cette demande, ne cliquez pas sur le lien : votre mot de passe actuel reste inchangé.</p>';

        $html = EmailBrand::layout(
            'Réinitialisez votre mot de passe MediSecours+',
            'Réinitialisez votre mot de passe MediSecours+ (lien valable 1 heure).',
            $body,
            'Vous recevez cet email parce qu’une demande de réinitialisation de mot de passe a été effectuée pour ce compte.',
        );

        $prenomText = $prenom !== '' ? $prenom : 'utilisateur';
        $text = "Bonjour {$prenomText},\n\nVous avez demandé la réinitialisation de votre mot de passe MediSecours+.\nChoisissez un nouveau mot de passe ici (lien valable 1 heure) :\n{$resetUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, votre mot de passe reste inchangé.\n\nMediSecours+ · support@medisecours.batirlepays.com";

        $email = (new Email())
            ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
            ->to((string) $user->getEmail())
            ->subject('Réinitialisez votre mot de passe MediSecours+')
            ->html($html)
            ->text($text);

        try {
            $this->mailer->send($email);
            $this->logger->info('Email de réinitialisation envoyé.', ['email' => $user->getEmail()]);
        } catch (\Throwable $e) {
            $this->logger->error('Échec envoi email de réinitialisation.', [
                'email'   => $user->getEmail(),
                'message' => $e->getMessage(),
            ]);
            throw $e;
        }
    }
}
