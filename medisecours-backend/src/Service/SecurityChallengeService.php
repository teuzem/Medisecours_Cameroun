<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\SecurityChallenge;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;

/** Cycle de vie des défis de sécurité (tickets MFA, challenges WebAuthn). */
final class SecurityChallengeService
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    /** @return array{ticket: string, expiresAt: \DateTimeImmutable} */
    public function create(?User $user, string $purpose, ?string $challenge = null, int $ttlMinutes = 5): array
    {
        $ticket = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $expiresAt = new \DateTimeImmutable(sprintf('+%d minutes', $ttlMinutes));

        $entity = (new SecurityChallenge())
            ->setUser($user)
            ->setPurpose($purpose)
            ->setTokenHash(hash('sha256', $ticket))
            ->setChallenge($challenge)
            ->setExpiresAt($expiresAt);

        $this->entityManager->persist($entity);
        $this->entityManager->flush();

        return ['ticket' => $ticket, 'expiresAt' => $expiresAt];
    }

    /**
     * Charge un défi consommable. Le défi doit correspondre à l'un des usages
     * attendus, ne pas être expiré, consommé, ni avoir épuisé ses tentatives.
     *
     * @param list<string> $purposes
     */
    public function load(?string $ticket, array $purposes): ?SecurityChallenge
    {
        if (!is_string($ticket) || trim($ticket) === '' || $purposes === []) {
            return null;
        }

        $challenge = $this->entityManager->getRepository(SecurityChallenge::class)->findOneBy([
            'tokenHash' => hash('sha256', trim($ticket)),
        ]);

        if (!$challenge instanceof SecurityChallenge) {
            return null;
        }
        if (!in_array($challenge->getPurpose(), $purposes, true)) {
            return null;
        }
        if (!$challenge->isConsumable()) {
            return null;
        }

        return $challenge;
    }

    public function fail(SecurityChallenge $challenge): void
    {
        $attempts = $challenge->getAttempts() + 1;
        $challenge->setAttempts($attempts);
        if ($attempts >= 5) {
            $challenge->setUsedAt(new \DateTimeImmutable());
        }
        $this->entityManager->persist($challenge);
        $this->entityManager->flush();
    }

    /** Consomme le défi atomiquement. Retourne false s'il a déjà été utilisé. */
    public function consume(SecurityChallenge $challenge): bool
    {
        $now = new \DateTimeImmutable();
        $affected = $this->entityManager->createQuery(
            'UPDATE App\Entity\SecurityChallenge s SET s.usedAt = :now
             WHERE s.id = :id AND s.usedAt IS NULL AND s.expiresAt > :now AND s.attempts < 5'
        )->setParameter('now', $now)->setParameter('id', $challenge->getId())->execute();

        if ($affected === 1) {
            $challenge->setUsedAt($now);

            return true;
        }

        return false;
    }

    /** Remplace le challenge WebAuthn porté par un défi existant. */
    public function setChallenge(SecurityChallenge $challenge, string $webauthnChallenge): void
    {
        $challenge->setChallenge($webauthnChallenge);
        $this->entityManager->persist($challenge);
        $this->entityManager->flush();
    }
}
