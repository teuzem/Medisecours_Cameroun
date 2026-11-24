<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Historique du contenu antérieur d'un message édité, conservé en contexte de santé. */
#[ORM\Entity]
#[ORM\Table(name: 'message_edit_history')]
class MessageEditHistory
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Message::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Message $message = null;

    #[ORM\Column(type: 'text')]
    private string $ancienContenu = '';

    #[ORM\Column]
    private \DateTimeImmutable $editedAt;

    public function __construct()
    {
        $this->editedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getMessage(): ?Message { return $this->message; }
    public function setMessage(?Message $message): static { $this->message = $message; return $this; }
    public function getAncienContenu(): string { return $this->ancienContenu; }
    public function setAncienContenu(string $contenu): static { $this->ancienContenu = $contenu; return $this; }
    public function getEditedAt(): \DateTimeImmutable { return $this->editedAt; }
}
