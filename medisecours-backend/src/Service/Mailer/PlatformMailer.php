<?php

declare(strict_types=1);

namespace App\Service\Mailer;

use Composer\CaBundle\CaBundle;
use Psr\Cache\CacheItemPoolInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\MailerInterface;
use App\Entity\Notification;
use App\Entity\PushSubscription;
use App\Entity\User;
use App\Service\WebPushService;
use App\Service\WebSocketNotifier;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\RawMessage;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Transporteur email de production MediSecours+.
 *
 * Ordre de tentative, par message :
 *   1. Brevo (API HTTP v3, 300 emails/jour sur le plan gratuit)
 *   2. Resend (API HTTP, relais automatique)
 *
 * Si Brevo répond avec un quota épuisé (HTTP 402, 429 ou message explicite),
 * un coupe-circuit mémorise l'indisponibilité jusqu'à minuit UTC : les
 * envois suivants partent directement par Resend, sans délai ni erreur
 * visible pour l'utilisateur. Toute autre erreur Brevo (réseau, 5xx, 4xx)
 * bascule également sur Resend pour ce message précis.
 *
 * L'expéditeur est toujours forcé à celui configuré en variable
 * d'environnement (support@medisecours.batirlepays.com par défaut),
 * Brevo et Resend n'acceptant que des expéditeurs validés côté compte.
 *
 * Implémente Symfony\Component\Mailer\MailerInterface : tous les services
 * de la plateforme utilisent MailerInterface sans changement.
 */
final class PlatformMailer implements MailerInterface
{
    private const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
    private const RESEND_ENDPOINT = 'https://api.resend.com/emails';
    private const QUOTA_CACHE_KEY = 'medisecours.mailer.brevo.quota_blocked_until';
    private const AUTH_CACHE_KEY = 'medisecours.mailer.brevo.auth_blocked_until';
    private const LAST_ERROR_KEY = 'medisecours.mailer.last_error';
    private const AUTH_BLOCK_MINUTES = 30;
    private const MAX_SUBJECT_LENGTH = 180;
    private const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024; // 4 Mo, pièces jointes incluses

    /** @var array{senderName: string, senderEmail: string, brevoBlockedUntil: int|null} */
    private array $runtime = ['senderName' => '', 'senderEmail' => '', 'brevoBlockedUntil' => null];

    public function __construct(
        private readonly HttpClientInterface $httpClient,
        private readonly LoggerInterface $logger,
        private readonly CacheItemPoolInterface $cache,
        private readonly EntityManagerInterface $entityManager,
        private readonly WebSocketNotifier $wsNotifier,
        private readonly WebPushService $webPush,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly string $brevoApiKey = '',
        private readonly string $resendApiKey = '',
        private readonly string $appSecret = '',
    ) {
        $this->runtime['senderEmail'] = trim($senderEmail) !== '' ? trim($senderEmail) : 'support@medisecours.batirlepays.com';
        $this->runtime['senderName'] = trim($senderName) !== '' ? trim($senderName) : 'MediSecours+';
    }

