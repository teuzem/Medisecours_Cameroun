<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\PasswordHistory;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

/** Empêche la réutilisation des derniers mots de passe du compte. */
final class PasswordHistoryService
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly UserPasswordHasherInterface $passwordHasher,
    ) {
    }

    /** Le nouveau mot de passe figure-t-il dans les derniers mots de passe utilisés ? */
    public function isReused(User $user, string $plainPassword): bool
    {
        $entries = $this->entityManager->getRepository(PasswordHistory::class)->findBy(
            ['user' => $user],
            ['createdAt' => 'DESC'],
            PasswordHistory::KEEP
        );

        foreach ($entries as $entry) {
            if ($this->passwordHasher->isPasswordValid($user, $plainPassword, $entry->getPasswordHash())) {
                return true;
            }
        }

        return false;
    }

    /** Enregistre le hash du nouveau mot de passe et purge les plus anciens. */
    public function record(User $user, string $passwordHash): void
    {
        $this->entityManager->persist((new PasswordHistory())->setUser($user)->setPasswordHash($passwordHash));
        $this->entityManager->flush();

        $ids = $this->entityManager->createQuery(
            'SELECT h.id FROM App\Entity\PasswordHistory h WHERE h.user = :user ORDER BY h.createdAt DESC'
        )->setParameter('user', $user)->getSingleColumnResult();

        $excess = array_slice($ids, PasswordHistory::KEEP);
        if ($excess !== []) {
            $this->entityManager->createQuery('DELETE App\Entity\PasswordHistory h WHERE h.id IN (:ids)')
                ->setParameter('ids', $excess)
                ->execute();
        }
    }
}
