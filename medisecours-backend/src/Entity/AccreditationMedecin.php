<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\AccreditationMedecinRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Habilitation d'un médecin à exercer une spécialité. Une fiche par spécialité,
 * avec ses documents et sa décision administrative. Le profil du médecin n'est
 * jamais dupliqué : toutes les fiches pointent vers le même compte.
 */
#[ORM\Entity(repositoryClass: AccreditationMedecinRepository::class)]
#[ORM\Table(name: 'accreditation_medecin', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_accreditation_medecin_specialite', columns: ['medecin_id', 'specialite']),
], indexes: [
    new ORM\Index(name: 'idx_accreditation_statut', columns: ['statut']),
    new ORM\Index(name: 'idx_accreditation_numero', columns: ['numero_ordre_normalise']),
])]
class AccreditationMedecin
{
    public const STATUT_BROUILLON = 'BROUILLON';
    public const STATUT_SOUMIS = 'SOUMIS';
    public const STATUT_EN_REVUE = 'EN_REVUE';
    public const STATUT_VALIDE = 'VALIDE';
    public const STATUT_REJETE = 'REJETE';
    public const STATUT_SUSPENDU = 'SUSPENDU';

    public const STATUTS = [
        self::STATUT_BROUILLON, self::STATUT_SOUMIS, self::STATUT_EN_REVUE,
        self::STATUT_VALIDE, self::STATUT_REJETE, self::STATUT_SUSPENDU,
    ];

    public const ORDRE_NON_VERIFIE = 'NON_VERIFIE';
    public const ORDRE_VERIFIE = 'VERIFIE';
    public const ORDRE_INTROUVABLE = 'INTROUVABLE';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Medecin::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Medecin $medecin = null;

    #[ORM\Column(length: 120)]
    private string $specialite = '';

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $numeroOrdre = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $numeroOrdreNormalise = null;

    #[ORM\Column(length: 30, options: ['default' => 'DEFINITIVE'])]
    private string $typeAttestation = 'DEFINITIVE';

    #[ORM\Column(type: 'date_immutable', nullable: true)]
    private ?\DateTimeImmutable $dateDelivrance = null;

    #[ORM\Column(type: 'date_immutable', nullable: true)]
    private ?\DateTimeImmutable $dateExpiration = null;

    #[ORM\Column(length: 20, options: ['default' => 'BROUILLON'])]
    private string $statut = self::STATUT_BROUILLON;

    #[ORM\Column(length: 20, options: ['default' => 'NON_VERIFIE'])]
    private string $verificationOrdreStatut = self::ORDRE_NON_VERIFIE;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $verificationOrdreReference = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $verificationOrdrePar = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $verificationOrdreAt = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $motifRejet = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $commentaireAdmin = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $reviewedBy = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $reviewedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $soumisAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $now = new \DateTimeImmutable();
        $this->createdAt = $now;
        $this->updatedAt = $now;
    }

    public function touch(): static
    {
        $this->updatedAt = new \DateTimeImmutable();

        return $this;
    }

    public function getId(): ?int { return $this->id; }
    public function getMedecin(): ?Medecin { return $this->medecin; }
    public function setMedecin(?Medecin $medecin): static { $this->medecin = $medecin; return $this; }
    public function getSpecialite(): string { return $this->specialite; }
    public function setSpecialite(string $specialite): static { $this->specialite = trim(substr($specialite, 0, 120)); return $this; }
    public function getNumeroOrdre(): ?string { return $this->numeroOrdre; }
    public function setNumeroOrdre(?string $numero): static { $this->numeroOrdre = $numero === null ? null : trim(substr($numero, 0, 60)); return $this; }
    public function getNumeroOrdreNormalise(): ?string { return $this->numeroOrdreNormalise; }
    public function setNumeroOrdreNormalise(?string $numero): static { $this->numeroOrdreNormalise = $numero; return $this; }
    public function getTypeAttestation(): string { return $this->typeAttestation; }
    public function setTypeAttestation(string $type): static { $this->typeAttestation = in_array($type, ['DEFINITIVE', 'PROVISOIRE'], true) ? $type : 'DEFINITIVE'; return $this; }
    public function getDateDelivrance(): ?\DateTimeImmutable { return $this->dateDelivrance; }
    public function setDateDelivrance(?\DateTimeImmutable $date): static { $this->dateDelivrance = $date; return $this; }
    public function getDateExpiration(): ?\DateTimeImmutable { return $this->dateExpiration; }
    public function setDateExpiration(?\DateTimeImmutable $date): static { $this->dateExpiration = $date; return $this; }
    public function getStatut(): string { return $this->statut; }
    public function setStatut(string $statut): static { $this->statut = in_array($statut, self::STATUTS, true) ? $statut : self::STATUT_BROUILLON; return $this; }
    public function getVerificationOrdreStatut(): string { return $this->verificationOrdreStatut; }
    public function setVerificationOrdreStatut(string $statut): static { $this->verificationOrdreStatut = $statut; return $this; }
    public function getVerificationOrdreReference(): ?string { return $this->verificationOrdreReference; }
    public function setVerificationOrdreReference(?string $reference): static { $this->verificationOrdreReference = $reference; return $this; }
    public function getVerificationOrdrePar(): ?User { return $this->verificationOrdrePar; }
    public function setVerificationOrdrePar(?User $user): static { $this->verificationOrdrePar = $user; return $this; }
    public function getVerificationOrdreAt(): ?\DateTimeImmutable { return $this->verificationOrdreAt; }
    public function setVerificationOrdreAt(?\DateTimeImmutable $date): static { $this->verificationOrdreAt = $date; return $this; }
    public function getMotifRejet(): ?string { return $this->motifRejet; }
    public function setMotifRejet(?string $motif): static { $this->motifRejet = $motif; return $this; }
    public function getCommentaireAdmin(): ?string { return $this->commentaireAdmin; }
    public function setCommentaireAdmin(?string $commentaire): static { $this->commentaireAdmin = $commentaire; return $this; }
    public function getReviewedBy(): ?User { return $this->reviewedBy; }
    public function setReviewedBy(?User $user): static { $this->reviewedBy = $user; return $this; }
    public function getReviewedAt(): ?\DateTimeImmutable { return $this->reviewedAt; }
    public function setReviewedAt(?\DateTimeImmutable $date): static { $this->reviewedAt = $date; return $this; }
    public function getSoumisAt(): ?\DateTimeImmutable { return $this->soumisAt; }
    public function setSoumisAt(?\DateTimeImmutable $date): static { $this->soumisAt = $date; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getUpdatedAt(): \DateTimeImmutable { return $this->updatedAt; }
}
