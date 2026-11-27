<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\TrustedDevice;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Registre des appareils de confiance, indépendant des sessions.
 *
 * Une session peut être révoquée sans que la confiance disparaisse, et une
 * nouvelle session créée depuis le même appareil hérite de cette confiance.
 */
final class TrustedDeviceService
{
    private const DEFAULT_DAYS = 180;

    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    /**
     * @param array{fingerprint?: ?string, signal?: ?string, secretHash?: ?string, label?: ?string, browser?: ?string, os?: ?string, deviceType?: ?string, city?: ?string, country?: ?string} $device
     */
    public function trust(User $user, array $device, int $days = self::DEFAULT_DAYS): TrustedDevice
    {
        $fingerprint = $this->normalizeHash($device['fingerprint'] ?? null);
        $signal = $this->normalizeHash($device['signal'] ?? null);
        $secretHash = $this->normalizeHash($device['secretHash'] ?? null);
        $repository = $this->em->getRepository(TrustedDevice::class);

        $existing = null;
        if ($fingerprint !== null) {
            $existing = $repository->findOneBy(['user' => $user, 'fingerprint' => $fingerprint]);
        }
        if ($existing === null && $signal !== null) {
            $existing = $repository->findOneBy(['user' => $user, 'signal' => $signal]);
        }

        $now = new \DateTimeImmutable();
        $record = $existing ?? new TrustedDevice();
        if ($existing === null) {
            $record->setUser($user);
        } else {
            // Un appareil révoqué peut être de nouveau approuvé explicitement.
            $record->setRevokedAt(null);
        }

        $label = trim((string) ($device['label'] ?? ''));
        $record
            ->setFingerprint($fingerprint)
            ->setSignal($signal)
            ->setTrustSecretHash($secretHash)
            ->setLabel($label !== '' ? mb_substr($label, 0, 180) : 'Appareil de confiance')
            ->setBrowser($this->truncate($device['browser'] ?? null, 60))
            ->setOs($this->truncate($device['os'] ?? null, 60))
            ->setDeviceType($this->truncate($device['deviceType'] ?? null, 20))
            ->setCity($this->truncate($device['city'] ?? null, 120))
            ->setCountry($this->truncate($device['country'] ?? null, 120))
            ->setLastSeenAt($now)
            ->setExpiresAt($now->modify(sprintf('+%d days', max(1, $days))));

        $this->em->persist($record);
        $this->em->flush();

        return $record;
    }

    public function isTrusted(
        User $user,
        ?string $fingerprint,
        ?string $signal = null,
        ?string $secretHash = null,
    ): bool {
        $fingerprint = $this->normalizeHash($fingerprint);
        $signal = $this->normalizeHash($signal);
        $secretHash = $this->normalizeHash($secretHash);

        // Le secret remis en cookie HttpOnly est obligatoire : sans lui,
        // rejouer le User-Agent suffirait à contourner la MFA.
        if ($secretHash === null || ($fingerprint === null && $signal === null)) {
            return false;
        }

        $repository = $this->em->getRepository(TrustedDevice::class);
        $records = [];
        if ($fingerprint !== null) {
            $records = $repository->findBy(['user' => $user, 'fingerprint' => $fingerprint]);
        }
        if ($records === [] && $signal !== null) {
            $records = $repository->findBy(['user' => $user, 'signal' => $signal]);
        }

        foreach ($records as $record) {
            $stored = $record->getTrustSecretHash();
            if ($record->isActive()
                && $stored !== null
                && hash_equals($stored, $secretHash)) {
                $record->setLastSeenAt(new \DateTimeImmutable());
                return true;
            }
        }

        return false;
    }

    /** @return list<array<string, mixed>> */
    public function list(User $user): array
    {
        $records = $this->em->getRepository(TrustedDevice::class)->findBy(['user' => $user], ['lastSeenAt' => 'DESC']);
        $now = new \DateTimeImmutable();

        return array_map(static function (TrustedDevice $record) use ($now): array {
            return [
                'id' => $record->getId(),
                'label' => $record->getLabel(),
                'browser' => $record->getBrowser(),
                'os' => $record->getOs(),
                'deviceType' => $record->getDeviceType(),
                'city' => $record->getCity(),
                'country' => $record->getCountry(),
                'createdAt' => $record->getCreatedAt()->format(DATE_ATOM),
                'lastSeenAt' => $record->getLastSeenAt()->format(DATE_ATOM),
                'expiresAt' => $record->getExpiresAt()->format(DATE_ATOM),
                'active' => $record->isActive(),
                'expired' => $record->getExpiresAt() <= $now,
            ];
        }, $records);
    }

    public function revoke(User $user, int $id): bool
    {
        $record = $this->em->getRepository(TrustedDevice::class)->findOneBy(['id' => $id, 'user' => $user]);
        if (!$record instanceof TrustedDevice) {
            return false;
        }
        $record->revoke();
        $this->em->flush();

        return true;
    }

    public function revokeAll(User $user): int
    {
        $records = $this->em->getRepository(TrustedDevice::class)->findBy(['user' => $user, 'revokedAt' => null]);
        foreach ($records as $record) {
            $record->revoke();
        }
        $this->em->flush();

        return count($records);
    }

    private function normalizeHash(?string $value): ?string
    {
        if (!is_string($value) || preg_match('/^[a-f0-9]{64}$/i', $value) !== 1) {
            return null;
        }
        return strtolower($value);
    }

    private function truncate(?string $value, int $length): ?string
    {
        if ($value === null || trim($value) === '') {
            return null;
        }
        return mb_substr(trim($value), 0, $length);
    }
}
