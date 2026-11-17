<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\NewsletterSubscriber;
use App\Service\Mailer\EmailBrand;
use App\Service\Mailer\MailEnabled;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;

/**
 * Emails de la lettre santé MediSecours+ (double opt-in).
 *
 * Quand l'envoi est désactivé, l'abonné est confirmé immédiatement : le
 * formulaire reste fonctionnel en environnement sans SMTP.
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
        private readonly string $brevoApiKey = '',
        private readonly string $resendApiKey = '',
    ) {
    }

    public function isEnabled(): bool
    {
        return MailEnabled::isEnabled($this->mailEnabledFlag, $this->brevoApiKey, $this->resendApiKey);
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

    /** Bienvenue après confirmation de la lettre santé (double opt-in validé). */
    public function sendWelcome(string $email, string $locale = 'fr'): bool
    {
        $isEnglish = $locale === 'en';
        $appUrl = rtrim($this->appUrl, '/');

        $bodyFr = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '"><strong>Bienvenue dans la lettre santé ' . EmailBrand::strong('MediSecours+') . '</strong></p>'
            . '<p style="margin:0 0 12px 0">Votre inscription est confirmée. Vous recevrez désormais nos conseils pratiques sur la santé au quotidien, la prévention et le bon usage des services de santé.</p>'
            . '<p style="margin:0 0 12px 0">À très bientôt dans vos boîtes de réception.</p>';
        $bodyEn = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '"><strong>Welcome to the MediSecours+ health letter</strong></p>'
            . '<p style="margin:0 0 12px 0">Your subscription is confirmed. You will now receive our practical advice on everyday health, prevention and getting the most out of health services.</p>'
            . '<p style="margin:0 0 12px 0">See you soon in your inbox.</p>';

        $html = EmailBrand::layout(
            $isEnglish ? 'Welcome to the MediSecours+ health letter' : 'Bienvenue dans la lettre santé MediSecours+',
            $isEnglish ? 'Your subscription to the MediSecours+ health letter is confirmed.' : 'Votre inscription à la lettre santé MediSecours+ est confirmée.',
            $isEnglish ? $bodyEn : $bodyFr,
            $isEnglish
                ? 'You are receiving this email because you confirmed your subscription to the MediSecours+ health letter.'
                : 'Vous recevez cet email parce que vous avez confirmé votre inscription à la lettre santé MediSecours+.',
            $appUrl,
        );

        $text = $isEnglish
            ? "Welcome to the MediSecours+ health letter.\nYour subscription is confirmed. You will now receive practical advice on everyday health.\n\nhttps://medisecours.batirlepays.com/newsletter\n\nMediSecours+"
            : "Bienvenue dans la lettre santé MediSecours+.\nVotre inscription est confirmée. Vous recevrez nos conseils pratiques sur la santé au quotidien.\n\nhttps://medisecours.batirlepays.com/newsletter\n\nMediSecours+";

        $message = (new Email())
            ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
            ->to($email)
            ->replyTo($this->senderEmail)
            ->subject($isEnglish ? 'Welcome to the MediSecours+ health letter' : 'Bienvenue dans la lettre santé MediSecours+')
            ->html($html)
            ->text($text);

        try {
            $this->mailer->send($message);
            $this->logger->info('Email de bienvenue newsletter envoyé.', ['email' => $email]);

            return true;
        } catch (\Throwable $e) {
            $this->logger->error('Échec envoi email de bienvenue newsletter.', ['email' => $email, 'message' => $e->getMessage()]);

            return false;
        }
    }

    /** @return array{0: string, 1: string, 2: string} */
    private function buildFrenchConfirmation(string $confirmUrl, string $unsubscribeUrl, string $email): array
    {
        $safeEmail = EmailBrand::escape($email);
        $safeUnsubscribe = EmailBrand::escape($unsubscribeUrl);

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '"><strong>Bienvenue sur la lettre santé MediSecours+</strong></p>'
            . '<p style="margin:0 0 12px 0">Pour finaliser votre inscription, confirmez votre adresse email en cliquant sur le bouton ci-dessous.</p>'
            . EmailBrand::ctaButton($confirmUrl, 'Confirmer mon inscription')
            . EmailBrand::rawLinkFallback($confirmUrl)
            . '<p style="margin:16px 0 0 0;font-size:13px;color:' . EmailBrand::MUTED . '">Ce lien reste valable ' . EmailBrand::strong('7 jours') . '. Si vous n’êtes pas à l’origine de cette demande, ignorez cet email : aucune inscription ne sera activée.</p>';

        $footer = 'Vous recevez cet email parce que l’adresse ' . EmailBrand::strong($safeEmail) . ' a été renseignée sur le site ' . EmailBrand::strong('MediSecours+') . '. '
            . '<a href="' . $safeUnsubscribe . '" style="color:' . EmailBrand::MUTED . '">Se désinscrire en un clic</a>.';

        $html = EmailBrand::layout(
            'Confirmez votre inscription à la lettre santé MediSecours+',
            'Confirmez votre inscription à la lettre santé MediSecours+ (lien valable 7 jours).',
            $body,
            $footer,
            rtrim($this->appUrl, '/'),
        );

        $text = "Confirmez votre inscription à la lettre santé MediSecours+ :\n{$confirmUrl}\n\nLien valable 7 jours. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.\n\nSe désinscrire : {$unsubscribeUrl}\n\nMediSecours+ · support@medisecours.batirlepays.com";

        return ['MediSecours+ : confirmez votre inscription', $html, $text];
    }

    /** @return array{0: string, 1: string, 2: string} */
    private function buildEnglishConfirmation(string $confirmUrl, string $unsubscribeUrl, string $email): array
    {
        $safeEmail = EmailBrand::escape($email);
        $safeUnsubscribe = EmailBrand::escape($unsubscribeUrl);

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '"><strong>Welcome to the MediSecours+ health letter</strong></p>'
            . '<p style="margin:0 0 12px 0">To complete your subscription, confirm your email address with the button below.</p>'
            . EmailBrand::ctaButton($confirmUrl, 'Confirm my subscription')
            . EmailBrand::rawLinkFallback($confirmUrl)
            . '<p style="margin:16px 0 0 0;font-size:13px;color:' . EmailBrand::MUTED . '">This link is valid for ' . EmailBrand::strong('7 days') . '. If you did not ask for this, you can ignore this email: no subscription will be activated.</p>';

        $footer = 'You are receiving this email because ' . EmailBrand::strong($safeEmail) . ' was entered on the ' . EmailBrand::strong('MediSecours+') . ' website. '
            . '<a href="' . $safeUnsubscribe . '" style="color:' . EmailBrand::MUTED . '">Unsubscribe in one click</a>.';

        $html = EmailBrand::layout(
            'Confirm your subscription to the MediSecours+ health letter',
            'Confirm your subscription to the MediSecours+ health letter (valid for 7 days).',
            $body,
            $footer,
            rtrim($this->appUrl, '/'),
        );

        $text = "Confirm your subscription to the MediSecours+ health letter:\n{$confirmUrl}\n\nLink valid for 7 days. If you did not request this, ignore this email.\n\nUnsubscribe: {$unsubscribeUrl}\n\nMediSecours+ · support@medisecours.batirlepays.com";

        return ['MediSecours+ : confirm your subscription', $html, $text];
    }
}
