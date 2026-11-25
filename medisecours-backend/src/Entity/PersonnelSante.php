<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Annotation\Groups;

/**
 * Personnel d'établissement de santé (hors médecins) : réceptionniste,
 * infirmier(IDE), aide-soignant(AS), pharmacien, ambulancier. Filière STI
 * sur `user`.
 *
 * L'accès opérationnel exige statutValidation = VALIDE (pièces validées
 * par le manager de l'établissement) ET une adhésion ACTIF dans
 * etablissement_equipe - double verrou pour éviter tout accès fantôme.
 *
 * Les ambulanciers prennent en charge les cas LÉGERS vérifiés de leur
 * établissement (transport sans risque) ; les cas URGENTS/CRITIQUES
 * restent réservés aux médecins disponibles les plus proches.
 */
#[ORM\Entity]
class PersonnelSante extends User
{
    public const TYPE_RECEPTIONNISTE = 'RECEPTIONNISTE';
    public const TYPE_INFIRMIER = 'INFIRMIER';
    public const TYPE_AIDE_SOIGNANT = 'AIDE_SOIGNANT';
    public const TYPE_PHARMACIEN = 'PHARMACIEN';
    public const TYPE_AMBULANCIER = 'AMBULANCIER';

    public const TYPE_SAGE_FEMME = 'SAGE_FEMME';
    public const TYPE_TECHNICIEN_LABO = 'TECHNICIEN_LABO';
    public const TYPE_MANIPULATEUR_RADIO = 'MANIPULATEUR_RADIO';
    public const TYPE_ARCHIVISTE = 'ARCHIVISTE';

    public const TYPES = [self::TYPE_RECEPTIONNISTE, self::TYPE_INFIRMIER, self::TYPE_AIDE_SOIGNANT, self::TYPE_PHARMACIEN, self::TYPE_AMBULANCIER, self::TYPE_SAGE_FEMME, self::TYPE_TECHNICIEN_LABO, self::TYPE_MANIPULATEUR_RADIO, self::TYPE_ARCHIVISTE];

    public const VALIDATION_EN_ATTENTE = 'EN_ATTENTE';
    public const VALIDATION_VALIDE = 'VALIDE';
    public const VALIDATION_REJETE = 'REJETE';
    public const VALIDATION_EN_REVUE = 'EN_REVUE';
    public const VALIDATION_SUSPENDU = 'SUSPENDU';
    public const VALIDATIONS = [
        self::VALIDATION_EN_ATTENTE, self::VALIDATION_VALIDE, self::VALIDATION_REJETE,
        self::VALIDATION_EN_REVUE, self::VALIDATION_SUSPENDU,
    ];

    public const ORDRE_NON_VERIFIE = 'NON_VERIFIE';
    public const ORDRE_VERIFIE = 'VERIFIE';
    public const ORDRE_INTROUVABLE = 'INTROUVABLE';

    /** Rôles équipe correspondant à chaque type de personnel. */
    public const ROLE_EQUIPE_MAP = [
        self::TYPE_RECEPTIONNISTE => 'RECEPTIONNISTE',
        self::TYPE_INFIRMIER => 'INFIRMIER',
        self::TYPE_AIDE_SOIGNANT => 'AIDE_SOIGNANT',
        self::TYPE_PHARMACIEN => 'PHARMACIEN',
        self::TYPE_AMBULANCIER => 'AMBULANCIER',
        self::TYPE_SAGE_FEMME => 'SAGE_FEMME',
        self::TYPE_TECHNICIEN_LABO => 'TECHNICIEN_LABO',
        self::TYPE_MANIPULATEUR_RADIO => 'MANIPULATEUR_RADIO',
        self::TYPE_ARCHIVISTE => 'ARCHIVISTE',
    ];

    #[ORM\Column(length: 30)]
    #[Groups(['user:read', 'user:write'])]
    private string $typePersonnel = self::TYPE_RECEPTIONNISTE;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?CentreDeSante $etablissement = null;

    #[ORM\Column(length: 150, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $fonction = null;

    #[ORM\Column(length: 60, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $numeroOrdre = null;

