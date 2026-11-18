<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;
use App\Service\Mailer\EmailBrand;
use App\Service\Mailer\Greeting;
use App\Service\Mailer\MailEnabled;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;

/**
 * Emails transactionnels de rappel santé (CPN, CPON, vaccinations, ordonnances).
 *
 * Chaque rappel envoyé par app:send-rappels joint un fichier .ics afin que
 * la messagerie (Gmail, Apple Mail, Outlook) propose d'ajouter le rendez-vous
 * au calendrier en un clic. Un lien d'ajout à Google Agenda est aussi proposé
 * dans le corps du message.
 *
 * Quand l'envoi est désactivé, le rappel reste journalisé côté notification
 * in-app et push.
 */
class RappelEmailService
{
    private readonly string $appUrl;
    private readonly string $senderEmail;
    private readonly string $senderName;
    private readonly string $mailEnabledFlag;
    private readonly string $brevoApiKey;
    private readonly string $resendApiKey;

    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        string $appUrl = '',
        string $senderEmail = 'support@medisecours.batirlepays.com',
        string $senderName = 'MediSecours+',
        string $mailEnabledFlag = '',
        string $brevoApiKey = '',
        string $resendApiKey = '',
    ) {
        $this->appUrl = trim((string) $appUrl) !== '' ? trim((string) $appUrl) : '';
        $this->senderEmail = trim((string) $senderEmail) !== '' ? trim((string) $senderEmail) : 'support@medisecours.batirlepays.com';
        $this->senderName = trim((string) $senderName) !== '' ? trim((string) $senderName) : 'MediSecours+';
        $this->mailEnabledFlag = (string) $mailEnabledFlag;
        $this->brevoApiKey = (string) $brevoApiKey;
        $this->resendApiKey = (string) $resendApiKey;
    }

    public function isEnabled(): bool
    {
        return MailEnabled::isEnabled($this->mailEnabledFlag, $this->brevoApiKey, $this->resendApiKey);
    }

    /**
     * @param array{type:string, titre:string, detail:string, date:\DateTimeImmutable, linkPath:string, location?:?string, uid:string} $reminder
     */
    public function sendReminder(User $user, array $reminder, ?\App\Entity\CentreDeSante $establishment = null): bool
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
        $prenom = trim((string) ($user->getPrenom() ?? ''));
        $titre = EmailBrand::escape($reminder['titre']);
        $detail = nl2br(EmailBrand::escape($reminder['detail']));
        $dateFr = $reminder['date']->setTimezone(new \DateTimeZone('Africa/Douala'))->format('d/m/Y à H:i');
        $dateHtml = EmailBrand::strong(EmailBrand::escape($dateFr));
        $ctaUrl = $appUrl . $reminder['linkPath'];
        $location = $reminder['location'] ?? null;
        $locationLine = $location
            ? '<p style="margin:6px 0 0 0;font-size:13px;color:' . EmailBrand::MUTED . '">Lieu : ' . EmailBrand::strong(EmailBrand::escape($location)) . '</p>'
            : '';

        $googleCalendarUrl = \App\Service\IcsService::googleCalendarUrl(
            $reminder['titre'],
            $reminder['date'],
            $reminder['date']->modify('+1 hour'),
            $reminder['detail'] . "\n\nMediSecours+",
            $location ?? '',
        );

        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($user) . '</p>'
            . '<p style="margin:0 0 14px 0">Voici un rappel concernant votre suivi ou celui de votre enfant.</p>'
            . '<div style="margin:0 0 16px 0;padding:16px 18px;background:' . EmailBrand::PANEL . ';border:1px solid ' . EmailBrand::PANEL_BORDER . ';border-left:3px solid ' . EmailBrand::EMERALD . ';border-radius:8px">'
            . '<p style="margin:0 0 8px 0;font-size:16px;font-weight:700;color:' . EmailBrand::NAVY . '">' . $titre . '</p>'
            . '<p style="margin:0 0 10px 0;font-size:14px;line-height:1.6;color:' . EmailBrand::TEXT . '">' . $detail . '</p>'
            . '<p style="margin:0;font-size:14px;color:' . EmailBrand::NAVY . '"><strong>Quand :</strong> ' . $dateHtml . '</p>'
            . $locationLine
            . '</div>'
            . EmailBrand::ctaButton($ctaUrl, 'Voir mon suivi sur MediSecours+')
            . '<p style="margin:14px 0 0 0;font-size:13px;text-align:center"><a href="' . EmailBrand::escape($googleCalendarUrl) . '" style="color:' . EmailBrand::NAVY . ';font-weight:700;text-decoration:none">Ajouter le rappel à Google Agenda</a></p>';

        $html = EmailBrand::layout(
            'Rappel de suivi MediSecours+',
            'Rappel : ' . $reminder['titre'] . ', prévu le ' . $dateFr . '.',
            $body,
            'Vous recevez cet email parce que ce rappel concerne votre compte MediSecours+ ou celui de votre enfant.',
            $appUrl,
            $establishment,
        );

        $text = "Bonjour " . ($prenom !== '' ? $prenom : '') . ",\n\n{$reminder['titre']}\n{$reminder['detail']}\nQuand : {$dateFr}\n\nOuvrir mon suivi : {$ctaUrl}\nAjouter au calendrier : le fichier .ics est joint à cet email.\n\nMediSecours+ · support@medisecours.batirlepays.com";

        $ics = \App\Service\IcsService::calendar([[
            'uid' => $reminder['uid'],
            'summary' => $reminder['titre'],
            'description' => $reminder['detail'] . "\n\n" . $appUrl . $reminder['linkPath'],
            'start' => $reminder['date'],
            'end' => $reminder['date']->modify('+1 hour'),
            'location' => $location,
            'url' => $ctaUrl,
        ]], 'MediSecours+ · Rappels santé');

        try {
            $email = (new Email())
                ->from(new Address($this->senderEmail, $this->senderName))
                ->to($emailAddress)
                ->subject('Rappel MediSecours+ : ' . $reminder['titre'])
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
