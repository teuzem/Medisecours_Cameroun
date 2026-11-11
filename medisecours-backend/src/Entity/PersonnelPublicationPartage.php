<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\PersonnelPublicationPartageRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Partage d'une publication par un utilisateur connecté.
 *
 * Le partage peut être accompagné d'un mot du partageur, comme le « repost
 * avec commentaire » d'un réseau professionnel.
 */
#[ORM\Entity(repositoryClass: PersonnelPublicationPartageRepository::class)]
#[ORM\Table(name: 'personnel_publication_partage')]
#[ORM\UniqueConstraint(name: 'uniq_publication_partage_user', columns: ['publication_id', 'user_id'])]
#[ORM\Index(name: 'idx_publication_partage_publication', columns: ['publication_id'])]
#[ORM\Index(name: 'idx_publication_partage_user', columns: ['user_id'])]
class PersonnelPublicationPartage
{
    public const MAX_COMMENTAIRE = 1000;

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: PersonnelPublication::class)]
    #[ORM\JoinColumn(name: 'publication_id', nullable: false, onDelete: 'CASCADE')]
    private ?PersonnelPublication $publication = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(name: 'user_id', nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $commentaire = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(PersonnelPublication $publication, User $user)
    {
        $this->publication = $publication;
        $this->user = $user;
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

    public function getUser(): ?User
    {
        return $this->user;
    }

    public function getCommentaire(): ?string
    {
        return $this->commentaire;
    }

    public function setCommentaire(?string $commentaire): static
    {
        $commentaire = $commentaire !== null ? trim($commentaire) : null;
        $this->commentaire = $commentaire === '' ? null : $commentaire;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
