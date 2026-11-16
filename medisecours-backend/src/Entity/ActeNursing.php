<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Acte d'accompagnement / transmission ciblée d'un aide-soignant.
 *
 * Les aides-soignants exercent sous le rôle propre de l'infirmier : soins
 * d'hygiène et de confort, aide au repas et à l'hydratation, mobilisation,
 * prévention des escarres, surveillance de l'élimination et de l'état
 * comportemental. Quand ils observent un changement significatif, ils
 * rédigent une transmission ciblée (donnée → action → résultat) plutôt
 * qu'un jugement de valeur.
 *
 * Chaque acte est horodaté, rattaché au dossier du patient (traçabilité
 * légale) et validable pour relecture par l'équipe. La « macrocible »
 * d'entrée est gérée par le dossier (accueil) ; ici, on trace le quotidien.
 */
#[ORM\Entity]
#[ORM\Index(name: 'idx_acte_nursing_centre_date', columns: ['centre_id', 'created_at'])]
#[ORM\Index(name: 'idx_acte_nursing_dossier', columns: ['dossier_id'])]
class ActeNursing
{
    // Soins d'hygiène et de confort
    public const TYPE_TOILETTE_COMPLETE = 'TOILETTE_COMPLETE';
    public const TYPE_TOILETTE_PARTIELLE = 'TOILETTE_PARTIELLE';
    public const TYPE_AIDE_ALIMENTATION = 'AIDE_ALIMENTATION';
    public const TYPE_AIDE_HYDRATATION = 'AIDE_HYDRATATION';
    public const TYPE_AIDE_HABILLAGE = 'AIDE_HABILLAGE';

    // Mobilisation et prévention
    public const TYPE_MOBILISATION = 'MOBILISATION';
    public const TYPE_PREVENTION_ESCARRE = 'PREVENTION_ESCARRE';
    public const TYPE_AIDE_TRANSFERT = 'AIDE_TRANSFERT';
    public const TYPE_MARCHE_ACOMPAGNEE = 'MARCHE_ACCOMPAGNEE';

    // Surveillances relevant du rôle propre
    public const TYPE_SURVEILLANCE_ELIMINATION = 'SURVEILLANCE_ELIMINATION';
    public const TYPE_SURVEILLANCE_COMPORTEMENT = 'SURVEILLANCE_COMPORTEMENT';
    public const TYPE_SURVEILLANCE_DOULEUR = 'SURVEILLANCE_DOULEUR';
    public const TYPE_SURVEILLANCE_SOMMEIL = 'SURVEILLANCE_SOMMEIL';

    // Transmissions ciblées (observation significative)
    public const TYPE_TRANSMISSION = 'TRANSMISSION';

    public const TYPES = [
        self::TYPE_TOILETTE_COMPLETE,
        self::TYPE_TOILETTE_PARTIELLE,
        self::TYPE_AIDE_ALIMENTATION,
        self::TYPE_AIDE_HYDRATATION,
        self::TYPE_AIDE_HABILLAGE,
        self::TYPE_MOBILISATION,
        self::TYPE_PREVENTION_ESCARRE,
        self::TYPE_AIDE_TRANSFERT,
        self::TYPE_MARCHE_ACOMPAGNEE,
        self::TYPE_SURVEILLANCE_ELIMINATION,
        self::TYPE_SURVEILLANCE_COMPORTEMENT,
        self::TYPE_SURVEILLANCE_DOULEUR,
        self::TYPE_SURVEILLANCE_SOMMEIL,
        self::TYPE_TRANSMISSION,
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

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

    #[ORM\Column(length: 40)]
    private string $type = self::TYPE_TRANSMISSION;

    /** Quantification libre : « repas complet », « 75 cl », « aide totale ». */
    #[ORM\Column(length: 120, nullable: true)]
    private ?string $valeur = null;

    /** Pour une transmission ciblée : ce qui attire l'attention (donnée). */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $cible = null;

    /** Pour une transmission ciblée : actions réalisées par l'aide-soignant. */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $actions = null;

    /** Résultat constaté après les actions (transmission ciblée). */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $resultat = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $details = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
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

    public function getType(): string
    {
        return $this->type;
    }

    public function setType(string $type): static
    {
        $this->type = in_array($type, self::TYPES, true) ? $type : self::TYPE_TRANSMISSION;

        return $this;
    }

    public function getValeur(): ?string
    {
        return $this->valeur;
    }

    public function setValeur(?string $valeur): static
    {
        $this->valeur = $valeur;

        return $this;
    }

    public function getCible(): ?string
    {
        return $this->cible;
    }

    public function setCible(?string $cible): static
    {
        $this->cible = $cible;

        return $this;
    }

    public function getActions(): ?string
    {
        return $this->actions;
    }

    public function setActions(?string $actions): static
    {
        $this->actions = $actions;

        return $this;
    }

    public function getResultat(): ?string
    {
        return $this->resultat;
    }

    public function setResultat(?string $resultat): static
    {
        $this->resultat = $resultat;

        return $this;
    }

    public function getDetails(): ?string
    {
        return $this->details;
    }

    public function setDetails(?string $details): static
    {
        $this->details = $details;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
