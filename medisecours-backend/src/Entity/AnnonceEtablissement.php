<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\AnnonceEtablissementRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Annonce publiée par un établissement de santé sur son fil public.
 *
 * Les annonces complètent le fil d'activité des professionnels qui exercent
 * dans la structure : information aux patients, service temporairement fermé,
 * campagne de prévention, recrutement ou événement. Elles sont visibles sur le
 * profil public des membres de l'équipe et dans l'espace établissement.
 *
 * Écriture réservée aux rôles de gestion (DIRECTEUR / GESTIONNAIRE) actifs de
 * l'établissement ou à un administrateur de la plateforme.
 */
#[ORM\Entity(repositoryClass: AnnonceEtablissementRepository::class)]
#[ORM\Table(name: 'annonce_etablissement')]
#[ORM\Index(name: 'idx_annonce_etab_created', columns: ['etablissement_id', 'created_at'])]
#[ORM\Index(name: 'idx_annonce_etab_expire', columns: ['etablissement_id', 'expire_at'])]
#[ORM\Index(name: 'idx_annonce_etab_image', columns: ['image_media_id'])]
class AnnonceEtablissement
{
    public const MAX_TITRE = 160;
    public const MAX_CONTENU = 2000;

    public const CATEGORIE_INFORMATION = 'information';
    public const CATEGORIE_URGENCE = 'urgence';
    public const CATEGORIE_EVENEMENT = 'evenement';
    public const CATEGORIE_RECRUTEMENT = 'recrutement';
    public const CATEGORIE_SERVICE = 'service';
    public const CATEGORIE_PREVENTION = 'prevention';
    public const CATEGORIE_OFFRE_EMPLOI = 'offre_emploi';
    public const CATEGORIE_OPPORTUNITE = 'opportunite';
    public const CATEGORIE_CAMPAGNE = 'campagne';
    public const CATEGORIE_COMMUNIQUE = 'communique';
    public const CATEGORIE_TRAVAUX = 'travaux';

    public const CATEGORIES = [
        self::CATEGORIE_INFORMATION,
        self::CATEGORIE_URGENCE,
        self::CATEGORIE_EVENEMENT,
        self::CATEGORIE_RECRUTEMENT,
        self::CATEGORIE_SERVICE,
        self::CATEGORIE_PREVENTION,
        self::CATEGORIE_OFFRE_EMPLOI,
        self::CATEGORIE_OPPORTUNITE,
        self::CATEGORIE_CAMPAGNE,
        self::CATEGORIE_COMMUNIQUE,
        self::CATEGORIE_TRAVAUX,
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(name: 'etablissement_id', nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $etablissement = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(name: 'auteur_id', nullable: true, onDelete: 'SET NULL')]
    private ?User $auteur = null;

    #[ORM\Column(length: 160)]
    private string $titre = '';

    #[ORM\Column(type: 'text')]
    private string $contenu = '';

    #[ORM\Column(length: 20, options: ['default' => self::CATEGORIE_INFORMATION])]
    private string $categorie = self::CATEGORIE_INFORMATION;

    #[ORM\ManyToOne(targetEntity: MediaObject::class)]
    #[ORM\JoinColumn(name: 'image_media_id', nullable: true, onDelete: 'SET NULL')]
    private ?MediaObject $imageMedia = null;

    #[ORM\Column(length: 500, nullable: true)]
    private ?string $lien = null;

    #[ORM\Column(name: 'expire_at', nullable: true)]
    private ?\DateTimeImmutable $expireAt = null;

    #[ORM\Column(name: 'created_at')]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(name: 'updated_at')]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getEtablissement(): ?CentreDeSante
    {
        return $this->etablissement;
    }

    public function setEtablissement(CentreDeSante $etablissement): static
    {
        $this->etablissement = $etablissement;

        return $this;
    }

    public function getAuteur(): ?User
    {
        return $this->auteur;
    }

    public function setAuteur(?User $auteur): static
    {
        $this->auteur = $auteur;

        return $this;
    }

    public function getTitre(): string
    {
        return $this->titre;
    }

    public function setTitre(string $titre): static
    {
        $this->titre = trim($titre);

        return $this;
    }

    public function getContenu(): string
    {
        return $this->contenu;
    }

    public function setContenu(string $contenu): static
    {
        $this->contenu = trim($contenu);

        return $this;
    }

    public function getCategorie(): string
    {
        return $this->categorie;
    }

    public function setCategorie(string $categorie): static
    {
        $this->categorie = in_array($categorie, self::CATEGORIES, true)
            ? $categorie
            : self::CATEGORIE_INFORMATION;

        return $this;
    }

    public function getImageMedia(): ?MediaObject
    {
        return $this->imageMedia;
    }

    public function setImageMedia(?MediaObject $imageMedia): static
    {
        $this->imageMedia = $imageMedia;

        return $this;
    }

    public function getLien(): ?string
    {
        return $this->lien;
    }

    public function setLien(?string $lien): static
    {
        $this->lien = $lien !== null && trim($lien) !== '' ? trim($lien) : null;

        return $this;
    }

    public function getExpireAt(): ?\DateTimeImmutable
    {
        return $this->expireAt;
    }

    public function setExpireAt(?\DateTimeImmutable $expireAt): static
    {
        $this->expireAt = $expireAt;

        return $this;
    }

    public function isExpired(?\DateTimeImmutable $now = null): bool
    {
        return $this->expireAt !== null && $this->expireAt <= ($now ?? new \DateTimeImmutable());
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
