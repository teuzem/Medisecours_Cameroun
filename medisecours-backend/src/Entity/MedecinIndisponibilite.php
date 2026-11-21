<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Congé, jour férié, maladie ou blocage importé d'un agenda externe. */
#[ORM\Entity]
#[ORM\Table(name: 'medecin_indisponibilite', indexes: [
    new ORM\Index(name: 'idx_medecin_indispo_dates', columns: ['medecin_id', 'date_debut', 'date_fin']),
])]
class MedecinIndisponibilite
{
    public const TYPE_CONGE = 'CONGE';
    public const TYPE_FERIE = 'FERIE';
    public const TYPE_MALADIE = 'MALADIE';
    public const TYPE_EXTERNE = 'EXTERNE';
    public const TYPE_AUTRE = 'AUTRE';

    public const TYPES = [self::TYPE_CONGE, self::TYPE_FERIE, self::TYPE_MALADIE, self::TYPE_EXTERNE, self::TYPE_AUTRE];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Medecin::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Medecin $medecin = null;

    #[ORM\Column(type: 'date')]
    private \DateTimeInterface $dateDebut;

    #[ORM\Column(type: 'date')]
    private \DateTimeInterface $dateFin;

    #[ORM\Column(length: 20)]
    private string $type = self::TYPE_CONGE;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $motif = null;

    #[ORM\Column(length: 160, nullable: true)]
    private ?string $sourceReference = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->dateDebut = new \DateTimeImmutable();
        $this->dateFin = new \DateTimeImmutable();
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getMedecin(): ?Medecin { return $this->medecin; }
    public function setMedecin(?Medecin $medecin): static { $this->medecin = $medecin; return $this; }
    public function getDateDebut(): \DateTimeInterface { return $this->dateDebut; }
    public function setDateDebut(\DateTimeInterface $date): static { $this->dateDebut = $date; return $this; }
    public function getDateFin(): \DateTimeInterface { return $this->dateFin; }
    public function setDateFin(\DateTimeInterface $date): static { $this->dateFin = $date; return $this; }
    public function getType(): string { return $this->type; }
    public function setType(string $type): static { $this->type = in_array($type, self::TYPES, true) ? $type : self::TYPE_AUTRE; return $this; }
    public function getMotif(): ?string { return $this->motif; }
    public function setMotif(?string $motif): static { $this->motif = $motif; return $this; }
    public function getSourceReference(): ?string { return $this->sourceReference; }
    public function setSourceReference(?string $reference): static { $this->sourceReference = $reference; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
}
