<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\HospitalisationRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Séjour d'un patient dans un établissement.
 *
 * Le parcours clinique et le parcours administratif restent distincts : un
 * patient admis en urgence est pris en charge avant que son dossier soit
 * régularisé. La sortie prononcée par le médecin est elle aussi distincte du
 * solde de la facture et de l'autorisation de quitter l'établissement.
 */
#[ORM\Entity(repositoryClass: HospitalisationRepository::class)]
#[ORM\Table(name: 'hospitalisation', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_hospitalisation_numero', columns: ['centre_id', 'numero']),
], indexes: [
    new ORM\Index(name: 'idx_hospitalisation_statut', columns: ['centre_id', 'statut']),
    new ORM\Index(name: 'idx_hospitalisation_date', columns: ['centre_id', 'date_admission']),
    new ORM\Index(name: 'idx_hospitalisation_recherche', columns: ['search_norm']),
])]
class Hospitalisation
{
    public const STATUT_EN_ATTENTE = 'EN_ATTENTE';
    public const STATUT_ADMIS = 'ADMIS';
    public const STATUT_HOSPITALISE = 'HOSPITALISE';
    public const STATUT_TRANSFERE = 'TRANSFERE';
    public const STATUT_SORTIE_PREVUE = 'SORTIE_PREVUE';
    public const STATUT_SORTI = 'SORTI';
    public const STATUT_DECES = 'DECES';
    public const STATUT_CONTRE_AVIS = 'CONTRE_AVIS';
    public const STATUT_ANNULE = 'ANNULE';

    public const STATUTS = [
        self::STATUT_EN_ATTENTE, self::STATUT_ADMIS, self::STATUT_HOSPITALISE,
        self::STATUT_TRANSFERE, self::STATUT_SORTIE_PREVUE, self::STATUT_SORTI,
        self::STATUT_DECES, self::STATUT_CONTRE_AVIS, self::STATUT_ANNULE,
    ];

    public const STATUTS_ACTIFS = [
        self::STATUT_ADMIS, self::STATUT_HOSPITALISE, self::STATUT_TRANSFERE, self::STATUT_SORTIE_PREVUE,
    ];

    public const MODE_PROGRAMME = 'PROGRAMME';
    public const MODE_CONSULTATION = 'CONSULTATION';
    public const MODE_URGENCE = 'URGENCE';
    public const MODE_TRANSFERT = 'TRANSFERT';
    public const MODE_NAISSANCE = 'NAISSANCE';

    public const MODES_ENTREE = [
        self::MODE_PROGRAMME, self::MODE_CONSULTATION, self::MODE_URGENCE,
        self::MODE_TRANSFERT, self::MODE_NAISSANCE,
    ];

    public const SORTIE_GUERISON = 'GUERISON';
    public const SORTIE_AMELIORE = 'AMELIORE';
    public const SORTIE_STATIONNAIRE = 'STATIONNAIRE';
    public const SORTIE_TRANSFERT = 'TRANSFERT';
    public const SORTIE_DECES = 'DECES';
    public const SORTIE_CONTRE_AVIS = 'CONTRE_AVIS';
    public const SORTIE_DEPART = 'DEPART';
    public const SORTIE_DOMICILE_ACCOMPAGNE = 'DOMICILE_ACCOMPAGNE';

    public const TYPES_SORTIE = [
        self::SORTIE_GUERISON, self::SORTIE_AMELIORE, self::SORTIE_STATIONNAIRE,
        self::SORTIE_TRANSFERT, self::SORTIE_DECES, self::SORTIE_CONTRE_AVIS,
        self::SORTIE_DEPART, self::SORTIE_DOMICILE_ACCOMPAGNE,
    ];

    public const GARDE_PRESENCE_JOUR = 'JOUR';
    public const GARDE_PRESENCE_NUIT = 'NUIT';
    public const GARDE_PRESENCE_INTERDITE = 'INTERDITE';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    #[ORM\Column(length: 60)]
    private string $numero = '';

    #[ORM\ManyToOne(targetEntity: DossierMedical::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?DossierMedical $dossier = null;

    #[ORM\ManyToOne(targetEntity: Patient::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Patient $patient = null;

    #[ORM\ManyToOne(targetEntity: HospitalService::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?HospitalService $service = null;

    #[ORM\ManyToOne(targetEntity: HospitalRoom::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?HospitalRoom $room = null;

    #[ORM\ManyToOne(targetEntity: HospitalBed::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?HospitalBed $bed = null;

    #[ORM\ManyToOne(targetEntity: PersonnelSante::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?PersonnelSante $medecinTraitant = null;

    #[ORM\Column(length: 30)]
    private string $statut = self::STATUT_EN_ATTENTE;

