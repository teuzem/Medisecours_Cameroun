<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\PersonnelSante;
use App\Entity\User;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Connexion Google Agenda de l'utilisateur (OAuth2 hors ligne) et ajout
 * automatique de ses rappels santé en événements réels de son agenda.
 *
 * - Le navigateur est redirigé vers Google avec les scopes `openid email
 *   calendar.events` et `access_type=offline&prompt=consent` afin d'obtenir
 *   un refresh token ;
 * - les jetons sont chiffrés au repos (AES-256-GCM, SecurityCryptoService) ;
 * - la synchronisation crée/met à jour les VEVENTs issus de CalendarEventsService
 *   (rappels de suivi, rendez-vous avec heure précise, examens programmés ;
 *   patient : ses propres échéances et RDV ; personnel/établissement : les
 *   échéances du service ; médecin : ses rendez-vous ; horizon 180 à 400
 *   jours, 200 événements max), puis supprime les événements devenus obsolètes ;
 * - l'identifiant d'événement Google dérive du UID immuable de l'événement
 *   (sha256), ce qui rend la synchronisation idempotente.
 */
final class GoogleCalendarService
{
    private const TOKEN_URL = 'https://oauth2.googleapis.com/token';
    private const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
    private const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
    private const CALENDAR_BASE = 'https://www.googleapis.com/calendar/v3/calendars';
    private const SCOPES = 'openid email https://www.googleapis.com/auth/calendar.events';
    private const STATE_TTL_SECONDS = 600; // 10 minutes
    private const STAFF_HORIZON_DAYS = 180;
    private const PATIENT_HORIZON_DAYS = 400;

    public function __construct(
        private readonly HttpClientInterface $httpClient,
        private readonly EntityManagerInterface $entityManager,
        private readonly SecurityCryptoService $crypto,
        private readonly CalendarEventsService $calendarEvents,
        private readonly string $googleCalendarClientId = '',
        private readonly string $googleCalendarClientSecret = '',
        private readonly string $googleCalendarRedirectUri = '',
        private readonly string $googleClientId = '',
        private readonly string $frontendUrl = '',
        private readonly string $appSecret = '',
        private readonly ?LoggerInterface $logger = null,
    ) {
    }

    private function clientId(): string
    {
        $id = trim($this->googleCalendarClientId);

        return $id !== '' ? $id : trim($this->googleClientId);
    }

    public function redirectUri(): string
    {
        $uri = trim($this->googleCalendarRedirectUri);
        if ($uri !== '') {
            return $uri;
        }

        return rtrim($this->frontendUrl, '/') . '/api/agenda/google/callback';
    }

    public function isConfigured(): bool
    {
        return $this->clientId() !== '' && trim($this->googleCalendarClientSecret) !== '';
    }

    /** @return array<string, mixed> */
    public function status(User $user): array
    {
        $connection = $this->findConnection((string) $user->getId());

        return [
            'configured' => $this->isConfigured(),
            'connected' => $connection !== null,
            'googleEmail' => $connection['google_email'] ?? null,
            'calendarId' => $connection['calendar_id'] ?? 'primary',
        ];
    }

    /** URL d'autorisation Google pour cet utilisateur. */
    public function authUrl(User $user, string $returnPath): ?string
    {
        if (!$this->isConfigured()) {
            return null;
        }

        $payload = [
            'uid' => (string) $user->getId(),
            'rp' => $this->sanitizeReturnPath($returnPath),
            'exp' => time() + self::STATE_TTL_SECONDS,
        ];
        $json = self::base64UrlEncode((string) json_encode($payload, JSON_UNESCAPED_SLASHES));
        $state = $json . '.' . self::base64UrlEncode($this->hmac($json));

        return self::AUTH_URL . '?' . http_build_query([
            'client_id' => $this->clientId(),
            'redirect_uri' => $this->redirectUri(),
            'response_type' => 'code',
            'scope' => self::SCOPES,
            'access_type' => 'offline',
            'prompt' => 'consent',
            'include_granted_scopes' => 'true',
            'state' => $state,
        ]);
    }

