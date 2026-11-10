<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\PersonnelPublicationJaimeRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * « J'aime » posé sur une publication du fil d'un personnel.
 *
 * La contrainte d'unicité (publication_id, user_id) rend le vote idempotent,
 * même en cas de double-clic ou de requête rejouée.
 */
#[ORM\Entity(repositoryClass: PersonnelPublicationJaimeRepository::class)]
#[ORM\Table(name: 'personnel_publication_jaime')]
#[ORM\UniqueConstraint(name: 'uniq_publication_jaime_user', columns: ['publication_id', 'user_id'])]
#[ORM\Index(name: 'idx_publication_jaime_publication', columns: ['publication_id'])]
class PersonnelPublicationJaime
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: PersonnelPublication::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?PersonnelPublication $publication = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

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

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
