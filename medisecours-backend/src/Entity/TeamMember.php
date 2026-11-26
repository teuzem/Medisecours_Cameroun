<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Membre de l'équipe présenté sur la page « À propos ».
 *
 * Les liens sociaux sont validés et enregistrés par l'administration ; la
 * liste publique ne renvoie que les fiches actives.
 */
#[ORM\Entity]
#[ORM\Table(name: 'team_member')]
#[ORM\Index(columns: ['active', 'display_order'], name: 'idx_team_member_visible')]
class TeamMember
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 140)]
    private string $fullName = '';

    #[ORM\Column(length: 160)]
    private string $role = '';

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $bio = null;

    #[ORM\Column(length: 500, nullable: true)]
    private ?string $photo = null;

    /** Position CSS de la photo dans le cadre (object-position). */
    #[ORM\Column(length: 40, options: ['default' => 'center'])]
    private string $photoPosition = 'center';

    /** @var array<string, string> */
    #[ORM\Column(type: 'json', options: ['default' => '{}'])]
    private array $socialLinks = [];

    #[ORM\Column(options: ['default' => 0])]
    private int $displayOrder = 0;

    #[ORM\Column(options: ['default' => false])]
    private bool $isFounder = false;

    #[ORM\Column(options: ['default' => true])]
    private bool $active = true;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $updatedAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getFullName(): string { return $this->fullName; }
    public function setFullName(string $fullName): static { $this->fullName = $fullName; return $this; }
    public function getRole(): string { return $this->role; }
    public function setRole(string $role): static { $this->role = $role; return $this; }
    public function getBio(): ?string { return $this->bio; }
    public function setBio(?string $bio): static { $this->bio = $bio; return $this; }
    public function getPhoto(): ?string { return $this->photo; }
    public function setPhoto(?string $photo): static { $this->photo = $photo; return $this; }
    public function getPhotoPosition(): string { return $this->photoPosition; }
    public function setPhotoPosition(string $photoPosition): static { $this->photoPosition = $photoPosition; return $this; }
    /** @return array<string, string> */
    public function getSocialLinks(): array { return $this->socialLinks; }
    /** @param array<string, string> $socialLinks */
    public function setSocialLinks(array $socialLinks): static { $this->socialLinks = $socialLinks; return $this; }
    public function getDisplayOrder(): int { return $this->displayOrder; }
    public function setDisplayOrder(int $displayOrder): static { $this->displayOrder = $displayOrder; return $this; }
    public function isFounder(): bool { return $this->isFounder; }
    public function setIsFounder(bool $isFounder): static { $this->isFounder = $isFounder; return $this; }
    public function isActive(): bool { return $this->active; }
    public function setActive(bool $active): static { $this->active = $active; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getUpdatedAt(): ?\DateTimeImmutable { return $this->updatedAt; }
    public function touch(): static { $this->updatedAt = new \DateTimeImmutable(); return $this; }
}