    /**
     * Traite le callback Google : échange le code, persiste la connexion et
     * retourne l'URL de retour vers le frontend (?google_calendar=connected|error).
     */
    public function handleCallback(string $code, string $state): string
    {
        $payload = $this->verifyState($state);
        $fallback = rtrim($this->frontendUrl, '/') . '/?google_calendar=error';
        if ($payload === null) {
            return $fallback;
        }

        $returnPath = $payload['rp'];
        $separator = str_contains($returnPath, '?') ? '&' : '?';
        $success = rtrim($this->frontendUrl, '/') . $returnPath . $separator . 'google_calendar=connected';

        $body = $this->tokenRequest([
            'code' => $code,
            'client_id' => $this->clientId(),
            'client_secret' => $this->googleCalendarClientSecret,
            'redirect_uri' => $this->redirectUri(),
            'grant_type' => 'authorization_code',
        ]);
        if ($body === null || !isset($body['access_token'])) {
            $this->logger?->warning('Échange du code Google Calendar impossible.');

            return rtrim($this->frontendUrl, '/') . $returnPath . $separator . 'google_calendar=error';
        }

        $userId = (string) $payload['uid'];
        $user = $this->entityManager->getRepository(User::class)->find($userId);
        if (!$user instanceof User) {
            return $fallback;
        }

        $conn = $this->connection();
        $token = (string) $body['access_token'];
        $refresh = isset($body['refresh_token']) && is_string($body['refresh_token']) && $body['refresh_token'] !== ''
            ? $body['refresh_token']
            : null;

        if ($refresh === null) {
            // Google ne renvoie un refresh_token que si le consentement est
            // complet (prompt=consent). Sans lui, on garde l'ancien s'il existe.
            $existing = $this->findConnection($userId);
            $refresh = $existing !== null ? $this->safeDecrypt((string) $existing['refresh_token_enc']) : null;
            if ($refresh === null) {
                $this->logger?->warning('Aucun refresh_token Google reçu pour la connexion Agenda.');

                return rtrim($this->frontendUrl, '/') . $returnPath . $separator . 'google_calendar=error';
            }
        }

        $email = $this->fetchGoogleEmail($token);
        $expiresAt = (new \DateTimeImmutable())->modify(sprintf('+%d seconds', (int) ($body['expires_in'] ?? 3600)));

        $conn->executeStatement(
            'INSERT INTO google_calendar_connection (user_id, google_email, calendar_id, access_token_enc, access_token_expires_at, refresh_token_enc, created_at, updated_at)
             VALUES (:uid, :email, :cal, :at, :exp, :rt, :now, :now)
             ON CONFLICT (user_id) DO UPDATE SET
                google_email = EXCLUDED.google_email,
                calendar_id = COALESCE(google_calendar_connection.calendar_id, EXCLUDED.calendar_id),
                access_token_enc = EXCLUDED.access_token_enc,
                access_token_expires_at = EXCLUDED.access_token_expires_at,
                refresh_token_enc = EXCLUDED.refresh_token_enc,
                updated_at = EXCLUDED.updated_at',
            [
                'uid' => $userId,
                'email' => $email,
                'cal' => 'primary',
                'at' => $this->crypto->encrypt($token),
                'exp' => $expiresAt->format('Y-m-d H:i:s'),
                'rt' => $this->crypto->encrypt($refresh),
                'now' => (new \DateTimeImmutable())->format('Y-m-d H:i:s'),
            ],
        );

        return $success;
    }

    /** Déconnecte Google Agenda (les événements déjà créés restent en place). */
    public function disconnect(User $user): void
    {
        $this->connection()->executeStatement('DELETE FROM google_calendar_connection WHERE user_id = :uid', ['uid' => (string) $user->getId()]);
    }

