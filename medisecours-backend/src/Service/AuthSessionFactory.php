<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Component\HttpFoundation\Request;

/**
 * Point d'entrée unique après vérification des identifiants :
 * - si la double authentification est active sur le compte, émet un ticket MFA
 *   (aucun JWT n'est délivré à ce stade) ;
 * - sinon, émet la session complète (JWT + refresh token + empreinte appareil)
 *   et déclenche journal et alertes de connexion.
 */
final class AuthSessionFactory
{
    public function __construct(
        private readonly JWTTokenManagerInterface $jwtManager,
        private readonly SessionService $sessionService,
        private readonly UserSerializer $userSerializer,
        private readonly MfaVerificationService $mfaVerification,
        private readonly SecurityChallengeService $challenges,
        private readonly SecurityAuditService $audit,
        private readonly SecurityMailerService $securityMailer,
        private readonly NotificationService $notifications,
        private readonly DeviceParser $deviceParser,
        private readonly GeoIpService $geoIp,
        private readonly WebSocketNotifier $notifier,
        private readonly EntityManagerInterface $entityManager,
        private readonly TrustedDeviceService $trustedDevices,
    ) {
    }

    /**
     * Construit la réponse de connexion.
     *
     * @return array{mfaRequired: true, mfaTicket: string, mfaExpiresAt: int, mfaMethods: array<string, mixed>}|array{token: string, user: array<string, mixed>, cookies: list<\Symfony\Component\HttpFoundation\Cookie>}
     */
    public function buildLoginResult(User $user, Request $request): array
    {
        $userAgent = $request->headers->get('User-Agent');
        $rawSignal = $request->headers->get('x-device-signal');
        $signal = is_string($rawSignal) && preg_match('/^[a-f0-9]{64}$/i', $rawSignal) === 1
            ? strtolower($rawSignal)
            : null;
        $parsed = $this->deviceParser->parse(is_string($userAgent) ? $userAgent : null, $signal);
        $rawSecret = $request->cookies->get('medisecours_trusted_device');
        $secretHash = is_string($rawSecret) && preg_match('/^[a-f0-9]{64}$/i', $rawSecret) === 1
            ? hash('sha256', strtolower($rawSecret))
            : null;
        $deviceTrusted = $this->trustedDevices->isTrusted($user, $parsed['fingerprint'] ?? null, $signal, $secretHash);

        // Un appareil déjà approuvé ne repasse pas par la double authentification :
        // c'est le comportement attendu d'un appareil de confiance.
        if ($this->mfaVerification->isEnabled($user) && !$deviceTrusted) {
            $challenge = $this->challenges->create($user, \App\Entity\SecurityChallenge::PURPOSE_MFA_LOGIN);
            $this->audit->log($user, 'mfa_challenged', $request);

            return [
                'mfaRequired' => true,
                'mfaTicket' => $challenge['ticket'],
                'mfaExpiresAt' => $challenge['expiresAt']->getTimestamp(),
                'mfaMethods' => $this->mfaVerification->methodsFor($user, $this->securityMailer->isEnabled()),
            ];
        }

        if ($deviceTrusted) {
            $this->audit->log($user, 'trusted_device_login', $request);
        }

        return $this->issueFullSession($user, $request);
    }

    /**
     * Émet la session complète (appelé après mot de passe OU après seconde
     * étape MFA validée). Déclenche journal et notifications.
     *
     * @return array{token: string, user: array<string, mixed>, cookies: list<\Symfony\Component\HttpFoundation\Cookie>}
     */
    public function issueFullSession(User $user, Request $request, ?string $auditAction = null): array
    {
        $device = $this->sessionService->deviceFromRequest($request, $this->deviceParser);
        $geo = $this->geoIp->locate($device['ipAddress'] ?? null);
        $device['city'] = $geo['city'];
        $device['country'] = $geo['country'];
        $device['countryCode'] = $geo['countryCode'];
        $newDevice = !$this->seenDevice(
            $user,
            $device['deviceFingerprint'] ?? null,
            $device['userAgent'] ?? null,
        );

        $user->resetFailedLogins();

        $jwt = $this->jwtManager->create($user);
        $refresh = $this->sessionService->createRefreshSession($user, null, $device);
        $this->entityManager->flush();

        $this->audit->log($user, $auditAction ?? 'login', $request, [
            'newDevice' => $newDevice,
            'device' => $device['detailedLabel'] ?? null,
            'deviceFingerprint' => $device['deviceFingerprint'] ?? null,
            'city' => $device['city'] ?? null,
            'country' => $device['country'] ?? null,
        ]);
        $this->notifyLogin($user, $device, $newDevice);

        // Temps réel : l'écran Sécurité ouvert sur un autre appareil se
        // rafraîchit dès qu'une nouvelle connexion est enregistrée.
        try {
            $this->notifier->notifyConversation('', 'device_connected', [
                'at' => (new \DateTimeImmutable())->format('c'),
                'device' => $device['detailedLabel'] ?? ($device['browser'] ?? 'Appareil') . ' sur ' . ($device['os'] ?? 'inconnu'),
                'city' => $device['city'] ?? null,
                'country' => $device['country'] ?? null,
                'newDevice' => $newDevice,
            ], [(string) $user->getId()]);
        } catch (\Throwable) {
            // Le WebSocket est un confort : le polling de la page Sécurité suffit.
        }

        return [
            'token' => $jwt,
            'user' => $this->userSerializer->serialize($user),
            'cookies' => [
                $this->sessionService->accessCookie($jwt),
                $refresh['cookie'],
            ],
        ];
    }

