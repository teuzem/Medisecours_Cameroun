<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Chambre d'un service, avec catégorie de confort et tarif de nuit. */
#[ORM\Entity]
#[ORM\Table(name: 'hospital_room', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_hospital_room_numero', columns: ['service_id', 'numero']),
])]
class HospitalRoom
{
    public const CONFORT_ORDINAIRE = 'ORDINAIRE';
    public const CONFORT_INDIVIDUEL = 'INDIVIDUEL';
    public const CONFORT_VIP = 'VIP';
    public const CONFORT_SUITE = 'SUITE';
    public const CONFORT_REANIMATION = 'REANIMATION';

    public const CONFORTS = [
        self::CONFORT_ORDINAIRE, self::CONFORT_INDIVIDUEL, self::CONFORT_VIP,
        self::CONFORT_SUITE, self::CONFORT_REANIMATION,
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: HospitalService::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?HospitalService $service = null;

    #[ORM\Column(length: 40)]
    private string $numero = '';

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $libelle = null;

    #[ORM\Column(length: 30)]
    private string $confort = self::CONFORT_ORDINAIRE;

    #[ORM\Column(type: Types::INTEGER)]
    private int $capacite = 1;

    #[ORM\Column(type: Types::FLOAT)]
    private float $tarifNuit = 0.0;

    #[ORM\Column(type: Types::JSON)]
    private array $equipements = [];

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $actif = true;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $notes = null;

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getService(): ?HospitalService
    {
        return $this->service;
    }

    public function setService(?HospitalService $service): static
    {
        $this->service = $service;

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

    public function getLibelle(): ?string
    {
        return $this->libelle;
    }

    public function setLibelle(?string $libelle): static
    {
        $this->libelle = $libelle;

        return $this;
    }

    public function getConfort(): string
    {
        return $this->confort;
    }

    public function setConfort(string $confort): static
    {
        $this->confort = in_array($confort, self::CONFORTS, true) ? $confort : self::CONFORT_ORDINAIRE;

        return $this;
    }

    public function getCapacite(): int
    {
        return $this->capacite;
    }

    public function setCapacite(int $capacite): static
    {
        $this->capacite = max(1, min(50, $capacite));

        return $this;
    }

    public function getTarifNuit(): float
    {
        return $this->tarifNuit;
    }

    public function setTarifNuit(float $tarifNuit): static
    {
        $this->tarifNuit = max(0.0, $tarifNuit);

        return $this;
    }

    /** @return list<string> */
    public function getEquipements(): array
    {
        return $this->equipements;
    }

    /** @param list<string> $equipements */
    public function setEquipements(array $equipements): static
    {
        $this->equipements = array_values(array_filter(array_map('strval', $equipements)));

        return $this;
    }

    public function isActif(): bool
    {
        return $this->actif;
    }

    public function setActif(bool $actif): static
    {
        $this->actif = $actif;

        return $this;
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