    /**
     * Synchronise les rappels de l'utilisateur vers son Google Agenda.
     *
     * @return array{connected: bool, created: int, updated: int, deleted: int, total: int, error?: string}
     */
    public function syncForUser(User $user): array
    {
        $result = ['connected' => true, 'created' => 0, 'updated' => 0, 'deleted' => 0, 'total' => 0];
        $connection = $this->findConnection((string) $user->getId());
        if ($connection === null) {
            $result['connected'] = false;

            return $result;
        }

        $accessToken = $this->freshAccessToken($connection);
        if ($accessToken === null) {
            $result['connected'] = false;
            $result['error'] = 'refresh_failed';

            return $result;
        }

        $rappels = $this->rappelsFor($user);
        $result['total'] = count($rappels);

        $userId = (string) $user->getId();
        $calendarId = (string) ($connection['calendar_id'] ?? 'primary');
        $desired = [];
        foreach ($rappels as $rappel) {
            if (isset($rappel['uid']) && is_string($rappel['uid'])) {
                $desired[$rappel['uid']] = $rappel;
            }
        }

        $existing = [];
        foreach ($this->connection()->fetchAllAssociative('SELECT reminder_uid, google_event_id FROM google_calendar_event WHERE user_id = :uid', ['uid' => $userId]) as $row) {
            $existing[(string) $row['reminder_uid']] = (string) $row['google_event_id'];
        }

        foreach ($desired as $uid => $rappel) {
            $eventId = self::googleEventId($uid);
            $body = $this->eventBody($rappel);

            try {
                if (isset($existing[$uid])) {
                    $status = $this->calendarRequest('PATCH', sprintf('%s/%s/events/%s', self::CALENDAR_BASE, rawurlencode($calendarId), rawurlencode($existing[$uid])), $accessToken, $body);
                    if ($status === 404 || $status === 410) {
                        $this->deleteMapping($userId, $uid);
                        $status = $this->calendarRequest('POST', sprintf('%s/%s/events?eventId=%s', self::CALENDAR_BASE, rawurlencode($calendarId), rawurlencode($eventId)), $accessToken, $body + ['id' => $eventId]);
                    }
                    if ($status >= 200 && $status < 300) {
                        $result['updated']++;
                        $this->upsertMapping($userId, $uid, $existing[$uid], $calendarId);
                    } elseif ($status === 401) {
                        $result['error'] = 'unauthorized';

                        return $result;
                    }
                } else {
                    $created = $this->calendarRequest('POST', sprintf('%s/%s/events?eventId=%s', self::CALENDAR_BASE, rawurlencode($calendarId), rawurlencode($eventId)), $accessToken, $body + ['id' => $eventId]);
                    if ($created === 409) {
                        // L'événement existe déjà côté Google : on le met à jour.
                        $patched = $this->calendarRequest('PATCH', sprintf('%s/%s/events/%s', self::CALENDAR_BASE, rawurlencode($calendarId), rawurlencode($eventId)), $accessToken, $body);
                        if ($patched >= 200 && $patched < 300) {
                            $result['updated']++;
                            $this->upsertMapping($userId, $uid, $eventId, $calendarId);
                        }
                    } elseif ($created >= 200 && $created < 300) {
                        $result['created']++;
                        $this->upsertMapping($userId, $uid, $eventId, $calendarId);
                    } elseif ($created === 401) {
                        $result['error'] = 'unauthorized';

                        return $result;
                    }
                }
            } catch (\Throwable $e) {
                $this->logger?->warning('Synchronisation Google Agenda : événement ignoré', ['uid' => $uid, 'exception' => $e->getMessage()]);
            }
        }

        // Purge les événements dont le rappel n'existe plus.
        foreach ($existing as $uid => $googleEventId) {
            if (isset($desired[$uid])) {
                continue;
            }
            try {
                $this->calendarRequest('DELETE', sprintf('%s/%s/events/%s', self::CALENDAR_BASE, rawurlencode($calendarId), rawurlencode($googleEventId)), $accessToken, null);
            } catch (\Throwable) {
                // L'événement a peut-être déjà été supprimé côté Google : tant pis.
            }
            $this->deleteMapping($userId, $uid);
            $result['deleted']++;
        }

        return $result;
    }

    /** @return list<array<string, mixed>> */
    private function rappelsFor(User $user): array
    {
        $retard = $user instanceof PersonnelSante ? CalendarEventsService::RETARD_DAYS : 60;
        $horizon = $user instanceof PersonnelSante ? self::STAFF_HORIZON_DAYS : self::PATIENT_HORIZON_DAYS;

        return $this->calendarEvents->collectForUser($user, null, $horizon, $retard);
    }

