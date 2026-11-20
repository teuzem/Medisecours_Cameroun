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

    /**
     * Alerte de connexion / nouvel appareil.
     *
     * Le message décrit l'appareil réel (navigateur et version, système et
     * version, modèle, type, localisation approximative et adresse IP) au lieu
     * d'un générique « appareil inconnu » : l'utilisateur peut ainsi
     * immédiatement reconnaître la session, ou la fermer depuis son espace.
     */
    public function alertNewDevice(User $user, array $context, bool $onlyNewDevice): bool
    {
        $when = $context['at'] instanceof \DateTimeImmutable ? $context['at'] : new \DateTimeImmutable();
        $dateLabel = $when->format('d/m/Y à H:i');
        $deviceLabel = $this->deviceLabel($context);
        $typeLabel = $this->deviceTypeLabel($context['deviceType'] ?? null);
        $location = array_filter([
            is_string($context['city'] ?? null) ? $context['city'] : null,
            is_string($context['country'] ?? null) ? $context['country'] : null,
        ]);

        $details = [
            'Appareil' => EmailBrand::strong(EmailBrand::escape($deviceLabel)),
            'Date' => EmailBrand::strong(EmailBrand::escape($dateLabel)),
        ];
        if ($typeLabel !== null) {
            $details['Type'] = EmailBrand::strong(EmailBrand::escape($typeLabel));
        }
        if ($location !== []) {
            $details['Lieu approximatif'] = EmailBrand::strong(EmailBrand::escape(implode(', ', $location)));
        }
        if ($context['ip'] ?? null) {
            $details['Adresse IP'] = EmailBrand::strong(EmailBrand::escape((string) $context['ip']));
        }
        if (is_string($context['deviceFingerprint'] ?? null) && $context['deviceFingerprint'] !== '') {
            $details['Empreinte'] = EmailBrand::strong(EmailBrand::escape(mb_substr($context['deviceFingerprint'], 0, 12)));
        }
        $callout = implode('<br>', array_map(
            static fn (string $key, string $value): string => $key . ' : ' . $value,
            array_keys($details),
            array_values($details),
        ));

        $securityUrl = EmailBrand::SITE_URL . SecurityUrl::for($user);
        if ($onlyNewDevice) {
            $subject = 'Connexion depuis un nouvel appareil : ' . $deviceLabel;
            $intro = 'Une connexion à votre compte a été enregistrée depuis ' . EmailBrand::strong('un appareil que vous n’avez pas encore utilisé') . '.';
        } else {
            $subject = 'Connexion à votre compte : ' . $deviceLabel;
            $intro = 'Votre compte vient d’être utilisé pour une connexion depuis cet appareil.';
        }
        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 12px 0">' . $intro . '</p>'
            . EmailBrand::callout($callout, $onlyNewDevice ? 'warning' : 'info')
            . '<p style="margin:0">Si c’était bien vous, vous pouvez ignorer ce message. Sinon, '
            . EmailBrand::strong('changez votre mot de passe') . ' et fermez cette session depuis votre espace Sécurité.</p>'
            . EmailBrand::ctaButton($securityUrl, 'Voir mes appareils connectés')
            . EmailBrand::rawLinkFallback($securityUrl);

        return $this->send(
            (string) $user->getEmail(),
            'MediSecours+ : ' . $subject,
            $subject,
            'Connexion enregistrée depuis ' . $deviceLabel . ' le ' . $dateLabel . '.',
            'Vous recevez cet email parce qu’une connexion a été détectée sur votre compte MediSecours+.',
            $body,
        );
    }

    /** Libellé lisible et précis de l'appareil à partir des métadonnées réelles. */
    private function deviceLabel(array $context): string
    {
        if (is_string($context['deviceLabel'] ?? null) && trim($context['deviceLabel']) !== '') {
            return mb_substr(trim($context['deviceLabel']), 0, 140);
        }
        $browser = is_string($context['browser'] ?? null) && $context['browser'] !== '' ? $context['browser'] : 'Navigateur inconnu';
        $browserVersion = is_string($context['browserVersion'] ?? null) && $context['browserVersion'] !== '' ? ' ' . $context['browserVersion'] : '';
        $os = is_string($context['os'] ?? null) && $context['os'] !== '' ? $context['os'] : 'système inconnu';
        $osVersion = is_string($context['osVersion'] ?? null) && $context['osVersion'] !== '' ? ' ' . $context['osVersion'] : '';
        $model = is_string($context['deviceModel'] ?? null) && $context['deviceModel'] !== '' ? ' · ' . $context['deviceModel'] : '';

        return mb_substr($browser . $browserVersion . ' sur ' . $os . $osVersion . $model, 0, 140);
    }

    private function deviceTypeLabel(mixed $type): ?string
    {
        return match ($type) {
            'mobile' => 'Téléphone',
            'tablet' => 'Tablette',
            'desktop' => 'Ordinateur',
            default => null,
        };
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

    /** La double authentification vient d'être ACTIVÉE sur le compte. */
    public function notifyMfaEnabled(User $user): bool
    {
        $body = $this->simpleBody($user, [
            'La ' . EmailBrand::strong('double authentification') . ' vient d’être ' . EmailBrand::strong('activée') . ' sur votre compte.',
            'Chaque connexion demandera désormais un second facteur. Conservez vos codes de récupération dans un endroit sûr.',
            'Si vous n’êtes pas à l’origine de ce changement, contactez le support immédiatement à ' . EmailBrand::strong('support@medisecours.batirlepays.com') . '.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Double authentification activée',
            'Double authentification activée',
            'La double authentification de votre compte MediSecours+ est activée.',
            'Vous recevez cet email parce que la double authentification de votre compte MediSecours+ vient d’être activée.',
            $body,
        );
    }

    /** Une clé d'accès vient d'être ajoutée au compte. */
    public function notifyPasskeyRegistered(User $user, string $keyName): bool
    {
        $body = $this->simpleBody($user, [
            'Une nouvelle ' . EmailBrand::strong('clé d’accès') . ' vient d’être ajoutée à votre compte : ' . EmailBrand::strong(EmailBrand::escape($keyName)) . '.',
            'Si vous reconnaissez cet appareil, tout va bien. Sinon, retirez cette clé depuis votre espace Sécurité et changez votre mot de passe.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Nouvelle clé d’accès',
            'Nouvelle clé d’accès',
            'Une clé d’accès a été ajoutée à votre compte MediSecours+.',
            'Vous recevez cet email parce qu’une clé d’accès vient d’être ajoutée à votre compte MediSecours+.',
            $body,
        );
    }

    /** Une clé d'accès vient d'être retirée du compte. */
    public function notifyPasskeyRemoved(User $user, string $keyName): bool
    {
        $body = $this->simpleBody($user, [
            'La ' . EmailBrand::strong('clé d’accès') . ' « ' . EmailBrand::escape($keyName) . ' » a été retirée de votre compte.',
            'Si vous n’êtes pas à l’origine de ce changement, ajoutez une nouvelle clé depuis votre espace Sécurité et changez votre mot de passe.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Clé d’accès retirée',
            'Clé d’accès retirée',
            'Une clé d’accès a été retirée de votre compte MediSecours+.',
            'Vous recevez cet email parce qu’une clé d’accès a été retirée de votre compte MediSecours+.',
            $body,
        );
    }

    /** Protection avancée activée ou désactivée. */
    public function notifyAdvancedProtectionChanged(User $user, bool $enabled): bool
    {
        $detail = $enabled
            ? 'La ' . EmailBrand::strong('protection avancée') . ' vient d’être ' . EmailBrand::strong('activée') . ' sur votre compte.'
            : 'La ' . EmailBrand::strong('protection avancée') . ' vient d’être ' . EmailBrand::strong('désactivée') . ' sur votre compte.';
        $body = $this->simpleBody($user, [
            $detail,
            $enabled
                ? 'Les actions sensibles exigeront désormais un second facteur, et vous serez alerté à chaque nouvelle connexion.'
                : 'Les exigences renforcées ont été levées. Vous pouvez les réactiver à tout moment depuis votre espace Sécurité.',
            'Si vous n’êtes pas à l’origine de ce changement, contactez le support immédiatement à ' . EmailBrand::strong('support@medisecours.batirlepays.com') . '.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            $enabled ? 'Protection avancée activée' : 'Protection avancée désactivée',
            $enabled ? 'Protection avancée activée' : 'Protection avancée désactivée',
            $enabled
                ? 'La protection avancée de votre compte MediSecours+ est activée.'
                : 'La protection avancée de votre compte MediSecours+ a été désactivée.',
            'Vous recevez cet email parce que la protection avancée de votre compte MediSecours+ vient d’être ' . ($enabled ? 'activée' : 'désactivée') . '.',
            $body,
        );
    }

    /** Les autres sessions de l'utilisateur ont été fermées à sa demande. */
    public function notifySessionsRevokedOthers(User $user, int $count): bool
    {
        $body = $this->simpleBody($user, [
            $count > 0
                ? EmailBrand::strong('Toutes vos autres sessions') . ' viennent d’être fermées (' . EmailBrand::strong((string) $count) . ' appareil' . ($count > 1 ? 's' : '') . ' concerné' . ($count > 1 ? 's' : '') . ').'
                : 'Vos autres sessions ont été demandées, aucune autre session active n’a été trouvée.',
            'Seul cet appareil restera connecté. Si vous ne reconnaissez pas cette opération, changez votre mot de passe dès maintenant.',
        ]);

        return $this->send(
            (string) $user->getEmail(),
            'Vos autres sessions ont été fermées',
            'Sessions fermées',
            'Toutes vos autres sessions MediSecours+ viennent d’être fermées.',
            'Vous recevez cet email parce que vous avez demandé la fermeture de vos autres sessions MediSecours+.',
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
