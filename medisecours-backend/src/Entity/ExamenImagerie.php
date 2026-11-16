<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Examen d'imagerie médicale demandé, planifié, réalisé, interprété puis
 * publié.
 *
 * Le circuit suit la vie réelle d'un service d'imagerie en établissement :
 * demande -> programmation (créneau + salle, le patient est convoqué) ->
 * réalisation (cliché acquis, consentement vérifié) -> compte rendu ->
 * validation signée -> publication au dossier. Chaque étape est horodatée
 * et l'identité du manipulateur qui valide est conservée.
 */
#[ORM\Entity]
#[ORM\Index(name: 'idx_examen_imagerie_centre_statut', columns: ['centre_id', 'statut'])]
#[ORM\Index(name: 'idx_examen_imagerie_dossier', columns: ['dossier_id'])]
#[ORM\Index(name: 'idx_examen_imagerie_patient', columns: ['patient_id'])]
#[ORM\Index(name: 'idx_examen_imagerie_scheduled', columns: ['centre_id', 'scheduled_at'])]
class ExamenImagerie
{
    public const STATUT_DEMANDE = 'DEMANDE';
    public const STATUT_PROGRAMME = 'PROGRAMME';
    public const STATUT_REALISE = 'REALISE';
    public const STATUT_A_VALIDER = 'A_VALIDER';
    public const STATUT_VALIDE = 'VALIDE';
    public const STATUT_PUBLIE = 'PUBLIE';
    public const STATUT_ANNULE = 'ANNULE';

    public const STATUTS = [
        self::STATUT_DEMANDE,
        self::STATUT_PROGRAMME,
        self::STATUT_REALISE,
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

    /** Modalités d'imagerie disponibles sur le plateau technique. */
    public const MODALITES = [
        'RADIOGRAPHIE',
        'ECHOGRAPHIE',
        'SCANNER',
        'IRM',
        'MAMMOGRAPHIE',
        'DENSITOMETRIE',
        'PANORAMIQUE_DENTAIRE',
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
    private ?User $manipulateur = null;

    #[ORM\Column(length: 40)]
    private string $modalite = 'RADIOGRAPHIE';

    /** Région anatomique ou organe exploré, ex. : thorax, bassin, crâne. */
    #[ORM\Column(length: 120)]
    private string $region = '';

    #[ORM\Column(length: 255)]
    private string $libelle = '';

    #[ORM\Column(length: 20, options: ['default' => self::PRIORITE_NORMALE])]
    private string $priorite = self::PRIORITE_NORMALE;

    #[ORM\Column(length: 20, options: ['default' => self::STATUT_DEMANDE])]
    private string $statut = self::STATUT_DEMANDE;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $scheduledAt = null;

    /** Salle ou appareil réservé, ex. : Scanner 1, Écho aspirine, ERF. */
    #[ORM\Column(length: 60, nullable: true)]
    private ?string $salle = null;

    /** Consentement oral traçé avant exposition aux rayonnements. */
    #[ORM\Column(options: ['default' => false])]
    private bool $consentement = false;

    /** Grossesse écartée chez la femme en âge de procréer avant cliché. */
    #[ORM\Column(nullable: true)]
    private ?bool $grossesseEcartee = null;

    /** Allergie connue aux produits de contraste iodés ou gadolinium. */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $allergieContraste = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $realizedAt = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $compteRendu = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $commentaire = null;

    /** URL du média source (compte rendu scanné ou cliché de référence). */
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
        $this->numero = 'IMG-'.(new \DateTimeImmutable())->format('ymd').'-'.strtoupper(bin2hex(random_bytes(3)));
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

    public function getManipulateur(): ?User
    {
        return $this->manipulateur;
    }

    public function setManipulateur(?User $manipulateur): static
    {
        $this->manipulateur = $manipulateur;

        return $this;
    }

    public function getModalite(): string
    {
        return $this->modalite;
    }

    public function setModalite(string $modalite): static
    {
        $this->modalite = $modalite;

        return $this;
    }

    public function getRegion(): string
    {
        return $this->region;
    }

    public function setRegion(string $region): static
    {
        $this->region = $region;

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

    public function getScheduledAt(): ?\DateTimeImmutable
    {
        return $this->scheduledAt;
    }

    public function setScheduledAt(?\DateTimeImmutable $scheduledAt): static
    {
        $this->scheduledAt = $scheduledAt;

        return $this;
    }

    public function getSalle(): ?string
    {
        return $this->salle;
    }

    public function setSalle(?string $salle): static
    {
        $this->salle = $salle;

        return $this;
    }

    public function isConsentement(): bool
    {
        return $this->consentement;
    }

    public function setConsentement(bool $consentement): static
    {
        $this->consentement = $consentement;

        return $this;
    }

    public function getGrossesseEcartee(): ?bool
    {
        return $this->grossesseEcartee;
    }

    public function setGrossesseEcartee(?bool $grossesseEcartee): static
    {
        $this->grossesseEcartee = $grossesseEcartee;

        return $this;
    }

    public function getAllergieContraste(): ?string
    {
        return $this->allergieContraste;
    }

    public function setAllergieContraste(?string $allergieContraste): static
    {
        $this->allergieContraste = $allergieContraste;

        return $this;
    }

    public function getRealizedAt(): ?\DateTimeImmutable
    {
        return $this->realizedAt;
    }

    public function setRealizedAt(?\DateTimeImmutable $realizedAt): static
    {
        $this->realizedAt = $realizedAt;

        return $this;
    }

    public function getCompteRendu(): ?string
    {
        return $this->compteRendu;
    }

    public function setCompteRendu(?string $compteRendu): static
    {
        $this->compteRendu = $compteRendu;
        $this->touch();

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
