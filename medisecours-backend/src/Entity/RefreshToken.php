<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity]
#[ORM\Table(name: 'refresh_token')]
#[ORM\Index(columns: ['token_hash'], name: 'idx_refresh_token_hash')]
#[ORM\Index(columns: ['user_id', 'revoked_at'], name: 'idx_refresh_token_user_revoked')]
class RefreshToken
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(length: 64, unique: true)]
    private string $tokenHash;

    #[ORM\Column(length: 64)]
    private string $family;

    #[ORM\Column]
    private \DateTimeImmutable $expiresAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $revokedAt = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $userAgent = null;

    #[ORM\Column(length: 45, nullable: true)]
    private ?string $ipAddress = null;

    #[ORM\Column(length: 20, nullable: true)]
    private ?string $deviceType = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $browser = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $os = null;

    /** Version du navigateur extraite du User-Agent (ex: 131). */
    #[ORM\Column(length: 30, nullable: true)]
    private ?string $browserVersion = null;

    /** Version du système d'exploitation (ex: 10/11, 14). */
    #[ORM\Column(length: 30, nullable: true)]
    private ?string $osVersion = null;

    /** Modèle de l'appareil quand il est annoncé (ex: Pixel 8, SM-S901B). */
    #[ORM\Column(length: 120, nullable: true)]
    private ?string $deviceModel = null;

    /** Empreinte stable de l'appareil (indépendante de l'IP et des versions). */
    #[ORM\Column(length: 64, nullable: true)]
    private ?string $deviceFingerprint = null;

    /** Signal local du navigateur (SHA-256 de caractéristiques stables). */
    #[ORM\Column(length: 64, nullable: true)]
    private ?string $deviceSignal = null;

    /** Localisation approximative déduite de l'adresse IP publique. */
    #[ORM\Column(length: 120, nullable: true)]
    private ?string $city = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $country = null;

    #[ORM\Column(length: 10, nullable: true)]
    private ?string $countryCode = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $lastActiveAt = null;

    #[ORM\Column]
    private bool $isTrusted = false;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->lastActiveAt = new \DateTimeImmutable();
    }

    public function getUser(): ?User { return $this->user; }
    public function setUser(User $user): static { $this->user = $user; return $this; }
    public function getTokenHash(): string { return $this->tokenHash; }
    public function setTokenHash(string $tokenHash): static { $this->tokenHash = $tokenHash; return $this; }
    public function getFamily(): string { return $this->family; }
    public function setFamily(string $family): static { $this->family = $family; return $this; }
    public function getExpiresAt(): \DateTimeImmutable { return $this->expiresAt; }
    public function setExpiresAt(\DateTimeImmutable $expiresAt): static { $this->expiresAt = $expiresAt; return $this; }
    public function getRevokedAt(): ?\DateTimeImmutable { return $this->revokedAt; }
    public function revoke(): void { $this->revokedAt = new \DateTimeImmutable(); }
    public function isUsable(): bool { return $this->revokedAt === null && $this->expiresAt > new \DateTimeImmutable(); }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getUserAgent(): ?string { return $this->userAgent; }
    public function setUserAgent(?string $userAgent): static { $this->userAgent = $userAgent; return $this; }
    public function getIpAddress(): ?string { return $this->ipAddress; }
    public function setIpAddress(?string $ipAddress): static { $this->ipAddress = $ipAddress; return $this; }
    public function getDeviceType(): ?string { return $this->deviceType; }
    public function setDeviceType(?string $deviceType): static { $this->deviceType = $deviceType; return $this; }
    public function getBrowser(): ?string { return $this->browser; }
    public function setBrowser(?string $browser): static { $this->browser = $browser; return $this; }
    public function getOs(): ?string { return $this->os; }
    public function setOs(?string $os): static { $this->os = $os; return $this; }
    public function getBrowserVersion(): ?string { return $this->browserVersion; }
    public function setBrowserVersion(?string $browserVersion): static { $this->browserVersion = $browserVersion; return $this; }
    public function getOsVersion(): ?string { return $this->osVersion; }
    public function setOsVersion(?string $osVersion): static { $this->osVersion = $osVersion; return $this; }
    public function getDeviceModel(): ?string { return $this->deviceModel; }
    public function setDeviceModel(?string $deviceModel): static { $this->deviceModel = $deviceModel; return $this; }
    public function getDeviceFingerprint(): ?string { return $this->deviceFingerprint; }
    public function setDeviceFingerprint(?string $deviceFingerprint): static { $this->deviceFingerprint = $deviceFingerprint; return $this; }
    public function getDeviceSignal(): ?string { return $this->deviceSignal; }
    public function setDeviceSignal(?string $deviceSignal): static { $this->deviceSignal = $deviceSignal; return $this; }
    public function getCity(): ?string { return $this->city; }
    public function setCity(?string $city): static { $this->city = $city; return $this; }
    public function getCountry(): ?string { return $this->country; }
    public function setCountry(?string $country): static { $this->country = $country; return $this; }
    public function getCountryCode(): ?string { return $this->countryCode; }
    public function setCountryCode(?string $countryCode): static { $this->countryCode = $countryCode; return $this; }
    public function getLastActiveAt(): ?\DateTimeImmutable { return $this->lastActiveAt; }
    public function setLastActiveAt(?\DateTimeImmutable $lastActiveAt): static { $this->lastActiveAt = $lastActiveAt; return $this; }
    public function isTrusted(): bool { return $this->isTrusted; }
    public function setIsTrusted(bool $isTrusted): static { $this->isTrusted = $isTrusted; return $this; }
}
