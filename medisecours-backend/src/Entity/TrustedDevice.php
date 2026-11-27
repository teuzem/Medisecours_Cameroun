<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Appareil de confiance mémorisé entre les sessions.
 *
 * Contrairement au drapeau `isTrusted` d'une famille de refresh tokens, cet
 * enregistrement survit à la révocation d'une session : c'est lui qui permet
 * de ne pas redemander la double authentification lors d'une connexion
 * ultérieure depuis le même appareil.
 */
#[ORM\Entity]
#[ORM\Table(name: 'trusted_device')]
#[ORM\Index(columns: ['user_id'], name: 'idx_trusted_device_user')]
#[ORM\Index(columns: ['fingerprint'], name: 'idx_trusted_device_fingerprint')]
class TrustedDevice
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    /** Empreinte stable calculée côté backend depuis le User-Agent. */
    #[ORM\Column(length: 64, nullable: true)]
    private ?string $fingerprint = null;

    /** Signal local envoyé par le navigateur, complément de l'empreinte. */
    #[ORM\Column(length: 64, nullable: true)]
    private ?string $signal = null;

    /**
     * Hash d'un secret à haute entropie remis par cookie HttpOnly lors de
     * l'approbation. La confiance exige ce secret : l'empreinte UA seule est
     * reproductible par un attaquant et ne doit jamais court-circuiter la MFA.
     */
    #[ORM\Column(length: 64, nullable: true)]
    private ?string $trustSecretHash = null;

    #[ORM\Column(length: 180)]
    private string $label = 'Appareil';

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $browser = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $os = null;

    #[ORM\Column(length: 20, nullable: true)]
    private ?string $deviceType = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $city = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $country = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $lastSeenAt;

    #[ORM\Column]
    private \DateTimeImmutable $expiresAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $revokedAt = null;

    public function __construct()
    {
        $now = new \DateTimeImmutable();
        $this->createdAt = $now;
        $this->lastSeenAt = $now;
        $this->expiresAt = $now->modify('+180 days');
    }

    public function getId(): ?int { return $this->id; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(?User $user): static { $this->user = $user; return $this; }
    public function getFingerprint(): ?string { return $this->fingerprint; }
    public function setFingerprint(?string $fingerprint): static { $this->fingerprint = $fingerprint; return $this; }
    public function getSignal(): ?string { return $this->signal; }
    public function setSignal(?string $signal): static { $this->signal = $signal; return $this; }
    public function getTrustSecretHash(): ?string { return $this->trustSecretHash; }
    public function setTrustSecretHash(?string $trustSecretHash): static { $this->trustSecretHash = $trustSecretHash; return $this; }
    public function getLabel(): string { return $this->label; }
    public function setLabel(string $label): static { $this->label = $label; return $this; }
    public function getBrowser(): ?string { return $this->browser; }
    public function setBrowser(?string $browser): static { $this->browser = $browser; return $this; }
    public function getOs(): ?string { return $this->os; }
    public function setOs(?string $os): static { $this->os = $os; return $this; }
    public function getDeviceType(): ?string { return $this->deviceType; }
    public function setDeviceType(?string $deviceType): static { $this->deviceType = $deviceType; return $this; }
    public function getCity(): ?string { return $this->city; }
    public function setCity(?string $city): static { $this->city = $city; return $this; }
    public function getCountry(): ?string { return $this->country; }
    public function setCountry(?string $country): static { $this->country = $country; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getLastSeenAt(): \DateTimeImmutable { return $this->lastSeenAt; }
    public function setLastSeenAt(\DateTimeImmutable $lastSeenAt): static { $this->lastSeenAt = $lastSeenAt; return $this; }
    public function getExpiresAt(): \DateTimeImmutable { return $this->expiresAt; }
    public function setExpiresAt(\DateTimeImmutable $expiresAt): static { $this->expiresAt = $expiresAt; return $this; }
    public function getRevokedAt(): ?\DateTimeImmutable { return $this->revokedAt; }
    public function revoke(): void { $this->revokedAt = new \DateTimeImmutable(); }

    public function isActive(): bool
    {
        return $this->revokedAt === null && $this->expiresAt > new \DateTimeImmutable();
    }
}
