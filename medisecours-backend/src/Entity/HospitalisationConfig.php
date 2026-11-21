<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\HospitalisationConfigRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Configuration propre à chaque établissement pour la gestion des séjours.
 *
 * Un centre de santé peut n'utiliser qu'un service et quelques lits. Un
 * hôpital général décrit ici tous ses services, ses chambres, ses tarifs et
 * ses règles d'hébergement. Les champs `commodites` et `regles` sont libres
 * pour absorber les usages locaux sans modifier le schéma.
 */
#[ORM\Entity(repositoryClass: HospitalisationConfigRepository::class)]
#[ORM\Table(name: 'hospitalisation_config')]
class HospitalisationConfig
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\OneToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    #[ORM\Column(length: 20)]
    private string $prefixeNumero = 'HOSP';

    #[ORM\Column(length: 10)]
    private string $devise = 'XAF';

    #[ORM\Column(type: Types::FLOAT)]
    private float $tarifNuitDefaut = 0.0;

    #[ORM\Column(type: Types::FLOAT)]
    private float $cautionDefaut = 0.0;

    #[ORM\Column(type: Types::INTEGER)]
    private int $conservationAnnees = 20;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $gardeMaladeAutorise = true;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $gardeMaladeNuitAutorisee = false;

    #[ORM\Column(type: Types::JSON)]
    private array $commodites = [];

    #[ORM\Column(type: Types::JSON)]
    private array $regles = [];

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $actif = true;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $updatedAt;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $updatedBy = null;

    public function __construct()
    {
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getCentre(): ?CentreDeSante
    {
        return $this->centre;
    }

    public function setCentre(?CentreDeSante $centre): static
    {
        $this->centre = $centre;

        return $this;
    }

    public function getPrefixeNumero(): string
    {
        return $this->prefixeNumero;
    }

    public function setPrefixeNumero(string $prefixeNumero): static
    {
        $this->prefixeNumero = strtoupper(substr(trim($prefixeNumero), 0, 20)) ?: 'HOSP';

        return $this;
    }

    public function getDevise(): string
    {
        return $this->devise;
    }

    public function setDevise(string $devise): static
    {
        $this->devise = strtoupper(substr(trim($devise), 0, 10)) ?: 'XAF';

        return $this;
    }

    public function getTarifNuitDefaut(): float
    {
        return $this->tarifNuitDefaut;
    }

    public function setTarifNuitDefaut(float $tarifNuitDefaut): static
    {
        $this->tarifNuitDefaut = max(0.0, $tarifNuitDefaut);

        return $this;
    }

    public function getCautionDefaut(): float
    {
        return $this->cautionDefaut;
    }

    public function setCautionDefaut(float $cautionDefaut): static
    {
        $this->cautionDefaut = max(0.0, $cautionDefaut);

        return $this;
    }

    public function getConservationAnnees(): int
    {
        return $this->conservationAnnees;
    }

    public function setConservationAnnees(int $conservationAnnees): static
    {
        $this->conservationAnnees = max(1, min(100, $conservationAnnees));

        return $this;
    }

    public function isGardeMaladeAutorise(): bool
    {
        return $this->gardeMaladeAutorise;
    }

    public function setGardeMaladeAutorise(bool $gardeMaladeAutorise): static
    {
        $this->gardeMaladeAutorise = $gardeMaladeAutorise;

        return $this;
    }

    public function isGardeMaladeNuitAutorisee(): bool
    {
        return $this->gardeMaladeNuitAutorisee;
    }

    public function setGardeMaladeNuitAutorisee(bool $gardeMaladeNuitAutorisee): static
    {
        $this->gardeMaladeNuitAutorisee = $gardeMaladeNuitAutorisee;

        return $this;
    }

    /** @return list<array<string, mixed>> */
    public function getCommodites(): array
    {
        return $this->commodites;
    }

    /** @param list<array<string, mixed>> $commodites */
    public function setCommodites(array $commodites): static
    {
        $this->commodites = array_values($commodites);

        return $this;
    }

    /** @return array<string, mixed> */
    public function getRegles(): array
    {
        return $this->regles;
    }

    /** @param array<string, mixed> $regles */
    public function setRegles(array $regles): static
    {
        $this->regles = $regles;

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

    public function getUpdatedAt(): \DateTimeImmutable
    {
        return $this->updatedAt;
    }

    public function touch(): static
    {
        $this->updatedAt = new \DateTimeImmutable();

        return $this;
    }

    public function getUpdatedBy(): ?User
    {
        return $this->updatedBy;
    }

    public function setUpdatedBy(?User $updatedBy): static
    {
        $this->updatedBy = $updatedBy;

        return $this;
    }
}