    /**
     * État réel du transport : utile pour comprendre pourquoi aucun email ne
     * part (clé absente, coupe-circuit, dernière erreur Brevo/Resend...).
     *
     * @return array<string, mixed>
     */
    public function diagnostics(): array
    {
        $lastError = null;
        try {
            $item = $this->cache->getItem(self::LAST_ERROR_KEY);
            if ($item->isHit() && is_array($item->get())) {
                $lastError = $item->get();
            }
        } catch (\Throwable) {
        }

        return [
            'enabled' => $this->isEnabled(),
            'brevoConfigured' => $this->usable($this->brevoApiKey),
            'resendConfigured' => $this->usable($this->resendApiKey),
            'brevoQuotaBlockedUntil' => $this->brevoBlockedUntil()?->format(\DateTimeInterface::ATOM),
            'brevoAuthBlockedUntil' => $this->blockedUntilTimestamp(self::AUTH_CACHE_KEY) > time()
                ? (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->setTimestamp($this->blockedUntilTimestamp(self::AUTH_CACHE_KEY))->format(\DateTimeInterface::ATOM)
                : null,
            'lastError' => $lastError,
        ];
    }

    private function recordError(string $provider, string $message, int $status): void
    {
        try {
            $item = $this->cache->getItem(self::LAST_ERROR_KEY);
            $item->set([
                'provider' => $provider,
                'message' => mb_substr($message, 0, 300),
                'status' => $status,
                'at' => (new \DateTimeImmutable())->format(\DateTimeInterface::ATOM),
            ])->expiresAfter(24 * 3600);
            $this->cache->save($item);
        } catch (\Throwable) {
        }
    }

    public function isEnabled(): bool
    {
        return $this->usable($this->brevoApiKey) || $this->usable($this->resendApiKey);
    }

    /** Le quota quotidien Brevo est-il épuisé jusqu'à minuit UTC ? */
    public function isBrevoQuotaBlocked(): bool
    {
        return $this->blockedUntilTimestamp(self::QUOTA_CACHE_KEY) > time();
    }

    public function isBrevoAuthBlocked(): bool
    {
        return $this->blockedUntilTimestamp(self::AUTH_CACHE_KEY) > time();
    }

    /** Horodatage (UTC) de la levée du blocage quota Brevo, ou null. */
    public function brevoBlockedUntil(): ?\DateTimeImmutable
    {
        $ts = $this->blockedUntilTimestamp();
        if ($ts <= time()) {
            return null;
        }

        return (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->setTimestamp($ts);
    }

    public function send(RawMessage $message, ?Envelope $envelope = null): void
    {
        if (!$message instanceof Email) {
            throw new TransportException('PlatformMailer n’accepte que les instances Mime\\Email.');
        }

        $subject = trim((string) $message->getSubject());
        // addIdHeader() ajoute lui-même les chevrons : on lui passe l'ID brut,
        // sinon Symfony Mime lève une RfcComplianceException et AUCUN email
        // ne part (c'était la cause du blocage de tous les envois).
        $messageIdRaw = bin2hex(random_bytes(16)) . '@medisecours.cm';
        $message->getHeaders()->addIdHeader('Message-ID', $messageIdRaw);
        $this->appendOpenReceipt($message, $messageIdRaw);
        [$brevoPayload, $resendPayload, $sizeEstimate] = $this->buildPayloads($message);
        if ($sizeEstimate > self::MAX_PAYLOAD_BYTES) {
            throw new TransportException('Email trop lourd : pièce(s) jointe(s) au-delà de 4 Mo.');
        }

        $brevoUsable = $this->usable($this->brevoApiKey);
        $resendUsable = $this->usable($this->resendApiKey);

        $errors = [];

        if ($brevoUsable && !$this->isBrevoQuotaBlocked() && !$this->isBrevoAuthBlocked()) {
            try {
                $this->postJson(self::BREVO_ENDPOINT, ['api-key' => $this->brevoApiKey], $brevoPayload);
                $this->logger->info('Email envoyé via Brevo', ['to' => $this->recipientsForLog($message), 'subject' => $message->getSubject()]);
                $this->mirrorToInbox($message, $subject, $messageIdRaw);

                return;
            } catch (\Throwable $e) {
                $errors[] = 'Brevo : ' . $e->getMessage();
                $this->recordError('Brevo', $e->getMessage(), (int) $e->getCode());
                if ($this->isQuotaError($e->getMessage(), $e)) {
                    $this->blockBrevoUntilTomorrow();
                    $this->logger->warning('Quota quotidien Brevo épuisé : bascule automatique sur Resend jusqu’à minuit UTC.');
                } elseif ($this->isAuthError($e->getMessage(), $e)) {
                    $this->blockBrevoForMinutes(self::AUTH_BLOCK_MINUTES);
                    $this->logger->warning('Brevo refuse la clé (401/403 ou IP non autorisée) : bascule automatique sur Resend pendant 30 minutes. Vérifiez la clé et la liste des IP autorisées dans Brevo.');
                } else {
                    $this->logger->warning('Brevo indisponible pour ce message, tentative via Resend.', ['error' => $e->getMessage()]);
                }
            }
        } elseif ($brevoUsable && ($this->isBrevoQuotaBlocked() || $this->isBrevoAuthBlocked())) {
            $this->logger->info('Brevo ignoré (coupe-circuit actif), envoi via Resend.');
        }

        if ($resendUsable) {
            try {
                $this->postJson(self::RESEND_ENDPOINT, ['Authorization' => 'Bearer ' . $this->resendApiKey], $resendPayload);
                $this->logger->info('Email envoyé via Resend', ['to' => $this->recipientsForLog($message), 'subject' => $message->getSubject()]);
                $this->mirrorToInbox($message, $subject, $messageIdRaw);

                return;
            } catch (\Throwable $e) {
                $errors[] = 'Resend : ' . $e->getMessage();
                $this->recordError('Resend', $e->getMessage(), (int) $e->getCode());
                $this->logger->error('Resend : échec d’envoi.', ['error' => $e->getMessage()]);
            }
        }

        $detail = $errors !== [] ? implode(' | ', $errors) : 'Brevo et Resend ne sont pas configurés (BREVO_API_KEY / RESEND_API_KEY absents ou invalides).';
        $this->recordError('Aucun', $detail, 0);
        throw new TransportException('Aucun service email disponible. ' . $detail);
    }

    /**
     * Miroir dans la boîte de réception de l'utilisateur : chaque email est
     * aussi enregistré dans /api/notifications (in-app) et une notification
     * Web Push persistante est envoyée aux appareils abonnés — le tap
     * ouvre directement le centre de notification, à la manière de Gmail.
     */
    private function mirrorToInbox(Email $email, string $subject, string $messageId): void
    {
        if ($subject === '') {
            return;
        }
        try {
            foreach ($email->getTo() as $address) {
                $user = $this->entityManager->getRepository(User::class)->findOneBy(['email' => $address->getAddress()]);
                if (!$user instanceof User) {
                    // Adresse externe (support, prestataires) : rien à faire côté in-app.
                    continue;
                }

                $bodyText = $this->extractPlainSnippet($email);
                $notification = (new Notification())
                    ->setRecipient($user)
                    ->setType('email')
                    ->setTitle(mb_substr(PlatformName::single($subject), 0, 160))
                    ->setBody(mb_substr($bodyText, 0, 500))
                    ->setLink('/notifications')
                    ->setMessageId($messageId);
                $this->entityManager->persist($notification);
                $this->entityManager->flush();

                $this->pushForRecipient($user, $subject, $bodyText);

                try {
                    $this->wsNotifier->notifyConversation('', 'notification', [
                        'id' => (string) $notification->getId(),
                        'type' => 'email',
                        'title' => mb_substr($subject, 0, 140),
                        'body' => mb_substr($bodyText, 0, 180),
                    ], [(string) $user->getId()]);
                } catch (\Throwable) {
                    // Le WebSocket est un bonus : le compteur SWR suffit.
                }
            }
        } catch (\Throwable $e) {
            $this->logger->warning('Miroir email impossible : ' . $e->getMessage());
        }
    }

    /** Notification Web Push persistante (visible jusqu'à interaction) pour chaque email envoyé. */
    private function pushForRecipient(User $user, string $subject, string $bodyText): void
    {
        $subscriptions = $this->entityManager->getRepository(PushSubscription::class)->findBy(['user' => $user]);
        if ($subscriptions === []) {
            return;
        }

        $payload = [
            'title' => 'MediSecours+',
            'body' => mb_substr(PlatformName::strip($subject), 0, 240),
            'detail' => mb_substr($bodyText, 0, 240),
            'appName' => 'MediSecours+',
            'url' => '/notifications',
            'tag' => 'medisecours-email-' . md5($subject),
            'requireInteraction' => true,
            'renotify' => true,
        ];

        $dirty = false;
        foreach ($subscriptions as $subscription) {
            $result = $this->webPush->send(
                $subscription->getEndpoint(),
                $subscription->getPublicKey(),
                $subscription->getAuthSecret(),
                $payload,
            );
            if ($result['ok']) {
                $subscription->setLastSuccessAt(new \DateTimeImmutable());
                $dirty = true;
                continue;
            }
            if ($result['gone']) {
                $this->entityManager->remove($subscription);
                $dirty = true;
            }
        }

        if ($dirty) {
            try {
                $this->entityManager->flush();
            } catch (\Throwable) {
                // Le push est un bonus, jamais bloquant.
            }
        }
    }

    /**
     * Accusé d'ouverture : un pixel 1x1 signé permet de marquer l'email comme
     * lu dans la boîte de l'utilisateur dès que son client charge les images.
     * Le token ne révèle pas l'identifiant de la notification en clair.
     */
    private function appendOpenReceipt(Email $email, string $messageId): void
    {
        $html = $email->getHtmlBody();
        if (!is_string($html) || $html === '') {
            return;
        }
        $token = $this->openReceiptToken($messageId);
        $url = EmailBrand::SITE_URL . '/api/notifications/track/' . rawurlencode($token) . '.gif';
        $email->html($html . '<div style="height:1px;width:1px;overflow:hidden;opacity:0"><img src="' . EmailBrand::escape($url) . '" width="1" height="1" alt="" style="display:block;width:1px;height:1px"></div>');
    }

    public function openReceiptToken(string $messageId): string
    {
        $payload = rtrim(strtr(base64_encode($messageId), '+/', '-_'), '=');
        $signature = hash_hmac('sha256', $messageId, $this->appSecret);

        return $payload . '.' . $signature;
    }

    /**
     * Vérifie un token d'accusé d'ouverture et renvoie l'identifiant MIME.
     */
    public function verifyOpenReceiptToken(string $token): ?string
    {
        $parts = explode('.', $token, 2);
        if (count($parts) !== 2 || $parts[1] === '') {
            return null;
        }
        $padded = strtr($parts[0], '-_', '+/');
        $messageId = base64_decode($padded . str_repeat('=', (4 - strlen($padded) % 4) % 4), true);
        if ($messageId === false || !hash_equals(hash_hmac('sha256', $messageId, $this->appSecret), $parts[1])) {
            return null;
        }

        return $messageId;
    }

    private function extractPlainSnippet(Email $email): string
    {
        $text = $email->getTextBody();
        if (is_string($text) && trim($text) !== '') {
            $flat = trim((string) preg_replace('/[ \t]+/', ' ', $text));
            $flat = trim((string) preg_replace('/\n{3,}/', "\n\n", $flat));

            return mb_substr($flat, 0, 600);
        }
        $html = $email->getHtmlBody();
        if (is_string($html) && $html !== '') {
            $stripped = strip_tags($html);
            $flat = trim((string) preg_replace('/\s+/u', ' ', $stripped));

            return mb_substr($flat, 0, 600);
        }

        return 'MediSecours+';
    }

    /** @return array{0: array<string, mixed>, 1: array<string, mixed>, 2: int} */
    private function buildPayloads(Email $email): array
    {
        $senderEmail = $this->runtime['senderEmail'];
        $senderName = $this->runtime['senderName'];

        $subject = trim((string) $email->getSubject());
        $subject = mb_substr($subject, 0, self::MAX_SUBJECT_LENGTH);
        if ($subject === '') {
            $subject = 'MediSecours+';
        }

        $to = [];
        foreach ($email->getTo() as $address) {
            $row = ['email' => $address->getAddress()];
            if ($address->getName() !== '') {
                $row['name'] = $address->getName();
            }
            $to[] = $row;
        }

        $replyTo = null;
        $replyToAddresses = $email->getReplyTo();
        if ($replyToAddresses !== []) {
            /** @var Address $firstReplyTo */
            $firstReplyTo = $replyToAddresses[0];
            $replyTo = ['email' => $firstReplyTo->getAddress()];
            if ($firstReplyTo->getName() !== '') {
                $replyTo['name'] = $firstReplyTo->getName();
            }
        }

        $html = $email->getHtmlBody();
        if ($html instanceof \Stringable) {
            $html = (string) $html;
        }
        $text = $email->getTextBody();
        if ($text instanceof \Stringable) {
            $text = (string) $text;
        }

        $attachments = [];
        $size = strlen((string) $html) + strlen((string) $text);
        foreach ($email->getAttachments() as $attachment) {
            if (!$attachment instanceof \Symfony\Component\Mime\Part\TextPart) {
                continue;
            }
            $content = (string) $attachment->getBody();
            $size += strlen($content);
            $attachments[] = [
                'name' => $attachment->getFilename() ?? 'piece-jointe',
                'content' => base64_encode($content),
            ];
        }

        $brevo = [
            'sender' => ['name' => $senderName, 'email' => $senderEmail],
            'to' => $to,
            'subject' => $subject,
        ];
        if (is_string($html) && $html !== '') {
            $brevo['htmlContent'] = $html;
        }
        if (is_string($text) && $text !== '') {
            $brevo['textContent'] = $text;
        }
        if ($replyTo !== null) {
            $brevo['replyTo'] = $replyTo;
        }
        if ($attachments !== []) {
            $brevo['attachment'] = $attachments;
        }
        // Remarque : on n'envoie PAS de Message-ID personnalisé aux fournisseurs.
        // Brevo/Resend peuvent rejeter les en-têtes MIME personnalisés ; l'ID
        // local sert uniquement au pixel d'ouverture et au lien boîte signé.

        $resend = [
            'from' => $senderName . ' <' . $senderEmail . '>',
            'to' => array_values(array_filter(array_map(static fn (array $row): ?string => $row['email'], $to))),
            'subject' => $subject,
        ];
        if (is_string($html) && $html !== '') {
            $resend['html'] = $html;
        }
        if (is_string($text) && $text !== '') {
            $resend['text'] = $text;
        }
        if ($replyTo !== null) {
            $resend['reply_to'] = [$replyTo['email']];
        }
        if ($attachments !== []) {
            $resend['attachments'] = array_map(static fn (array $attachment): array => [
                'filename' => $attachment['name'],
                'content' => $attachment['content'],
            ], $attachments);
        }
        return [$brevo, $resend, $size];
    }

    /** @param array<string, mixed> $payload */
    private function postJson(string $endpoint, array $headers, array $payload): void
    {
        $response = $this->httpClient->request('POST', $endpoint, [
            'headers' => ['Accept' => 'application/json'] + $headers,
            'json' => $payload,
            'timeout' => 20,
            'cafile' => CaBundle::getBundledCaBundlePath(),
        ]);

        $status = $response->getStatusCode();
        if ($status >= 200 && $status < 300) {
            return;
        }

        $body = '';
        try {
            $body = $response->getContent(false);
        } catch (\Throwable) {
            // Corps illisible : on conservera le seul code de statut.
        }

        $detail = $this->extractErrorMessage($body) ?? ('HTTP ' . $status);
        throw new TransportException($detail, $status);
    }

    private function extractErrorMessage(string $body): ?string
    {
        $decoded = json_decode($body, true);
        if (!is_array($decoded)) {
            $trimmed = trim($body);

            return $trimmed !== '' ? mb_substr($trimmed, 0, 200) : null;
        }
        foreach (['message', 'error', 'errorResponse', 'code', 'detail'] as $key) {
            $value = $decoded[$key] ?? null;
            if (is_string($value) && $value !== '') {
                return mb_substr($value, 0, 300);
            }
            if (is_array($value)) {
                foreach (['message', 'detail', 'code'] as $nested) {
                    $nestedValue = $value[$nested] ?? null;
                    if (is_string($nestedValue) && $nestedValue !== '') {
                        return mb_substr($nestedValue, 0, 300);
                    }
                }
            }
        }

        return mb_substr((string) json_encode($decoded, JSON_UNESCAPED_UNICODE), 0, 300);
    }

    /** Détecte un rejet pour quota épuisé (quotidien) côté Brevo. */
    private function isQuotaError(string $message, ?\Throwable $exception = null): bool
    {
        $status = null;
        if ($exception instanceof TransportException) {
            $status = (int) $exception->getCode();
            if ($status === 0) {
                $status = null;
            }
        }
        $lower = mb_strtolower($message);
        foreach (['quota', 'daily limit', 'daily quota', 'too many requests', 'rate limit', 'limit exceeded', 'exceeded'] as $needle) {
            if (str_contains($lower, $needle)) {
                return true;
            }
        }

        return $status !== null && in_array($status, [402, 429], true);
    }

    /** Détecte un rejet d'authentification ou d'IP non autorisée côté Brevo. */
    private function isAuthError(string $message, ?\Throwable $exception = null): bool
    {
        $status = null;
        if ($exception instanceof TransportException) {
            $status = (int) $exception->getCode();
            if ($status === 0) {
                $status = null;
            }
        }
        $lower = mb_strtolower($message);
        foreach (['unrecognised ip', 'unauthorized', 'forbidden', 'invalid api key', 'invalid key', 'not recognised', 'authorised_ips', 'authorised ips', 'authentication'] as $needle) {
            if (str_contains($lower, $needle)) {
                return true;
            }
        }

        return $status !== null && in_array($status, [401, 403], true);
    }

    private function blockedUntilTimestamp(string $key = self::QUOTA_CACHE_KEY): int
    {
        try {
            $item = $this->cache->getItem($key);
            if (!$item->isHit()) {
                return 0;
            }
            $value = $item->get();

            return is_numeric($value) ? (int) $value : 0;
        } catch (\Throwable) {
            return 0;
        }
    }

    private function blockBrevoUntilTomorrow(): void
    {
        $until = (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->setTime(0, 0, 0)->modify('+1 day');
        $this->blockBrevo(self::QUOTA_CACHE_KEY, $until);
    }

    private function blockBrevoForMinutes(int $minutes): void
    {
        $until = (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->modify(sprintf('+%d minutes', max(1, $minutes)));
        $this->blockBrevo(self::AUTH_CACHE_KEY, $until);
    }

    private function blockBrevo(string $key, \DateTimeImmutable $until): void
    {
        try {
            $item = $this->cache->getItem($key);
            $item->set($until->getTimestamp());
            $item->expiresAt($until);
            $this->cache->save($item);
        } catch (\Throwable $e) {
            // Le coupe-circuit est un confort, jamais un point de rupture.
            $this->logger->warning('Impossible de mémoriser le blocage Brevo : ' . $e->getMessage());
        }
    }

    /** Une clé est-elle réellement configurée (pas un placeholder) ? */
    private function usable(string $key): bool
    {
        $candidate = strtolower(trim($key));
        if ($candidate === '' || strlen($candidate) < 16) {
            return false;
        }
        foreach (['<', '>', 'your-', 'changeme', 'example', 'placeholder'] as $needle) {
            if (str_contains($candidate, $needle)) {
                return false;
            }
        }

        return true;
    }

    /** @return list<string> */
    private function recipientsForLog(Email $email): array
    {
        return array_values(array_map(static fn (Address $address): string => $address->getAddress(), $email->getTo()));
    }
}