    #[ORM\Column(length: 30)]
    private string $modeEntree = self::MODE_CONSULTATION;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $provenance = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $motif = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $diagnosticEntree = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $diagnosticPrincipal = null;

    #[ORM\Column(type: Types::JSON)]
    private array $diagnosticsSecondaires = [];

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $antecedents = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $dateAdmission;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dateSortiePrevue = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dateSortieReelle = null;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $gardeMaladePresent = false;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $gardeMaladeNom = null;

    #[ORM\Column(length: 80, nullable: true)]
    private ?string $gardeMaladeLien = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $gardeMaladeTelephone = null;

    #[ORM\Column(length: 30)]
    private string $gardeMaladePresence = self::GARDE_PRESENCE_JOUR;

    #[ORM\Column(length: 40, nullable: true)]
    private ?string $gardeMaladeBadge = null;

    #[ORM\Column(type: Types::FLOAT)]
    private float $avance = 0.0;

    #[ORM\Column(type: Types::FLOAT)]
    private float $montantTotal = 0.0;

    #[ORM\Column(length: 10)]
    private string $devise = 'XAF';

    #[ORM\Column(length: 40, nullable: true)]
    private ?string $modePaiement = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $quittanceNumero = null;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $regle = false;

    #[ORM\Column(type: Types::JSON)]
    private array $commodites = [];

    #[ORM\Column(type: Types::FLOAT)]
    private float $tarifCommodites = 0.0;

    #[ORM\Column(type: Types::INTEGER)]
    private int $journees = 0;

    #[ORM\Column(length: 30, nullable: true)]
    private ?string $typeSortie = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $motifSortie = null;

    #[ORM\Column(length: 160, nullable: true)]
    private ?string $destination = null;

    #[ORM\Column(length: 80, nullable: true)]
    private ?string $transport = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $compteRenduSortie = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $ordonnanceSortie = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $signataireNom = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $signataireFonction = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dateSignature = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $bulletinNumero = null;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $mailEnvoye = false;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $pushEnvoye = false;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $archiveCote = null;

    #[ORM\Column(length: 30)]
    private string $archiveStatut = 'COURS';

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $archiveDate = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $archiviste = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $conservationJusquA = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $creePar = null;

