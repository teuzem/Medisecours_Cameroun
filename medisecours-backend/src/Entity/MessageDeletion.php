<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Suppression « pour moi » d'un message, visible uniquement par son auteur. */
#[ORM\Entity]
#[ORM\Table(name: 'message_deletion', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_message_deletion', columns: ['message_id', 'user_id']),
])]
class MessageDeletion
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Message::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Message $message = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column]
    private \DateTimeImmutable $deletedAt;

    public function __construct()
    {
        $this->deletedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getMessage(): ?Message { return $this->message; }
    public function setMessage(?Message $message): static { $this->message = $message; return $this; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(?User $user): static { $this->user = $user; return $this; }
    public function getDeletedAt(): \DateTimeImmutable { return $this->deletedAt; }
}
