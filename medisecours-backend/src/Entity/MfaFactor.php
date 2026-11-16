<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity]
#[ORM\Table(name: 'mfa_factor')]
#[ORM\Index(columns: ['user_id'], name: 'idx_mfa_factor_user')]
class MfaFactor
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(length: 80, nullable: true)]
    private ?string $friendlyName = null;

    /** Secret TOTP chiffré en AES-256-GCM (base64 : iv || tag || ciphertext). */
    #[ORM\Column(type: 'text')]
    private string $secretEncrypted;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $verifiedAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $lastUsedAt = null;

    /** Compteur TOTP déjà consommé, protège contre la rejouabilité. */
    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $lastCounter = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(User $user): static { $this->user = $user; return $this; }
    public function getFriendlyName(): ?string { return $this->friendlyName; }
    public function setFriendlyName(?string $friendlyName): static { $this->friendlyName = $friendlyName; return $this; }
    public function getSecretEncrypted(): string { return $this->secretEncrypted; }
    public function setSecretEncrypted(string $secretEncrypted): static { $this->secretEncrypted = $secretEncrypted; return $this; }
    public function getVerifiedAt(): ?\DateTimeImmutable { return $this->verifiedAt; }
    public function setVerifiedAt(?\DateTimeImmutable $verifiedAt): static { $this->verifiedAt = $verifiedAt; return $this; }
    public function isVerified(): bool { return $this->verifiedAt !== null; }
    public function getLastUsedAt(): ?\DateTimeImmutable { return $this->lastUsedAt; }
    public function setLastUsedAt(?\DateTimeImmutable $lastUsedAt): static { $this->lastUsedAt = $lastUsedAt; return $this; }
    public function getLastCounter(): ?int { return $this->lastCounter; }
    public function setLastCounter(?int $lastCounter): static { $this->lastCounter = $lastCounter; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
}