    #[ORM\Column(length: 500)]
    private string $searchNorm = '';

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $notes = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $now = new \DateTimeImmutable();
        $this->createdAt = $now;
        $this->updatedAt = $now;
        $this->dateAdmission = $now;
    }

    public function touch(): static
    {
        $this->updatedAt = new \DateTimeImmutable();

        return $this;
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

    public function getNumero(): string
    {
        return $this->numero;
    }

    public function setNumero(string $numero): static
    {
        $this->numero = strtoupper(substr(trim($numero), 0, 60));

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

    public function getService(): ?HospitalService
    {
        return $this->service;
    }

    public function setService(?HospitalService $service): static
    {
        $this->service = $service;

        return $this;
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

    public function getBed(): ?HospitalBed
    {
        return $this->bed;
    }

    public function setBed(?HospitalBed $bed): static
    {
        $this->bed = $bed;

        return $this;
    }

    public function getMedecinTraitant(): ?PersonnelSante
    {
        return $this->medecinTraitant;
    }

    public function setMedecinTraitant(?PersonnelSante $medecinTraitant): static
    {
        $this->medecinTraitant = $medecinTraitant;

        return $this;
    }

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $this->statut = in_array($statut, self::STATUTS, true) ? $statut : self::STATUT_EN_ATTENTE;

        return $this;
    }

    public function getModeEntree(): string
    {
        return $this->modeEntree;
    }

    public function setModeEntree(string $modeEntree): static
    {
        $this->modeEntree = in_array($modeEntree, self::MODES_ENTREE, true) ? $modeEntree : self::MODE_CONSULTATION;

        return $this;
    }

    public function getProvenance(): ?string
    {
        return $this->provenance;
    }

    public function setProvenance(?string $provenance): static
    {
        $this->provenance = $provenance;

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

    public function getDiagnosticEntree(): ?string
    {
        return $this->diagnosticEntree;
    }

    public function setDiagnosticEntree(?string $diagnosticEntree): static
    {
        $this->diagnosticEntree = $diagnosticEntree;

        return $this;
    }

    public function getDiagnosticPrincipal(): ?string
    {
        return $this->diagnosticPrincipal;
    }

    public function setDiagnosticPrincipal(?string $diagnosticPrincipal): static
    {
        $this->diagnosticPrincipal = $diagnosticPrincipal;

        return $this;
    }

    /** @return list<string> */
    public function getDiagnosticsSecondaires(): array
    {
        return $this->diagnosticsSecondaires;
    }

    /** @param list<string> $diagnosticsSecondaires */
    public function setDiagnosticsSecondaires(array $diagnosticsSecondaires): static
    {
        $this->diagnosticsSecondaires = array_values(array_filter(array_map('strval', $diagnosticsSecondaires)));

        return $this;
    }

    public function getAntecedents(): ?string
    {
        return $this->antecedents;
    }

    public function setAntecedents(?string $antecedents): static
    {
        $this->antecedents = $antecedents;

        return $this;
    }

    public function getDateAdmission(): \DateTimeImmutable
    {
        return $this->dateAdmission;
    }

    public function setDateAdmission(\DateTimeImmutable $dateAdmission): static
    {
        $this->dateAdmission = $dateAdmission;

        return $this;
    }

    public function getDateSortiePrevue(): ?\DateTimeImmutable
    {
        return $this->dateSortiePrevue;
    }

    public function setDateSortiePrevue(?\DateTimeImmutable $dateSortiePrevue): static
    {
        $this->dateSortiePrevue = $dateSortiePrevue;

        return $this;
    }

    public function getDateSortieReelle(): ?\DateTimeImmutable
    {
        return $this->dateSortieReelle;
    }

    public function setDateSortieReelle(?\DateTimeImmutable $dateSortieReelle): static
    {
        $this->dateSortieReelle = $dateSortieReelle;

        return $this;
    }

    public function isGardeMaladePresent(): bool
    {
        return $this->gardeMaladePresent;
    }

    public function setGardeMaladePresent(bool $gardeMaladePresent): static
    {
        $this->gardeMaladePresent = $gardeMaladePresent;

        return $this;
    }

    public function getGardeMaladeNom(): ?string
    {
        return $this->gardeMaladeNom;
    }

    public function setGardeMaladeNom(?string $gardeMaladeNom): static
    {
        $this->gardeMaladeNom = $gardeMaladeNom;

        return $this;
    }

    public function getGardeMaladeLien(): ?string
    {
        return $this->gardeMaladeLien;
    }

    public function setGardeMaladeLien(?string $gardeMaladeLien): static
    {
        $this->gardeMaladeLien = $gardeMaladeLien;

        return $this;
    }

    public function getGardeMaladeTelephone(): ?string
    {
        return $this->gardeMaladeTelephone;
    }

    public function setGardeMaladeTelephone(?string $gardeMaladeTelephone): static
    {
        $this->gardeMaladeTelephone = $gardeMaladeTelephone;

        return $this;
    }

    public function getGardeMaladePresence(): string
    {
        return $this->gardeMaladePresence;
    }

    public function setGardeMaladePresence(string $gardeMaladePresence): static
    {
        $this->gardeMaladePresence = in_array($gardeMaladePresence, [
            self::GARDE_PRESENCE_JOUR, self::GARDE_PRESENCE_NUIT, self::GARDE_PRESENCE_INTERDITE,
        ], true) ? $gardeMaladePresence : self::GARDE_PRESENCE_JOUR;

        return $this;
    }

    public function getGardeMaladeBadge(): ?string
    {
        return $this->gardeMaladeBadge;
    }

    public function setGardeMaladeBadge(?string $gardeMaladeBadge): static
    {
        $this->gardeMaladeBadge = $gardeMaladeBadge;

        return $this;
    }

    public function getAvance(): float
    {
        return $this->avance;
    }

    public function setAvance(float $avance): static
    {
        $this->avance = max(0.0, $avance);

        return $this;
    }

    public function getMontantTotal(): float
    {
        return $this->montantTotal;
    }

    public function setMontantTotal(float $montantTotal): static
    {
        $this->montantTotal = max(0.0, $montantTotal);

        return $this;
    }

    public function getSolde(): float
    {
        return round(max(0.0, $this->montantTotal - $this->avance), 2);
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

    public function getModePaiement(): ?string
    {
        return $this->modePaiement;
    }

    public function setModePaiement(?string $modePaiement): static
    {
        $this->modePaiement = $modePaiement;

        return $this;
    }

    public function getQuittanceNumero(): ?string
    {
        return $this->quittanceNumero;
    }

    public function setQuittanceNumero(?string $quittanceNumero): static
    {
        $this->quittanceNumero = $quittanceNumero;

        return $this;
    }

    public function isRegle(): bool
    {
        return $this->regle;
    }

    public function setRegle(bool $regle): static
    {
        $this->regle = $regle;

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

    public function getTarifCommodites(): float
    {
        return $this->tarifCommodites;
    }

    public function setTarifCommodites(float $tarifCommodites): static
    {
        $this->tarifCommodites = max(0.0, $tarifCommodites);

        return $this;
    }

    public function getJournees(): int
    {
        return $this->journees;
    }

    public function setJournees(int $journees): static
    {
        $this->journees = max(0, $journees);

        return $this;
    }

    public function getTypeSortie(): ?string
    {
        return $this->typeSortie;
    }

    public function setTypeSortie(?string $typeSortie): static
    {
        $this->typeSortie = $typeSortie !== null && in_array($typeSortie, self::TYPES_SORTIE, true)
            ? $typeSortie
            : null;

        return $this;
    }

    public function getMotifSortie(): ?string
    {
        return $this->motifSortie;
    }

    public function setMotifSortie(?string $motifSortie): static
    {
        $this->motifSortie = $motifSortie;

        return $this;
    }

    public function getDestination(): ?string
    {
        return $this->destination;
    }

    public function setDestination(?string $destination): static
    {
        $this->destination = $destination;

        return $this;
    }

    public function getTransport(): ?string
    {
        return $this->transport;
    }

    public function setTransport(?string $transport): static
    {
        $this->transport = $transport;

        return $this;
    }

    public function getCompteRenduSortie(): ?string
    {
        return $this->compteRenduSortie;
    }

    public function setCompteRenduSortie(?string $compteRenduSortie): static
    {
        $this->compteRenduSortie = $compteRenduSortie;

        return $this;
    }

    public function getOrdonnanceSortie(): ?string
    {
        return $this->ordonnanceSortie;
    }

    public function setOrdonnanceSortie(?string $ordonnanceSortie): static
    {
        $this->ordonnanceSortie = $ordonnanceSortie;

        return $this;
    }

    public function getSignataireNom(): ?string
    {
        return $this->signataireNom;
    }

    public function setSignataireNom(?string $signataireNom): static
    {
        $this->signataireNom = $signataireNom;

        return $this;
    }

    public function getSignataireFonction(): ?string
    {
        return $this->signataireFonction;
    }

    public function setSignataireFonction(?string $signataireFonction): static
    {
        $this->signataireFonction = $signataireFonction;

        return $this;
    }

    public function getDateSignature(): ?\DateTimeImmutable
    {
        return $this->dateSignature;
    }

    public function setDateSignature(?\DateTimeImmutable $dateSignature): static
    {
        $this->dateSignature = $dateSignature;

        return $this;
    }

    public function getBulletinNumero(): ?string
    {
        return $this->bulletinNumero;
    }

    public function setBulletinNumero(?string $bulletinNumero): static
    {
        $this->bulletinNumero = $bulletinNumero;

        return $this;
    }

    public function isMailEnvoye(): bool
    {
        return $this->mailEnvoye;
    }

    public function setMailEnvoye(bool $mailEnvoye): static
    {
        $this->mailEnvoye = $mailEnvoye;

        return $this;
    }

    public function isPushEnvoye(): bool
    {
        return $this->pushEnvoye;
    }

    public function setPushEnvoye(bool $pushEnvoye): static
    {
        $this->pushEnvoye = $pushEnvoye;

        return $this;
    }

    public function getArchiveCote(): ?string
    {
        return $this->archiveCote;
    }

    public function setArchiveCote(?string $archiveCote): static
    {
        $this->archiveCote = $archiveCote;

        return $this;
    }

    public function getArchiveStatut(): string
    {
        return $this->archiveStatut;
    }

    public function setArchiveStatut(string $archiveStatut): static
    {
        $this->archiveStatut = in_array($archiveStatut, ['COURS', 'ARCHIVE', 'PRETE', 'ELIMINE'], true)
            ? $archiveStatut
            : 'COURS';

        return $this;
    }

    public function getArchiveDate(): ?\DateTimeImmutable
    {
        return $this->archiveDate;
    }

    public function setArchiveDate(?\DateTimeImmutable $archiveDate): static
    {
        $this->archiveDate = $archiveDate;

        return $this;
    }

    public function getArchiviste(): ?User
    {
        return $this->archiviste;
    }

    public function setArchiviste(?User $archiviste): static
    {
        $this->archiviste = $archiviste;

        return $this;
    }

    public function getConservationJusquA(): ?\DateTimeImmutable
    {
        return $this->conservationJusquA;
    }

    public function setConservationJusquA(?\DateTimeImmutable $conservationJusquA): static
    {
        $this->conservationJusquA = $conservationJusquA;

        return $this;
    }

    public function getCreePar(): ?User
    {
        return $this->creePar;
    }

    public function setCreePar(?User $creePar): static
    {
        $this->creePar = $creePar;

        return $this;
    }

    public function getSearchNorm(): string
    {
        return $this->searchNorm;
    }

    public function setSearchNorm(string $searchNorm): static
    {
        $this->searchNorm = substr($searchNorm, 0, 500);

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

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getUpdatedAt(): \DateTimeImmutable
    {
        return $this->updatedAt;
    }
}
