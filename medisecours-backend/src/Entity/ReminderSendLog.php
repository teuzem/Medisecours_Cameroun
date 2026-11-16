<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Journal d'envoi des rappels de santé.
 *
 * Chaque ligne garantit l'idempotence d'un rappel : la clé unique combine le
 * type de rappel, la référence métier et l'échéance (J-7, J-3, J-1, J-0 ou
 * un jour précis pour les relances persistantes de retard). Un rappel déjà
 * journalisé n'est jamais renvoyé deux fois pour la même échéance.
 */
#[ORM\Entity]
#[ORM\Table(name: 'reminder_send_log')]
#[ORM\UniqueConstraint(name: 'uniq_reminder_cle', columns: ['cle'])]
#[ORM\Index(name: 'idx_reminder_user_type', columns: ['user_id', 'type'])]
class ReminderSendLog
{
    public const CANAL_NOTIFICATION = 'in_app';
    public const CANAL_EMAIL = 'email';
    public const CANAL_PUSH = 'push';
    public const CANAL_AGENDA = 'agenda';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    /** Clé d'idempotence : type|referenceId|leadTime[|horodatage jour]. */
    #[ORM\Column(length: 190, unique: true)]
    private string $cle;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(length: 40)]
    private string $type;

    #[ORM\Column(nullable: true)]
    private ?int $referenceId = null;

    /** Palier du rappel (J-7, J-3, J-1, J-0, RETARD-YYYY-MM-DD). */
    #[ORM\Column(length: 20)]
    private string $leadTime;

    #[ORM\Column(length: 15)]
    private string $canal = self::CANAL_NOTIFICATION;

    /** true si l'envoi a réussi sur ce canal. */
    #[ORM\Column(type: 'boolean', options: ['default' => true])]
    private bool $success = true;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->cle = '';
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getCle(): string
    {
        return $this->cle;
    }

    public function setCle(string $cle): static
    {
        $this->cle = $cle;

        return $this;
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

    public function getType(): string
    {
        return $this->type;
    }

    public function setType(string $type): static
    {
        $this->type = $type;

        return $this;
    }

    public function getReferenceId(): ?int
    {
        return $this->referenceId;
    }

    public function setReferenceId(?int $referenceId): static
    {
        $this->referenceId = $referenceId;

        return $this;
    }

    public function getLeadTime(): string
    {
        return $this->leadTime;
    }

    public function setLeadTime(string $leadTime): static
    {
        $this->leadTime = $leadTime;

        return $this;
    }

    public function getCanal(): string
    {
        return $this->canal;
    }

    public function setCanal(string $canal): static
    {
        $this->canal = $canal;

        return $this;
    }

    public function isSuccess(): bool
    {
        return $this->success;
    }

    public function setSuccess(bool $success): static
    {
        $this->success = $success;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
