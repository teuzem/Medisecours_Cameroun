<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Autorisation d'ouverture unique d'un média en vue unique.
 *
 * Le jeton est généré côté serveur, lié au message, au destinataire et à
 * l'expéditeur, avec une durée de vie courte. Il est vérifié à chaque
 * morceau servi : dès qu'il est consommé ou expiré, le contenu devient
 * inaccessible, même si l'utilisateur conserve l'URL.
 */
#[ORM\Entity]
#[ORM\Table(name: 'view_once_grant')]
#[ORM\Index(name: 'idx_view_once_token', columns: ['token'])]
#[ORM\Index(name: 'idx_view_once_message', columns: ['message_id'])]
class ViewOnceGrant
{
    public const STATUT_EN_ATTENTE = 'EN_ATTENTE';
    public const STATUT_CONSOMME = 'CONSOMME';
    public const STATUT_EXPIRE = 'EXPIRE';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 64, unique: true)]
    private ?string $token = null;

    #[ORM\ManyToOne(targetEntity: Message::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Message $message = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $recipient = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $sender = null;

    #[ORM\Column(length: 20)]
    private string $statut = self::STATUT_EN_ATTENTE;

    #[ORM\Column(type: 'datetime_immutable')]
    private \DateTimeImmutable $expiresAt;

    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $consumedAt = null;

    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $startedAt = null;

    public function __construct()
    {
        $this->expiresAt = new \DateTimeImmutable('+10 minutes');
    }

    public function getId(): ?int { return $this->id; }
    public function getToken(): ?string { return $this->token; }
    public function setToken(?string $token): static { $this->token = $token; return $this; }
    public function getMessage(): ?Message { return $this->message; }
    public function setMessage(?Message $message): static { $this->message = $message; return $this; }
    public function getRecipient(): ?User { return $this->recipient; }
    public function setRecipient(?User $recipient): static { $this->recipient = $recipient; return $this; }
    public function getSender(): ?User { return $this->sender; }
    public function setSender(?User $sender): static { $this->sender = $sender; return $this; }
    public function getStatut(): string { return $this->statut; }
    public function setStatut(string $statut): static { $this->statut = $statut; return $this; }
    public function getExpiresAt(): \DateTimeImmutable { return $this->expiresAt; }
    public function setExpiresAt(\DateTimeImmutable $expiresAt): static { $this->expiresAt = $expiresAt; return $this; }
    public function getConsumedAt(): ?\DateTimeImmutable { return $this->consumedAt; }
    public function setConsumedAt(?\DateTimeImmutable $consumedAt): static { $this->consumedAt = $consumedAt; return $this; }
    public function getStartedAt(): ?\DateTimeImmutable { return $this->startedAt; }
    public function setStartedAt(?\DateTimeImmutable $startedAt): static { $this->startedAt = $startedAt; return $this; }
}
