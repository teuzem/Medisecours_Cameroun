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
        private readonly DeviceParser $deviceParser,
        private readonly EntityManagerInterface $entityManager,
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
        $parsed = $this->deviceParser->parse(is_string($userAgent) ? $userAgent : null);

        if ($this->mfaVerification->isEnabled($user)) {
            $challenge = $this->challenges->create($user, \App\Entity\SecurityChallenge::PURPOSE_MFA_LOGIN);
            $this->audit->log($user, 'mfa_challenged', $request);

            return [
                'mfaRequired' => true,
                'mfaTicket' => $challenge['ticket'],
                'mfaExpiresAt' => $challenge['expiresAt']->getTimestamp(),
                'mfaMethods' => $this->mfaVerification->methodsFor($user, $this->securityMailer->isEnabled()),
            ];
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
        $newDevice = !$this->seenDevice($user, $device['userAgent'] ?? null, $device['ipAddress'] ?? null);

        $user->resetFailedLogins();

        $jwt = $this->jwtManager->create($user);
        $refresh = $this->sessionService->createRefreshSession($user, null, $device);
        $this->entityManager->flush();

        $this->audit->log($user, $auditAction ?? 'login', $request, ['newDevice' => $newDevice]);
        $this->notifyLogin($user, $device, $newDevice);

        return [
            'token' => $jwt,
            'user' => $this->userSerializer->serialize($user),
            'cookies' => [
                $this->sessionService->accessCookie($jwt),
                $refresh['cookie'],
            ],
        ];
    }

    private function seenDevice(User $user, ?string $userAgent, ?string $ipAddress): bool
    {
        if ($userAgent === null || $userAgent === '') {
            return true; // empreinte inexploitable : ne pas déclencher d'alerte à tort
        }
        $since = new \DateTimeImmutable('-90 days');
        $qb = $this->entityManager->createQueryBuilder();
        $count = (int) $qb->select('COUNT(t.id)')
            ->from(\App\Entity\RefreshToken::class, 't')
            ->where('t.user = :user')
            ->andWhere('t.userAgent = :ua')
            ->andWhere('t.createdAt > :since')
            ->setParameter('user', $user)
            ->setParameter('ua', $userAgent)
            ->setParameter('since', $since)
            ->getQuery()
            ->getSingleScalarResult();

        return $count > 0;
    }

    /** @param array{userAgent?: ?string, ipAddress?: ?string, deviceType?: ?string, browser?: ?string, os?: ?string} $device */
    private function notifyLogin(User $user, array $device, bool $newDevice): void
    {
        try {
            $settings = $this->mfaVerification->settingsFor($user);
            if ($newDevice && $settings->isNewDeviceAlerts()) {
                $this->securityMailer->alertNewDevice($user, [
                    'browser' => $device['browser'] ?? 'Inconnu',
                    'os' => $device['os'] ?? 'Inconnu',
                    'ip' => $device['ipAddress'] ?? null,
                    'at' => new \DateTimeImmutable(),
                ], true);
            } elseif ($settings->isLoginNotifications()) {
                $this->securityMailer->alertNewDevice($user, [
                    'browser' => $device['browser'] ?? 'Inconnu',
                    'os' => $device['os'] ?? 'Inconnu',
                    'ip' => $device['ipAddress'] ?? null,
                    'at' => new \DateTimeImmutable(),
                ], false);
            }
        } catch (\Throwable) {
            // Les notifications ne doivent jamais bloquer la connexion.
        }
    }
}
