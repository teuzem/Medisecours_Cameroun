<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\NewsletterSubscriber;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;

/**
 * Emails de la lettre santé MediSecours (double opt-in).
 *
 * Si le transport mail est indisponible ou simulé (MAIL_ENABLED=0 ou DSN
 * factice), l'appelant bascule l'abonné en `confirmed` immédiatement : le
 * formulaire reste pleinement fonctionnel en environnement sans SMTP,
 * comme pour la vérification d'email à l'inscription.
 */
final class NewsletterEmailService
{
    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        private readonly string $appUrl,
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

    /**
     * Envoie l'email de confirmation (double opt-in) avec lien de désinscription.
     * Ne lève jamais : une indisponibilité du transport est journalisée.
     */
    public function sendConfirmation(NewsletterSubscriber $subscriber, string $confirmToken, string $unsubscribeToken): bool
    {
        $appUrl = rtrim($this->appUrl, '/');
        $confirmUrl = $appUrl . '/newsletter?action=confirm&token=' . rawurlencode($confirmToken);
        $unsubscribeUrl = $appUrl . '/newsletter?action=unsubscribe&token=' . rawurlencode($unsubscribeToken);
        $isEnglish = $subscriber->getLocale() === 'en';

        [$subject, $html, $text] = $isEnglish
            ? $this->buildEnglishConfirmation($confirmUrl, $unsubscribeUrl, $subscriber->getEmail())
            : $this->buildFrenchConfirmation($confirmUrl, $unsubscribeUrl, $subscriber->getEmail());

        $email = (new Email())
            ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
            ->to($subscriber->getEmail())
            ->replyTo($this->senderEmail)
            ->subject($subject)
            ->html($html)
            ->text($text);

        try {
            $this->mailer->send($email);
            $this->logger->info('Email de confirmation newsletter envoyé.', ['email' => $subscriber->getEmail()]);

            return true;
        } catch (\Throwable $e) {
            $this->logger->error('Échec envoi email de confirmation newsletter.', [
                'email' => $subscriber->getEmail(),
                'message' => $e->getMessage(),
            ]);

            return false;
        }
    }

    private function layout(string $preheader, string $body, string $footerNote): string
    {
        $preheaderHtml = htmlspecialchars($preheader, ENT_QUOTES);

        return <<<HTML
        <!DOCTYPE html>
        <html lang="fr">
        <head><meta charset="UTF-8"><title>MediSecours</title></head>
        <body style="margin:0; padding:0; background:#F6F3EC; font-family:Georgia, 'Times New Roman', serif;">
          <span style="display:none; font-size:1px; color:#F6F3EC; line-height:1px; max-height:0; overflow:hidden;">{$preheaderHtml}</span>
          <div style="max-width:560px; margin:0 auto; padding:32px 16px;">
            <div style="background:#1E3A5F; padding:20px 28px;">
              <p style="margin:0; color:#F6F3EC; font-size:20px; letter-spacing:0.02em;">MediSecours</p>
              <p style="margin:4px 0 0 0; color:#9FB3CC; font-size:12px; letter-spacing:0.08em; text-transform:uppercase; font-family:Arial, sans-serif;">La lettre santé du Cameroun</p>
            </div>
            <div style="background:#FFFFFF; border:1px solid #E4E0D5; padding:28px; color:#1E3A5F; font-family:Arial, sans-serif; font-size:15px; line-height:1.65;">
              {$body}
            </div>
            <div style="padding:20px 28px; color:#6B7280; font-size:12px; line-height:1.6; font-family:Arial, sans-serif;">
              <p style="margin:0 0 6px 0;">{$footerNote}</p>
            </div>
          </div>
        </body>
        </html>
        HTML;
    }

    private function buildFrenchConfirmation(string $confirmUrl, string $unsubscribeUrl, string $email): array
    {
        $safeConfirm = htmlspecialchars($confirmUrl, ENT_QUOTES);
        $safeUnsubscribe = htmlspecialchars($unsubscribeUrl, ENT_QUOTES);

        $body = <<<HTML
          <p style="margin:0 0 14px 0;">Bonjour,</p>
          <p style="margin:0 0 14px 0;">Pour finaliser votre inscription à <strong>la lettre santé MediSecours</strong>, confirmez votre adresse email en cliquant sur le bouton ci-dessous.</p>
          <p style="margin:22px 0;"><a href="{$safeConfirm}" style="display:inline-block; background:#10B981; color:#0C1A2C; text-decoration:none; font-weight:bold; padding:14px 26px; font-size:15px;">Confirmer mon inscription</a></p>
          <p style="margin:0 0 6px 0; font-size:13px; color:#526172;">Ce lien est valable 7 jours. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email : aucune inscription ne sera activée.</p>
        HTML;

        $footerHtml = sprintf(
            'Vous recevez cet email parce que l’adresse %s a été renseignée sur le site MediSecours. <a href="%s" style="color:#526172;">Se désinscrire en un clic</a>.',
            htmlspecialchars($email, ENT_QUOTES),
            $safeUnsubscribe
        );

        $html = $this->layout('Confirmez votre inscription à la lettre santé MediSecours', $body, $footerHtml);
        $text = "Confirmez votre inscription à la lettre santé MediSecours :\n{$confirmUrl}\n\nLien valable 7 jours. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.\n\nSe désinscrire : {$unsubscribeUrl}";

        return ['MediSecours - Confirmez votre inscription', $html, $text];
    }

    private function buildEnglishConfirmation(string $confirmUrl, string $unsubscribeUrl, string $email): array
    {
        $safeConfirm = htmlspecialchars($confirmUrl, ENT_QUOTES);
        $safeUnsubscribe = htmlspecialchars($unsubscribeUrl, ENT_QUOTES);

        $body = <<<HTML
          <p style="margin:0 0 14px 0;">Hello,</p>
          <p style="margin:0 0 14px 0;">To finish your subscription to <strong>the MediSecours health letter</strong>, please confirm your email address with the button below.</p>
          <p style="margin:22px 0;"><a href="{$safeConfirm}" style="display:inline-block; background:#10B981; color:#0C1A2C; text-decoration:none; font-weight:bold; padding:14px 26px; font-size:15px;">Confirm my subscription</a></p>
          <p style="margin:0 0 6px 0; font-size:13px; color:#526172;">This link is valid for 7 days. If you did not request this, you can ignore this email: no subscription will be activated.</p>
        HTML;

        $footerHtml = sprintf(
            'You are receiving this email because %s was entered on the MediSecours website. <a href="%s" style="color:#526172;">Unsubscribe in one click</a>.',
            htmlspecialchars($email, ENT_QUOTES),
            $safeUnsubscribe
        );

        $html = $this->layout('Confirm your subscription to the MediSecours health letter', $body, $footerHtml);
        $text = "Confirm your subscription to the MediSecours health letter:\n{$confirmUrl}\n\nLink valid for 7 days. If you did not request this, ignore this email.\n\nUnsubscribe: {$unsubscribeUrl}";

        return ['MediSecours - Confirm your subscription', $html, $text];
    }
}