    /** @return array<string, mixed> */
    private function eventBody(array $rappel): array
    {
        /** @var \DateTimeImmutable $date */
        $date = $rappel['date'];
        $durationMinutes = match ($rappel['type'] ?? null) {
            CalendarEventsService::TYPE_RDV, CalendarEventsService::TYPE_LABO, CalendarEventsService::TYPE_CPN_RDV, CalendarEventsService::TYPE_CPON_RDV => 30,
            CalendarEventsService::TYPE_IMAGERIE => 60,
            default => 60,
        };
        $start = $date->format('Y-m-d\TH:i:sP');
        $end = $date->modify(sprintf('+%d minutes', $durationMinutes))->format('Y-m-d\TH:i:sP');
        $link = rtrim($this->frontendUrl, '/') . ($rappel['linkPath'] ?? '/');

        return [
            'summary' => 'MediSecours+ : ' . ($rappel['titre'] ?? 'Rappel santé'),
            'description' => trim((string) ($rappel['detail'] ?? '') . "\n\nOuvrir MediSecours : " . $link),
            'location' => $rappel['location'] ?? null,
            'start' => ['dateTime' => $start, 'timeZone' => 'Africa/Douala'],
            'end' => ['dateTime' => $end, 'timeZone' => 'Africa/Douala'],
            'extendedProperties' => ['private' => ['medisecoursUid' => (string) $rappel['uid']]],
            'reminders' => ['useDefault' => false, 'overrides' => [
                ['method' => 'popup', 'minutes' => 60 * 24],
                ['method' => 'popup', 'minutes' => 120],
            ]],
        ];
    }

    private static function googleEventId(string $uid): string
    {
        return 'ms' . substr(hash('sha256', $uid), 0, 30);
    }

    /** @return array<string, mixed>|null */
    private function findConnection(string $userId): ?array
    {
        $row = $this->connection()->fetchAssociative(
            'SELECT user_id, google_email, calendar_id, access_token_enc, access_token_expires_at, refresh_token_enc
             FROM google_calendar_connection WHERE user_id = :uid',
            ['uid' => $userId],
        );

        return $row === false ? null : $row;
    }

    private function freshAccessToken(array $connection): ?string
    {
        $expiresAt = isset($connection['access_token_expires_at']) ? strtotime((string) $connection['access_token_expires_at']) : false;
        if ($expiresAt !== false && $expiresAt > time() + 120) {
            $cached = isset($connection['access_token_enc']) ? $this->safeDecrypt((string) $connection['access_token_enc']) : null;
            if ($cached !== null && $cached !== '') {
                return $cached;
            }
        }

        $refresh = isset($connection['refresh_token_enc']) ? $this->safeDecrypt((string) $connection['refresh_token_enc']) : null;
        if ($refresh === null) {
            return null;
        }

        $body = $this->tokenRequest([
            'refresh_token' => $refresh,
            'client_id' => $this->clientId(),
            'client_secret' => $this->googleCalendarClientSecret,
            'grant_type' => 'refresh_token',
        ]);
        if ($body === null || !isset($body['access_token'])) {
            // Refresh révoqué ou invalide : on déconnecte proprement.
            if ($body !== null && ($body['error'] ?? null) === 'invalid_grant') {
                $this->connection()->executeStatement('DELETE FROM google_calendar_connection WHERE user_id = :uid', ['uid' => $connection['user_id']]);
            }
            $this->logger?->warning('Rafraîchissement du jeton Google Calendar impossible.');

            return null;
        }

        $token = (string) $body['access_token'];
        $expiresAt = (new \DateTimeImmutable())->modify(sprintf('+%d seconds', (int) ($body['expires_in'] ?? 3600)));
        $this->connection()->executeStatement(
            'UPDATE google_calendar_connection SET access_token_enc = :at, access_token_expires_at = :exp, updated_at = :now WHERE user_id = :uid',
            ['at' => $this->crypto->encrypt($token), 'exp' => $expiresAt->format('Y-m-d H:i:s'), 'now' => (new \DateTimeImmutable())->format('Y-m-d H:i:s'), 'uid' => $connection['user_id']],
        );

        return $token;
    }

    private function fetchGoogleEmail(string $accessToken): ?string
    {
        try {
            $response = $this->httpClient->request('GET', self::USERINFO_URL, [
                'headers' => ['Authorization' => 'Bearer ' . $accessToken],
                'timeout' => 10,
            ]);
            $data = $response->toArray(false);
            $email = is_array($data) ? ($data['email'] ?? null) : null;

            return is_string($email) ? mb_substr($email, 0, 180) : null;
        } catch (\Throwable) {
            return null;
        }
    }

    /** @param array<string, string> $params @return array<string, mixed>|null */
    private function tokenRequest(array $params): ?array
    {
        try {
            $response = $this->httpClient->request('POST', self::TOKEN_URL, [
                'headers' => ['Content-Type' => 'application/x-www-form-urlencoded'],
                'body' => http_build_query($params),
                'timeout' => 20,
            ]);
            $data = $response->toArray(false);

            return is_array($data) ? $data : null;
        } catch (\Throwable $e) {
            $this->logger?->warning('Appel au serveur OAuth Google impossible.', ['exception' => $e->getMessage()]);

            return null;
        }
    }

