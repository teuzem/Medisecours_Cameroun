<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Compte Google Meet ou Zoom relié à un médecin ou un patient. */
#[ORM\Entity]
#[ORM\Table(name: 'meeting_connection', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_meeting_connection', columns: ['user_id', 'provider']),
])]
class MeetingConnection
{
    public const PROVIDER_GOOGLE = 'GOOGLE_MEET';
    public const PROVIDER_ZOOM = 'ZOOM';
    /** Jitsi ne nécessite ni compte ni OAuth : c'est le fournisseur par défaut. */
    public const PROVIDER_JITSI = 'JITSI';
    public const PROVIDERS = [self::PROVIDER_JITSI, self::PROVIDER_GOOGLE, self::PROVIDER_ZOOM];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(length: 30)]
    private string $provider = self::PROVIDER_GOOGLE;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $accessToken = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $refreshToken = null;

    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $expiryAt = null;

    #[ORM\Column(length: 190, nullable: true)]
    private ?string $email = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $externalId = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $zoomUserId = null;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $actif = false;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(?User $user): static { $this->user = $user; return $this; }
    public function getProvider(): string { return $this->provider; }
    public function setProvider(string $provider): static { $this->provider = in_array($provider, self::PROVIDERS, true) ? $provider : self::PROVIDER_GOOGLE; return $this; }
    public function getAccessToken(): ?string { return $this->accessToken; }
    public function setAccessToken(?string $token): static { $this->accessToken = $token; return $this; }
    public function getRefreshToken(): ?string { return $this->refreshToken; }
    public function setRefreshToken(?string $token): static { $this->refreshToken = $token; return $this; }
    public function getExpiryAt(): ?int { return $this->expiryAt; }
    public function setExpiryAt(?int $timestamp): static { $this->expiryAt = $timestamp; return $this; }
    public function getEmail(): ?string { return $this->email; }
    public function setEmail(?string $email): static { $this->email = $email; return $this; }
    public function getExternalId(): ?string { return $this->externalId; }
    public function setExternalId(?string $id): static { $this->externalId = $id; return $this; }
    public function getZoomUserId(): ?string { return $this->zoomUserId; }
    public function setZoomUserId(?string $id): static { $this->zoomUserId = $id; return $this; }
    public function isActif(): bool { return $this->actif; }
    public function setActif(bool $actif): static { $this->actif = $actif; return $this; }
    public function getUpdatedAt(): \DateTimeImmutable { return $this->updatedAt; }
    public function touch(): static { $this->updatedAt = new \DateTimeImmutable(); return $this; }
}