    #[ORM\Column(length: 20, options: ['default' => 'EN_ATTENTE'])]
    private string $statutValidation = self::VALIDATION_EN_ATTENTE;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $validationMotif = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $validatedBy = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $validatedAt = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $numeroOrdreNormalise = null;

    #[ORM\Column(length: 20, options: ['default' => 'NON_VERIFIE'])]
    private string $verificationOrdreStatut = self::ORDRE_NON_VERIFIE;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $verificationOrdreReference = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $verificationOrdreAt = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $verificationOrdrePar = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $commentaireAdmin = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $soumisAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $reviewedAt = null;

    /** @see UserInterface */
    public function getRoles(): array
    {
        return array_unique([...parent::getRoles(), 'ROLE_PERSONNEL']);
    }

    public function estValide(): bool
    {
        return $this->statutValidation === self::VALIDATION_VALIDE;
    }

    public function getTypePersonnel(): string
    {
        return $this->typePersonnel;
    }

    public function setTypePersonnel(string $typePersonnel): static
    {
        $this->typePersonnel = $typePersonnel;

        return $this;
    }

    public function getEtablissement(): ?CentreDeSante
    {
        return $this->etablissement;
    }

    public function setEtablissement(?CentreDeSante $etablissement): static
    {
        $this->etablissement = $etablissement;

        return $this;
    }

    public function getFonction(): ?string
    {
        return $this->fonction;
    }

    public function setFonction(?string $fonction): static
    {
        $this->fonction = $fonction;

        return $this;
    }

    public function getNumeroOrdre(): ?string
    {
        return $this->numeroOrdre;
    }

    public function setNumeroOrdre(?string $numeroOrdre): static
    {
        $this->numeroOrdre = $numeroOrdre;

        return $this;
    }

    public function getStatutValidation(): string
    {
        return $this->statutValidation;
    }

    public function setStatutValidation(string $statutValidation): static
    {
        $this->statutValidation = $statutValidation;

        return $this;
    }

    public function getValidationMotif(): ?string
    {
        return $this->validationMotif;
    }

    public function setValidationMotif(?string $validationMotif): static
    {
        $this->validationMotif = $validationMotif;

        return $this;
    }

    public function getValidatedBy(): ?User
    {
        return $this->validatedBy;
    }

    public function setValidatedBy(?User $validatedBy): static
    {
        $this->validatedBy = $validatedBy;

        return $this;
    }

    public function getValidatedAt(): ?\DateTimeImmutable
    {
        return $this->validatedAt;
    }

    public function setValidatedAt(?\DateTimeImmutable $validatedAt): static
    {
        $this->validatedAt = $validatedAt;

        return $this;
    }

    public function getNumeroOrdreNormalise(): ?string { return $this->numeroOrdreNormalise; }
    public function setNumeroOrdreNormalise(?string $value): static { $this->numeroOrdreNormalise = $value; return $this; }

    public function getVerificationOrdreStatut(): string { return $this->verificationOrdreStatut; }
    public function setVerificationOrdreStatut(string $value): static { $this->verificationOrdreStatut = $value; return $this; }

    public function getVerificationOrdreReference(): ?string { return $this->verificationOrdreReference; }
    public function setVerificationOrdreReference(?string $value): static { $this->verificationOrdreReference = $value; return $this; }

    public function getVerificationOrdreAt(): ?\DateTimeImmutable { return $this->verificationOrdreAt; }
    public function setVerificationOrdreAt(?\DateTimeImmutable $value): static { $this->verificationOrdreAt = $value; return $this; }

    public function getVerificationOrdrePar(): ?User { return $this->verificationOrdrePar; }
    public function setVerificationOrdrePar(?User $value): static { $this->verificationOrdrePar = $value; return $this; }

    public function getCommentaireAdmin(): ?string { return $this->commentaireAdmin; }
    public function setCommentaireAdmin(?string $value): static { $this->commentaireAdmin = $value; return $this; }

    public function getSoumisAt(): ?\DateTimeImmutable { return $this->soumisAt; }
    public function setSoumisAt(?\DateTimeImmutable $value): static { $this->soumisAt = $value; return $this; }

    public function getReviewedAt(): ?\DateTimeImmutable { return $this->reviewedAt; }
    public function setReviewedAt(?\DateTimeImmutable $value): static { $this->reviewedAt = $value; return $this; }
}
