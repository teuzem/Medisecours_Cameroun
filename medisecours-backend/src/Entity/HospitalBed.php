<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Lit d'une chambre. Les états suivent la table HL7 0116 : libre, occupé,
 * en nettoyage, réservé, isolement et hors service.
 */
#[ORM\Entity]
#[ORM\Table(name: 'hospital_bed', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_hospital_bed_numero', columns: ['room_id', 'numero']),
], indexes: [
    new ORM\Index(name: 'idx_hospital_bed_statut', columns: ['statut']),
])]
class HospitalBed
{
    public const STATUT_LIBRE = 'LIBRE';
    public const STATUT_OCCUPE = 'OCCUPE';
    public const STATUT_NETTOYAGE = 'NETTOYAGE';
    public const STATUT_RESERVE = 'RESERVE';
    public const STATUT_ISOLEMENT = 'ISOLEMENT';
    public const STATUT_HORS_SERVICE = 'HORS_SERVICE';

    public const STATUTS = [
        self::STATUT_LIBRE, self::STATUT_OCCUPE, self::STATUT_NETTOYAGE,
        self::STATUT_RESERVE, self::STATUT_ISOLEMENT, self::STATUT_HORS_SERVICE,
    ];

    public const TYPE_STANDARD = 'STANDARD';
    public const TYPE_OBSERVATION = 'OBSERVATION';
    public const TYPE_REANIMATION = 'REANIMATION';
    public const TYPE_NEONATAL = 'NEONATAL';

    public const TYPES = [
        self::TYPE_STANDARD, self::TYPE_OBSERVATION, self::TYPE_REANIMATION, self::TYPE_NEONATAL,
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: HospitalRoom::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?HospitalRoom $room = null;

    #[ORM\Column(length: 40)]
    private string $numero = '';

    #[ORM\Column(length: 30)]
    private string $statut = self::STATUT_LIBRE;

    #[ORM\Column(length: 30)]
    private string $type = self::TYPE_STANDARD;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $statutAt;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $notes = null;

    public function __construct()
    {
        $this->statutAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getRoom(): ?HospitalRoom
    {
        return $this->room;
    }

    public function setRoom(?HospitalRoom $room): static
    {
        $this->room = $room;

        return $this;
    }

    public function getNumero(): string
    {
        return $this->numero;
    }

    public function setNumero(string $numero): static
    {
        $this->numero = strtoupper(substr(trim($numero), 0, 40));

        return $this;
    }

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $this->statut = in_array($statut, self::STATUTS, true) ? $statut : self::STATUT_LIBRE;
        $this->statutAt = new \DateTimeImmutable();

        return $this;
    }

    public function getType(): string
    {
        return $this->type;
    }

    public function setType(string $type): static
    {
        $this->type = in_array($type, self::TYPES, true) ? $type : self::TYPE_STANDARD;

        return $this;
    }

    public function getStatutAt(): \DateTimeImmutable
    {
        return $this->statutAt;
    }

    public function getNotes(): ?string
    {
        return $this->notes;
    }

    public function setNotes(?string $notes): static
    {
        $this->notes = $notes;

        return $this;
    }
}
