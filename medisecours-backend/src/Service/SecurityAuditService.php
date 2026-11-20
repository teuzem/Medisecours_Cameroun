<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\SecurityAuditLog;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\Request;

/** Écrit des entrées dans le journal de sécurité du compte. */
final class SecurityAuditService
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly DeviceParser $deviceParser,
    ) {
    }

    /** @param array<string, mixed> $metadata */
    public function log(?User $user, string $action, ?Request $request = null, array $metadata = []): void
    {
        if (!$user instanceof User) {
            return;
        }

        $userAgent = $request?->headers->get('User-Agent');
        $parsed = $this->deviceParser->parse(is_string($userAgent) ? $userAgent : null);
        $ipAddress = $request?->getClientIp();
        $forwardedFor = $request?->headers->get('X-Forwarded-For');
        $firstForwarded = is_string($forwardedFor) ? trim(explode(',', $forwardedFor)[0]) : '';
        if ($firstForwarded !== '' && filter_var($firstForwarded, FILTER_VALIDATE_IP) !== false) {
            $ipAddress = $firstForwarded;
        }

        $entry = (new SecurityAuditLog())
            ->setUser($user)
            ->setAction($action)
            ->setIpAddress($ipAddress)
            ->setUserAgent(is_string($userAgent) ? mb_substr($userAgent, 0, 500) : null)
            ->setMetadata(array_merge([
            'device' => $parsed['detailedLabel'] ?? $parsed['label'],
            'deviceType' => $parsed['deviceType'],
            'browser' => $parsed['browser'],
            'browserVersion' => $parsed['browserVersion'],
            'os' => $parsed['os'],
            'osVersion' => $parsed['osVersion'],
            'deviceModel' => $parsed['deviceModel'],
            'deviceFingerprint' => $parsed['fingerprint'],
        ], $metadata));

        try {
            $this->entityManager->persist($entry);
            $this->entityManager->flush();
        } catch (\Throwable) {
            // Le journal ne doit jamais bloquer l'opération métier.
        }
    }
}
