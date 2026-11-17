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
 * Emails de sécurité : codes OTP, alertes de nouvelle connexion ou de
 * nouvel appareil, mot de passe modifié, MFA désactivée, codes de
 * récupération générés, verrouillage de compte.
 *
 * Silencieux si l'envoi est désactivé (MAIL_ENABLED=0), sans jamais
 * bloquer l'action métier : chaque appel est entouré de son propre
 * filet de sécurité chez l'appelant.
 */
final class SecurityMailerService
{
    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly string $mailEnabledFlag = '',
        private readonly string $brevoApiKey = '',
        private readonly string $resendApiKey = '',
        private readonly string $appUrl = '',
    ) {
    }

    public function isEnabled(): bool
    {
        return MailEnabled::isEnabled($this->mailEnabledFlag, $this->brevoApiKey, $this->resendApiKey);
    }

    /** Code de vérification à 6 chiffres (MFA, email de récupération, opérations sensibles). */
    public function sendEmailOtp(User $user, string $code): bool
    {
        return $this->send(
            (string) $user->getEmail(),
            'Votre code de vérification MediSecours+',
            'Votre code de vérification MediSecours+',
            'Code de vérification MediSecours+ (valable 5 minutes).',
            'Vous recevez cet email parce qu’un code vous a été demandé pour votre compte MediSecours+.',
            $this->otpBody($user, $code, '5 minutes', 'MediSecours+ ne vous demandera jamais ce code par téléphone, par SMS ni en retour d’email.'),
        );
    }

    /** Alerte de connexion / nouvel appareil. */
    public function alertNewDevice(User $user, array $context, bool $onlyNewDevice): bool
    {
        $when = $context['at']->format('d/m/Y à H:i');
        $where = sprintf('%s sur %s', $context['browser'], $context['os']);
        $ipPart = $context['ip'] ? ' · adresse IP : ' . EmailBrand::strong(EmailBrand::escape((string) $context['ip'])) : '';
        $whereHtml = EmailBrand::strong(EmailBrand::escape($where));
        $whenHtml = EmailBrand::strong(EmailBrand::escape($when));

        if ($onlyNewDevice) {
            $subject = 'Connexion depuis un nouvel appareil';
            $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
                . '<p style="margin:0 0 12px 0">Une connexion à votre compte a été enregistrée depuis ' . EmailBrand::strong('un appareil que nous ne connaissions pas') . '.</p>'
                . EmailBrand::callout('Appareil : ' . $whereHtml . '<br>Date : ' . $whenHtml . $ipPart, 'warning')
                . '<p style="margin:0">Si c’était bien vous, vous pouvez ignorer ce message. Sinon, ' . EmailBrand::strong('changez votre mot de passe') . ' depuis votre espace Sécurité et fermez les sessions que vous ne reconnaissez pas.</p>';
        } else {
            $subject = 'Connexion à votre compte';
            $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
                . '<p style="margin:0 0 12px 0">Votre compte vient d’être utilisé pour une connexion.</p>'
                . EmailBrand::callout('Appareil : ' . $whereHtml . '<br>Date : ' . $whenHtml . $ipPart)
                . '<p style="margin:0">Si cette connexion ne vient pas de vous, changez votre mot de passe et vérifiez vos sessions actives depuis votre espace Sécurité.</p>';
        }

        return $this->send(
            (string) $user->getEmail(),
            'MediSecours+ : ' . $subject,
            $subject,
            'Une connexion a été détectée sur votre compte MediSecours+ le ' . $when . '.',
            'Vous recevez cet email parce qu’une connexion a été détectée sur votre compte MediSecours+.',
            $body,
        );
    }

    public function notifyPasswordChanged(User $user): bool
    {
        $body = $this->simpleBody($user, [
            'Le mot de passe de votre compte vient d’être ' . EmailBrand::strong('modifié') . '.',
            'Toutes vos sessions ont été fermées par précaution. Si vous n’êtes pas à l’origine de ce changement, contactez le support immédiatement à ' . EmailBrand::strong('support@medisecours.batirlepays.com') . '.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Mot de passe modifié',
            'Mot de passe modifié',
            'Le mot de passe de votre compte MediSecours+ a été modifié.',
            'Vous recevez cet email parce que le mot de passe de votre compte MediSecours+ vient d’être modifié.',
            $body,
        );
    }

    public function notifyMfaDisabled(User $user): bool
    {
        $body = $this->simpleBody($user, [
            'La ' . EmailBrand::strong('double authentification') . ' vient d’être ' . EmailBrand::strong('désactivée') . ' sur votre compte.',
            'Votre compte est moins protégé qu’auparavant. Si vous n’êtes pas à l’origine de ce changement, réactivez la double authentification depuis votre espace Sécurité et changez votre mot de passe.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Double authentification désactivée',
            'Double authentification désactivée',
            'La double authentification de votre compte MediSecours+ a été désactivée.',
            'Vous recevez cet email parce que la double authentification de votre compte a été désactivée.',
            $body,
        );
    }

    public function notifyRecoveryCodesGenerated(User $user): bool
    {
        $body = $this->simpleBody($user, [
            'De ' . EmailBrand::strong('nouveaux codes de récupération') . ' ont été générés pour votre compte.',
            'Les anciens codes ne fonctionnent plus. Conservez ces nouveaux codes dans un endroit sûr. Si vous n’êtes pas à l’origine de cette génération, changez votre mot de passe et vérifiez vos sessions actives.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Nouveaux codes de récupération',
            'Nouveaux codes de récupération',
            'De nouveaux codes de récupération ont été générés pour votre compte MediSecours+.',
            'Vous recevez cet email parce que de nouveaux codes de récupération viennent d’être générés pour votre compte.',
            $body,
        );
    }

    public function notifyAccountLocked(User $user, int $lockMinutes): bool
    {
        $body = $this->simpleBody($user, [
            'Votre compte a été ' . EmailBrand::strong('verrouillé') . ' pendant ' . EmailBrand::strong($lockMinutes . ' minutes') . ' après plusieurs échecs de connexion.',
            'Si vous n’êtes pas à l’origine de ces tentatives, changez votre mot de passe dès la levée du verrouillage.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Compte temporairement verrouillé',
            'Compte temporairement verrouillé',
            'Votre compte MediSecours+ est temporairement verrouillé après plusieurs échecs de connexion.',
            'Vous recevez cet email parce que votre compte a été verrouillé après plusieurs échecs de connexion.',
            $body,
        );
    }

    /** Code de vérification pour l'email de récupération. */
    public function sendRecoveryEmailCode(string $address, ?User $user, string $code): bool
    {
        return $this->send(
            $address,
            'Vérifiez votre email de récupération',
            'Email de récupération',
            'Code de vérification de votre email de récupération MediSecours+.',
            'Vous recevez cet email parce que cette adresse a été enregistrée comme email de récupération d’un compte MediSecours+.',
            $this->otpBody(
                $user,
                $code,
                '10 minutes',
                'Si vous n’êtes pas à l’origine de cette demande, ignorez cet email : l’adresse ne sera pas prise en compte.',
                'Vous avez enregistré cette adresse comme email de récupération. Pour confirmer qu’elle vous appartient, saisissez le code ci-dessous dans votre espace Sécurité :',
            ),
        );
    }

    /** Alerte quand l'email de récupération du compte change. */
    public function notifyRecoveryEmailChanged(User $user, ?string $recoveryEmail): bool
    {
        $detail = $recoveryEmail !== null
            ? 'L’email de récupération de votre compte vient d’être défini sur ' . EmailBrand::strong(EmailBrand::escape($recoveryEmail)) . '.'
            : 'L’email de récupération de votre compte vient d’être ' . EmailBrand::strong('retiré') . '.';
        $body = $this->simpleBody($user, [
            $detail,
            'Si vous n’êtes pas à l’origine de ce changement, changez votre mot de passe immédiatement et contactez le support.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Email de récupération modifié',
            'Email de récupération modifié',
            'L’email de récupération de votre compte MediSecours+ vient d’être modifié.',
            'Vous recevez cet email parce que l’email de récupération de votre compte MediSecours+ vient d’être modifié.',
            $body,
        );
    }

    /** Confirmation quand l'email de récupération est vérifié. */
    public function notifyRecoveryEmailVerified(User $user): bool
    {
        $body = $this->simpleBody($user, [
            'Votre email de récupération est désormais ' . EmailBrand::strong('vérifié') . '.',
            'Il pourra servir à restaurer l’accès à votre compte si vous perdez l’accès à vos appareils habituels.',
            'Si vous n’êtes pas à l’origine de cette vérification, changez votre mot de passe immédiatement.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Email de récupération vérifié',
            'Email de récupération vérifié',
            'Votre email de récupération MediSecours+ est vérifié.',
            'Vous recevez cet email parce que votre email de récupération MediSecours+ vient d’être vérifié.',
            $body,
        );
    }

    /** @param list<string> $paragraphs */
    private function simpleBody(?User $user, array $paragraphs): string
    {
        $html = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>';
        foreach ($paragraphs as $paragraph) {
            $html .= '<p style="margin:0 0 10px 0">' . $paragraph . '</p>';
        }

        return $html;
    }

    private function otpBody(?User $user, string $code, string $ttl, string $never, ?string $intro = null): string
    {
        $introLine = $intro !== null
            ? '<p style="margin:0 0 12px 0">' . EmailBrand::escape($intro) . '</p>'
            : '<p style="margin:0 0 12px 0">Voici votre code de vérification. Il reste valable ' . EmailBrand::strong(EmailBrand::escape($ttl)) . '.</p>';

        return '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . $introLine
            . EmailBrand::codePanel($code)
            . EmailBrand::callout(EmailBrand::escape($never) . '<br>Si vous n’êtes pas à l’origine de cette demande, ignorez cet email.', 'warning');
    }

    private function send(string $to, string $subjectLine, string $title, string $preheader, string $footerReason, string $body): bool
    {
        if ($to === '' || !$this->isEnabled()) {
            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $html = EmailBrand::layout($title, $preheader, $body, $footerReason, $appUrl !== '' ? $appUrl : '');
        $text = $this->toPlainText($body, $preheader);

        try {
            $email = (new Email())
                ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
                ->to($to)
                ->subject($subjectLine)
                ->html($html)
                ->text($text);
            $this->mailer->send($email);

            return true;
        } catch (\Throwable $exception) {
            // L'appelant journalise déjà le contexte ; on absorbe ici.
            $this->logger->warning('Envoi de l’email de sécurité impossible : ' . $exception->getMessage());

            return false;
        }
    }

    /** Version texte du message HTML, grossière mais lisible. */
    private function toPlainText(string $body, string $preheader): string
    {
        $withBreaks = preg_replace(['/<br\s*\/?>/i', '/<\/(p|div|li|tr|td)>/i'], "\n", $body) ?? $body;
        $flat = trim((string) preg_replace('/[ \t]+/', ' ', strip_tags($withBreaks)));
        $flat = trim((string) preg_replace('/\n{3,}/', "\n\n", $flat));

        return trim($preheader . "\n\n" . $flat) . "\n\nMediSecours+ · support@medisecours.batirlepays.com";
    }
}
