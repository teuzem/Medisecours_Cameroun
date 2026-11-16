<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Suivi de grossesse par une sage-femme au sein d'un établissement.
 *
 * Une grossesse est rattachée au dossier médical de la patiente (ouvert à
 * l'accueil). La date prévue d'accouchement (DPA) est calculée à partir de
 * la date des dernières règles (DDR) : DDR + 280 jours. Le terme courant est
 * exprimé en semaines d'aménorrhée (SA). Chaque consultation prénatale
 * (CPN) est enregistrée séparément et horodatée.
 */
#[ORM\Entity]
#[ORM\Index(name: 'idx_grossesse_centre_statut', columns: ['centre_id', 'statut'])]
#[ORM\Index(name: 'idx_grossesse_patient', columns: ['patient_id'])]
#[ORM\Index(name: 'idx_grossesse_dpa', columns: ['centre_id', 'dpa'])]
class Grossesse
{
    public const STATUT_SUIVI = 'SUIVI';
    public const STATUT_ACCOUCHEE = 'ACCOUCHEE';
    public const STATUT_CLOTUREE = 'CLOTUREE';

    public const STATUTS = [
        self::STATUT_SUIVI,
        self::STATUT_ACCOUCHEE,
        self::STATUT_CLOTUREE,
    ];

    public const RISQUE_AUCUN = 'AUCUN';
    public const RISQUE_MODERE = 'MODERE';
    public const RISQUE_ELEVE = 'ELEVE';

    public const RISQUES = [
        self::RISQUE_AUCUN,
        self::RISQUE_MODERE,
        self::RISQUE_ELEVE,
    ];

    public const VOIE_VOIE_BASSE = 'VOIE_BASSE';
    public const VOIE_CESARIENNE = 'CESARIENNE';
    public const VOIE_INSTRUMENTALE = 'INSTRUMENTALE';

    public const VOIES_ACCOUCHEMENT = [
        self::VOIE_VOIE_BASSE,
        self::VOIE_CESARIENNE,
        self::VOIE_INSTRUMENTALE,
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
    private ?User $saisiePar = null;

    /** Date des dernières règles. */
    #[ORM\Column(type: 'date_immutable')]
    private \DateTimeImmutable $ddr;

    /** Date prévue d'accouchement : DDR + 280 jours. */
    #[ORM\Column(type: 'date_immutable')]
    private \DateTimeImmutable $dpa;

    /** Nombre d'accouchements antérieurs (gestes = parité). */
    #[ORM\Column(options: ['default' => 0])]
    private int $parite = 0;

    /** Antécédents structurés : HTA, césarienne antérieure, jumeaux, … */
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $antecedents = null;

    /** Facteur de risque global de la grossesse. */
    #[ORM\Column(length: 20, options: ['default' => self::RISQUE_AUCUN])]
    private string $risque = self::RISQUE_AUCUN;

    /** Motif libre du risque ou des antécédents. */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $notes = null;

    #[ORM\Column(length: 20, options: ['default' => self::STATUT_SUIVI])]
    private string $statut = self::STATUT_SUIVI;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $dateAccouchement = null;

    #[ORM\Column(length: 30, nullable: true)]
    private ?string $voieAccouchement = null;

    /** Complication lors de l'accouchement, si présente. */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $complications = null;

    /** Poids du nouveau-né à la naissance, en grammes. */
    #[ORM\Column(nullable: true)]
    private ?int $poidsNouveauNeGrams = null;

    /** Apgar à 5 minutes (0-10). */
    #[ORM\Column(nullable: true)]
    private ?int $apgarCinq = null;

    /** Apgar à 1 minute (0-10). */
    #[ORM\Column(type: 'smallint', nullable: true)]
    private ?int $apgarUn = null;

    /** Apgar à 10 minutes (0-10). */
    #[ORM\Column(type: 'smallint', nullable: true)]
    private ?int $apgarDix = null;

    /** Sexe du nouveau-né : M ou F. */
    #[ORM\Column(length: 1, nullable: true)]
    private ?string $sexeNouveauNe = null;

    /** Taille du nouveau-né en centimètres. */
    #[ORM\Column(nullable: true)]
    private ?float $tailleNouveauNeCm = null;

    /** Périmètre crânien du nouveau-né en centimètres. */
    #[ORM\Column(nullable: true)]
    private ?float $perimetreCranienCm = null;

    /** Allaitement mis en route dans l'heure suivant la naissance. */
    #[ORM\Column(nullable: true)]
    private ?bool $allaitementImmediat = null;

    /** Épisiotomie réalisée. */
    #[ORM\Column(nullable: true)]
    private ?bool $episiotomie = null;

    /** Vaccin BCG administré à la naissance. */
    #[ORM\Column(nullable: true)]
    private ?bool $vaccinBcg = null;

    /** Vaccin antipoliomyélitique oral (dose 0) à la naissance. */
    #[ORM\Column(nullable: true)]
    private ?bool $vaccinPolioZero = null;

    /** Vaccin anti-hépatite B néonatal administré. */
    #[ORM\Column(nullable: true)]
    private ?bool $vaccinHepatiteB = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $derniereVisiteAt = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
        $this->ddr = new \DateTimeImmutable('today');
        $this->dpa = $this->ddr->modify('+280 days');
        $this->numero = 'GRC-'.(new \DateTimeImmutable())->format('ymd').'-'.strtoupper(bin2hex(random_bytes(3)));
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

    public function getSaisiePar(): ?User
    {
        return $this->saisiePar;
    }

    public function setSaisiePar(?User $saisiePar): static
    {
        $this->saisiePar = $saisiePar;

        return $this;
    }

    public function getDdr(): \DateTimeImmutable
    {
        return $this->ddr;
    }

    public function setDdr(\DateTimeImmutable $ddr): static
    {
        $this->ddr = $ddr;
        $this->dpa = $ddr->modify('+280 days');

        return $this;
    }

    public function getDpa(): \DateTimeImmutable
    {
        return $this->dpa;
    }

    public function getParite(): int
    {
        return $this->parite;
    }

    public function setParite(int $parite): static
    {
        $this->parite = max(0, $parite);

        return $this;
    }

    /** @return array<int, string> */
    public function getAntecedents(): array
    {
        return is_array($this->antecedents) ? array_values(array_filter($this->antecedents, 'is_string')) : [];
    }

    /** @param array<int, string>|null $antecedents */
    public function setAntecedents(?array $antecedents): static
    {
        $this->antecedents = $antecedents === null ? null : array_values(array_filter($antecedents, 'is_string'));

        return $this;
    }

    public function getRisque(): string
    {
        return $this->risque;
    }

    public function setRisque(string $risque): static
    {
        $this->risque = in_array($risque, self::RISQUES, true) ? $risque : self::RISQUE_AUCUN;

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

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $this->statut = in_array($statut, self::STATUTS, true) ? $statut : self::STATUT_SUIVI;
        $this->touch();

        return $this;
    }

    public function getDateAccouchement(): ?\DateTimeImmutable
    {
        return $this->dateAccouchement;
    }

    public function setDateAccouchement(?\DateTimeImmutable $dateAccouchement): static
    {
        $this->dateAccouchement = $dateAccouchement;

        return $this;
    }

    public function getVoieAccouchement(): ?string
    {
        return $this->voieAccouchement;
    }

    public function setVoieAccouchement(?string $voieAccouchement): static
    {
        $this->voieAccouchement = $voieAccouchement !== null && in_array($voieAccouchement, self::VOIES_ACCOUCHEMENT, true)
            ? $voieAccouchement
            : null;

        return $this;
    }

    public function getComplications(): ?string
    {
        return $this->complications;
    }

    public function setComplications(?string $complications): static
    {
        $this->complications = $complications;

        return $this;
    }

    public function getPoidsNouveauNeGrams(): ?int
    {
        return $this->poidsNouveauNeGrams;
    }

    public function setPoidsNouveauNeGrams(?int $poidsNouveauNeGrams): static
    {
        $this->poidsNouveauNeGrams = $poidsNouveauNeGrams;

        return $this;
    }

    public function getApgarCinq(): ?int
    {
        return $this->apgarCinq;
    }

    public function getApgarUn(): ?int
    {
        return $this->apgarUn;
    }

    public function setApgarUn(?int $apgarUn): static
    {
        $this->apgarUn = $apgarUn !== null ? max(0, min(10, $apgarUn)) : null;

        return $this;
    }

    public function getApgarDix(): ?int
    {
        return $this->apgarDix;
    }

    public function setApgarDix(?int $apgarDix): static
    {
        $this->apgarDix = $apgarDix !== null ? max(0, min(10, $apgarDix)) : null;

        return $this;
    }

    public function getSexeNouveauNe(): ?string
    {
        return $this->sexeNouveauNe;
    }

    public function setSexeNouveauNe(?string $sexeNouveauNe): static
    {
        $sexe = $sexeNouveauNe !== null ? strtoupper(trim($sexeNouveauNe)) : null;
        $this->sexeNouveauNe = in_array($sexe, ['M', 'F'], true) ? $sexe : null;

        return $this;
    }

    public function getTailleNouveauNeCm(): ?float
    {
        return $this->tailleNouveauNeCm;
    }

    public function setTailleNouveauNeCm(?float $tailleNouveauNeCm): static
    {
        $this->tailleNouveauNeCm = $tailleNouveauNeCm;

        return $this;
    }

    public function getPerimetreCranienCm(): ?float
    {
        return $this->perimetreCranienCm;
    }

    public function setPerimetreCranienCm(?float $perimetreCranienCm): static
    {
        $this->perimetreCranienCm = $perimetreCranienCm;

        return $this;
    }

    public function isAllaitementImmediat(): ?bool
    {
        return $this->allaitementImmediat;
    }

    public function setAllaitementImmediat(?bool $allaitementImmediat): static
    {
        $this->allaitementImmediat = $allaitementImmediat;

        return $this;
    }

    public function isEpisiotomie(): ?bool
    {
        return $this->episiotomie;
    }

    public function setEpisiotomie(?bool $episiotomie): static
    {
        $this->episiotomie = $episiotomie;

        return $this;
    }

    public function isVaccinBcg(): ?bool
    {
        return $this->vaccinBcg;
    }

    public function setVaccinBcg(?bool $vaccinBcg): static
    {
        $this->vaccinBcg = $vaccinBcg;

        return $this;
    }

    public function isVaccinPolioZero(): ?bool
    {
        return $this->vaccinPolioZero;
    }

    public function setVaccinPolioZero(?bool $vaccinPolioZero): static
    {
        $this->vaccinPolioZero = $vaccinPolioZero;

        return $this;
    }

    public function isVaccinHepatiteB(): ?bool
    {
        return $this->vaccinHepatiteB;
    }

    public function setVaccinHepatiteB(?bool $vaccinHepatiteB): static
    {
        $this->vaccinHepatiteB = $vaccinHepatiteB;

        return $this;
    }

    public function setApgarCinq(?int $apgarCinq): static
    {
        $this->apgarCinq = $apgarCinq;

        return $this;
    }

    public function getDerniereVisiteAt(): ?\DateTimeImmutable
    {
        return $this->derniereVisiteAt;
    }

    public function setDerniereVisiteAt(?\DateTimeImmutable $derniereVisiteAt): static
    {
        $this->derniereVisiteAt = $derniereVisiteAt;

        return $this;
    }

    /** Semaines d'aménorrhée écoulées à une date donnée (défaut : aujourd'hui). */
    public function saAt(?\DateTimeImmutable $at = null): int
    {
        $at = $at ?? new \DateTimeImmutable('today');
        $days = (int) $this->ddr->diff($at)->days;

        return max(0, intdiv($days, 7));
    }

    /** Jours restants avant la DPA (négatif si dépassée). */
    public function joursAvantDpa(?\DateTimeImmutable $at = null): int
    {
        $at = $at ?? new \DateTimeImmutable('today');
        $diff = $at->diff($this->dpa);

        return $diff->invert ? -1 * (int) $diff->days : (int) $diff->days;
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
