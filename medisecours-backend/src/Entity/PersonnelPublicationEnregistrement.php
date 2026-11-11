<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\PersonnelPublicationEnregistrementRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Publication enregistrée par un utilisateur pour la retrouver plus tard.
 */
#[ORM\Entity(repositoryClass: PersonnelPublicationEnregistrementRepository::class)]
#[ORM\Table(name: 'personnel_publication_enregistrement')]
#[ORM\UniqueConstraint(name: 'uniq_publication_enregistrement_user', columns: ['publication_id', 'user_id'])]
#[ORM\Index(name: 'idx_publication_enregistrement_user', columns: ['user_id'])]
class PersonnelPublicationEnregistrement
{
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
