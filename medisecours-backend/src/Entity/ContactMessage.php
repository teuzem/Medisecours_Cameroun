<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Message reçu via le formulaire de contact public.
 *
 * Chaque message est horodaté et notifié par email à l'équipe support
 * (reply-to = expéditeur). Le statut permet l'archivage par un admin.
 * Aucune IP n'est conservée.
 */
#[ORM\Entity]
#[ORM\Table(name: 'contact_message')]
#[ORM\Index(name: 'IDX_CONTACT_STATUS_CREATED', columns: ['status', 'created_at'])]
class ContactMessage
{
    public const STATUS_NEW = 'new';
    public const STATUS_ARCHIVED = 'archived';

    public const MOTIFS = ['general', 'compte', 'medecin', 'personnel', 'etablissement', 'donnees', 'signalement', 'partenariat', 'presse', 'tech'];

    private const MOTIF_LENGTH = 40;
    private const NAME_LENGTH = 120;
    private const EMAIL_LENGTH = 180;
    private const SUBJECT_LENGTH = 160;

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: self::NAME_LENGTH)]
    private string $name = '';

    #[ORM\Column(length: self::EMAIL_LENGTH)]
    private string $email = '';

    #[ORM\Column(length: self::MOTIF_LENGTH)]
    private string $motif = 'general';

    #[ORM\Column(length: self::SUBJECT_LENGTH)]
    private string $subject = '';

    #[ORM\Column(type: 'text')]
    private string $message = '';

    #[ORM\Column(length: 20)]
    private string $status = self::STATUS_NEW;

    #[ORM\Column(length: 8)]
    private string $locale = 'fr';

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public static function isValidMotif(string $motif): bool
    {
        return in_array($motif, self::MOTIFS, true);
    }

    public static function normalizeMotif(string $motif): string
    {
        $motif = strtolower(trim($motif));

        return self::isValidMotif($motif) ? $motif : 'general';
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function setName(string $name): static
    {
        $this->name = mb_substr(trim($name), 0, self::NAME_LENGTH);

        return $this;
    }

    public function getEmail(): string
    {
        return $this->email;
    }

    public function setEmail(string $email): static
    {
        $this->email = mb_strtolower(trim($email), 'UTF-8');

        return $this;
    }

    public function getMotif(): string
    {
        return $this->motif;
    }

    public function setMotif(string $motif): static
    {
        $this->motif = self::normalizeMotif($motif);

        return $this;
    }

    public function getSubject(): string
    {
        return $this->subject;
    }

    public function setSubject(string $subject): static
    {
        $this->subject = mb_substr(trim($subject), 0, self::SUBJECT_LENGTH);

        return $this;
    }

    public function getMessage(): string
    {
        return $this->message;
    }

    public function setMessage(string $message): static
    {
        $this->message = trim($message);

        return $this;
    }

    public function getStatus(): string
    {
        return $this->status;
    }

    public function setStatus(string $status): static
    {
        $this->status = $status === self::STATUS_ARCHIVED ? self::STATUS_ARCHIVED : self::STATUS_NEW;

        return $this;
    }

    public function getLocale(): string
    {
        return $this->locale;
    }

    public function setLocale(string $locale): static
    {
        $locale = strtolower(trim($locale));
        $this->locale = in_array($locale, ['fr', 'en'], true) ? $locale : 'fr';

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
