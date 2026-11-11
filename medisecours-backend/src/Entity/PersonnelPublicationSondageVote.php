<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\PersonnelPublicationSondageVoteRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Vote d'un utilisateur à un sondage publié sur un profil de santé.
 *
 * Un seul vote par utilisateur et par publication : changer de réponse
 * remplace le vote existant. L'index d'option référence l'ordre des libellés
 * stockés sur la publication.
 */
#[ORM\Entity(repositoryClass: PersonnelPublicationSondageVoteRepository::class)]
#[ORM\Table(name: 'personnel_publication_sondage_vote')]
#[ORM\UniqueConstraint(name: 'uniq_publication_sondage_user', columns: ['publication_id', 'user_id'])]
#[ORM\Index(name: 'idx_publication_sondage_publication', columns: ['publication_id'])]
class PersonnelPublicationSondageVote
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
    private int $optionIndex = 0;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(PersonnelPublication $publication, User $user, int $optionIndex)
    {
        $this->publication = $publication;
        $this->user = $user;
        $this->optionIndex = $optionIndex;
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

    public function getOptionIndex(): int
    {
        return $this->optionIndex;
    }

    public function setOptionIndex(int $optionIndex): static
    {
        $this->optionIndex = $optionIndex;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
