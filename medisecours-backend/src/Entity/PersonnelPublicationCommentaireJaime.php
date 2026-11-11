<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\PersonnelPublicationCommentaireJaimeRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Réaction d'un utilisateur à un commentaire du fil d'activité.
 *
 * Une seule réaction par utilisateur et par commentaire ; la contrainte
 * d'unicité rend l'action idempotente.
 */
#[ORM\Entity(repositoryClass: PersonnelPublicationCommentaireJaimeRepository::class)]
#[ORM\Table(name: 'personnel_publication_commentaire_jaime')]
#[ORM\UniqueConstraint(name: 'uniq_commentaire_jaime_user', columns: ['commentaire_id', 'user_id'])]
#[ORM\Index(name: 'idx_commentaire_jaime_commentaire', columns: ['commentaire_id'])]
#[ORM\Index(name: 'idx_commentaire_jaime_user', columns: ['user_id'])]
class PersonnelPublicationCommentaireJaime
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: PersonnelPublicationCommentaire::class)]
    #[ORM\JoinColumn(name: 'commentaire_id', nullable: false, onDelete: 'CASCADE')]
    private ?PersonnelPublicationCommentaire $commentaire = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(name: 'user_id', nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column(length: 20, options: ['default' => PersonnelPublicationJaime::REACTION_LIKE])]
    private string $reaction = PersonnelPublicationJaime::REACTION_LIKE;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(PersonnelPublicationCommentaire $commentaire, User $user, string $reaction = PersonnelPublicationJaime::REACTION_LIKE)
    {
        $this->commentaire = $commentaire;
        $this->user = $user;
        $this->reaction = in_array($reaction, PersonnelPublicationJaime::REACTIONS, true)
            ? $reaction
            : PersonnelPublicationJaime::REACTION_LIKE;
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getCommentaire(): ?PersonnelPublicationCommentaire
    {
        return $this->commentaire;
    }

    public function getUser(): ?User
    {
        return $this->user;
    }

    public function getReaction(): string
    {
        return $this->reaction;
    }

    public function setReaction(string $reaction): static
    {
        $this->reaction = in_array($reaction, PersonnelPublicationJaime::REACTIONS, true)
            ? $reaction
            : PersonnelPublicationJaime::REACTION_LIKE;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
