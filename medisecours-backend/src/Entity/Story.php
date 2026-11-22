<?php

namespace App\Entity;

use App\Repository\StoryRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Témoignage publié par un utilisateur de la plateforme (patients, médecins,
 * personnels de santé, établissements). Les administrateurs sont exclus de
 * la rédaction, mais le flux public reste lisible par tous.
 */
#[ORM\Entity(repositoryClass: StoryRepository::class)]
#[ORM\Table(name: 'story')]
#[ORM\Index(name: 'idx_story_statut_published', columns: ['statut', 'published_at'])]
#[ORM\Index(name: 'idx_story_auteur', columns: ['auteur_id'])]
class Story
{
    public const STATUT_BROUILLON = 'BROUILLON';
    public const STATUT_PUBLIE = 'PUBLIE';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $auteur = null;

    #[ORM\Column(length: 180)]
    private string $titre = '';

    #[ORM\Column(length: 200, unique: true)]
    private string $slug = '';

    #[ORM\Column(length: 320, nullable: true)]
    private ?string $resume = null;

    /**
     * Document de l'éditeur (Tiptap JSON) ou tableau de blocs. Stocké en JSON
     * brut : jamais de HTML non maîtrisé injecté dans la page.
     */
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $contenu = null;

    #[ORM\ManyToOne(targetEntity: MediaObject::class)]
    #[ORM\JoinColumn(name: 'couverture_media_id', nullable: true, onDelete: 'SET NULL')]
    private ?MediaObject $couverture = null;

    #[ORM\Column(length: 20, options: ['default' => self::STATUT_BROUILLON])]
    private string $statut = self::STATUT_BROUILLON;

    #[ORM\Column(options: ['default' => 0])]
    private int $vues = 0;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $publishedAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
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

    public function getSlug(): string
    {
        return $this->slug;
    }

    public function setSlug(string $slug): static
    {
        $this->slug = $slug;
        return $this;
    }

    public function getResume(): ?string
    {
        return $this->resume;
    }

    public function setResume(?string $resume): static
    {
        $this->resume = $resume !== null && $resume !== '' ? mb_substr(trim($resume), 0, 320) : null;
        return $this;
    }

    public function getContenu(): ?array
    {
        return $this->contenu;
    }

    public function setContenu(?array $contenu): static
    {
        $this->contenu = $contenu;
        return $this;
    }

    public function getCouverture(): ?MediaObject
    {
        return $this->couverture;
    }

    public function setCouverture(?MediaObject $couverture): static
    {
        $this->couverture = $couverture;
        return $this;
    }

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $this->statut = $statut;
        return $this;
    }

    public function getVues(): int
    {
        return $this->vues;
    }

    public function setVues(int $vues): static
    {
        $this->vues = $vues;
        return $this;
    }

    public function incrementerVues(): static
    {
        $this->vues++;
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

    public function getPublishedAt(): ?\DateTimeImmutable
    {
        return $this->publishedAt;
    }

    public function setPublishedAt(?\DateTimeImmutable $publishedAt): static
    {
        $this->publishedAt = $publishedAt;
        return $this;
    }

    public function publish(): static
    {
        $this->statut = self::STATUT_PUBLIE;
        if ($this->publishedAt === null) {
            $this->publishedAt = new \DateTimeImmutable();
        }
        return $this->touch();
    }

    public function unpublish(): static
    {
        $this->statut = self::STATUT_BROUILLON;
        return $this->touch();
    }

    public function touch(): static
    {
        $this->updatedAt = new \DateTimeImmutable();
        return $this;
    }
}