    /**
     * Un appareil est reconnu par son empreinte stable (UA normalisé sans
     * versions + navigateur + OS + type + modèle), avec repli sur l'UA exact
     * pour les anciennes sessions. L'adresse IP n'est pas utilisée : un même
     * appareil change de réseau (4G, Wi-Fi, bureau).
     */
    private function seenDevice(User $user, ?string $fingerprint, ?string $userAgent): bool
    {
        if ($fingerprint === null && ($userAgent === null || $userAgent === '')) {
            return true; // empreinte inexploitable : ne pas déclencher d'alerte à tort
        }
        $since = new \DateTimeImmutable('-180 days');
        $qb = $this->entityManager->createQueryBuilder();
        $qb->select('COUNT(t.id)')
            ->from(\App\Entity\RefreshToken::class, 't')
            ->where('t.user = :user')
            ->andWhere('t.createdAt > :since')
            ->setParameter('user', $user)
            ->setParameter('since', $since);
        if ($fingerprint !== null) {
            $qb->andWhere('t.deviceFingerprint = :fingerprint')->setParameter('fingerprint', $fingerprint);
        } else {
            $qb->andWhere('t.userAgent = :ua')->setParameter('ua', $userAgent);
        }

        return (int) $qb->getQuery()->getSingleScalarResult() > 0;
    }

    /**
     * @param array{userAgent?: ?string, ipAddress?: ?string, deviceType?: ?string, browser?: ?string, os?: ?string, browserVersion?: ?string, osVersion?: ?string, deviceModel?: ?string, deviceFingerprint?: ?string, detailedLabel?: string, city?: ?string, country?: ?string, countryCode?: ?string} $device
     */
    private function notifyLogin(User $user, array $device, bool $newDevice): void
    {
        $what = is_string($device['detailedLabel'] ?? null) && $device['detailedLabel'] !== ''
            ? $device['detailedLabel']
            : (($device['browser'] ?? 'Navigateur inconnu') . ' sur ' . ($device['os'] ?? 'système inconnu'));

        // 1) Notification in-app + push : indépendante de la configuration mail.
        //    Même si Brevo/Resend sont indisponibles, l'utilisateur est prévenu.
        $securityHref = SecurityUrl::for($user);
        try {
            $this->notifications->create(
                $user,
                'security_login',
                $newDevice ? 'Connexion depuis un nouvel appareil' : 'Connexion à votre compte',
                $what . ' · ' . (new \DateTimeImmutable())->format('d/m/Y à H:i')
                    . ($device['city'] ?? null ? ' · ' . $device['city'] : ''),
                $securityHref,
                ['tag' => 'login-' . substr(md5($what), 0, 16), 'requireInteraction' => $newDevice, 'url' => $securityHref],
            );
        } catch (\Throwable) {
            // La notification ne doit jamais bloquer la connexion.
        }

        try {
            $settings = $this->mfaVerification->settingsFor($user);
            $context = [
                'browser' => $device['browser'] ?? 'Inconnu',
                'browserVersion' => $device['browserVersion'] ?? null,
                'os' => $device['os'] ?? 'Inconnu',
                'osVersion' => $device['osVersion'] ?? null,
                'deviceType' => $device['deviceType'] ?? null,
                'deviceModel' => $device['deviceModel'] ?? null,
                'deviceLabel' => $device['detailedLabel'] ?? null,
                'ip' => $device['ipAddress'] ?? null,
                'city' => $device['city'] ?? null,
                'country' => $device['country'] ?? null,
                'countryCode' => $device['countryCode'] ?? null,
                'at' => new \DateTimeImmutable(),
            ];
            if ($newDevice && $settings->isNewDeviceAlerts()) {
                $this->securityMailer->alertNewDevice($user, $context, true);
            } elseif ($settings->isLoginNotifications()) {
                $this->securityMailer->alertNewDevice($user, $context, false);
            }
        } catch (\Throwable) {
            // Les notifications ne doivent jamais bloquer la connexion.
        }
    }
}
