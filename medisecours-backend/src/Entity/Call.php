<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Appel audio ou vidéo entre deux participants d'une conversation. */
#[ORM\Entity]
#[ORM\Table(name: 'call', indexes: [
    new ORM\Index(name: 'idx_call_conversation', columns: ['conversation_id', 'created_at']),
])]
class Call
{
    public const KIND_AUDIO = 'AUDIO';
    public const KIND_VIDEO = 'VIDEO';

    public const STATUT_INITIE = 'INITIE';
    public const STATUT_SONNERIE = 'SONNERIE';
    public const STATUT_EN_COURS = 'EN_COURS';
    public const STATUT_TERMINE = 'TERMINE';
    public const STATUT_REFUSE = 'REFUSE';
    public const STATUT_MANQUE = 'MANQUE';
    public const STATUT_ECHOUE = 'ECHOUE';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Conversation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Conversation $conversation = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $caller = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $callee = null;

    #[ORM\Column(length: 20, options: ['default' => 'AUDIO'])]
    private string $kind = self::KIND_AUDIO;

    #[ORM\Column(length: 20, options: ['default' => 'INITIE'])]
    private string $statut = self::STATUT_INITIE;

    #[ORM\Column(length: 20, nullable: true)]
    private ?string $issue = null;

    /** Nom de la salle Jitsi utilisée pour les médias audio/vidéo. */
    #[ORM\Column(length: 120, nullable: true, unique: true)]
    private ?string $roomName = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $startedAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $endedAt = null;

    #[ORM\Column(options: ['default' => 0])]
    private int $dureeSecondes = 0;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getConversation(): ?Conversation { return $this->conversation; }
    public function setConversation(?Conversation $conversation): static { $this->conversation = $conversation; return $this; }
    public function getCaller(): ?User { return $this->caller; }
    public function setCaller(?User $caller): static { $this->caller = $caller; return $this; }
    public function getCallee(): ?User { return $this->callee; }
    public function setCallee(?User $callee): static { $this->callee = $callee; return $this; }
    public function getKind(): string { return $this->kind; }
    public function setKind(string $kind): static { $this->kind = in_array($kind, [self::KIND_AUDIO, self::KIND_VIDEO], true) ? $kind : self::KIND_AUDIO; return $this; }
    public function getStatut(): string { return $this->statut; }
    public function setStatut(string $statut): static { $this->statut = $statut; return $this; }
    public function getIssue(): ?string { return $this->issue; }
    public function setIssue(?string $issue): static { $this->issue = $issue; return $this; }
    public function getRoomName(): ?string { return $this->roomName; }
    public function setRoomName(?string $roomName): static { $this->roomName = $roomName; return $this; }
    public function getStartedAt(): ?\DateTimeImmutable { return $this->startedAt; }
    public function setStartedAt(?\DateTimeImmutable $startedAt): static { $this->startedAt = $startedAt; return $this; }
    public function getEndedAt(): ?\DateTimeImmutable { return $this->endedAt; }
    public function setEndedAt(?\DateTimeImmutable $endedAt): static { $this->endedAt = $endedAt; return $this; }
    public function getDureeSecondes(): int { return $this->dureeSecondes; }
    public function setDureeSecondes(int $duree): static { $this->dureeSecondes = $duree; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
}
