<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Examen de laboratoire demandé, prélevé, analysé, validé puis publié.
 *
 * Le circuit suit la vie réelle d'un laboratoire d'établissement :
 * demande -> prélèvement -> analyse -> validation signée -> publication au
 * dossier. Chaque étape est horodatée et l'identité du technicien qui valide
 * est conservée. Les résultats structurés sont stockés en JSON pour rester
 * lisibles par le patient, le médecin et les exports PDF.
 */
#[ORM\Entity]
#[ORM\Index(name: 'idx_examen_labo_centre_statut', columns: ['centre_id', 'statut'])]
#[ORM\Index(name: 'idx_examen_labo_dossier', columns: ['dossier_id'])]
#[ORM\Index(name: 'idx_examen_labo_patient', columns: ['patient_id'])]
class ExamenLaboratoire
{
    public const STATUT_DEMANDE = 'DEMANDE';
    public const STATUT_PRELEVE = 'PRELEVE';
    public const STATUT_EN_ANALYSE = 'EN_ANALYSE';
    public const STATUT_A_VALIDER = 'A_VALIDER';
    public const STATUT_VALIDE = 'VALIDE';
    public const STATUT_PUBLIE = 'PUBLIE';
    public const STATUT_ANNULE = 'ANNULE';

    public const STATUTS = [
        self::STATUT_DEMANDE,
        self::STATUT_PRELEVE,
        self::STATUT_EN_ANALYSE,
        self::STATUT_A_VALIDER,
        self::STATUT_VALIDE,
        self::STATUT_PUBLIE,
        self::STATUT_ANNULE,
    ];

    public const PRIORITE_NORMALE = 'NORMALE';
    public const PRIORITE_URGENTE = 'URGENTE';
    public const PRIORITE_STAT = 'STAT';

    public const PRIORITES = [
        self::PRIORITE_NORMALE,
        self::PRIORITE_URGENTE,
        self::PRIORITE_STAT,
    ];

