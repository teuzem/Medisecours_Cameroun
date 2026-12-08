<?php

declare(strict_types=1);

namespace App\Entity;

use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Annotation\Groups;

/**
 * Participant d'une conversation de santé, avec ses droits et son suivi de
 * lecture. Remplace la simple relation ManyToMany pour permettre les accusés
 * de lecture par personne, les rôles dans le fil et la modération journalisée.
 */
#[ORM\Entity]
#[ORM\Table(name: 'conversation_participant', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_conversation_participant', columns: ['conversation_id', 'user_id']),
], indexes: [
    new ORM\Index(name: 'idx_conversation_participant_user', columns: ['user_id', 'conversation_id']),
])]
#[ApiResource(
    operations: [
        new GetCollection(normalizationContext: ['groups' => ['participant:read']]),
        new Get(normalizationContext: ['groups' => ['participant:read']]),
    ],
    normalizationContext: ['groups' => ['participant:read']],
)]
class ConversationParticipant
{
    public const ROLE_MEMBRE = 'MEMBRE';
    public const ROLE_OBSERVATEUR = 'OBSERVATEUR';
    public const ROLE_MODERATEUR = 'MODERATEUR';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['participant:read', 'conversation:read'])]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Conversation::class, inversedBy: 'participantRows')]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    #[Groups(['participant:read'])]
    private ?Conversation $conversation = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    #[Groups(['participant:read', 'conversation:read'])]
    private ?User $user = null;

    #[ORM\Column(length: 40, options: ['default' => 'MEMBRE'])]
    #[Groups(['participant:read', 'conversation:read'])]
    private string $role = self::ROLE_MEMBRE;

    #[ORM\Column]
    #[Groups(['participant:read'])]
    private \DateTimeImmutable $joinedAt;

    #[ORM\Column(nullable: true)]
    #[Groups(['participant:read'])]
    private ?\DateTimeImmutable $leftAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['participant:read'])]
    private ?\DateTimeImmutable $lastReadAt = null;

    #[ORM\ManyToOne(targetEntity: Message::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['participant:read'])]
    private ?Message $lastReadMessage = null;

    #[ORM\Column(options: ['default' => true])]
    #[Groups(['participant:read', 'conversation:read'])]
    private bool $peutEcrire = true;

    #[ORM\Column(options: ['default' => true])]
    #[Groups(['participant:read', 'conversation:read'])]
    private bool $peutJoindre = true;

    #[ORM\Column(options: ['default' => true])]
    #[Groups(['participant:read', 'conversation:read'])]
    private bool $peutAppeler = true;

    #[ORM\Column(options: ['default' => false])]
    #[Groups(['participant:read', 'conversation:read'])]
    private bool $estObservateur = false;

    #[ORM\Column(options: ['default' => false])]
    #[Groups(['participant:read', 'conversation:read'])]
    private bool $estMuet = false;

    #[ORM\Column(options: ['default' => false])]
    #[Groups(['participant:read', 'conversation:read'])]
    private bool $estEpingle = false;

    /** Hash du code PIN de verrouillage de la discussion pour cet utilisateur. */
    #[ORM\Column(name: 'lock_pin_hash', length: 255, nullable: true)]
    private ?string $lockPinHash = null;

    /** Discussion supprimée pour cet utilisateur (réapparaît à un nouveau message). */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $hiddenAt = null;

    /** Étiquette de membre propre à ce groupe (texte libre affiché sous le nom). */
    #[ORM\Column(name: 'member_tag', length: 60, nullable: true)]
    private ?string $memberTag = null;

    public function __construct()
    {
        $this->joinedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getConversation(): ?Conversation { return $this->conversation; }
    public function setConversation(?Conversation $conversation): static { $this->conversation = $conversation; return $this; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(?User $user): static { $this->user = $user; return $this; }
    public function getRole(): string { return $this->role; }
    public function setRole(string $role): static { $this->role = $role; return $this; }
    public function getJoinedAt(): \DateTimeImmutable { return $this->joinedAt; }
    public function getLeftAt(): ?\DateTimeImmutable { return $this->leftAt; }
    public function setLeftAt(?\DateTimeImmutable $leftAt): static { $this->leftAt = $leftAt; return $this; }
    public function getLastReadAt(): ?\DateTimeImmutable { return $this->lastReadAt; }
    public function setLastReadAt(?\DateTimeImmutable $lastReadAt): static { $this->lastReadAt = $lastReadAt; return $this; }
    public function getLastReadMessage(): ?Message { return $this->lastReadMessage; }
    public function setLastReadMessage(?Message $message): static { $this->lastReadMessage = $message; return $this; }
    public function isPeutEcrire(): bool { return $this->peutEcrire; }
    public function setPeutEcrire(bool $v): static { $this->peutEcrire = $v; return $this; }
    public function isPeutJoindre(): bool { return $this->peutJoindre; }
    public function setPeutJoindre(bool $v): static { $this->peutJoindre = $v; return $this; }
    public function isPeutAppeler(): bool { return $this->peutAppeler; }
    public function setPeutAppeler(bool $v): static { $this->peutAppeler = $v; return $this; }
    public function isEstObservateur(): bool { return $this->estObservateur; }
    public function setEstObservateur(bool $v): static { $this->estObservateur = $v; return $this; }
    public function isEstMuet(): bool { return $this->estMuet; }
    public function setEstMuet(bool $v): static { $this->estMuet = $v; return $this; }
    public function isEstEpingle(): bool { return $this->estEpingle; }
    public function setEstEpingle(bool $v): static { $this->estEpingle = $v; return $this; }
    public function getLockPinHash(): ?string { return $this->lockPinHash; }
    public function setLockPinHash(?string $v): static { $this->lockPinHash = $v; return $this; }
    public function isVerrouillee(): bool { return $this->lockPinHash !== null && $this->lockPinHash !== ''; }
    public function getHiddenAt(): ?\DateTimeImmutable { return $this->hiddenAt; }
    public function setHiddenAt(?\DateTimeImmutable $v): static { $this->hiddenAt = $v; return $this; }
    public function getMemberTag(): ?string { return $this->memberTag; }
    public function setMemberTag(?string $tag): static { $this->memberTag = $tag; return $this; }
}
