<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\BackupCode;
use App\Entity\MfaFactor;
use App\Entity\User;
use App\Entity\UserSecurityKey;
use App\Entity\UserSecuritySettings;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Logique partagée de la double authentification : état du compte,
 * vérification des codes TOTP et des codes de récupération, génération.
 */
final class MfaVerificationService
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly TotpService $totpService,
        private readonly SecurityCryptoService $crypto,
    ) {
    }

    public function settingsFor(User $user): UserSecuritySettings
    {
        $settings = $this->entityManager->getRepository(UserSecuritySettings::class)->findOneBy(['user' => $user]);
        if ($settings instanceof UserSecuritySettings) {
            return $settings;
        }

        $settings = (new UserSecuritySettings())->setUser($user);
        try {
            $this->entityManager->persist($settings);
            $this->entityManager->flush();
        } catch (\Throwable) {
            // Deux requêtes concurrentes peuvent tenter la création en même temps :
            // la contrainte d'unicité tranche. On relit la ligne gagnante si possible,
            // sinon on sert des valeurs par défaut transitoires pour cette réponse.
            try {
                $existing = $this->entityManager->getRepository(UserSecuritySettings::class)->findOneBy(['user' => $user]);
                if ($existing instanceof UserSecuritySettings) {
                    return $existing;
                }
            } catch (\Throwable) {
                // L'EntityManager est fermé : on retourne les valeurs par défaut.
            }
        }

        return $settings;
    }

    /** @return list<MfaFactor> */
    public function verifiedTotpFactors(User $user): array
    {
        $factors = $this->entityManager->getRepository(MfaFactor::class)->findBy(['user' => $user]);

        return array_values(array_filter($factors, static fn (MfaFactor $factor) => $factor->isVerified()));
    }

    public function passkeyCount(User $user): int
    {
        return (int) $this->entityManager->createQuery(
            'SELECT COUNT(k.id) FROM App\Entity\UserSecurityKey k WHERE k.user = :user'
        )->setParameter('user', $user)->getSingleScalarResult();
    }

    public function recoveryCodesRemaining(User $user): int
    {
        return (int) $this->entityManager->createQuery(
            'SELECT COUNT(c.id) FROM App\Entity\BackupCode c WHERE c.user = :user AND c.isUsed = false'
        )->setParameter('user', $user)->getSingleScalarResult();
    }

    public function isEnabled(User $user): bool
    {
        return $this->verifiedTotpFactors($user) !== [] || $this->passkeyCount($user) > 0;
    }

    /** @return array{enabled: bool, factors: list<array<string, mixed>>, passkeys: int, recoveryCodes: array{remaining: int, generatedAt: ?string}, backupCodesGeneratedAt: ?string} */
    public function status(User $user): array
    {
        $settings = $this->settingsFor($user);
        $factors = $this->verifiedTotpFactors($user);
        $remaining = $this->recoveryCodesRemaining($user);
        $passkeys = $this->passkeyCount($user);

        return [
            'enabled' => $factors !== [] || $passkeys > 0,
            'factors' => array_map(static fn (MfaFactor $factor) => [
                'id' => $factor->getId(),
                'friendlyName' => $factor->getFriendlyName() ?? 'Application d\'authentification',
                'createdAt' => $factor->getCreatedAt()->format(DATE_ATOM),
                'lastUsedAt' => $factor->getLastUsedAt()?->format(DATE_ATOM),
            ], $factors),
            'passkeys' => $passkeys,
            'recoveryCodes' => [
                'remaining' => $remaining,
                'generatedAt' => $settings->getBackupCodesGeneratedAt()?->format(DATE_ATOM),
            ],
        ];
    }

    /**
     * Vérifie un code TOTP contre n'importe quel facteur vérifié du compte.
     * Consomme le compteur (anti-rejeu) en cas de succès.
     *
     * @return array{ok: bool, factorId: ?int}
     */
    public function verifyTotp(User $user, string $code): array
    {
        foreach ($this->verifiedTotpFactors($user) as $factor) {
            try {
                $secret = $this->crypto->decrypt($factor->getSecretEncrypted());
            } catch (\Throwable) {
                continue;
            }
            $counter = $this->totpService->verify($secret, $code, 1, $factor->getLastCounter());
            if ($counter === null) {
                continue;
            }
            $factor->setLastUsedAt(new \DateTimeImmutable());
            $factor->setLastCounter($counter);
            $this->entityManager->persist($factor);
            $this->entityManager->flush();

            return ['ok' => true, 'factorId' => $factor->getId()];
        }

        return ['ok' => false, 'factorId' => null];
    }

    /** Vérifie un code de récupération (usage unique). */
    public function verifyRecoveryCode(User $user, string $code): bool
    {
        $normalized = strtoupper(preg_replace('/[^A-Z0-9]/', '', $code) ?? '');
        if (strlen($normalized) !== 12) {
            return false;
        }
        $hash = hash('sha256', $normalized);

        $affected = $this->entityManager->createQuery(
            'UPDATE App\Entity\BackupCode c SET c.isUsed = true, c.usedAt = :now
             WHERE c.user = :user AND c.codeHash = :hash AND c.isUsed = false'
        )->setParameter('now', new \DateTimeImmutable())
          ->setParameter('user', $user)
          ->setParameter('hash', $hash)
          ->execute();

        return $affected === 1;
    }

    /**
     * Génère 10 codes de récupération, invalide les précédents.
     *
     * @return array{codes: list<string>, generatedAt: \DateTimeImmutable}
     */
    public function generateRecoveryCodes(User $user): array
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $codes = [];
        for ($i = 0; $i < 10; $i++) {
            $raw = '';
            for ($j = 0; $j < 12; $j++) {
                $raw .= $alphabet[random_int(0, strlen($alphabet) - 1)];
            }
            $codes[] = substr($raw, 0, 4) . '-' . substr($raw, 4, 4) . '-' . substr($raw, 8);
        }

        $generatedAt = new \DateTimeImmutable();
        $this->entityManager->wrapInTransaction(function (EntityManagerInterface $em) use ($user, $codes, $generatedAt): void {
            $em->createQuery('DELETE App\Entity\BackupCode c WHERE c.user = :user')
                ->setParameter('user', $user)
                ->execute();
            foreach ($codes as $code) {
                $normalized = strtoupper(preg_replace('/[^A-Z0-9]/', '', $code) ?? '');
                $em->persist((new BackupCode())->setUser($user)->setCodeHash(hash('sha256', $normalized)));
            }
            $settings = $this->settingsFor($user);
            $settings->setBackupCodesGeneratedAt($generatedAt);
            $em->persist($settings);
        });

        return ['codes' => $codes, 'generatedAt' => $generatedAt];
    }

    /** @return array<string, mixed> */
    public function methodsFor(User $user, bool $emailAvailable): array
    {
        $factors = $this->verifiedTotpFactors($user);

        return [
            'totp' => array_map(static fn (MfaFactor $factor) => [
                'id' => $factor->getId(),
                'friendlyName' => $factor->getFriendlyName() ?? 'Application d\'authentification',
            ], $factors),
            'passkey' => $this->passkeyCount($user) > 0,
            'recovery' => $this->recoveryCodesRemaining($user) > 0,
            'email' => $emailAvailable,
        ];
    }
}
