<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\RefreshToken;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Cookie;

/**
 * Cycle de vie des sessions web : rotation des refresh tokens par famille,
 * empreinte d'appareil, révocation et confiance par famille.
 */
final class SessionService
{
    private const ACCESS_COOKIE = 'medisecours_access';
    private const REFRESH_COOKIE = 'medisecours_refresh';

    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        #[Autowire('%kernel.environment%')] private readonly string $environment,
        private readonly TrustedDeviceService $trustedDevices,
    )
    {
    }

    /**
     * Crée une session de rafraîchissement. $device transporte l'empreinte
     * de l'appareil émetteur (userAgent, ipAddress, deviceType, browser, os,
     * versions, modèle, empreinte, ville/pays) ; lors d'une rotation, elle est
     * copiée depuis le token remplacé.
     *
     * @param array{userAgent?: ?string, ipAddress?: ?string, deviceType?: ?string, browser?: ?string, os?: ?string, browserVersion?: ?string, osVersion?: ?string, deviceModel?: ?string, deviceFingerprint?: ?string, city?: ?string, country?: ?string, countryCode?: ?string, lastActiveAt?: ?\DateTimeImmutable, isTrusted?: bool} $device
     * @return array{token: string, cookie: Cookie}
     */
    public function createRefreshSession(User $user, ?string $family = null, array $device = []): array
    {
        $plainToken = bin2hex(random_bytes(48));
        $now = new \DateTimeImmutable();
        $refreshToken = (new RefreshToken())
            ->setUser($user)
            ->setTokenHash(hash('sha256', $plainToken))
            ->setFamily($family ?? bin2hex(random_bytes(32)))
            ->setExpiresAt(new \DateTimeImmutable('+30 days'))
            ->setUserAgent($this->nullableTruncate($device['userAgent'] ?? null, 600))
            ->setIpAddress($this->nullableTruncate($device['ipAddress'] ?? null, 45))
            ->setDeviceType($this->nullableTruncate($device['deviceType'] ?? null, 20))
            ->setBrowser($this->nullableTruncate($device['browser'] ?? null, 60))
            ->setOs($this->nullableTruncate($device['os'] ?? null, 60))
            ->setBrowserVersion($this->nullableTruncate($device['browserVersion'] ?? null, 30))
            ->setOsVersion($this->nullableTruncate($device['osVersion'] ?? null, 30))
            ->setDeviceModel($this->nullableTruncate($device['deviceModel'] ?? null, 120))
            ->setDeviceFingerprint($this->nullableTruncate($device['deviceFingerprint'] ?? null, 64))
            ->setDeviceSignal($this->nullableTruncate($device['deviceSignal'] ?? null, 64))
            ->setCity($this->nullableTruncate($device['city'] ?? null, 120))
            ->setCountry($this->nullableTruncate($device['country'] ?? null, 120))
            ->setCountryCode($this->nullableTruncate($device['countryCode'] ?? null, 10))
            ->setLastActiveAt($device['lastActiveAt'] ?? $now)
            ->setIsTrusted(
                (bool) ($device['isTrusted'] ?? false)
                || $this->trustedDevices->isTrusted($user, $device['deviceFingerprint'] ?? null, $device['deviceSignal'] ?? null)
            );

        $this->entityManager->persist($refreshToken);

        return [
            'token' => $plainToken,
            'cookie' => $this->refreshCookie($plainToken),
        ];
    }

    public function findUsableRefreshToken(?string $plainToken): ?RefreshToken
    {
        $token = $this->findRefreshToken($plainToken);

        return $token instanceof RefreshToken && $token->isUsable() ? $token : null;
    }

    public function findRefreshToken(?string $plainToken): ?RefreshToken
    {
        if (!$plainToken) {
            return null;
        }

        $token = $this->entityManager->getRepository(RefreshToken::class)->findOneBy([
            'tokenHash' => hash('sha256', $plainToken),
        ]);

        return $token instanceof RefreshToken ? $token : null;
    }

    /** Empreinte d'appareil du token, pour la rotation. */
    /** @return array{userAgent?: ?string, ipAddress?: ?string, deviceType?: ?string, browser?: ?string, os?: ?string, browserVersion?: ?string, osVersion?: ?string, deviceModel?: ?string, deviceFingerprint?: ?string, city?: ?string, country?: ?string, countryCode?: ?string, lastActiveAt?: ?\DateTimeImmutable, isTrusted?: bool} */
    public function deviceFingerprint(RefreshToken $token): array
    {
        return [
            'userAgent' => $token->getUserAgent(),
            'ipAddress' => $token->getIpAddress(),
            'deviceType' => $token->getDeviceType(),
            'browser' => $token->getBrowser(),
            'os' => $token->getOs(),
            'browserVersion' => $token->getBrowserVersion(),
            'osVersion' => $token->getOsVersion(),
            'deviceModel' => $token->getDeviceModel(),
            'deviceFingerprint' => $token->getDeviceFingerprint(),
            'deviceSignal' => $token->getDeviceSignal(),
            'city' => $token->getCity(),
            'country' => $token->getCountry(),
            'countryCode' => $token->getCountryCode(),
            'lastActiveAt' => new \DateTimeImmutable(),
            'isTrusted' => $token->isTrusted(),
        ];
    }

    /** Empreinte d'appareil depuis la requête courante. */
    /** @return array{userAgent?: ?string, ipAddress?: ?string, deviceType?: ?string, browser?: ?string, os?: ?string, browserVersion?: ?string, osVersion?: ?string, deviceModel?: ?string, deviceFingerprint?: ?string, deviceSignal?: ?string, detailedLabel?: string} */
    public function deviceFromRequest(\Symfony\Component\HttpFoundation\Request $request, DeviceParser $parser): array
    {
        $userAgent = $request->headers->get('User-Agent');
        $rawSignal = $request->headers->get('X-Device-Signal');
        $deviceSignal = is_string($rawSignal) && preg_match('~^[a-f0-9]{64}$~i', $rawSignal) === 1 ? strtolower($rawSignal) : null;
        $parsed = $parser->parse(is_string($userAgent) ? $userAgent : null, $deviceSignal);

        $forwardedFor = $request->headers->get('X-Forwarded-For');
        $clientIp = $request->getClientIp();
        $firstForwarded = is_string($forwardedFor) ? trim(explode(',', $forwardedFor)[0]) : '';
        if ($firstForwarded !== '' && filter_var($firstForwarded, FILTER_VALIDATE_IP) !== false) {
            $clientIp = $firstForwarded; // derrière le proxy Next/Coolify, getClientIp() renvoie l'IP interne
        }

        return [
            'userAgent' => is_string($userAgent) ? $userAgent : null,
            'ipAddress' => $clientIp,
            'deviceType' => $parsed['deviceType'],
            'browser' => $parsed['browser'],
            'os' => $parsed['os'],
            'browserVersion' => $parsed['browserVersion'],
            'osVersion' => $parsed['osVersion'],
            'deviceModel' => $parsed['deviceModel'],
            'deviceFingerprint' => $parsed['fingerprint'],
            'deviceSignal' => $deviceSignal,
            'detailedLabel' => $parsed['detailedLabel'],
        ];
    }

    public function revokeFamily(string $family): void
    {
        $tokens = $this->entityManager->getRepository(RefreshToken::class)->findBy(['family' => $family]);
        foreach ($tokens as $token) {
            $token->revoke();
        }
    }

    public function revokeUserSessions(User $user): void
    {
        $tokens = $this->entityManager->getRepository(RefreshToken::class)->findBy([
            'user' => $user,
            'revokedAt' => null,
        ]);
        foreach ($tokens as $token) {
            $token->revoke();
        }
    }

    /**
     * Révoque toutes les familles actives de l'utilisateur sauf $currentFamily.
     * Retourne le nombre de familles révoquées.
     */
    public function revokeOtherFamilies(User $user, ?string $currentFamily): int
    {
        $tokens = $this->entityManager->getRepository(RefreshToken::class)->findBy([
            'user' => $user,
            'revokedAt' => null,
        ]);
        $families = [];
        foreach ($tokens as $token) {
            if ($currentFamily !== null && $token->getFamily() === $currentFamily) {
                continue;
            }
            $families[$token->getFamily()] = true;
        }
        foreach (array_keys($families) as $family) {
            $this->revokeFamily($family);
        }

        return count($families);
    }

    /** Révoque une famille précise si elle appartient à l'utilisateur. */
    public function revokeFamilyForUser(User $user, string $family): bool
    {
        $tokens = $this->entityManager->getRepository(RefreshToken::class)->findBy([
            'user' => $user,
            'family' => $family,
            'revokedAt' => null,
        ]);
        if ($tokens === []) {
            return false;
        }
        foreach ($tokens as $token) {
            $token->revoke();
        }

        return true;
    }

    /** Marque toute une famille comme fiable (ou non). Retourne le nombre de tokens mis à jour. */
    public function setFamilyTrusted(User $user, string $family, bool $trusted): int
    {
        $tokens = $this->entityManager->getRepository(RefreshToken::class)->findBy([
            'user' => $user,
            'family' => $family,
        ]);
        foreach ($tokens as $token) {
            $token->setIsTrusted($trusted);
        }

        return count($tokens);
    }

    /**
     * Familles actives de l'utilisateur, une entrée par famille (le token le plus récent).
     *
     * @return list<RefreshToken>
     */
    public function activeFamilies(User $user): array
    {
        $tokens = $this->entityManager->createQuery(
            'SELECT t FROM App\Entity\RefreshToken t
             WHERE t.user = :user AND t.revokedAt IS NULL AND t.expiresAt > :now
             ORDER BY t.createdAt DESC'
        )->setParameter('user', $user)->setParameter('now', new \DateTimeImmutable())->getResult();

        $byFamily = [];
        foreach ($tokens as $token) {
            $byFamily[$token->getFamily()][] = $token;
        }

        $families = [];
        foreach ($byFamily as $familyTokens) {
            // Le token le plus récent porte la métadonnée la plus à jour
            $families[] = $familyTokens[0];
        }

        return $families;
    }

    public function accessCookie(string $jwt): Cookie
    {
        return Cookie::create(self::ACCESS_COOKIE)
            ->withValue($jwt)
            ->withPath('/')
            ->withHttpOnly(true)
            ->withSecure($this->environment === 'prod')
            ->withSameSite(Cookie::SAMESITE_LAX)
            ->withExpires(new \DateTimeImmutable('+15 minutes'));
    }

    public function clearCookies(): array
    {
        return [
            Cookie::create(self::ACCESS_COOKIE)->withPath('/')->withHttpOnly(true)->withSecure($this->environment === 'prod')->withSameSite(Cookie::SAMESITE_LAX)->withExpires(1),
            Cookie::create(self::REFRESH_COOKIE)->withPath('/api/auth')->withHttpOnly(true)->withSecure($this->environment === 'prod')->withSameSite(Cookie::SAMESITE_LAX)->withExpires(1),
        ];
    }

    private function refreshCookie(string $token): Cookie
    {
        return Cookie::create(self::REFRESH_COOKIE)
            ->withValue($token)
            ->withPath('/api/auth')
            ->withHttpOnly(true)
            ->withSecure($this->environment === 'prod')
            ->withSameSite(Cookie::SAMESITE_LAX)
            ->withExpires(new \DateTimeImmutable('+30 days'));
    }

    private function nullableTruncate(?string $value, int $max): ?string
    {
        if ($value === null) {
            return null;
        }
        $trimmed = trim($value);
        if ($trimmed === '') {
            return null;
        }

        return mb_substr($trimmed, 0, $max);
    }
}
