<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Clé d'accès (passkey / WebAuthn) enregistrée par l'utilisateur.
 * La clé publique est stockée au format PEM ( SubjectPublicKeyInfo ),
 * convertie depuis COSE lors de l'enregistrement.
 */
#[ORM\Entity]
#[ORM\Table(name: 'user_security_key')]
#[ORM\UniqueConstraint(name: 'UNIQ_SECURITY_KEY_CREDENTIAL', columns: ['credential_id'])]
#[ORM\Index(columns: ['user_id'], name: 'idx_user_security_key_user')]
class UserSecurityKey
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(length: 80)]
    private string $keyName = 'Ma clé d\'accès';

    /** Identifiant de credential WebAuthn, base64url. */
    #[ORM\Column(length: 255)]
    private string $credentialId;

    #[ORM\Column(type: 'text')]
    private string $publicKeyPem;

    #[ORM\Column(type: 'bigint')]
    private string $signCount = '0';

    /** @var list<string> */
    #[ORM\Column(type: 'json')]
    private array $transports = [];

    #[ORM\Column(length: 20, nullable: true)]
    private ?string $deviceType = null;

    #[ORM\Column]
    private bool $backedUp = false;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $lastUsedAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(User $user): static { $this->user = $user; return $this; }
    public function getKeyName(): string { return $this->keyName; }
    public function setKeyName(string $keyName): static { $this->keyName = $keyName; return $this; }
    public function getCredentialId(): string { return $this->credentialId; }
    public function setCredentialId(string $credentialId): static { $this->credentialId = $credentialId; return $this; }
    public function getPublicKeyPem(): string { return $this->publicKeyPem; }
    public function setPublicKeyPem(string $publicKeyPem): static { $this->publicKeyPem = $publicKeyPem; return $this; }
    public function getSignCount(): int { return (int) $this->signCount; }
    public function setSignCount(int|string $signCount): static { $this->signCount = (string) $signCount; return $this; }
    /** @return list<string> */
    public function getTransports(): array { return $this->transports; }
    /** @param list<string> $transports */
    public function setTransports(array $transports): static { $this->transports = array_values($transports); return $this; }
    public function getDeviceType(): ?string { return $this->deviceType; }
    public function setDeviceType(?string $deviceType): static { $this->deviceType = $deviceType; return $this; }
    public function isBackedUp(): bool { return $this->backedUp; }
    public function setBackedUp(bool $backedUp): static { $this->backedUp = $backedUp; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getLastUsedAt(): ?\DateTimeImmutable { return $this->lastUsedAt; }
    public function setLastUsedAt(?\DateTimeImmutable $lastUsedAt): static { $this->lastUsedAt = $lastUsedAt; return $this; }
}
