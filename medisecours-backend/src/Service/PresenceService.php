<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;
use App\Message\WebSocketNotification;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Messenger\MessageBusInterface;

/** Présence des utilisateurs, diffusée en temps réel aux contacts. */
final class PresenceService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessageBusInterface $bus,
    ) {
    }

    public function setOnline(User $user): void
    {
        $this->change($user, true);
    }

    public function setOffline(User $user): void
    {
        $this->change($user, false);
    }

    private function change(User $user, bool $online): void
    {
        $user->setEstEnLigne($online)->setDernierePresence(new \DateTimeImmutable());
        $this->em->flush();
        $this->bus->dispatch(new WebSocketNotification($online ? 'user_online' : 'user_offline', [
            'userId' => (string) $user->getId(),
            'statut' => $online ? 'online' : 'offline',
            'dernierePresence' => $user->getDernierePresence()?->format('c'),
        ]));
    }
}
