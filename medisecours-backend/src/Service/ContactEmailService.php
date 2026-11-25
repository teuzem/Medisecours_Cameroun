<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\ContactMessage;
use App\Service\Mailer\EmailBrand;
use App\Service\Mailer\MailEnabled;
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
        'medecin' => 'Espace médecin (validation, profil)',
        'personnel' => 'Personnel de santé',
        'etablissement' => 'Établissement de santé',
        'donnees' => 'Données personnelles',
        'signalement' => 'Signalement',
        'partenariat' => 'Partenariat',
        'presse' => 'Presse et médias',
        'tech' => 'Bug ou idée technique',
    ];

    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly string $supportEmail,
        private readonly string $mailEnabledFlag = '',
        private readonly string $brevoApiKey = '',
        private readonly string $resendApiKey = '',
    ) {
    }

    public function isEnabled(): bool
    {
        return MailEnabled::isEnabled($this->mailEnabledFlag, $this->brevoApiKey, $this->resendApiKey);
    }

    public function motifLabel(string $motif): string
    {
        return self::MOTIF_LABELS[$motif] ?? self::MOTIF_LABELS['general'];
    }

    /** @param list<string> $adminEmails */
    public function notifySupport(ContactMessage $message, array $adminEmails = []): bool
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

        $html = EmailBrand::layout(
            'Message reçu via le formulaire de contact',
            'Nouveau message de contact : ' . $subjectLabel,
            '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '"><strong>Nouveau message via le formulaire de contact</strong></p>'
            . EmailBrand::callout('<strong>Motif :</strong> ' . EmailBrand::escape($motifLabel) . '<br><strong>De :</strong> ' . EmailBrand::strong($safeName) . ' (' . EmailBrand::strong($safeEmail) . ')<br><strong>Objet :</strong> ' . EmailBrand::strong($safeSubject))
            . '<div style="margin:0;padding:14px 16px;background:' . EmailBrand::PANEL . ';border:1px solid ' . EmailBrand::PANEL_BORDER . ';border-radius:8px;font-size:14px;line-height:1.65;color:' . EmailBrand::TEXT . '">' . $safeMessage . '</div>',
            'Notification interne : un visiteur a écrit via le formulaire de contact du site MediSecours+.',
        );

        $text = "Motif : {$motifLabel}\nDe : {$message->getName()} ({$message->getEmail()})\nObjet : {$subjectLabel}\n\n{$message->getMessage()}";

        $email = (new Email())
            ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
            ->to($this->supportEmail)
            ->replyTo($message->getEmail())
            ->subject('[Contact] ' . $subjectLabel)
            ->html($html)
            ->text($text);

        $copies = array_values(array_filter(
            $adminEmails,
            static fn (string $address): bool => $address !== '' && $address !== mb_strtolower(trim($this->supportEmail)),
        ));
        if ($copies !== []) {
            $email->bcc(...$copies);
        }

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
