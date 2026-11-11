<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\PersonnelPublicationCommentaireRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Commentaire déposé sous une publication du fil d'un personnel de santé.
 *
 * Tous les utilisateurs connectés peuvent commenter. La suppression est
 * autorisée à l'auteur du commentaire, au propriétaire du profil et à
 * l'administration.
 */
#[ORM\Entity(repositoryClass: PersonnelPublicationCommentaireRepository::class)]
#[ORM\Table(name: 'personnel_publication_commentaire')]
#[ORM\Index(name: 'idx_publication_commentaire_publication', columns: ['publication_id', 'created_at'])]
#[ORM\Index(name: 'idx_publication_commentaire_parent', columns: ['parent_id'])]
class PersonnelPublicationCommentaire
{
    public const MAX_CONTENU = 1000;

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: PersonnelPublication::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?PersonnelPublication $publication = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $auteur = null;

    #[ORM\Column(type: 'text')]
    private string $contenu = '';

    /**
     * Commentaire parent pour une réponse (un seul niveau de profondeur).
     */
    #[ORM\ManyToOne(targetEntity: self::class)]
    #[ORM\JoinColumn(name: 'parent_id', nullable: true, onDelete: 'CASCADE')]
    private ?self $parent = null;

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

    public function getPublication(): ?PersonnelPublication
    {
        return $this->publication;
    }

    public function setPublication(PersonnelPublication $publication): static
    {
        $this->publication = $publication;

        return $this;
    }

    public function getAuteur(): ?User
    {
        return $this->auteur;
    }

    public function setAuteur(User $auteur): static
    {
        $this->auteur = $auteur;

        return $this;
    }

    public function getContenu(): string
    {
        return $this->contenu;
    }

    public function setContenu(string $contenu): static
    {
        $this->contenu = $contenu;

        return $this;
    }

    public function getParent(): ?self
    {
        return $this->parent;
    }

    public function setParent(?self $parent): static
    {
        $this->parent = $parent;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
