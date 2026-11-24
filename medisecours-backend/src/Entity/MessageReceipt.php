<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Reçu de remise ou de lecture d'un message pour un destinataire donné. */
#[ORM\Entity]
#[ORM\Table(name: 'message_receipt', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_message_receipt', columns: ['message_id', 'user_id', 'statut']),
], indexes: [
    new ORM\Index(name: 'idx_message_receipt_user', columns: ['user_id', 'date']),
])]
class MessageReceipt
{
    public const STATUT_LIVRE = 'LIVRE';
    public const STATUT_LU = 'LU';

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

    #[ORM\Column(length: 20)]
    private string $statut = self::STATUT_LIVRE;

    #[ORM\Column]
    private \DateTimeImmutable $date;

    public function __construct()
    {
        $this->date = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getMessage(): ?Message { return $this->message; }
    public function setMessage(?Message $message): static { $this->message = $message; return $this; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(?User $user): static { $this->user = $user; return $this; }
    public function getStatut(): string { return $this->statut; }
    public function setStatut(string $statut): static { $this->statut = $statut; return $this; }
    public function getDate(): \DateTimeImmutable { return $this->date; }
    public function setDate(\DateTimeImmutable $date): static { $this->date = $date; return $this; }
}
