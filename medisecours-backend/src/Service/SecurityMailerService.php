<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;

/**
 * Alertes et codes liés à la sécurité du compte (connexion, nouvel appareil,
 * changement de mot de passe, double authentification, codes de récupération).
 * Silencieux si le service email est désactivé (MAIL_ENABLED=0 ou DSN factice).
 */
final class SecurityMailerService
{
    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly string $mailEnabledFlag = '',
        private readonly string $mailerDsn = '',
    ) {
    }

    public function isEnabled(): bool
    {
        $flag = strtolower(trim($this->mailEnabledFlag));
        if (in_array($flag, ['1', 'true', 'yes', 'on'], true)) {
            return true;
        }
        if (in_array($flag, ['0', 'false', 'no', 'off'], true)) {
            return false;
        }

        $dsn = trim($this->mailerDsn);
        if ($dsn === '' || str_starts_with(strtolower($dsn), 'null://')) {
            return false;
        }
        $lower = strtolower($dsn);
        foreach (['<', '>', 'example', 'smtp_login', 'url_encoded_smtp_key', 'changeme'] as $needle) {
            if (str_contains($lower, $needle)) {
                return false;
            }
        }

        return true;
    }

    public function sendEmailOtp(User $user, string $code): bool
    {
        $name = trim(($user->getPrenom() ?? '') . ' ' . ($user->getNom() ?? ''));
        $greeting = $name !== '' ? $name : $user->getEmail();

        return $this->send(
            $user->getEmail(),
            'Votre code de vérification MediSecours+',
            $this->layout(
                'Code de vérification',
                sprintf(
                    '<p>Bonjour %s,</p>'
                    . '<p>Voici votre code de vérification MediSecours+. Il expire dans 5 minutes.</p>'
                    . '<p style="margin:24px 0;text-align:center"><span style="display:inline-block;padding:14px 28px;background:#1E3A5F;color:#ffffff;font-size:28px;letter-spacing:8px;font-weight:700;border-radius:6px">%s</span></p>'
                    . '<p>Si vous n\'êtes pas à l\'origine de cette demande, ignorez cet email et vérifiez la sécurité de votre compte.</p>',
                    htmlspecialchars($greeting, ENT_QUOTES, 'UTF-8'),
                    htmlspecialchars($code, ENT_QUOTES, 'UTF-8')
                )
            )
        );
    }

    /** @param array{browser: string, os: string, ip: ?string, at: \DateTimeImmutable} $context */
    public function alertNewDevice(User $user, array $context, bool $onlyNewDevice): bool
    {
        $when = $context['at']->format('d/m/Y à H:i');
        $where = sprintf('%s · %s', $context['browser'], $context['os']);
        $ip = $context['ip'] ? sprintf('<p>Adresse IP : %s</p>', htmlspecialchars($context['ip'], ENT_QUOTES, 'UTF-8')) : '';

        if ($onlyNewDevice) {
            $subject = 'Nouvelle connexion à votre compte MediSecours+';
            $body = sprintf(
                '<p>Bonjour,</p><p>Une connexion à votre compte MediSecours+ a été détectée depuis un appareil que nous ne connaissons pas.</p>'
                . '<p>Appareil : %s<br>Date : %s</p>%s'
                . '<p>Si c\'était bien vous, vous pouvez ignorer cet email. Sinon, changez immédiatement votre mot de passe depuis votre espace Sécurité et fermez les sessions que vous ne reconnaissez pas.</p>',
                htmlspecialchars($where, ENT_QUOTES, 'UTF-8'),
                htmlspecialchars($when, ENT_QUOTES, 'UTF-8'),
                $ip
            );
        } else {
            $subject = 'Connexion à votre compte MediSecours+';
            $body = sprintf(
                '<p>Bonjour,</p><p>Votre compte MediSecours+ vient d\'être utilisé pour une connexion.</p>'
                . '<p>Appareil : %s<br>Date : %s</p>%s'
                . '<p>Si cette connexion ne vient pas de vous, changez votre mot de passe et vérifiez vos sessions actives depuis votre espace Sécurité.</p>',
                htmlspecialchars($where, ENT_QUOTES, 'UTF-8'),
                htmlspecialchars($when, ENT_QUOTES, 'UTF-8'),
                $ip
            );
        }

        return $this->send($user->getEmail(), $subject, $this->layout($subject, $body));
    }

    public function notifyPasswordChanged(User $user): bool
    {
        $body = '<p>Bonjour,</p><p>Le mot de passe de votre compte MediSecours+ vient d\'être modifié.</p>'
            . '<p>Toutes vos sessions ont été fermées par mesure de sécurité. Si vous n\'êtes pas à l\'origine de ce changement, contactez le support immédiatement.</p>';

        return $this->send($user->getEmail(), 'Mot de passe modifié', $this->layout('Mot de passe modifié', $body));
    }

    public function notifyMfaDisabled(User $user): bool
    {
        $body = '<p>Bonjour,</p><p>La double authentification vient d\'être désactivée sur votre compte MediSecours+.</p>'
            . '<p>Votre compte est désormais moins protégé. Si vous n\'êtes pas à l\'origine de ce changement, réactivez la double authentification depuis votre espace Sécurité et changez votre mot de passe.</p>';

        return $this->send($user->getEmail(), 'Double authentification désactivée', $this->layout('Double authentification désactivée', $body));
    }

    public function notifyRecoveryCodesGenerated(User $user): bool
    {
        $body = '<p>Bonjour,</p><p>De nouveaux codes de récupération viennent d\'être générés pour votre compte MediSecours+.</p>'
            . '<p>Les anciens codes ne fonctionnent plus. Si vous n\'êtes pas à l\'origine de cette génération, changez votre mot de passe et vérifiez vos sessions actives.</p>';

        return $this->send($user->getEmail(), 'Nouveaux codes de récupération', $this->layout('Nouveaux codes de récupération', $body));
    }

    public function notifyAccountLocked(User $user, int $lockMinutes): bool
    {
        $body = sprintf(
            '<p>Bonjour,</p><p>Votre compte MediSecours+ a été verrouillé pendant %d minutes après plusieurs échecs de connexion.</p>'
            . '<p>Si vous n\'êtes pas à l\'origine de ces tentatives, changez votre mot de passe dès que le verrouillage expire.</p>',
            $lockMinutes
        );

        return $this->send($user->getEmail(), 'Compte temporairement verrouillé', $this->layout('Compte temporairement verrouillé', $body));
    }

    /** Envoie le code de vérification à l'adresse de récupération choisie. */
    public function sendRecoveryEmailCode(string $address, ?User $user, string $code): bool
    {
        $name = trim((($user?->getPrenom() ?? '') . ' ' . ($user?->getNom() ?? '')));
        $greeting = $name !== '' ? $name : $address;

        return $this->send(
            $address,
            'Vérification de votre email de récupération',
            $this->layout(
                'Email de récupération',
                sprintf(
                    '<p>Bonjour %s,</p>'
                    . '<p>Vous avez enregistré cette adresse comme email de récupération de votre compte MediSecours+. Voici votre code de vérification. Il expire dans 10 minutes.</p>'
                    . '<p style="margin:24px 0;text-align:center"><span style="display:inline-block;padding:14px 28px;background:#1E3A5F;color:#ffffff;font-size:28px;letter-spacing:8px;font-weight:700;border-radius:6px">%s</span></p>'
                    . '<p>Si vous n\'êtes pas à l\'origine de cette demande, ignorez cet email et vérifiez la sécurité de votre compte (changez votre mot de passe et fermez les sessions que vous ne reconnaissez pas).</p>',
                    htmlspecialchars($greeting, ENT_QUOTES, 'UTF-8'),
                    htmlspecialchars($code, ENT_QUOTES, 'UTF-8')
                )
            )
        );
    }

    /** Alerte le titulaire du compte quand son email de récupération change. */
    public function notifyRecoveryEmailChanged(User $user, ?string $recoveryEmail): bool
    {
        $body = $recoveryEmail !== null
            ? sprintf('<p>Bonjour,</p><p>L\'email de récupération du compte MediSecours+ vient d\'être défini sur %s.</p>', htmlspecialchars($recoveryEmail, ENT_QUOTES, 'UTF-8'))
            : '<p>Bonjour,</p><p>L\'email de récupération du compte MediSecours+ vient d\'être retiré.</p>';
        $body .= '<p>Si vous n\'êtes pas à l\'origine de ce changement, changez votre mot de passe immédiatement et contactez le support.</p>';

        return $this->send($user->getEmail(), 'Email de récupération modifié', $this->layout('Email de récupération', $body));
    }

    /** Confirmation au titulaire quand son email de récupération est vérifié. */
    public function notifyRecoveryEmailVerified(User $user): bool
    {
        $body = '<p>Bonjour,</p><p>Votre email de récupération est désormais vérifié. Il sera utilisé pour vous aider à retrouver l\'accès à votre compte si vous perdez l\'accès à vos appareils.</p>'
            . '<p>Si vous n\'êtes pas à l\'origine de cette vérification, changez votre mot de passe immédiatement.</p>';

        return $this->send($user->getEmail(), 'Email de récupération vérifié', $this->layout('Email de récupération vérifié', $body));
    }

    private function layout(string $title, string $body): string
    {
        $brand = htmlspecialchars($this->senderName !== '' ? $this->senderName : 'MediSecours+', ENT_QUOTES, 'UTF-8');

        return '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>' . htmlspecialchars($title, ENT_QUOTES, 'UTF-8') . '</title></head>'
            . '<body style="margin:0;padding:0;background:#F4F2EE;font-family:Segoe UI,Arial,sans-serif;color:#18181b">'
            . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F2EE;padding:32px 16px"><tr><td align="center">'
            . '<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #E4E4E7;border-radius:8px;overflow:hidden">'
            . '<tr><td style="background:#1E3A5F;padding:20px 28px"><span style="color:#ffffff;font-size:18px;font-weight:700;letter-spacing:0.4px">' . $brand . '</span></td></tr>'
            . '<tr><td style="padding:28px;font-size:14px;line-height:1.65">' . $body . '</td></tr>'
            . '<tr><td style="padding:16px 28px;border-top:1px solid #E4E4E7;font-size:12px;color:#71717a">Cet email vous est envoyé automatiquement suite à un événement sur votre compte. Vous pouvez ajuster vos alertes dans votre espace Sécurité.</td></tr>'
            . '</table></td></tr></table></body></html>';
    }

    private function send(?string $to, string $subject, string $html): bool
    {
        if (!$this->isEnabled() || !$to) {
            return false;
        }

        try {
            $email = (new Email())
                ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
                ->to($to)
                ->subject($subject)
                ->html($html);
            $this->mailer->send($email);

            return true;
        } catch (\Throwable $exception) {
            $this->logger->warning('Envoi de l\'email de sécurité impossible : ' . $exception->getMessage());

            return false;
        }
    }
}
