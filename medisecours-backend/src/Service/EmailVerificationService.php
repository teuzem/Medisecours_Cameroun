<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;
use App\Service\Mailer\EmailBrand;
use App\Service\Mailer\Greeting;
use App\Service\Mailer\MailEnabled;
use App\Service\Mailer\OfficialSignatureFactory;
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
        private readonly OfficialSignatureFactory $officialSignatures,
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

        $appUrl = rtrim($this->appUrl, '/');
        $verificationUrl = sprintf('%s/verify-email?token=%s', $appUrl, $token);

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Bienvenue sur MediSecours+.') . ' Votre compte a bien été créé, il ne reste qu’à confirmer votre adresse email pour l’activer.</p>'
            . EmailBrand::ctaButton($verificationUrl, 'Activer mon compte')
            . EmailBrand::rawLinkFallback($verificationUrl)
            . '<p style="margin:16px 0 0 0;font-size:13px;color:' . EmailBrand::MUTED . '">Ce lien reste valable ' . EmailBrand::strong('24 heures') . '. Si vous n’êtes pas à l’origine de la création de ce compte, ignorez simplement cet email : aucune activation n’aura lieu.</p>';

        $html = EmailBrand::layout(
            'Activez votre compte MediSecours+',
            'Confirmez votre adresse email pour activer votre compte MediSecours+.',
            $body,
            'Vous recevez cet email parce qu’un compte MediSecours+ a été créé avec cette adresse.',
            $appUrl,
        );

        $prenomText = trim((string) ($user->getPrenom() ?? '')) ?: 'utilisateur';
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

        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Bonne nouvelle :') . ' votre compte médecin ' . EmailBrand::strong('MediSecours+') . ' vient d’être validé par notre équipe.</p>'
            . '<p style="margin:0 0 12px 0">Vous pouvez dès maintenant recevoir des messages de patients, gérer vos consultations et apparaître dans l’annuaire des médecins de la plateforme.</p>'
            . EmailBrand::ctaButton($appUrl . '/medecin', 'Ouvrir mon espace médecin')
            . EmailBrand::callout('Pensez à compléter votre profil public : photo, spécialité, langues parlées et établissement. ' . EmailBrand::strong('Un profil complet inspire confiance') . ' aux patients qui cherchent un médecin.', 'success');

        $html = EmailBrand::layout(
            'Votre compte médecin est validé',
            'Votre compte médecin MediSecours+ est validé. Vous pouvez ouvrir votre espace.',
            $body,
            'Vous recevez cet email parce que votre compte médecin MediSecours+ vient d’être validé.',
            $appUrl,
        );

        $fullName = trim(($user->getPrenom() ?? '') . ' ' . ($user->getNom() ?? ''));
        $fullName = $fullName !== '' ? $fullName : 'Docteur';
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

        $motifHtml = nl2br(EmailBrand::escape($motif));
        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">Après examen de votre dossier, nous ne sommes pas en mesure de ' . EmailBrand::strong('valider votre compte médecin') . ' pour le motif suivant :</p>'
            . EmailBrand::callout($motifHtml, 'warning')
            . '<p style="margin:0 0 12px 0">Si vous pensez qu’il s’agit d’une erreur, ou si vous souhaitez fournir des informations complémentaires, vous pouvez :</p>'
            . '<ul style="margin:0 0 6px 0;padding-left:20px"><li>compléter votre dossier depuis votre profil (diplômes, numéro d’ordre) ;</li><li>ou nous écrire à <a href="mailto:support@medisecours.batirlepays.com" style="color:' . EmailBrand::NAVY . ';font-weight:700">support@medisecours.batirlepays.com</a>.</li></ul>'
            . EmailBrand::ctaButton($appUrl . '/medecin/profil', 'Compléter mon dossier');

        $html = EmailBrand::layout(
            'Votre dossier médecin n’a pas été validé',
            'Votre demande de validation n’a pas été accordée. Voici le motif retenu.',
            $body,
            'Vous recevez cet email parce que votre demande de validation médecin a été examinée par notre équipe.',
            $appUrl,
        );

        $fullName = trim(($user->getPrenom() ?? '') . ' ' . ($user->getNom() ?? ''));
        $fullName = $fullName !== '' ? $fullName : 'Docteur';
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

        $appUrl = rtrim($this->appUrl, '/');
        $resetUrl = sprintf('%s/reset-password?token=%s', $appUrl, $token);

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">Vous avez demandé la ' . EmailBrand::strong('réinitialisation de votre mot de passe') . ' ' . EmailBrand::strong('MediSecours+') . '. Cliquez sur le bouton ci-dessous pour en choisir un nouveau.</p>'
            . EmailBrand::ctaButton($resetUrl, 'Choisir un nouveau mot de passe')
            . EmailBrand::rawLinkFallback($resetUrl)
            . '<p style="margin:16px 0 0 0;font-size:13px;color:' . EmailBrand::MUTED . '">Ce lien reste valable ' . EmailBrand::strong('1 heure') . '. Si vous n’êtes pas à l’origine de cette demande, ne cliquez pas sur le lien : votre mot de passe actuel reste inchangé.</p>';

        $html = EmailBrand::layout(
            'Réinitialisez votre mot de passe MediSecours+',
            'Réinitialisez votre mot de passe MediSecours+ (lien valable 1 heure).',
            $body,
            'Vous recevez cet email parce qu’une demande de réinitialisation de mot de passe a été effectuée pour ce compte.',
            $appUrl,
        );

        $prenomText = trim((string) ($user->getPrenom() ?? '')) ?: 'utilisateur';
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

    // ── Modération et validation des comptes (personnels, affiliations, admins) ──

    /** Le compte du personnel vient d'être validé par un manager. */
    public function sendPersonnelValidatedEmail(User $user, string $centreNom, ?\App\Entity\CentreDeSante $establishment = null, ?User $approver = null, ?string $reference = null): bool
    {
        if (!$this->isEnabled() || !$user->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $officialSignature = $this->officialSignatures->forEstablishment($establishment, $approver, $reference);

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Bonne nouvelle :') . ' votre compte vient d’être validé par ' . EmailBrand::strong(EmailBrand::escape($centreNom)) . '.</p>'
            . '<p style="margin:0 0 12px 0">Vous pouvez dès maintenant accéder à vos outils de travail et prendre votre poste.</p>'
            . EmailBrand::ctaButton($appUrl . '/personnel/tableau-de-bord', 'Ouvrir mon espace');

        $html = EmailBrand::layout(
            'Votre compte est validé',
            'Votre compte personnel MediSecours+ est validé.',
            $body,
            'Vous recevez cet email parce que votre compte personnel vient d’être validé.',
            $appUrl,
            $establishment,
            $officialSignature,
        );

        return $this->sendRaw((string) $user->getEmail(), 'Votre compte est validé', $html,
            'Votre compte personnel MediSecours+ est validé.\nVous pouvez désormais accéder à vos outils : ' . $appUrl . '/personnel/tableau-de-bord\n\nMediSecours+ · support@medisecours.batirlepays.com');
    }

    /** Le compte du personnel vient d'être refusé par un manager (avec motif). */
    public function sendPersonnelRejectedEmail(User $user, string $centreNom, string $motif, ?\App\Entity\CentreDeSante $establishment = null, ?User $approver = null, ?string $reference = null): bool
    {
        if (!$this->isEnabled() || !$user->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $motifHtml = nl2br(EmailBrand::escape($motif));
        $officialSignature = $this->officialSignatures->forEstablishment($establishment, $approver, $reference);

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">Après examen de votre candidature, ' . EmailBrand::strong(EmailBrand::escape($centreNom)) . ' ne peut pas valider votre compte pour le motif suivant :</p>'
            . EmailBrand::callout($motifHtml, 'warning')
            . '<p style="margin:0 0 12px 0">Vous pouvez compléter votre dossier, corriger les pièces manquantes et déposer à nouveau votre demande.</p>'
            . EmailBrand::ctaButton($appUrl . '/personnel', 'Déposer un nouveau dossier');

        $html = EmailBrand::layout(
            'Votre candidature n’a pas été retenue',
            'Votre demande de rattachement n’a pas été retenue. Voici le motif retenu.',
            $body,
            'Vous recevez cet email parce que votre candidature auprès d’un établissement a été examinée.',
            $appUrl,
            $establishment,
            $officialSignature,
        );

        $text = "Bonjour,\n\nAprès examen de votre candidature auprès de {$centreNom}, nous ne pouvons pas valider votre compte.\n\nMotif : {$motif}\n\nVous pouvez redéposer un dossier depuis {$appUrl}/personnel\n\nMediSecours+ · support@medisecours.batirlepays.com";

        return $this->sendRaw((string) $user->getEmail(), 'Votre candidature n’a pas été retenue', $html, $text);
    }

    /** Le compte de l'utilisateur a été banni (admin ou règle automatique). */
    public function sendAccountBannedEmail(User $user, string $motif, bool $automated): bool
    {
        if (!$this->isEnabled() || !$user->getEmail()) {
            return false;
        }

        $intro = $automated
            ? 'Votre compte a été ' . EmailBrand::strong('suspendu automatiquement') . ' suite aux évaluations reçues sur la plateforme.'
            : 'Votre compte a été ' . EmailBrand::strong('suspendu par un administrateur') . ' de la plateforme.';

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">' . $intro . '</p>'
            . EmailBrand::callout('Motif : ' . EmailBrand::escape($motif), 'warning')
            . '<p style="margin:0 0 12px 0">Vos accès sont désactivés et vos sessions fermées. Si vous pensez qu’il s’agit d’une erreur, écrivez à ' . EmailBrand::strong('support@medisecours.batirlepays.com') . '.</p>';

        $html = EmailBrand::layout(
            'Votre compte a été suspendu',
            'Votre compte MediSecours+ a été suspendu.',
            $body,
            'Vous recevez cet email parce que votre compte MediSecours+ a été suspendu.',
            rtrim($this->appUrl, '/'),
        );

        $text = "Bonjour,\n\nVotre compte MediSecours+ a été suspendu.\n\nMotif : {$motif}\n\nSi vous pensez qu'il s'agit d'une erreur, écrivez à support@medisecours.batirlepays.com\n\nMediSecours+ · Cameroun";

        return $this->sendRaw((string) $user->getEmail(), 'Votre compte a été suspendu', $html, $text);
    }

    /** Le compte de l'utilisateur a été réactivé après suspension. */
    public function sendAccountUnbannedEmail(User $user): bool
    {
        if (!$this->isEnabled() || !$user->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">Bonne nouvelle : votre compte a été ' . EmailBrand::strong('réactivé') . '. Vous pouvez à nouveau accéder à la plateforme normalement.</p>'
            . EmailBrand::ctaButton($appUrl, 'Se reconnecter');

        $html = EmailBrand::layout(
            'Votre compte a été réactivé',
            'Votre compte MediSecours+ est de nouveau actif.',
            $body,
            'Vous recevez cet email parce que votre compte MediSecours+ vient d’être réactivé.',
            $appUrl,
        );

        return $this->sendRaw((string) $user->getEmail(), 'Votre compte a été réactivé', $html,
            'Votre compte MediSecours+ est de nouveau actif. Vous pouvez vous reconnecter sur ' . $appUrl . '\n\nMediSecours+ · support@medisecours.batirlepays.com');
    }

    /** Le compte a été désactivé par un administrateur (sans bannissement). */
    public function sendAccountDeactivatedEmail(User $user): bool
    {
        if (!$this->isEnabled() || !$user->getEmail()) {
            return false;
        }

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">Votre compte a été ' . EmailBrand::strong('désactivé par un administrateur') . '. Vos accès sont suspendus et vos sessions fermées.</p>'
            . '<p style="margin:0 0 12px 0">Si vous pensez qu’il s’agit d’une erreur, écrivez à ' . EmailBrand::strong('support@medisecours.batirlepays.com') . '.</p>';

        $html = EmailBrand::layout(
            'Votre compte a été désactivé',
            'Votre compte MediSecours+ a été désactivé par un administrateur.',
            $body,
            'Vous recevez cet email parce que votre compte MediSecours+ a été désactivé.',
            rtrim($this->appUrl, '/'),
        );

        return $this->sendRaw((string) $user->getEmail(), 'Votre compte a été désactivé', $html,
            'Votre compte MediSecours+ a été désactivé par un administrateur.\nPour toute question : support@medisecours.batirlepays.com\n\nMediSecours+ · Cameroun');
    }

    /** Notification aux admins : un compte attend une validation (ou un signalement à modérer). */
    public function notifyAdminsPendingValidationEmail(string $kind, string $fullName, string $email, string $linkPath = '/admin/utilisateurs'): void
    {
        if (!$this->isEnabled()) {
            return;
        }

        $kindLabel = match ($kind) {
            'medecin' => 'médecin',
            'personnel' => 'membre du personnel',
            'signalement' => 'signalement d’un médecin',
            default => 'utilisateur',
        };
        $cta = $kind === 'signalement' ? 'Examiner le signalement' : 'Examiner le compte';
        $appUrl = rtrim($this->appUrl, '/');

        foreach ($this->adminRecipients() as $admin) {
            $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($admin) . '</p>'
                . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Un compte est en attente de validation :') . '</p>'
                . EmailBrand::callout('Type : ' . EmailBrand::escape($kindLabel) . '<br>Nom : ' . EmailBrand::strong(EmailBrand::escape($fullName)) . '<br>Email : ' . EmailBrand::escape($email))
                . EmailBrand::ctaButton($appUrl . $linkPath, $cta);

            $html = EmailBrand::layout(
                'Nouveau compte en attente de validation',
                'Un compte ' . $kindLabel . ' attend une validation sur MediSecours+.',
                $body,
                'Vous recevez cet email parce que vous êtes administrateur de la plateforme MediSecours+.',
                $appUrl,
            );

            $text = "Bonjour,\n\nÉlément en attente de modération :\nType : {$kindLabel}\nNom : {$fullName}\nEmail : {$email}\n\nExaminer : {$appUrl}{$linkPath}\n\nMediSecours+ · Cameroun";

            $this->sendRaw((string) $admin->getEmail(), 'Nouveau compte en attente de validation', $html, $text);
        }
    }

    /** Demande d'affiliation médecin → établissement : le dirigeant est notifié. */
    public function notifyAffiliationRequestEmail(User $manager, string $medecinName, string $specialite, string $centreNom, ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$manager->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($manager) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong(EmailBrand::escape($medecinName)) . ' (' . EmailBrand::escape($specialite) . ') demande à s’affilier à ' . EmailBrand::strong(EmailBrand::escape($centreNom)) . '.</p>'
            . EmailBrand::ctaButton($appUrl . '/espace-etablissement', 'Examiner la demande');

        $html = EmailBrand::layout(
            'Nouvelle demande d’affiliation médecin',
            'Dr ' . $medecinName . ' demande une affiliation à votre établissement.',
            $body,
            'Vous recevez cet email parce que vous gérez un établissement sur MediSecours+.',
            $appUrl,
            $establishment,
        );

        $text = "Bonjour,\n\n{$medecinName} ({$specialite}) demande à s'affilier à {$centreNom}.\n\nExaminer la demande : {$appUrl}/espace-etablissement\n\nMediSecours+ · Cameroun";

        return $this->sendRaw((string) $manager->getEmail(), 'Nouvelle demande d’affiliation médecin', $html, $text);
    }

    /** Décision d'affiliation → le médecin est notifié. */
    public function sendAffiliationDecisionEmail(User $medecin, string $centreNom, string $statut, ?string $motif = null, ?\App\Entity\CentreDeSante $establishment = null, ?User $approver = null, ?string $reference = null): bool
    {
        if (!$this->isEnabled() || !$medecin->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $accepted = strtoupper($statut) === 'ACCEPTEE';
        $officialSignature = $this->officialSignatures->forEstablishment($establishment, $approver, $reference);

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($medecin) . '</p>'
            . '<p style="margin:0 0 12px 0">' . ($accepted
                ? EmailBrand::strong('Bonne nouvelle :') . ' votre affiliation à ' . EmailBrand::strong(EmailBrand::escape($centreNom)) . ' a été acceptée.'
                : 'Votre demande d’affiliation à ' . EmailBrand::strong(EmailBrand::escape($centreNom)) . ' n’a pas été retenue.') . '</p>'
            . ($accepted
                ? EmailBrand::ctaButton($appUrl . '/medecin', 'Ouvrir mon espace')
                : ($motif !== null && trim($motif) !== '' ? EmailBrand::callout('Motif : ' . EmailBrand::escape($motif), 'warning') : ''));

        $html = EmailBrand::layout(
            $accepted ? 'Votre affiliation est acceptée' : 'Votre affiliation n’a pas été retenue',
            $accepted
                ? 'Votre affiliation à ' . $centreNom . ' est acceptée.'
                : 'Votre affiliation à ' . $centreNom . ' n’a pas été retenue.',
            $body,
            'Vous recevez cet email parce que vous avez demandé une affiliation à un établissement.',
            $appUrl,
            $establishment,
            $officialSignature,
        );

        $text = $accepted
            ? "Bonjour,\n\nVotre affiliation à {$centreNom} est acceptée.\nOuvrir votre espace : {$appUrl}/medecin\n\nMediSecours+ · Cameroun"
            : "Bonjour,\n\nVotre demande d'affiliation à {$centreNom} n'a pas été retenue.\nMotif : " . ($motif ?? '') . "\n\nMediSecours+ · Cameroun";

        return $this->sendRaw((string) $medecin->getEmail(),
            $accepted ? 'Votre affiliation est acceptée' : 'Votre affiliation n’a pas été retenue',
            $html,
            $text);
    }

    /** Email libre à un manager : une demande nécessite une décision. */
    public function sendManagerNotificationEmail(User $manager, string $title, string $body, string $linkPath, string $ctaLabel = 'Examiner la demande', ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$manager->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $safeTitle = EmailBrand::strong(EmailBrand::escape($title));
        $safeBody = EmailBrand::escape($body);

        $bodyHtml = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($manager) . '</p>'
            . '<p style="margin:0 0 12px 0">' . $safeTitle . '</p>'
            . '<p style="margin:0 0 12px 0">' . $safeBody . '</p>'
            . EmailBrand::ctaButton($appUrl . $linkPath, $ctaLabel);

        $html = EmailBrand::layout(
            $title,
            $title . ' : une décision est attendue sur votre espace de gestion.',
            $bodyHtml,
            'Vous recevez cet email parce que vous gérez un établissement sur MediSecours+.',
            $appUrl,
            $establishment,
        );

        return $this->sendRaw((string) $manager->getEmail(), $title, $html,
            "Bonjour,\n\n{$title}\n{$body}\n\nExaminer : {$appUrl}{$linkPath}\n\nMediSecours+ · Cameroun");
    }

    /** Notification aux managers : une nouvelle candidature attend une décision. */
    public function notifyManagersPersonnelRequestEmail(User $manager, string $fullName, string $typePersonnel, string $centreNom, ?\App\Entity\CentreDeSante $establishment = null): bool
    {
        if (!$this->isEnabled() || !$manager->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($manager) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Nouvelle candidature') . ' attend une décision pour ' . EmailBrand::strong(EmailBrand::escape($centreNom)) . ' :</p>'
            . EmailBrand::callout('Nom : ' . EmailBrand::strong(EmailBrand::escape($fullName)) . '<br>Poste : ' . EmailBrand::escape($typePersonnel))
            . EmailBrand::ctaButton($appUrl . '/espace-etablissement', 'Examiner le dossier');

        $html = EmailBrand::layout(
            'Nouvelle candidature à examiner',
            'Nouvelle candidature de personnel pour ' . $centreNom . '.',
            $body,
            'Vous recevez cet email parce que vous gérez un établissement sur MediSecours+.',
            $appUrl,
            $establishment,
        );

        $text = "Bonjour,\n\nNouvelle candidature pour {$centreNom} :\nNom : {$fullName}\nPoste : {$typePersonnel}\n\nExaminer : {$appUrl}/espace-etablissement\n\nMediSecours+ · Cameroun";

        return $this->sendRaw((string) $manager->getEmail(), 'Nouvelle candidature à examiner', $html, $text);
    }

    /**
     * Accréditation déposée : accusé de réception au médecin et alerte aux admins.
     *
     * @param list<string> $specialites
     */
    public function sendAccreditationSubmittedEmail(User $medecin, array $specialites): bool
    {
        if (!$this->isEnabled() || !$medecin->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $list = implode(', ', array_map(static fn (string $s): string => EmailBrand::escape($s), $specialites));

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($medecin) . '</p>'
            . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Votre dossier a bien été transmis.') . ' Nos équipes vont examiner les pièces déposées pour ' . EmailBrand::strong($list) . '.</p>'
            . EmailBrand::callout('Aucune spécialité n’est activée avant la décision de validation. Vous serez prévenu à chaque étape.', 'info')
            . EmailBrand::ctaButton($appUrl . '/medecin/verification', 'Suivre mon dossier');

        $html = EmailBrand::layout(
            'Votre dossier d’accréditation est transmis',
            'Votre dossier d’accréditation a été transmis à l’équipe de validation.',
            $body,
            'Vous recevez cet email parce que vous avez déposé un dossier d’accréditation sur MediSecours+.',
            $appUrl,
        );

        return $this->sendRaw((string) $medecin->getEmail(), 'Votre dossier d’accréditation est transmis', $html,
            "Bonjour,\n\nVotre dossier d'accréditation a été transmis pour : {$list}.\n\nSuivi : {$appUrl}/medecin/verification\n\nMediSecours+ · Cameroun");
    }

    /** Alerte aux administrateurs : un dossier d'accréditation attend un examen. */
    public function notifyAdminsAccreditationEmail(string $medecinName, string $specialite): void
    {
        if (!$this->isEnabled()) {
            return;
        }

        $appUrl = rtrim($this->appUrl, '/');
        foreach ($this->adminRecipients() as $admin) {
            $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($admin) . '</p>'
                . '<p style="margin:0 0 12px 0">' . EmailBrand::strong('Un dossier d’accréditation attend un examen :') . '</p>'
                . EmailBrand::callout('Médecin : ' . EmailBrand::strong(EmailBrand::escape($medecinName)) . '<br>Spécialité : ' . EmailBrand::escape($specialite))
                . EmailBrand::ctaButton($appUrl . '/admin/verification', 'Examiner le dossier');

            $html = EmailBrand::layout(
                'Nouvelle accréditation à examiner',
                'Un dossier d’accréditation médicale attend une décision.',
                $body,
                'Vous recevez cet email parce que vous êtes administrateur de la plateforme MediSecours+.',
                $appUrl,
            );

            $this->sendRaw((string) $admin->getEmail(), 'Nouvelle accréditation à examiner', $html,
                "Bonjour,\n\nDossier d'accréditation à examiner : {$medecinName} - {$specialite}.\n\n{$appUrl}/admin/verification\n\nMediSecours+ · Cameroun");
        }
    }

    /**
     * Décision sur une accréditation, notifiée au médecin.
     *
     * @param 'VALIDE'|'REJETE'|'EN_REVUE' $decision
     */
    public function sendAccreditationDecisionEmail(User $medecin, string $specialite, string $decision, ?string $motif): bool
    {
        if (!$this->isEnabled() || !$medecin->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $titles = [
            'VALIDE' => 'Votre accréditation est validée',
            'REJETE' => 'Votre accréditation n’a pas été retenue',
            'EN_REVUE' => 'Votre dossier d’accréditation nécessite un complément',
            'SUSPENDU' => 'Votre accréditation est suspendue',
        ];
        $title = $titles[$decision] ?? 'Décision sur votre accréditation';
        $intro = match ($decision) {
            'VALIDE' => EmailBrand::strong('Bonne nouvelle :') . ' votre accréditation en ' . EmailBrand::strong(EmailBrand::escape($specialite)) . ' a été validée. Cette spécialité est désormais active sur votre profil.',
            'REJETE' => 'Votre accréditation en ' . EmailBrand::strong(EmailBrand::escape($specialite)) . ' n’a pas été retenue.',
            'SUSPENDU' => 'Votre accréditation en ' . EmailBrand::strong(EmailBrand::escape($specialite)) . ' a été suspendue.',
            default => 'Votre dossier d’accréditation en ' . EmailBrand::strong(EmailBrand::escape($specialite)) . ' nécessite un complément d’information avant une décision.',
        };

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($medecin) . '</p>'
            . '<p style="margin:0 0 12px 0">' . $intro . '</p>'
            . ($motif !== null && trim($motif) !== '' ? EmailBrand::callout('Motif : ' . EmailBrand::escape($motif), $decision === 'VALIDE' ? 'success' : 'warning') : '')
            . EmailBrand::ctaButton($appUrl . '/medecin/verification', 'Consulter mon dossier');

        $html = EmailBrand::layout($title, $title, $body,
            'Vous recevez cet email parce qu’une décision a été rendue sur votre dossier d’accréditation.', $appUrl);

        return $this->sendRaw((string) $medecin->getEmail(), $title, $html,
            "Bonjour,\n\n{$title}\nSpécialité : {$specialite}\n" . ($motif !== null && trim($motif) !== '' ? "Motif : {$motif}\n" : '') . "\n{$appUrl}/medecin/verification\n\nMediSecours+ · Cameroun");
    }

    /**
     * Email générique du circuit de vérification, avec la charte de la plateforme.
     * Utilisé par les workflows accréditations médecins et personnels de santé.
     */
    public function sendWorkflowEmail(
        User $user,
        string $subject,
        string $introHtml,
        ?string $callout,
        string $linkPath,
        string $ctaLabel,
        string $plainText,
        string $tone = 'info',
    ): bool {
        if (!$this->isEnabled() || !$user->getEmail()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $link = $appUrl . $linkPath;
        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">' . $introHtml . '</p>'
            . ($callout !== null && trim($callout) !== '' ? EmailBrand::callout($callout, $tone) : '')
            . EmailBrand::ctaButton($link, $ctaLabel)
            . EmailBrand::rawLinkFallback($link);

        $html = EmailBrand::layout(
            $subject,
            $subject,
            $body,
            'Vous recevez cet email parce que vous intervenez dans le circuit de vérification MediSecours+.',
            $appUrl,
        );

        return $this->sendRaw((string) $user->getEmail(), $subject, $html,
            $plainText . "\n\nOuvrir le dossier : {$link}\n\nMediSecours+ · Cameroun");
    }

    /** @return list<User> Administrateurs destinataires des notifications de modération. */
    private function adminRecipients(): array
    {
        try {
            $rows = $this->entityManager->getConnection()->executeQuery(
                'SELECT id, email, prenom, nom FROM "user" WHERE roles::text LIKE :role AND actif = true AND banni = false',
                ['role' => '%ROLE_ADMIN%'],
            )->fetchAllAssociative();
        } catch (\Throwable) {
            return [];
        }

        $admins = [];
        foreach ($rows as $row) {
            $admin = new User();
            $admin->setEmail((string) $row['email']);
            $admin->setPrenom($row['prenom'] !== null ? (string) $row['prenom'] : null);
            $admin->setNom($row['nom'] !== null ? (string) $row['nom'] : null);
            $admins[] = $admin;
        }

        return $admins;
    }

    /** Envoi brut partagé par les emails de modération (jamais bloquant). */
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
                ->text($text);
            $this->mailer->send($email);

            return true;
        } catch (\Throwable $e) {
            $this->logger->warning('Envoi de l’email de modération impossible : ' . $e->getMessage());

            return false;
        }
    }
}
