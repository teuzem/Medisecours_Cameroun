<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Dossier médical clôturé et versé aux archives de l'établissement.
 *
 * Le circuit suit la matérialité de l'archivage : le dossier est clôturé
 * (signature du médecin/personnel), l'archiviste le réceptionne et lui
 * attribue une cote, vérifie la complétude, puis il est rangé en rayonnage.
 * Toute sortie du fonds (consultation) est tracée dans le journal avec un
 * motif, puis le retour est enregistré. La date de conservation (20 ans
 * après la clôture, art. R1112-7 CSP France) est calculée à la réception et
 * pilote l'éligibilité à l'élimination.
 */
#[ORM\Entity]
#[ORM\UniqueConstraint(name: 'uniq_archive_dossier', columns: ['dossier_id'])]
#[ORM\Index(name: 'idx_archive_centre_statut', columns: ['centre_id', 'statut'])]
#[ORM\Index(name: 'idx_archive_conservation', columns: ['centre_id', 'conservation_jusqu_a'])]
class ArchiveDossier
{
    public const STATUT_EN_COURS = 'EN_COURS';
    public const STATUT_ARCHIVE = 'ARCHIVE';
    public const STATUT_SORTI = 'SORTI';
    public const STATUT_ELIMINE = 'ELIMINE';

    public const STATUTS = [
        self::STATUT_EN_COURS,
        self::STATUT_ARCHIVE,
        self::STATUT_SORTI,
        self::STATUT_ELIMINE,
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    /** Cote d'archive unique par établissement, ex. : ARC-2604-A1B2C3. */
    #[ORM\Column(length: 40, unique: true)]
    private string $cote;

    #[ORM\ManyToOne(targetEntity: DossierMedical::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?DossierMedical $dossier = null;

    #[ORM\ManyToOne(targetEntity: Patient::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Patient $patient = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $receptionnePar = null;

    #[ORM\Column(length: 20, options: ['default' => self::STATUT_EN_COURS])]
    private string $statut = self::STATUT_EN_COURS;

    /** Inventaire déclaré par le service cédant (nombre de pièces). */
    #[ORM\Column(nullable: true)]
    private ?int $nombrePieces = null;

    /** Complétude vérifiée par l'archiviste à la réception. */
    #[ORM\Column(options: ['default' => false])]
    private bool $completudeVerifiee = false;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $rayon = null;

    #[ORM\Column(length: 30, nullable: true)]
    private ?string $etage = null;

    #[ORM\Column(length: 40, nullable: true)]
    private ?string $boite = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $motif = null;

    /** Clôture + 20 ans : échéance réglementaire de conservation. */
    #[ORM\Column(type: 'date_immutable')]
    private \DateTimeImmutable $conservationJusquA;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $archivedAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $eliminatedAt = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $eliminationMotif = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $eliminatedBy = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
        $this->conservationJusquA = new \DateTimeImmutable('+20 years');
        $this->cote = 'ARC-'.(new \DateTimeImmutable())->format('ym').'-'.strtoupper(bin2hex(random_bytes(3)));
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getCote(): string
    {
        return $this->cote;
    }

    public function setCote(string $cote): static
    {
        $this->cote = $cote;

        return $this;
    }

    public function getDossier(): ?DossierMedical
    {
        return $this->dossier;
    }

    public function setDossier(?DossierMedical $dossier): static
    {
        $this->dossier = $dossier;

        return $this;
    }

    public function getPatient(): ?Patient
    {
        return $this->patient;
    }

    public function setPatient(?Patient $patient): static
    {
        $this->patient = $patient;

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

    public function getReceptionnePar(): ?User
    {
        return $this->receptionnePar;
    }

    public function setReceptionnePar(?User $receptionnePar): static
    {
        $this->receptionnePar = $receptionnePar;

        return $this;
    }

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $this->statut = in_array($statut, self::STATUTS, true) ? $statut : self::STATUT_EN_COURS;
        $this->touch();

        return $this;
    }

    public function getNombrePieces(): ?int
    {
        return $this->nombrePieces;
    }

    public function setNombrePieces(?int $nombrePieces): static
    {
        $this->nombrePieces = $nombrePieces;

        return $this;
    }

    public function isCompletudeVerifiee(): bool
    {
        return $this->completudeVerifiee;
    }

    public function setCompletudeVerifiee(bool $completudeVerifiee): static
    {
        $this->completudeVerifiee = $completudeVerifiee;

        return $this;
    }

    public function getRayon(): ?string
    {
        return $this->rayon;
    }

    public function setRayon(?string $rayon): static
    {
        $this->rayon = $rayon;

        return $this;
    }

    public function getEtage(): ?string
    {
        return $this->etage;
    }

    public function setEtage(?string $etage): static
    {
        $this->etage = $etage;

        return $this;
    }

    public function getBoite(): ?string
    {
        return $this->boite;
    }

    public function setBoite(?string $boite): static
    {
        $this->boite = $boite;

        return $this;
    }

    public function getMotif(): ?string
    {
        return $this->motif;
    }

    public function setMotif(?string $motif): static
    {
        $this->motif = $motif;

        return $this;
    }

    public function getConservationJusquA(): \DateTimeImmutable
    {
        return $this->conservationJusquA;
    }

    public function setConservationJusquA(\DateTimeImmutable $conservationJusquA): static
    {
        $this->conservationJusquA = $conservationJusquA;

        return $this;
    }

    public function getArchivedAt(): ?\DateTimeImmutable
    {
        return $this->archivedAt;
    }

    public function setArchivedAt(?\DateTimeImmutable $archivedAt): static
    {
        $this->archivedAt = $archivedAt;

        return $this;
    }

    public function getEliminatedAt(): ?\DateTimeImmutable
    {
        return $this->eliminatedAt;
    }

    public function setEliminatedAt(?\DateTimeImmutable $eliminatedAt): static
    {
        $this->eliminatedAt = $eliminatedAt;

        return $this;
    }

    public function getEliminationMotif(): ?string
    {
        return $this->eliminationMotif;
    }

    public function setEliminationMotif(?string $eliminationMotif): static
    {
        $this->eliminationMotif = $eliminationMotif;

        return $this;
    }

    public function getEliminatedBy(): ?User
    {
        return $this->eliminatedBy;
    }

    public function setEliminatedBy(?User $eliminatedBy): static
    {
        $this->eliminatedBy = $eliminatedBy;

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
