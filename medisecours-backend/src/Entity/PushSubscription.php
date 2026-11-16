<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Abonnement Web Push (VAPID) d'un navigateur/appareil d'un utilisateur.
 *
 * Les notifications persistantes de rappel (vaccinations, CPN, CPON) sont
 * délivrées par PushSubscription. endpoint identifie la destination chez le
 * service push du navigateur ; publicKey et authSecret permettent de chiffrer
 * le message (aes128gcm, RFC 8291). Les abonnements invalides (HTTP 404/410)
 * sont supprimés automatiquement lors des envois.
 */
#[ORM\Entity]
#[ORM\Table(name: 'push_subscription')]
class PushSubscription
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    /** URL de livraison fournie par le navigateur (FCM, autopush, WNS). */
    #[ORM\Column(type: 'text')]
    private string $endpoint;

    /** Clé publique P-256 du navigateur, en base64url (65 octets non compressés). */
    #[ORM\Column(length: 255)]
    private string $publicKey;

    /** Secret d'authentification fourni par le navigateur, en base64url (16 octets). */
    #[ORM\Column(length: 255)]
    private string $authSecret;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $userAgent = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $lastSuccessAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->endpoint = '';
        $this->publicKey = '';
        $this->authSecret = '';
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

    public function getEndpoint(): string
    {
        return $this->endpoint;
    }

    public function setEndpoint(string $endpoint): static
    {
        $this->endpoint = trim($endpoint);

        return $this;
    }

    public function getPublicKey(): string
    {
        return $this->publicKey;
    }

    public function setPublicKey(string $publicKey): static
    {
        $this->publicKey = trim($publicKey);

        return $this;
    }

    public function getAuthSecret(): string
    {
        return $this->authSecret;
    }

    public function setAuthSecret(string $authSecret): static
    {
        $this->authSecret = trim($authSecret);

        return $this;
    }

    public function getUserAgent(): ?string
    {
        return $this->userAgent;
    }

    public function setUserAgent(?string $userAgent): static
    {
        $userAgent = $userAgent !== null ? trim($userAgent) : null;
        $this->userAgent = $userAgent !== '' ? mb_substr($userAgent, 0, 255) : null;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getLastSuccessAt(): ?\DateTimeImmutable
    {
        return $this->lastSuccessAt;
    }

    public function setLastSuccessAt(?\DateTimeImmutable $lastSuccessAt): static
    {
        $this->lastSuccessAt = $lastSuccessAt;

        return $this;
    }
}
