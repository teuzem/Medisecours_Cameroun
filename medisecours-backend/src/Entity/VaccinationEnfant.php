<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Dose vaccinale d'un nouveau-né, générée à partir du calendrier EPI
 * Cameroun (aligné sur les recommandations OMS) au moment de l'accouchement.
 *
 * Chaque ligne représente une dose attendue pour un enfant identifié par la
 * grossesse dont il est issu. Le calendrier couvre la naissance (BCG, OPV-0,
 * hépatite B), les rappels à 6, 10 et 14 semaines (pentavalent DTC-HepB-Hib,
 * pneumocoque 13, polio oral, rotavirus, IPV), la supplémentation en
 * vitamine A à 6, 12 et 18 mois, la rougeole à 9 mois et 18 mois et la
 * fièvre jaune à 9 mois.
 *
 * Le statut ADMINISTREE est posé par le personnel habilité (sage-femme,
 * infirmier, service de vaccination) avec date, numéro de lot et site. Les
 * rappels persistants (notification, email, push, calendrier) sont pilotés
 * par la commande app:send-rappels.
 */
#[ORM\Entity]
#[ORM\Table(name: 'vaccination_enfant')]
#[ORM\UniqueConstraint(name: 'uniq_vaccination_dose', columns: ['grossesse_id', 'vaccin_code'])]
#[ORM\Index(name: 'idx_vaccination_centre_prevue', columns: ['centre_id', 'statut', 'date_prevue'])]
#[ORM\Index(name: 'idx_vaccination_grossesse', columns: ['grossesse_id', 'statut'])]
class VaccinationEnfant
{
    public const STATUT_PREVUE = 'PREVUE';
    public const STATUT_ADMINISTREE = 'ADMINISTREE';

    public const STATUTS = [
        self::STATUT_PREVUE,
        self::STATUT_ADMINISTREE,
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Grossesse::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Grossesse $grossesse = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    /** Code stable de la dose (BCG, OPV0, PENTA1, VIT_A1...). */
    #[ORM\Column(length: 40)]
    private string $vaccinCode = '';

    /** Libellé complet affiché (ex. "DTC-HepB-Hib 1 (Pentavalent)"). */
    #[ORM\Column(length: 150)]
    private string $vaccinLabel = '';

    /** Âge recommandé en jours à partir de la naissance. */
    #[ORM\Column]
    private int $ageJours = 0;

    /** Libellé d'âge lisible (ex. "Naissance", "6 semaines"). */
    #[ORM\Column(length: 40)]
    private string $ageLabel = '';

    #[ORM\Column(type: 'date_immutable')]
    private \DateTimeImmutable $datePrevue;

    #[ORM\Column(type: 'date_immutable', nullable: true)]
    private ?\DateTimeImmutable $dateAdministration = null;

    #[ORM\Column(length: 15, options: ['default' => self::STATUT_PREVUE])]
    private string $statut = self::STATUT_PREVUE;

    /** Numéro de lot du vaccin administré. */
    #[ORM\Column(length: 60, nullable: true)]
    private ?string $lot = null;

    /** Site d'injection ou voie d'administration (ex. "cuisse droite", "oral"). */
    #[ORM\Column(length: 60, nullable: true)]
    private ?string $siteAdministration = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $administrePar = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $notes = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
        $this->datePrevue = new \DateTimeImmutable('today');
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getGrossesse(): ?Grossesse
    {
        return $this->grossesse;
    }

    public function setGrossesse(?Grossesse $grossesse): static
    {
        $this->grossesse = $grossesse;

        return $this;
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

    public function getVaccinCode(): string
    {
        return $this->vaccinCode;
    }

    public function setVaccinCode(string $vaccinCode): static
    {
        $this->vaccinCode = strtoupper(trim($vaccinCode));

        return $this;
    }

    public function getVaccinLabel(): string
    {
        return $this->vaccinLabel;
    }

    public function setVaccinLabel(string $vaccinLabel): static
    {
        $this->vaccinLabel = trim($vaccinLabel);

        return $this;
    }

    public function getAgeJours(): int
    {
        return $this->ageJours;
    }

    public function setAgeJours(int $ageJours): static
    {
        $this->ageJours = max(0, $ageJours);

        return $this;
    }

    public function getAgeLabel(): string
    {
        return $this->ageLabel;
    }

    public function setAgeLabel(string $ageLabel): static
    {
        $this->ageLabel = trim($ageLabel);

        return $this;
    }

    public function getDatePrevue(): \DateTimeImmutable
    {
        return $this->datePrevue;
    }

    public function setDatePrevue(\DateTimeImmutable $datePrevue): static
    {
        $this->datePrevue = $datePrevue;

        return $this;
    }

    public function getDateAdministration(): ?\DateTimeImmutable
    {
        return $this->dateAdministration;
    }

    public function setDateAdministration(?\DateTimeImmutable $dateAdministration): static
    {
        $this->dateAdministration = $dateAdministration;

        return $this;
    }

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $statut = strtoupper(trim($statut));
        $this->statut = in_array($statut, self::STATUTS, true) ? $statut : self::STATUT_PREVUE;
        $this->touch();

        return $this;
    }

    public function isAdministree(): bool
    {
        return $this->statut === self::STATUT_ADMINISTREE;
    }

    /** Dose non administrée dont la date prévue est dépassée. */
    public function estEnRetard(?\DateTimeImmutable $today = null): bool
    {
        $today = $today ?? new \DateTimeImmutable('today');

        return !$this->isAdministree() && $this->datePrevue < $today;
    }

    public function getLot(): ?string
    {
        return $this->lot;
    }

    public function setLot(?string $lot): static
    {
        $lot = $lot !== null ? trim($lot) : null;
        $this->lot = $lot !== '' ? $lot : null;

        return $this;
    }

    public function getSiteAdministration(): ?string
    {
        return $this->siteAdministration;
    }

    public function setSiteAdministration(?string $siteAdministration): static
    {
        $site = $siteAdministration !== null ? trim($siteAdministration) : null;
        $this->siteAdministration = $site !== '' ? $site : null;

        return $this;
    }

    public function getAdministrePar(): ?User
    {
        return $this->administrePar;
    }

    public function setAdministrePar(?User $administrePar): static
    {
        $this->administrePar = $administrePar;

        return $this;
    }

    public function getNotes(): ?string
    {
        return $this->notes;
    }

    public function setNotes(?string $notes): static
    {
        $notes = $notes !== null ? trim($notes) : null;
        $this->notes = $notes !== '' ? $notes : null;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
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
}
