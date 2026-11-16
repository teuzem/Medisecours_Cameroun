<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Défi d'authentification à durée de vie courte :
 * - mfa_login : ticket délivré après le mot de passe, en attente du second facteur
 * - email_code : code à 6 chiffres envoyé par email (stocké haché dans challenge)
 * - webauthn_register : challenge d'enregistrement d'une clé d'accès
 * - passkey_login : challenge de connexion (avec ou sans ticket MFA)
 * Le ticket présenté au client est le token brut ; seule son empreinte SHA-256 est stockée.
 */
#[ORM\Entity]
#[ORM\Table(name: 'security_challenge')]
#[ORM\Index(columns: ['token_hash'], name: 'idx_security_challenge_token')]
#[ORM\Index(columns: ['user_id'], name: 'idx_security_challenge_user')]
class SecurityChallenge
{
    public const PURPOSE_MFA_LOGIN = 'mfa_login';
    public const PURPOSE_EMAIL_CODE = 'email_code';
    public const PURPOSE_WEBAUTHN_REGISTER = 'webauthn_register';
    public const PURPOSE_PASSKEY_LOGIN = 'passkey_login';
    public const PURPOSE_RECOVERY_EMAIL = 'recovery_email';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(length: 32)]
    private string $purpose;

    #[ORM\Column(length: 64, unique: true)]
    private string $tokenHash;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $challenge = null;

    #[ORM\Column]
    private int $attempts = 0;

    #[ORM\Column]
    private \DateTimeImmutable $expiresAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $usedAt = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->expiresAt = new \DateTimeImmutable('+5 minutes');
    }

    public function getId(): ?int { return $this->id; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(?User $user): static { $this->user = $user; return $this; }
    public function getPurpose(): string { return $this->purpose; }
    public function setPurpose(string $purpose): static { $this->purpose = $purpose; return $this; }
    public function getTokenHash(): string { return $this->tokenHash; }
    public function setTokenHash(string $tokenHash): static { $this->tokenHash = $tokenHash; return $this; }
    public function getChallenge(): ?string { return $this->challenge; }
    public function setChallenge(?string $challenge): static { $this->challenge = $challenge; return $this; }
    public function getAttempts(): int { return $this->attempts; }
    public function setAttempts(int $attempts): static { $this->attempts = $attempts; return $this; }
    public function getExpiresAt(): \DateTimeImmutable { return $this->expiresAt; }
    public function setExpiresAt(\DateTimeImmutable $expiresAt): static { $this->expiresAt = $expiresAt; return $this; }
    public function getUsedAt(): ?\DateTimeImmutable { return $this->usedAt; }
    public function setUsedAt(?\DateTimeImmutable $usedAt): static { $this->usedAt = $usedAt; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }

    public function isConsumable(): bool
    {
        return $this->usedAt === null
            && $this->expiresAt > new \DateTimeImmutable()
            && $this->attempts < 5;
    }
}
