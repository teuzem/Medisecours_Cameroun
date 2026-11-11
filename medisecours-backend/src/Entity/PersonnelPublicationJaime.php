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
    public const REACTION_LIKE = 'like';
    public const REACTION_LOVE = 'love';
    public const REACTION_SUPPORT = 'support';
    public const REACTION_CELEBRATE = 'celebrate';
    public const REACTION_INSIGHTFUL = 'insightful';

    public const REACTIONS = [
        self::REACTION_LIKE,
        self::REACTION_LOVE,
        self::REACTION_SUPPORT,
        self::REACTION_CELEBRATE,
        self::REACTION_INSIGHTFUL,
    ];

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

    #[ORM\Column(length: 20, options: ['default' => self::REACTION_LIKE])]
    private string $reaction = self::REACTION_LIKE;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(PersonnelPublication $publication, User $user, string $reaction = self::REACTION_LIKE)
    {
        $this->publication = $publication;
        $this->user = $user;
        $this->reaction = in_array($reaction, self::REACTIONS, true) ? $reaction : self::REACTION_LIKE;
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getReaction(): string
    {
        return $this->reaction;
    }

    public function setReaction(string $reaction): static
    {
        $this->reaction = in_array($reaction, self::REACTIONS, true) ? $reaction : self::REACTION_LIKE;

        return $this;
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
