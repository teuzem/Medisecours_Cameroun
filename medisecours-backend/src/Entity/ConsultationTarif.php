<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Tarif d'une consultation par établissement et spécialité, en FCFA. */
#[ORM\Entity]
#[ORM\Table(name: 'consultation_tarif', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_consultation_tarif', columns: ['centre_id', 'specialite']),
])]
class ConsultationTarif
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    #[ORM\Column(length: 120)]
    private string $specialite = '';

    #[ORM\Column(type: Types::FLOAT)]
    private float $montant = 0.0;

    #[ORM\Column(type: Types::INTEGER)]
    private int $dureeMinutes = 30;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $teleconsultation = true;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $actif = true;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $updatedBy = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getCentre(): ?CentreDeSante { return $this->centre; }
    public function setCentre(?CentreDeSante $centre): static { $this->centre = $centre; return $this; }
    public function getSpecialite(): string { return $this->specialite; }
    public function setSpecialite(string $specialite): static { $this->specialite = trim(substr($specialite, 0, 120)); return $this; }
    public function getMontant(): float { return $this->montant; }
    public function setMontant(float $montant): static { $this->montant = max(0.0, $montant); return $this; }
    public function getDureeMinutes(): int { return $this->dureeMinutes; }
    public function setDureeMinutes(int $minutes): static { $this->dureeMinutes = max(5, min(240, $minutes)); return $this; }
    public function isTeleconsultation(): bool { return $this->teleconsultation; }
    public function setTeleconsultation(bool $value): static { $this->teleconsultation = $value; return $this; }
    public function isActif(): bool { return $this->actif; }
    public function setActif(bool $actif): static { $this->actif = $actif; return $this; }
    public function getUpdatedBy(): ?User { return $this->updatedBy; }
    public function setUpdatedBy(?User $user): static { $this->updatedBy = $user; return $this; }
    public function getUpdatedAt(): \DateTimeImmutable { return $this->updatedAt; }
    public function touch(): static { $this->updatedAt = new \DateTimeImmutable(); return $this; }
}
