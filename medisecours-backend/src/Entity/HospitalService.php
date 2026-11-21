<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Service ou unité de soins d'un établissement. */
#[ORM\Entity]
#[ORM\Table(name: 'hospital_service', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_hospital_service_code', columns: ['config_id', 'code']),
], indexes: [
    new ORM\Index(name: 'idx_hospital_service_ordre', columns: ['config_id', 'ordre']),
])]
class HospitalService
{
    public const TYPE_MEDECINE = 'MEDECINE';
    public const TYPE_CHIRURGIE = 'CHIRURGIE';
    public const TYPE_MATERNITE = 'MATERNITE';
    public const TYPE_PEDIATRIE = 'PEDIATRIE';
    public const TYPE_URGENCES = 'URGENCES';
    public const TYPE_BLOC = 'BLOC';
    public const TYPE_REANIMATION = 'REANIMATION';
    public const TYPE_AUTRE = 'AUTRE';

    public const TYPES = [
        self::TYPE_MEDECINE, self::TYPE_CHIRURGIE, self::TYPE_MATERNITE,
        self::TYPE_PEDIATRIE, self::TYPE_URGENCES, self::TYPE_BLOC,
        self::TYPE_REANIMATION, self::TYPE_AUTRE,
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: HospitalisationConfig::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?HospitalisationConfig $config = null;

    #[ORM\Column(length: 40)]
    private string $code = '';

    #[ORM\Column(length: 120)]
    private string $nom = '';

    #[ORM\Column(length: 30)]
    private string $type = self::TYPE_MEDECINE;

    #[ORM\Column(type: Types::INTEGER)]
    private int $ordre = 0;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $actif = true;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $description = null;

    #[ORM\ManyToOne(targetEntity: PersonnelSante::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?PersonnelSante $responsable = null;

    #[ORM\Column(type: Types::BOOLEAN, nullable: true)]
    private ?bool $gardeMaladeNuitAutorisee = null;

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getConfig(): ?HospitalisationConfig
    {
        return $this->config;
    }

    public function setConfig(?HospitalisationConfig $config): static
    {
        $this->config = $config;

        return $this;
    }

    public function getCode(): string
    {
        return $this->code;
    }

    public function setCode(string $code): static
    {
        $this->code = strtoupper(substr(trim($code), 0, 40));

        return $this;
    }

    public function getNom(): string
    {
        return $this->nom;
    }

    public function setNom(string $nom): static
    {
        $this->nom = trim(substr($nom, 0, 120));

        return $this;
    }

    public function getType(): string
    {
        return $this->type;
    }

    public function setType(string $type): static
    {
        $this->type = in_array($type, self::TYPES, true) ? $type : self::TYPE_AUTRE;

        return $this;
    }

    public function getOrdre(): int
    {
        return $this->ordre;
    }

    public function setOrdre(int $ordre): static
    {
        $this->ordre = $ordre;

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

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function setDescription(?string $description): static
    {
        $this->description = $description;

        return $this;
    }

    public function getResponsable(): ?PersonnelSante
    {
        return $this->responsable;
    }

    public function setResponsable(?PersonnelSante $responsable): static
    {
        $this->responsable = $responsable;

        return $this;
    }

    public function getGardeMaladeNuitAutorisee(): ?bool
    {
        return $this->gardeMaladeNuitAutorisee;
    }

    public function setGardeMaladeNuitAutorisee(?bool $gardeMaladeNuitAutorisee): static
    {
        $this->gardeMaladeNuitAutorisee = $gardeMaladeNuitAutorisee;

        return $this;
    }
}