    /**
     * @param array<string, mixed>|null $jsonBody
     * @return int Code HTTP (0 si transport impossible)
     */
    private function calendarRequest(string $method, string $url, string $accessToken, ?array $jsonBody): int
    {
        try {
            $options = [
                'headers' => ['Authorization' => 'Bearer ' . $accessToken, 'Accept' => 'application/json'],
                'timeout' => 20,
            ];
            if ($jsonBody !== null) {
                $options['json'] = $jsonBody;
            }
            $response = $this->httpClient->request($method, $url, $options);

            return $response->getStatusCode();
        } catch (\Throwable $e) {
            $this->logger?->warning('Appel Google Calendar impossible.', ['method' => $method, 'exception' => $e->getMessage()]);

            return 0;
        }
    }

    private function upsertMapping(string $userId, string $uid, string $googleEventId, string $calendarId): void
    {
        $this->connection()->executeStatement(
            'INSERT INTO google_calendar_event (user_id, reminder_uid, google_event_id, calendar_id, synced_at)
             VALUES (:uid, :ruid, :gid, :cal, :now)
             ON CONFLICT (user_id, reminder_uid) DO UPDATE SET google_event_id = EXCLUDED.google_event_id, calendar_id = EXCLUDED.calendar_id, synced_at = EXCLUDED.synced_at',
            ['uid' => $userId, 'ruid' => $uid, 'gid' => $googleEventId, 'cal' => $calendarId, 'now' => (new \DateTimeImmutable())->format('Y-m-d H:i:s')],
        );
    }

    private function deleteMapping(string $userId, string $uid): void
    {
        $this->connection()->executeStatement('DELETE FROM google_calendar_event WHERE user_id = :uid AND reminder_uid = :ruid', ['uid' => $userId, 'ruid' => $uid]);
    }

    private function connection(): Connection
    {
        return $this->entityManager->getConnection();
    }

    private function safeDecrypt(string $payload): ?string
    {
        try {
            return $this->crypto->decrypt($payload);
        } catch (\Throwable) {
            return null;
        }
    }

    private function sanitizeReturnPath(string $returnPath): string
    {
        $path = trim($returnPath);
        if ($path === '' || !str_starts_with($path, '/') || str_starts_with($path, '//') || strlen($path) > 500) {
            return '/';
        }
        // Pas de caractères de contrôle ni de retours à la ligne.
        if (preg_match('/[\x00-\x1F\x7F]/', $path) === 1) {
            return '/';
        }

        return $path;
    }

    /** @return array{uid: string, rp: string, exp: int}|null */
    private function verifyState(string $state): ?array
    {
        $parts = explode('.', trim($state));
        if (count($parts) !== 2) {
            return null;
        }
        [$json, $signature] = $parts;
        $expected = self::base64UrlEncode($this->hmac($json));
        if (!hash_equals($expected, $signature)) {
            return null;
        }
        $payload = json_decode(self::base64UrlDecode($json), true);
        if (!is_array($payload)) {
            return null;
        }
        $exp = (int) ($payload['exp'] ?? 0);
        if ($exp < time()) {
            return null;
        }
        $uid = isset($payload['uid']) && is_string($payload['uid']) ? $payload['uid'] : '';
        $rp = isset($payload['rp']) && is_string($payload['rp']) ? $payload['rp'] : '/';
        if ($uid === '') {
            return null;
        }

        return ['uid' => $uid, 'rp' => $this->sanitizeReturnPath($rp), 'exp' => $exp];
    }

    private function hmac(string $data): string
    {
        // Échouer fermé : une clé connue de tous rendrait l'état OAuth
        // « signé » forgeable.
        if ($this->appSecret === '') {
            throw new \RuntimeException('APP_SECRET doit être configuré pour signer les états OAuth.');
        }

        return hash_hmac('sha256', $data, $this->appSecret, true);
    }

    private static function base64UrlEncode(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private static function base64UrlDecode(string $data): string
    {
        $remainder = strlen($data) % 4;
        if ($remainder !== 0) {
            $data .= str_repeat('=', 4 - $remainder);
        }
        $decoded = base64_decode(strtr($data, '-_', '+/'), true);

        return $decoded === false ? '' : $decoded;
    }
}
