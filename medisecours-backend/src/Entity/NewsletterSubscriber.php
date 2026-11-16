<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Abonné à la lettre de santé MediSecours.
 *
 * Double opt-in : l'inscription reste en `pending` tant que le lien envoyé
 * par email n'est pas cliqué (token hashé, expiration 7 jours). La désinscription
 * utilise un second token dédié, accepté en un clic depuis l'email.
 *
 * Aucun envoi marketing n'est déclenché sans `confirmedAt` non nul.
 */
#[ORM\Entity]
#[ORM\Table(name: 'newsletter_subscriber')]
#[ORM\Index(name: 'IDX_NEWSLETTER_STATUS', columns: ['status'])]
#[ORM\UniqueConstraint(name: 'uniq_newsletter_subscriber_email', columns: ['email'])]
class NewsletterSubscriber
{
    public const STATUS_PENDING = 'pending';
    public const STATUS_CONFIRMED = 'confirmed';
    public const STATUS_UNSUBSCRIBED = 'unsubscribed';

    public const TOKEN_TTL_DAYS = 7;

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 180)]
    private string $email;

    #[ORM\Column(length: 20)]
    private string $status = self::STATUS_PENDING;

    #[ORM\Column(length: 8)]
    private string $locale = 'fr';

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $source = null;

    #[ORM\Column(length: 64, nullable: true)]
    private ?string $confirmTokenHash = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $confirmTokenExpiresAt = null;

    #[ORM\Column(length: 64, nullable: true)]
    private ?string $unsubscribeTokenHash = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $confirmedAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $unsubscribedAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $consentGivenAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public static function normalizeEmail(string $email): string
    {
        return mb_strtolower(trim($email), 'UTF-8');
    }

    public static function isValidEmail(string $email): bool
    {
        return $email !== ''
            && mb_strlen($email) <= 180
            && filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
    }

    public static function hashToken(string $token): string
    {
        return hash('sha256', $token);
    }

    public static function generateToken(): string
    {
        return bin2hex(random_bytes(32));
    }

    public function issueConfirmToken(): string
    {
        $token = self::generateToken();
        $this->confirmTokenHash = self::hashToken($token);
        $this->confirmTokenExpiresAt = new \DateTimeImmutable('+' . self::TOKEN_TTL_DAYS . ' days');

        return $token;
    }

    public function issueUnsubscribeToken(): string
    {
        $token = self::generateToken();
        $this->unsubscribeTokenHash = self::hashToken($token);

        return $token;
    }

    public function confirm(): void
    {
        // Idempotent : re-cliquer le lien de confirmation après succès est
        // un no-op réussi, pas une erreur. Le token reste valide jusqu'à son
        // expiration ; il ne donne accès à rien d'autre qu'un second confirm().
        if ($this->status !== self::STATUS_CONFIRMED) {
            $this->confirmedAt = new \DateTimeImmutable();
        }
        $this->status = self::STATUS_CONFIRMED;
        $this->unsubscribedAt = null;
    }

    public function unsubscribe(): void
    {
        $this->status = self::STATUS_UNSUBSCRIBED;
        $this->unsubscribedAt = new \DateTimeImmutable();
    }

    public function markPending(string $locale, ?string $source, ?\DateTimeImmutable $consentGivenAt): void
    {
        $this->status = self::STATUS_PENDING;
        $this->locale = $locale;
        $this->source = $source;
        $this->consentGivenAt = $consentGivenAt;
        $this->confirmedAt = null;
        $this->unsubscribedAt = null;
    }

    public function isConfirmTokenValid(string $token): bool
    {
        if ($this->confirmTokenHash === null || $this->confirmTokenExpiresAt === null) {
            return false;
        }

        return hash_equals($this->confirmTokenHash, self::hashToken($token))
            && $this->confirmTokenExpiresAt >= new \DateTimeImmutable();
    }

    public function isUnsubscribeTokenValid(string $token): bool
    {
        if ($this->unsubscribeTokenHash === null) {
            return false;
        }

        return hash_equals($this->unsubscribeTokenHash, self::hashToken($token));
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getEmail(): string
    {
        return $this->email;
    }

    public function setEmail(string $email): static
    {
        $this->email = self::normalizeEmail($email);

        return $this;
    }

    public function getStatus(): string
    {
        return $this->status;
    }

    public function getLocale(): string
    {
        return $this->locale;
    }

    public function getSource(): ?string
    {
        return $this->source;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getConfirmedAt(): ?\DateTimeImmutable
    {
        return $this->confirmedAt;
    }

    public function getUnsubscribedAt(): ?\DateTimeImmutable
    {
        return $this->unsubscribedAt;
    }

    public function getConsentGivenAt(): ?\DateTimeImmutable
    {
        return $this->consentGivenAt;
    }
}
