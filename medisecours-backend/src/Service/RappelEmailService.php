<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;

/**
 * Emails transactionnels de rappel santé (CPN, CPON, vaccinations).
 *
 * Chaque rappel envoyé par app:send-rappels joint un fichier .ics afin que
 * la messagerie (Gmail, Apple Mail, Outlook) propose « Ajouter au
 * calendrier » en un clic. Un lien « Ajouter à Google Agenda » est aussi
 * intégré dans le corps du message pour les consultations assistées.
 *
 * Sans transport SMTP (MAIL_ENABLED=0 ou DSN factice), l'envoi est ignoré
 * proprement : le rappel reste journalisé côté notification in-app et push.
 */
class RappelEmailService
{
    private readonly string $appUrl;
    private readonly string $senderEmail;
    private readonly string $senderName;
    private readonly string $mailEnabledFlag;
    private readonly string $mailerDsn;

    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        string $appUrl = '',
        string $senderEmail = 'no-reply@medisecours.batirlepays.com',
        string $senderName = 'MediSecours+',
        string $mailEnabledFlag = '',
        string $mailerDsn = '',
    ) {
        $this->appUrl = trim((string) $appUrl) !== '' ? trim((string) $appUrl) : '';
        $this->senderEmail = trim((string) $senderEmail) !== '' ? trim((string) $senderEmail) : 'no-reply@medisecours.batirlepays.com';
        $this->senderName = trim((string) $senderName) !== '' ? trim((string) $senderName) : 'MediSecours+';
        $this->mailEnabledFlag = (string) $mailEnabledFlag;
        $this->mailerDsn = (string) $mailerDsn;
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
     * @param array{type:string, titre:string, detail:string, date:\DateTimeImmutable, linkPath:string, location?:?string, uid:string} $reminder
     */
    public function sendReminder(User $user, array $reminder): bool
    {
        $emailAddress = $user->getEmail();
        if (!$emailAddress) {
            return false;
        }
        if (!$this->isEnabled()) {
            $this->logger->info('Service email désactivé : rappel non envoyé par email', ['type' => $reminder['type'], 'user' => $user->getId()]);

            return false;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $prenom = htmlspecialchars((string) ($user->getPrenom() ?? ''), ENT_QUOTES);
        $nom = htmlspecialchars((string) ($user->getNom() ?? ''), ENT_QUOTES);
        $titre = htmlspecialchars($reminder['titre'], ENT_QUOTES);
        $detail = nl2br(htmlspecialchars($reminder['detail'], ENT_QUOTES));
        $dateFr = $reminder['date']->setTimezone(new \DateTimeZone('Africa/Douala'))->format('d/m/Y à H:i');
        $ctaUrl = $appUrl . $reminder['linkPath'];
        $location = $reminder['location'] ?? null;
        $locationLine = $location
            ? '<p style="color: #14532D; font-size: 13px; margin: 6px 0 0 0;">Lieu : ' . htmlspecialchars($location, ENT_QUOTES) . '</p>'
            : '';

        $ics = IcsService::calendar([[
            'uid' => $reminder['uid'],
            'summary' => $reminder['titre'],
            'description' => $reminder['detail'] . "\n\nMediSecours+ - " . $appUrl . $reminder['linkPath'],
            'start' => $reminder['date'],
            'end' => $reminder['date']->modify('+1 hour'),
            'location' => $location,
            'url' => $appUrl . $reminder['linkPath'],
        ]], 'MediSecours - Rappels santé');

        $html = <<<HTML
<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><title>Rappel MediSecours+</title></head>
<body style="font-family: Arial, Helvetica, sans-serif; background: #F4F1EA; padding: 24px 12px; margin: 0;">
  <div style="max-width: 600px; margin: auto; background: #FFFFFF; border-radius: 16px; overflow: hidden; border: 1px solid #E5E0D5;">
    <div style="background: #0B1A33; padding: 20px 28px;">
      <p style="color: #7DE0C3; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; margin: 0;">MediSecours+</p>
      <p style="color: #FFFFFF; font-size: 17px; font-weight: bold; margin: 6px 0 0 0;">Rappel santé</p>
    </div>
    <div style="padding: 28px;">
      <p style="color: #132B45; font-size: 15px; margin: 0 0 4px 0;">Bonjour {$prenom} {$nom},</p>
      <p style="color: #4A5568; font-size: 14px; margin: 0 0 18px 0;">Voici un rappel important concernant votre suivi ou celui de votre enfant.</p>
      <div style="background: #F0F7F4; border-left: 4px solid #0E7A5F; border-radius: 10px; padding: 16px 18px; margin-bottom: 18px;">
        <p style="color: #0B3B2E; font-size: 16px; font-weight: bold; margin: 0 0 6px 0;">{$titre}</p>
        <p style="color: #14532D; font-size: 13px; margin: 0 0 6px 0;">{$detail}</p>
        <p style="color: #0B3B2E; font-size: 13px; font-weight: bold; margin: 0;">Date prévue : {$dateFr}</p>
        {$locationLine}
      </div>
      <a href="{$ctaUrl}" style="display: inline-block; padding: 13px 26px; background: #0B1A33; color: #FFFFFF; text-decoration: none; border-radius: 10px; font-weight: bold; font-size: 14px;">Ouvrir mon espace</a>
      <p style="color: #6B7280; font-size: 12px; margin: 18px 0 0 0;">Un fichier calendrier (.ics) est joint à cet email pour l'ajouter en un clic à Google Agenda, Apple Calendar ou Outlook. Vous pouvez aussi vous abonner au flux MediSecours depuis votre application de calendrier : chaque nouveau rappel y apparaîtra automatiquement.</p>
    </div>
    <div style="background: #FAFAF7; border-top: 1px solid #EDE9DF; padding: 16px 28px;">
      <p style="color: #9CA3AF; font-size: 11px; margin: 0;">Cet email vous est envoyé parce que votre compte MediSecours est associé à ce rappel. MediSecours+, plateforme médicale d'urgence, Cameroun.</p>
    </div>
  </div>
</body>
</html>
HTML;

        $text = "Bonjour {$prenom} {$nom},\n\n{$reminder['titre']}\n{$reminder['detail']}\nDate prévue : {$dateFr}\nEspace : {$ctaUrl}\n\nMediSecours+ - Cameroun";

        try {
            $email = (new Email())
                ->from(new Address($this->senderEmail, $this->senderName))
                ->to($emailAddress)
                ->subject('MediSecours+ : ' . $reminder['titre'])
                ->html($html)
                ->text($text)
                ->attach($ics, 'medisecours-rappel.ics', 'text/calendar; charset=utf-8; method=PUBLISH');

            $this->mailer->send($email);

            return true;
        } catch (\Throwable $e) {
            $this->logger->error('Échec envoi email de rappel', ['type' => $reminder['type'], 'user' => $user->getId(), 'error' => $e->getMessage()]);

            return false;
        }
    }
}
