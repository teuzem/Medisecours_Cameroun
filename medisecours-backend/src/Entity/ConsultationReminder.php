<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Rappel planifié pour le patient ou le médecin, envoyé une seule fois. */
#[ORM\Entity]
#[ORM\Table(name: 'consultation_reminder', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_consultation_reminder', columns: ['consultation_id', 'destinataire_id', 'offset_minutes']),
], indexes: [
    new ORM\Index(name: 'idx_consultation_reminder_fire', columns: ['statut', 'fire_at']),
])]
class ConsultationReminder
{
    public const STATUT_EN_ATTENTE = 'EN_ATTENTE';
    public const STATUT_ENVOYE = 'ENVOYE';
    public const STATUT_ANNULE = 'ANNULE';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Consultation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Consultation $consultation = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $destinataire = null;

    #[ORM\Column(type: Types::INTEGER)]
    private int $offsetMinutes = 0;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $fireAt;

    #[ORM\Column(length: 20)]
    private string $statut = self::STATUT_EN_ATTENTE;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $sentAt = null;

    public function __construct()
    {
        $this->fireAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getConsultation(): ?Consultation { return $this->consultation; }
    public function setConsultation(?Consultation $consultation): static { $this->consultation = $consultation; return $this; }
    public function getDestinataire(): ?User { return $this->destinataire; }
    public function setDestinataire(?User $user): static { $this->destinataire = $user; return $this; }
    public function getOffsetMinutes(): int { return $this->offsetMinutes; }
    public function setOffsetMinutes(int $minutes): static { $this->offsetMinutes = $minutes; return $this; }
    public function getFireAt(): \DateTimeImmutable { return $this->fireAt; }
    public function setFireAt(\DateTimeImmutable $date): static { $this->fireAt = $date; return $this; }
    public function getStatut(): string { return $this->statut; }
    public function setStatut(string $statut): static { $this->statut = $statut; return $this; }
    public function getSentAt(): ?\DateTimeImmutable { return $this->sentAt; }
    public function setSentAt(?\DateTimeImmutable $date): static { $this->sentAt = $date; return $this; }
}
