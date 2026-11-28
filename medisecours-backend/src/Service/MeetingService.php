<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Consultation;
use App\Entity\MeetingConnection;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/** Création et suivi des réunions Google Meet et Zoom. */
final class MeetingService
{
    private const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
    private const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
    private const GOOGLE_EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly HttpClientInterface $http,
        private readonly SecurityCryptoService $crypto,
        private readonly LoggerInterface $logger,
        private readonly string $googleClientId = '',
        private readonly string $googleClientSecret = '',
        private readonly string $googleRedirectUri = '',
        private readonly string $zoomAccountId = '',
        private readonly string $zoomClientId = '',
        private readonly string $zoomClientSecret = '',
        private readonly string $zoomWebhookSecret = '',
        private readonly string $appSecret = '',
    ) {
    }

    public function connectUrl(User $user, string $provider, string $returnPath): ?string
    {
        if ($provider !== MeetingConnection::PROVIDER_GOOGLE || $this->googleClientId === '') {
            return null;
        }
        $state = base64_encode(json_encode([
            'uid' => (string) $user->getId(),
            'path' => $this->safePath($returnPath),
            'iat' => time(),
            'sig' => hash_hmac('sha256', (string) $user->getId(), $this->appSecret),
        ], JSON_THROW_ON_ERROR));

        return self::GOOGLE_AUTH . '?' . http_build_query([
            'client_id' => $this->googleClientId,
            'redirect_uri' => $this->googleRedirectUri,
            'response_type' => 'code',
            'access_type' => 'offline',
            'prompt' => 'consent',
            'scope' => 'openid email https://www.googleapis.com/auth/calendar.events',
            'state' => $state,
        ]);
    }

    /** @return array{email: string, provider: string, path: string} */
    public function handleGoogleCallback(string $code, string $state): array
    {
        $decoded = json_decode(base64_decode($state, true) ?: '', true);
        $returnPath = $this->safePath(is_array($decoded) ? (string) ($decoded['path'] ?? '') : '');
        if (!is_array($decoded) || ($decoded['iat'] ?? 0) < time() - 600
            || !hash_equals(hash_hmac('sha256', (string) ($decoded['uid'] ?? ''), $this->appSecret), (string) ($decoded['sig'] ?? ''))) {
            throw new BadRequestHttpException('État de connexion invalide.');
        }
        $user = $this->em->getRepository(User::class)->find((string) $decoded['uid']);
        if (!$user instanceof User) {
            throw new BadRequestHttpException('Compte introuvable.');
        }

        $response = $this->http->request('POST', self::GOOGLE_TOKEN, [
            'body' => [
                'code' => $code,
                'client_id' => $this->googleClientId,
                'client_secret' => $this->googleClientSecret,
                'redirect_uri' => $this->googleRedirectUri,
                'grant_type' => 'authorization_code',
            ],
            'timeout' => 12,
        ]);
        $tokens = $response->toArray(false);
        $access = (string) ($tokens['access_token'] ?? '');
        if ($access === '') {
            throw new BadRequestHttpException('La connexion Google a échoué.');
        }

        $info = $this->http->request('GET', 'https://openidconnect.googleapis.com/v1/userinfo', [
            'headers' => ['Authorization' => 'Bearer ' . $access],
            'timeout' => 10,
        ])->toArray(false);

        $connection = $this->connection($user, MeetingConnection::PROVIDER_GOOGLE);
        $connection->setAccessToken($this->crypto->encrypt($access))
            ->setRefreshToken(isset($tokens['refresh_token']) ? $this->crypto->encrypt((string) $tokens['refresh_token']) : $connection->getRefreshToken())
            ->setExpiryAt(time() + (int) ($tokens['expires_in'] ?? 3600))
            ->setEmail((string) ($info['email'] ?? ''))
            ->setExternalId((string) ($info['sub'] ?? ''))
            ->setActif(true)
            ->touch();
        $this->em->flush();

        return [
            'email' => (string) ($info['email'] ?? ''),
            'provider' => MeetingConnection::PROVIDER_GOOGLE,
            'path' => $returnPath !== '' ? $returnPath : '/medecin/teleconsultation',
        ];
    }

    /**
     * Zoom fonctionne en Server-to-Server : il n'existe pas de connexion du
     * compte personnel de l'utilisateur. On vérifie donc réellement le compte
     * Zoom de la plateforme avant de marquer le service comme actif, sinon
     * l'interface affichait « connecté » alors qu'aucun appel Zoom n'était
     * possible.
     */
    /**
     * Vérifie réellement le compte Zoom de la plateforme et renvoie un
     * diagnostic structuré, sans modifier l'état de la connexion locale.
     *
     * @return array{provider: string, configured: bool, reachable: bool, ok: bool, email: ?string, externalId: ?string, message: string}
     */
    public function verifyZoom(User $user): array
    {
        $base = ['provider' => MeetingConnection::PROVIDER_ZOOM, 'configured' => false,
            'reachable' => false, 'ok' => false, 'email' => null, 'externalId' => null];

        if ($this->zoomAccountId === '' || $this->zoomClientId === '' || $this->zoomClientSecret === '') {
            return $base + ['message' => 'Zoom n\'est pas configuré sur le serveur. Renseignez ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID et ZOOM_CLIENT_SECRET.'];
        }
        $base['configured'] = true;

        try {
            $token = $this->zoomToken();
        } catch (\Throwable $e) {
            return $base + ['message' => 'Impossible d\'obtenir un jeton Zoom : ' . $this->shortError($e)];
        }

        try {
            $response = $this->http->request('GET', 'https://api.zoom.us/v2/users/me', [
                'headers' => ['Authorization' => 'Bearer ' . $token],
                'timeout' => 12,
            ]);
            $status = $response->getStatusCode();
            $data = $response->toArray(false);
        } catch (\Throwable $e) {
            return $base + ['message' => 'Zoom n\'a pas pu être joint : ' . $this->shortError($e)];
        }
        $base['reachable'] = true;

        if ($status >= 400) {
            return $base + ['message' => sprintf('Zoom a répondu %d. Vérifiez les identifiants et la portée user:read de l\'application Zoom.', $status)];
        }
        if (!isset($data['id']) && !isset($data['email'])) {
            return $base + ['message' => 'Le compte Zoom de la plateforme n\'a pas pu être vérifié. Vérifiez les portées de l\'application Zoom.'];
        }

        $email = is_string($data['email'] ?? null) && $data['email'] !== ''
            ? $data['email']
            : (string) $user->getEmail();

        return array_replace($base, [
            'ok' => true,
            'email' => $email,
            'externalId' => is_string($data['id'] ?? null) ? $data['id'] : null,
            'message' => 'Service Zoom vérifié : ' . $email,
        ]);
    }

    public function activateZoom(User $user): array
    {
        $check = $this->verifyZoom($user);
        if (!$check['ok']) {
            throw new BadRequestHttpException($check['message']);
        }

        $connection = $this->connection($user, MeetingConnection::PROVIDER_ZOOM);
        $connection
            ->setActif(true)
            ->setEmail($check['email'])
            ->setExternalId($check['externalId'])
            ->touch();
        $this->em->flush();

        return $check + ['platformAccount' => true];
    }

    private function shortError(\Throwable $e): string
    {
        $message = trim($e->getMessage());
        if ($message === '') {
            return get_class($e);
        }

        return mb_substr(preg_replace('/\s+/', ' ', $message) ?? $message, 0, 180);
    }

    /** @return list<array{provider: string, actif: bool, email: ?string}> */
    public function status(User $user): array
    {
        $rows = $this->em->getRepository(MeetingConnection::class)->findBy(['user' => $user]);

        return array_map(static fn (MeetingConnection $c): array => [
            'provider' => $c->getProvider(),
            'actif' => $c->isActif(),
            'email' => $c->getEmail(),
        ], $rows);
    }

    public function disconnect(User $user, string $provider): void
    {
        if (!in_array($provider, [MeetingConnection::PROVIDER_GOOGLE, MeetingConnection::PROVIDER_ZOOM], true)) {
            throw new BadRequestHttpException('Fournisseur de réunion inconnu.');
        }

        $connection = $this->em->getRepository(MeetingConnection::class)->findOneBy(['user' => $user, 'provider' => $provider]);
        if ($connection instanceof MeetingConnection) {
            $connection
                ->setActif(false)
                ->setAccessToken(null)
                ->setRefreshToken(null)
                ->setEmail(null)
                ->setExternalId(null)
                ->setZoomUserId(null)
                ->setExpiryAt(null)
                ->touch();
            $this->em->flush();
        }
    }

    /**
     * Crée la réunion chez le fournisseur choisi par le patient et renseigne
     * le lien sur la consultation. Le lien n'est actif qu'à l'heure prévue.
     *
     * @return array{provider: string, url: string, id: string, googleEventId: ?string}
     */
    public function create(Consultation $consultation, User $organisateur, string $provider): array
    {
        if ($consultation->getDateDebut() === null || $consultation->getDateFin() === null) {
            throw new BadRequestHttpException('La consultation n\'a pas d\'horaire.');
        }

        if ($provider === MeetingConnection::PROVIDER_JITSI) {
            return $this->createJitsi($consultation);
        }

        return $provider === MeetingConnection::PROVIDER_ZOOM
            ? $this->createZoom($consultation, $organisateur)
            : $this->createGoogle($consultation, $organisateur);
    }

    /**
     * Salle Jitsi dédiée, gratuite et sans compte. Le nom est imprévisible
     * (identifiant de consultation + entropie) pour éviter les intrusions.
     *
     * @return array{provider: string, url: string, id: string, googleEventId: ?string}
     */
    private function createJitsi(Consultation $consultation): array
    {
        $existing = $consultation->getMeetingId();
        $room = is_string($existing) && $existing !== ''
            ? $existing
            : sprintf('medisecours-%s-%s', $consultation->getId() ?? bin2hex(random_bytes(6)), bin2hex(random_bytes(6)));

        return [
            'provider' => MeetingConnection::PROVIDER_JITSI,
            'url' => 'https://meet.jit.si/' . rawurlencode($room),
            'id' => $room,
            'googleEventId' => null,
        ];
    }

    private function createGoogle(Consultation $consultation, User $organisateur): array
    {
        $connection = $this->em->getRepository(MeetingConnection::class)->findOneBy([
            'user' => $organisateur,
            'provider' => MeetingConnection::PROVIDER_GOOGLE,
            'actif' => true,
        ]);
        if (!$connection instanceof MeetingConnection) {
            throw new BadRequestHttpException('Le médecin doit d\'abord relier son compte Google.');
        }
        $token = $this->googleToken($connection);
        $patient = $consultation->getPatient();
        $title = 'Consultation MediSecours+';
        $body = [
            'summary' => $title,
            'description' => 'Téléconsultation MediSecours+. Rejoignez la réunion à l\'heure prévue.',
            'start' => ['dateTime' => $consultation->getDateDebut()->format(\DateTimeInterface::ATOM), 'timeZone' => 'Africa/Doula'],
            'end' => ['dateTime' => $consultation->getDateFin()->format(\DateTimeInterface::ATOM), 'timeZone' => 'Africa/Doula'],
            'attendees' => [
                ['email' => (string) $organisateur->getEmail()],
                ['email' => (string) ($patient?->getEmail() ?? '')],
            ],
            'conferenceData' => [
                'createRequest' => [
                    'requestId' => 'medisecours-' . $consultation->getId() . '-' . bin2hex(random_bytes(6)),
                    'conferenceSolutionKey' => ['type' => 'hangoutsMeet'],
                    'status' => ['status' => 'pending'],
                ],
            ],
            'reminders' => ['useDefault' => false, 'overrides' => [
                ['method' => 'popup', 'minutes' => 1440],
                ['method' => 'popup', 'minutes' => 30],
            ]],
        ];

        $response = $this->http->request('POST', self::GOOGLE_EVENTS . '?conferenceDataVersion=1&sendUpdates=all', [
            'headers' => ['Authorization' => 'Bearer ' . $token, 'Content-Type' => 'application/json'],
            'json' => $body,
            'timeout' => 15,
        ]);
        $data = $response->toArray(false);
        if ($response->getStatusCode() >= 400) {
            throw new BadRequestHttpException('La réunion Google n\'a pas pu être créée.');
        }
        $link = '';
        foreach ($data['conferenceData']['entryPoints'] ?? [] as $entry) {
            if (($entry['entryPointType'] ?? '') === 'video') {
                $link = (string) ($entry['uri'] ?? '');
                break;
            }
        }

        return [
            'provider' => MeetingConnection::PROVIDER_GOOGLE,
            'url' => $link,
            'id' => (string) ($data['id'] ?? ''),
            'googleEventId' => (string) ($data['id'] ?? ''),
        ];
    }

    private function createZoom(Consultation $consultation, User $organisateur): array
    {
        $token = $this->zoomToken();
        $response = $this->http->request('POST', 'https://api.zoom.us/v2/users/me/meetings', [
            'headers' => ['Authorization' => 'Bearer ' . $token, 'Content-Type' => 'application/json'],
            'json' => [
                'topic' => 'Consultation MediSecours+',
                'type' => 2,
                'start_time' => $consultation->getDateDebut()->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z'),
                'duration' => max(5, (int) $consultation->getDateDebut()->diff($consultation->getDateFin())->format('%i')),
                'timezone' => 'Africa/Doula',
                'agenda' => 'Téléconsultation MediSecours+',
                'settings' => [
                    // Le patient doit pouvoir rejoindre cinq minutes avant l'heure,
                    // comme pour Google Meet. La salle d'attente bloquerait cet accès.
                    'join_before_host' => true,
                    'waiting_room' => false,
                    'host_video' => true,
                    'participant_video' => true,
                    'mute_upon_entry' => true,
                    'approval_type' => 0,
                    'auto_recording' => 'none',
                ],
            ],
            'timeout' => 15,
        ]);
        $data = $response->toArray(false);
        if ($response->getStatusCode() >= 400) {
            throw new BadRequestHttpException('La réunion Zoom n\'a pas pu être créée.');
        }

        return [
            'provider' => MeetingConnection::PROVIDER_ZOOM,
            'url' => (string) ($data['join_url'] ?? ''),
            'id' => (string) ($data['id'] ?? ''),
            'googleEventId' => null,
        ];
    }

    /** Vérification HMAC du webhook Zoom, corps brut. */
    public function verifyZoomWebhook(string $rawBody, array $headers): bool
    {
        $timestamp = (string) ($headers['x-zm-request-timestamp'][0] ?? '');
        $signature = (string) ($headers['x-zm-signature'][0] ?? '');
        if ($timestamp === '' || $signature === '' || $this->zoomWebhookSecret === '') {
            return false;
        }
        if (abs(time() - (int) $timestamp) > 300) {
            return false;
        }
        $expected = 'v0=' . hash_hmac('sha256', 'v0:' . $timestamp . ':' . $rawBody, $this->zoomWebhookSecret);

        return hash_equals($expected, $signature);
    }

    /** @return array{plainToken: string, encryptedToken: string} */
    public function zoomUrlValidation(string $plainToken): array
    {
        // Zoom envoie un jeton alphanumérique court. Refuser les autres formes
        // empêche l'endpoint de servir d'oracle HMAC sur un message choisi.
        if (!preg_match('/^[A-Za-z0-9_-]{8,128}$/', $plainToken)) {
            throw new \InvalidArgumentException('Jeton de validation Zoom invalide.');
        }

        return [
            'plainToken' => $plainToken,
            'encryptedToken' => hash_hmac('sha256', $plainToken, $this->zoomWebhookSecret),
        ];
    }

    /**
     * @return array{eventId: string, meetingId: ?string, statut: ?string}
     */
    public function parseZoomWebhook(string $rawBody): array
    {
        $data = json_decode($rawBody, true);
        if (!is_array($data)) {
            throw new \RuntimeException('Webhook Zoom illisible.');
        }
        $event = (string) ($data['event'] ?? '');
        $payload = is_array($data['payload'] ?? null) ? $data['payload'] : [];
        $object = is_array($payload['object'] ?? null) ? $payload['object'] : [];

        return [
            'eventId' => $event . ':' . (string) ($payload['account_id'] ?? '') . ':' . (string) ($object['id'] ?? '') . ':' . (string) ($data['event_ts'] ?? ''),
            'meetingId' => isset($object['id']) ? (string) $object['id'] : null,
            'statut' => $event,
        ];
    }

    public function verifyGoogleWebhook(array $headers): bool
    {
        $token = (string) ($headers['x-goog-channel-token'][0] ?? '');
        if ($token === '' || $this->appSecret === '') {
            return false;
        }

        return hash_equals(hash_hmac('sha256', 'google-calendar', $this->appSecret), $token);
    }

    private function googleToken(MeetingConnection $connection): string
    {
        $access = $connection->getAccessToken() !== null ? $this->crypto->decrypt($connection->getAccessToken()) : '';
        if ($access !== '' && ($connection->getExpiryAt() ?? 0) > time() + 60) {
            return $access;
        }
        if ($connection->getRefreshToken() === null) {
            throw new BadRequestHttpException('Reconnectez votre compte Google.');
        }
        $refresh = $this->crypto->decrypt($connection->getRefreshToken());
        $response = $this->http->request('POST', self::GOOGLE_TOKEN, [
            'body' => [
                'client_id' => $this->googleClientId,
                'client_secret' => $this->googleClientSecret,
                'refresh_token' => $refresh,
                'grant_type' => 'refresh_token',
            ],
            'timeout' => 12,
        ]);
        $data = $response->toArray(false);
        $new = (string) ($data['access_token'] ?? '');
        if ($new === '') {
            throw new BadRequestHttpException('Reconnectez votre compte Google.');
        }
        $connection->setAccessToken($this->crypto->encrypt($new))->setExpiryAt(time() + (int) ($data['expires_in'] ?? 3600))->touch();
        $this->em->flush();

        return $new;
    }

    private function zoomToken(): string
    {
        $response = $this->http->request('POST', 'https://zoom.us/oauth/token?grant_type=account_credentials&account_id=' . rawurlencode($this->zoomAccountId), [
            'auth_basic' => $this->zoomClientId . ':' . $this->zoomClientSecret,
            'timeout' => 12,
        ]);
        $data = $response->toArray(false);
        $token = (string) ($data['access_token'] ?? '');
        if ($token === '') {
            throw new BadRequestHttpException('Zoom n\'est pas disponible pour le moment.');
        }

        return $token;
    }

    private function connection(User $user, string $provider): MeetingConnection
    {
        $connection = $this->em->getRepository(MeetingConnection::class)->findOneBy(['user' => $user, 'provider' => $provider]);
        if (!$connection instanceof MeetingConnection) {
            $connection = (new MeetingConnection())->setUser($user)->setProvider($provider);
            $this->em->persist($connection);
        }

        return $connection;
    }

    private function safePath(string $path): string
    {
        return str_starts_with($path, '/') && !str_starts_with($path, '//') ? substr($path, 0, 180) : '/medecin/consultations';
    }
}