    public const TYPES = [
        'HEMATOLOGIE',
        'BIOCHIMIE',
        'MICROBIOLOGIE',
        'SEROLOGIE',
        'HORMONOLOGIE',
        'IMMUNOLOGIE',
        'TOXICOLOGIE',
        'ANATOMOPATHOLOGIE',
        'AUTRE',
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 30, unique: true)]
    private string $numero;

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
    private ?User $demandePar = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $technicien = null;

    #[ORM\Column(length: 40)]
    private string $typeExamen = 'BIOCHIMIE';

    #[ORM\Column(length: 255)]
    private string $libelle = '';

    #[ORM\Column(length: 20, options: ['default' => self::PRIORITE_NORMALE])]
    private string $priorite = self::PRIORITE_NORMALE;

    #[ORM\Column(length: 20, options: ['default' => self::STATUT_DEMANDE])]
    private string $statut = self::STATUT_DEMANDE;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $prelevementAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $resultatAt = null;

    /**
     * Résultats structurés : liste de { code, libelle, valeur, unite,
     * reference, interpretation }. L'ordre est celui du bulletin.
     *
     * @var array<int, array<string, mixed>>|null
     */
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $resultats = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $conclusion = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $commentaire = null;

    /** Texte brut reconnu par OCR, conservé pour l'audit et la correction. */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $ocrTexte = null;

    #[ORM\Column(nullable: true)]
    private ?float $ocrConfiance = null;

    /** URL du média source (scan ou PDF téléversé). */
    #[ORM\Column(length: 500, nullable: true)]
    private ?string $documentUrl = null;

    #[ORM\Column(length: 64, nullable: true)]
    private ?string $signatureHash = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $cachetUrl = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $validePar = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $valideAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $publieAt = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
        $this->numero = 'LAB-'.(new \DateTimeImmutable())->format('ymd').'-'.strtoupper(bin2hex(random_bytes(3)));
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getNumero(): string
    {
        return $this->numero;
    }

    public function setNumero(string $numero): static
    {
        $this->numero = $numero;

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

    public function getDemandePar(): ?User
    {
        return $this->demandePar;
    }

    public function setDemandePar(?User $demandePar): static
    {
        $this->demandePar = $demandePar;

        return $this;
    }

    public function getTechnicien(): ?User
    {
        return $this->technicien;
    }

    public function setTechnicien(?User $technicien): static
    {
        $this->technicien = $technicien;

        return $this;
    }

    public function getTypeExamen(): string
    {
        return $this->typeExamen;
    }

    public function setTypeExamen(string $typeExamen): static
    {
        $this->typeExamen = $typeExamen;

        return $this;
    }

    public function getLibelle(): string
    {
        return $this->libelle;
    }

    public function setLibelle(string $libelle): static
    {
        $this->libelle = $libelle;

        return $this;
    }

    public function getPriorite(): string
    {
        return $this->priorite;
    }

    public function setPriorite(string $priorite): static
    {
        $this->priorite = $priorite;

        return $this;
    }

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $this->statut = $statut;
        $this->touch();

        return $this;
    }

    public function getPrelevementAt(): ?\DateTimeImmutable
    {
        return $this->prelevementAt;
    }

    public function setPrelevementAt(?\DateTimeImmutable $prelevementAt): static
    {
        $this->prelevementAt = $prelevementAt;

        return $this;
    }

    public function getResultatAt(): ?\DateTimeImmutable
    {
        return $this->resultatAt;
    }

    public function setResultatAt(?\DateTimeImmutable $resultatAt): static
    {
        $this->resultatAt = $resultatAt;

        return $this;
    }

    /** @return array<int, array<string, mixed>> */
    public function getResultats(): array
    {
        return $this->resultats ?? [];
    }

    /** @param array<int, array<string, mixed>>|null $resultats */
    public function setResultats(?array $resultats): static
    {
        $this->resultats = $resultats;
        $this->touch();

        return $this;
    }

    public function getConclusion(): ?string
    {
        return $this->conclusion;
    }

    public function setConclusion(?string $conclusion): static
    {
        $this->conclusion = $conclusion;

        return $this;
    }

    public function getCommentaire(): ?string
    {
        return $this->commentaire;
    }

    public function setCommentaire(?string $commentaire): static
    {
        $this->commentaire = $commentaire;

        return $this;
    }

    public function getOcrTexte(): ?string
    {
        return $this->ocrTexte;
    }

    public function setOcrTexte(?string $ocrTexte): static
    {
        $this->ocrTexte = $ocrTexte;

        return $this;
    }

    public function getOcrConfiance(): ?float
    {
        return $this->ocrConfiance;
    }

    public function setOcrConfiance(?float $ocrConfiance): static
    {
        $this->ocrConfiance = $ocrConfiance;

        return $this;
    }

    public function getDocumentUrl(): ?string
    {
        return $this->documentUrl;
    }

    public function setDocumentUrl(?string $documentUrl): static
    {
        $this->documentUrl = $documentUrl;

        return $this;
    }

    public function getSignatureHash(): ?string
    {
        return $this->signatureHash;
    }

    public function setSignatureHash(?string $signatureHash): static
    {
        $this->signatureHash = $signatureHash;

        return $this;
    }

    public function getCachetUrl(): ?string
    {
        return $this->cachetUrl;
    }

    public function setCachetUrl(?string $cachetUrl): static
    {
        $this->cachetUrl = $cachetUrl;

        return $this;
    }

    public function getValidePar(): ?User
    {
        return $this->validePar;
    }

    public function setValidePar(?User $validePar): static
    {
        $this->validePar = $validePar;

        return $this;
    }

    public function getValideAt(): ?\DateTimeImmutable
    {
        return $this->valideAt;
    }

    public function setValideAt(?\DateTimeImmutable $valideAt): static
    {
        $this->valideAt = $valideAt;

        return $this;
    }

    public function getPublieAt(): ?\DateTimeImmutable
    {
        return $this->publieAt;
    }

    public function setPublieAt(?\DateTimeImmutable $publieAt): static
    {
        $this->publieAt = $publieAt;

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
