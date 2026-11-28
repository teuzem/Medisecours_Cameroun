<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Réponse d'un contact à un événement partagé. */
#[ORM\Entity]
#[ORM\Table(name: 'participation_evenement')]
#[ORM\UniqueConstraint(name: 'UNIQ_PARTICIPATION_EVENEMENT', columns: ['evenement_id', 'user_id'])]
class ParticipationEvenement
{
    public const STATUT_OUI = 'OUI';
    public const STATUT_NON = 'NON';
    public const STATUT_PEUT_ETRE = 'PEUT_ETRE';
    public const STATUTS = [self::STATUT_OUI, self::STATUT_NON, self::STATUT_PEUT_ETRE];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: EvenementPartage::class)]
    #[ORM\JoinColumn(name: 'evenement_id', nullable: false, onDelete: 'CASCADE')]
    private ?EvenementPartage $evenement = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(name: 'user_id', nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(length: 20)]
    private string $statut = self::STATUT_PEUT_ETRE;

    #[ORM\Column(name: 'updated_at')]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getEvenement(): ?EvenementPartage { return $this->evenement; }
    public function setEvenement(?EvenementPartage $evenement): static { $this->evenement = $evenement; return $this; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(?User $user): static { $this->user = $user; return $this; }
    public function getStatut(): string { return $this->statut; }
    public function setStatut(string $statut): static
    {
        $this->statut = in_array($statut, self::STATUTS, true) ? $statut : self::STATUT_PEUT_ETRE;
        $this->updatedAt = new \DateTimeImmutable();
        return $this;
    }
    public function getUpdatedAt(): \DateTimeImmutable { return $this->updatedAt; }
}
