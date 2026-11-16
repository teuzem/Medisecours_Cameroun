<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Consultation postnatale (CPON) horodatée.
 *
 * Après l'accouchement, la sage-femme suit la mère et le nouveau-né selon
 * l'échéancier OMS : 48h (POST_J2), 7e jour (POST_J7), 28-42 jours
 * (POST_J42) et 6 mois (POST_J180). Chaque visite documente
 * l'allaitement, l'involution utérine, les pertes sanguines, la température
 * et l'état du sein : les alertes (hémorragie, endométrite, atonie) sont
 * calculées par MaterniteAlerteService.
 */
#[ORM\Entity]
#[ORM\Index(name: 'idx_postnatale_grossesse_date', columns: ['grossesse_id', 'date'])]
#[ORM\Index(name: 'idx_postnatale_centre_date', columns: ['centre_id', 'date'])]
class VisitePostnatale
{
    public const TYPE_J2 = 'POST_J2';
    public const TYPE_J7 = 'POST_J7';
    public const TYPE_J42 = 'POST_J42';
    public const TYPE_J180 = 'POST_J180';

    public const TYPES = [
        self::TYPE_J2,
        self::TYPE_J7,
        self::TYPE_J42,
        self::TYPE_J180,
    ];

    public const ALLAITEMENT_EXCLUSIF = 'EXCLUSIF';
    public const ALLAITEMENT_MIXTE = 'MIXTE';
    public const ALLAITEMENT_ARTIFICIEL = 'ARTIFICIEL';

    public const ALLAITEMENTS = [
        self::ALLAITEMENT_EXCLUSIF,
        self::ALLAITEMENT_MIXTE,
        self::ALLAITEMENT_ARTIFICIEL,
    ];

    public const INVOLUTION_BONNE = 'BONNE';
    public const INVOLUTION_MOLLE = 'MOLLE';

    public const INVOLUTIONS = [
        self::INVOLUTION_BONNE,
        self::INVOLUTION_MOLLE,
    ];

    public const PERTES_NORMAL = 'NORMAL';
    public const PERTES_ABONDANT = 'ABONDANT';

    public const PERTES = [
        self::PERTES_NORMAL,
        self::PERTES_ABONDANT,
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

    #[ORM\ManyToOne(targetEntity: Patient::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Patient $patient = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $saisiePar = null;

    #[ORM\Column]
    private \DateTimeImmutable $date;

    /** Échéance OMS : POST_J2, POST_J7, POST_J42 ou POST_J180. */
    #[ORM\Column(length: 15)]
    private string $typeEcheance = self::TYPE_J2;

    #[ORM\Column(length: 15, nullable: true)]
    private ?string $allaitement = null;

    #[ORM\Column(length: 10, nullable: true)]
    private ?string $involutionUterine = null;

    #[ORM\Column(nullable: true)]
    private ?float $temperatureC = null;

    #[ORM\Column(length: 20, nullable: true)]
    private ?string $pertesSang = null;

    /** État des seins : engorgement, crevasses, mastite (texte libre). */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $seins = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $observations = null;

    /** Date du prochain rendez-vous postnatal (ou vaccinal). */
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

    public function getPatient(): ?Patient
    {
        return $this->patient;
    }

    public function setPatient(?Patient $patient): static
    {
        $this->patient = $patient;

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

    public function getTypeEcheance(): string
    {
        return $this->typeEcheance;
    }

    public function setTypeEcheance(string $typeEcheance): static
    {
        $this->typeEcheance = in_array($typeEcheance, self::TYPES, true) ? $typeEcheance : self::TYPE_J2;

        return $this;
    }

    public function getAllaitement(): ?string
    {
        return $this->allaitement;
    }

    public function setAllaitement(?string $allaitement): static
    {
        $allaitement = $allaitement !== null ? strtoupper(trim($allaitement)) : null;
        $this->allaitement = $allaitement !== null && in_array($allaitement, self::ALLAITEMENTS, true) ? $allaitement : null;

        return $this;
    }

    public function getInvolutionUterine(): ?string
    {
        return $this->involutionUterine;
    }

    public function setInvolutionUterine(?string $involutionUterine): static
    {
        $involution = $involutionUterine !== null ? strtoupper(trim($involutionUterine)) : null;
        $this->involutionUterine = $involution !== null && in_array($involution, self::INVOLUTIONS, true) ? $involution : null;

        return $this;
    }

    public function getTemperatureC(): ?float
    {
        return $this->temperatureC;
    }

    public function setTemperatureC(?float $temperatureC): static
    {
        $this->temperatureC = $temperatureC;

        return $this;
    }

    public function getPertesSang(): ?string
    {
        return $this->pertesSang;
    }

    public function setPertesSang(?string $pertesSang): static
    {
        $pertes = $pertesSang !== null ? strtoupper(trim($pertesSang)) : null;
        $this->pertesSang = $pertes !== null && in_array($pertes, self::PERTES, true) ? $pertes : null;

        return $this;
    }

    public function getSeins(): ?string
    {
        return $this->seins;
    }

    public function setSeins(?string $seins): static
    {
        $this->seins = $seins;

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
