<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Journal en append-only des accès de modération et des opérations sensibles
 * sur la messagerie. Ne jamais exposer en écriture via l'API.
 */
#[ORM\Entity]
#[ORM\Table(name: 'audit_log', indexes: [
    new ORM\Index(name: 'idx_audit_log_acteur', columns: ['acteur_id', 'created_at']),
    new ORM\Index(name: 'idx_audit_log_conversation', columns: ['conversation_id', 'created_at']),
])]
class AuditLog
{
    public const ACTION_ACCES_CONVERSATION = 'ACCES_CONVERSATION';
    public const ACTION_FIN_ACCES = 'FIN_ACCES';
    public const ACTION_SUPPRESSION_TOTALE = 'SUPPRESSION_TOTALE';
    public const ACTION_TRANSFERT_DOSSIER = 'TRANSFERT_DOSSIER';
    public const ACTION_TENTATIVE_REFUSEE = 'TENTATIVE_REFUSEE';
    public const ACTION_SIGNALEMENT_CONVERSATION = 'SIGNALEMENT_CONVERSATION';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $acteur = null;

    #[ORM\ManyToOne(targetEntity: Conversation::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Conversation $conversation = null;

    #[ORM\Column(length: 60)]
    private string $action = '';

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $motif = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $portee = null;

    #[ORM\Column(length: 64, nullable: true)]
    private ?string $ip = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $userAgent = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $endedAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getActeur(): ?User { return $this->acteur; }
    public function setActeur(?User $acteur): static { $this->acteur = $acteur; return $this; }
    public function getConversation(): ?Conversation { return $this->conversation; }
    public function setConversation(?Conversation $conversation): static { $this->conversation = $conversation; return $this; }
    public function getAction(): string { return $this->action; }
    public function setAction(string $action): static { $this->action = $action; return $this; }
    public function getMotif(): ?string { return $this->motif; }
    public function setMotif(?string $motif): static { $this->motif = $motif; return $this; }
    public function getPortee(): ?string { return $this->portee; }
    public function setPortee(?string $portee): static { $this->portee = $portee; return $this; }
    public function getIp(): ?string { return $this->ip; }
    public function setIp(?string $ip): static { $this->ip = $ip; return $this; }
    public function getUserAgent(): ?string { return $this->userAgent; }
    public function setUserAgent(?string $userAgent): static { $this->userAgent = $userAgent; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getEndedAt(): ?\DateTimeImmutable { return $this->endedAt; }
    public function setEndedAt(?\DateTimeImmutable $endedAt): static { $this->endedAt = $endedAt; return $this; }
}
