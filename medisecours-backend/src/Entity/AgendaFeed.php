<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Jeton d'abonnement au flux calendrier (iCalendar) d'un utilisateur.
 *
 * Le flux exposé par /api/agenda/feed.ics?token=... regroupe les rappels
 * santé à venir (CPN, CPON, vaccinations) sur les 12 prochains mois. Il est
 * consommé par Google Agenda, Apple Calendar ou Outlook via l'option
 * "S'abonner depuis une URL". Le jeton est un identifiant non devinable et
 * peut être régénéré par l'utilisateur, ce qui invalide l'ancienne URL.
 */
#[ORM\Entity]
#[ORM\Table(name: 'agenda_feed')]
class AgendaFeed
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\OneToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, unique: true, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(length: 64, unique: true)]
    private string $token;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->token = bin2hex(random_bytes(32));
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getUser(): ?User
    {
        return $this->user;
    }

    public function setUser(?User $user): static
    {
        $this->user = $user;

        return $this;
    }

    public function getToken(): string
    {
        return $this->token;
    }

    public function regenerate(): static
    {
        $this->token = bin2hex(random_bytes(32));

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
