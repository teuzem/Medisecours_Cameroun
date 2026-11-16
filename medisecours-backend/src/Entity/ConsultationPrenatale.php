<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Consultation prénatale (CPN) horodatée.
 *
 * Enregistre les constantes de la consultation : poids, tension artérielle,
 * hauteur utérine, bruits du cœur fœtal, mouvements actifs, œdèmes et
 * albuminurie. Les valeurs saisies alimentent les alertes cliniques
 * calculées à la lecture (prééclampsie, retard de croissance, souffrance
 * fœtale) et l'historique de suivi affiché à la sage-femme.
 */
#[ORM\Entity]
#[ORM\Index(name: 'idx_cpn_grossesse_date', columns: ['grossesse_id', 'date'])]
#[ORM\Index(name: 'idx_cpn_centre_date', columns: ['centre_id', 'date'])]
class ConsultationPrenatale
{
    public const ALBUMINURIE_NEGATIVE = 'NEGATIVE';
    public const ALBUMINURIE_TRACE = 'TRACE';
    public const ALBUMINURIE_POSITIVE = 'POSITIVE';

    public const ALBUMINURIES = [
        self::ALBUMINURIE_NEGATIVE,
        self::ALBUMINURIE_TRACE,
        self::ALBUMINURIE_POSITIVE,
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

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $saisiePar = null;

    #[ORM\Column]
    private \DateTimeImmutable $date;

    #[ORM\Column(nullable: true)]
    private ?float $poidsKg = null;

    #[ORM\Column(nullable: true)]
    private ?int $tensionSystolique = null;

    #[ORM\Column(nullable: true)]
    private ?int $tensionDiastolique = null;

    /** Hauteur utérine en centimètres. */
    #[ORM\Column(nullable: true)]
    private ?float $hauteurUterineCm = null;

    /** Bruits du cœur fœtal, en battements par minute. */
    #[ORM\Column(nullable: true)]
    private ?int $bcfParMinute = null;

    /** Mouvements actifs fœtaux ressentis lors de la consultation. */
    #[ORM\Column(nullable: true)]
    private ?bool $mouvementsActifs = null;

    #[ORM\Column(options: ['default' => false])]
    private bool $oedemes = false;

    #[ORM\Column(length: 20, nullable: true)]
    private ?string $albuminurie = null;

    /**
     * Vaccin antitétanique : 0 = non vaccinée, 1 à 5 = numéro de la dose VAT reçue.
     * (VAT1/VAT2 + rappels ; protège aussi le nouveau-né contre le tétanos néonatal.)
     */
    #[ORM\Column(type: 'smallint', options: ['default' => 0])]
    private int $vatNumber = 0;

    /**
     * Doses de sulfadoxine-pyriméthamine (IPTp) prises : 0 à 3.
     * Recommandées à partir de la 16e semaine d'aménorrhée (Cameroun : SP2 et SP3).
     */
    #[ORM\Column(type: 'smallint', options: ['default' => 0])]
    private int $spDose = 0;

    /** Supplémentation en fer + acide folique prise à cette consultation. */
    #[ORM\Column(options: ['default' => false])]
    private bool $ferFolate = false;

    /** Palpation obstétricale : présentation, position, contractions. */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $examen = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $observations = null;

    /** Examens prescrits lors de la consultation. */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $examensDemandes = null;

    /** Date du prochain rendez-vous CPN. */
    #[ORM\Column(type: 'date_immutable', nullable: true)]
    private ?\DateTimeImmutable $prochainRdv = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->date = new \DateTimeImmutable();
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

    public function getSaisiePar(): ?User
    {
        return $this->saisiePar;
    }

    public function setSaisiePar(?User $saisiePar): static
    {
        $this->saisiePar = $saisiePar;

        return $this;
    }

    public function getDate(): \DateTimeImmutable
    {
        return $this->date;
    }

    public function setDate(\DateTimeImmutable $date): static
    {
        $this->date = $date;

        return $this;
    }

    public function getPoidsKg(): ?float
    {
        return $this->poidsKg;
    }

    public function setPoidsKg(?float $poidsKg): static
    {
        $this->poidsKg = $poidsKg;

        return $this;
    }

    public function getTensionSystolique(): ?int
    {
        return $this->tensionSystolique;
    }

    public function setTensionSystolique(?int $tensionSystolique): static
    {
        $this->tensionSystolique = $tensionSystolique;

        return $this;
    }

    public function getTensionDiastolique(): ?int
    {
        return $this->tensionDiastolique;
    }

    public function setTensionDiastolique(?int $tensionDiastolique): static
    {
        $this->tensionDiastolique = $tensionDiastolique;

        return $this;
    }

    public function getHauteurUterineCm(): ?float
    {
        return $this->hauteurUterineCm;
    }

    public function setHauteurUterineCm(?float $hauteurUterineCm): static
    {
        $this->hauteurUterineCm = $hauteurUterineCm;

        return $this;
    }

    public function getBcfParMinute(): ?int
    {
        return $this->bcfParMinute;
    }

    public function setBcfParMinute(?int $bcfParMinute): static
    {
        $this->bcfParMinute = $bcfParMinute;

        return $this;
    }

    public function getMouvementsActifs(): ?bool
    {
        return $this->mouvementsActifs;
    }

    public function setMouvementsActifs(?bool $mouvementsActifs): static
    {
        $this->mouvementsActifs = $mouvementsActifs;

        return $this;
    }

    public function isOedemes(): bool
    {
        return $this->oedemes;
    }

    public function setOedemes(bool $oedemes): static
    {
        $this->oedemes = $oedemes;

        return $this;
    }

    public function getAlbuminurie(): ?string
    {
        return $this->albuminurie;
    }

    public function getVatNumber(): int
    {
        return $this->vatNumber;
    }

    public function setVatNumber(int $vatNumber): static
    {
        $this->vatNumber = max(0, min(5, $vatNumber));

        return $this;
    }

    public function getSpDose(): int
    {
        return $this->spDose;
    }

    public function setSpDose(int $spDose): static
    {
        $this->spDose = max(0, min(3, $spDose));

        return $this;
    }

    public function isFerFolate(): bool
    {
        return $this->ferFolate;
    }

    public function setFerFolate(bool $ferFolate): static
    {
        $this->ferFolate = $ferFolate;

        return $this;
    }

    public function setAlbuminurie(?string $albuminurie): static
    {
        $this->albuminurie = $albuminurie !== null && in_array($albuminurie, self::ALBUMINURIES, true) ? $albuminurie : null;

        return $this;
    }

    public function getExamen(): ?string
    {
        return $this->examen;
    }

    public function setExamen(?string $examen): static
    {
        $this->examen = $examen;

        return $this;
    }

    public function getObservations(): ?string
    {
        return $this->observations;
    }

    public function setObservations(?string $observations): static
    {
        $this->observations = $observations;

        return $this;
    }

    public function getExamensDemandes(): ?string
    {
        return $this->examensDemandes;
    }

    public function setExamensDemandes(?string $examensDemandes): static
    {
        $this->examensDemandes = $examensDemandes;

        return $this;
    }

    public function getProchainRdv(): ?\DateTimeImmutable
    {
        return $this->prochainRdv;
    }

    public function setProchainRdv(?\DateTimeImmutable $prochainRdv): static
    {
        $this->prochainRdv = $prochainRdv;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
