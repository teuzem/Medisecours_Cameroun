<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\ContactMessage;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;

/**
 * Notifie l'équipe support quand quelqu'un écrit via le formulaire de contact.
 *
 * L'email part avec reply-to = visiteur, pour répondre directement depuis la
 * boîte support. Ne lève jamais : un transport indisponible ne doit pas faire
 * perdre le message (il reste persisté en base).
 */
final class ContactEmailService
{
    private const MOTIF_LABELS = [
        'general' => 'Demande générale',
        'compte' => 'Compte et accès',
        'donnees' => 'Données personnelles',
        'signalement' => 'Signalement',
        'etablissement' => 'Établissement de santé',
        'presse' => 'Presse et partenariats',
    ];

    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly string $supportEmail,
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

    public function motifLabel(string $motif): string
    {
        return self::MOTIF_LABELS[$motif] ?? self::MOTIF_LABELS['general'];
    }

    public function notifySupport(ContactMessage $message): bool
    {
        if (!$this->isEnabled()) {
            $this->logger->info('Transport mail désactivé : message de contact conservé en base uniquement.', ['id' => $message->getId()]);

            return false;
        }

        $subjectLabel = $message->getSubject() !== '' ? $message->getSubject() : $this->motifLabel($message->getMotif());
        $safeSubject = htmlspecialchars(mb_substr($subjectLabel, 0, 120), ENT_QUOTES);
        $safeName = htmlspecialchars($message->getName(), ENT_QUOTES);
        $safeEmail = htmlspecialchars($message->getEmail(), ENT_QUOTES);
        $safeMessage = nl2br(htmlspecialchars($message->getMessage(), ENT_QUOTES));
        $motifLabel = $this->motifLabel($message->getMotif());

        $html = <<<HTML
        <!DOCTYPE html>
        <html lang="fr">
        <head><meta charset="UTF-8"><title>Message de contact</title></head>
        <body style="margin:0; padding:0; background:#F6F3EC; font-family:Arial, sans-serif;">
          <div style="max-width:560px; margin:0 auto; padding:28px 16px;">
            <div style="background:#1E3A5F; padding:18px 24px;">
              <p style="margin:0; color:#F6F3EC; font-size:18px;">MediSecours - Formulaire de contact</p>
            </div>
            <div style="background:#FFFFFF; border:1px solid #E4E0D5; padding:24px; color:#1E3A5F; font-size:15px; line-height:1.6;">
              <p style="margin:0 0 6px 0;"><strong>Motif :</strong> {$motifLabel}</p>
              <p style="margin:0 0 6px 0;"><strong>De :</strong> {$safeName} ({$safeEmail})</p>
              <p style="margin:0 0 14px 0;"><strong>Objet :</strong> {$safeSubject}</p>
              <div style="border-top:1px solid #E4E0D5; padding-top:14px;">{$safeMessage}</div>
            </div>
          </div>
        </body>
        </html>
        HTML;

        $text = "Motif : {$motifLabel}\nDe : {$message->getName()} ({$message->getEmail()})\nObjet : {$subjectLabel}\n\n{$message->getMessage()}";

        $email = (new Email())
            ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
            ->to($this->supportEmail)
            ->replyTo($message->getEmail())
            ->subject('[Contact] ' . $subjectLabel)
            ->html($html)
            ->text($text);

        try {
            $this->mailer->send($email);
            $this->logger->info('Message de contact notifié au support.', ['id' => $message->getId(), 'motif' => $message->getMotif()]);

            return true;
        } catch (\Throwable $e) {
            $this->logger->error('Échec envoi notification de contact.', ['id' => $message->getId(), 'message' => $e->getMessage()]);

            return false;
        }
    }
}
