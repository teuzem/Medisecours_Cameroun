<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\PersonnelSuiviRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Abonnement d'un utilisateur au fil d'activité d'un professionnel de santé.
 */
#[ORM\Entity(repositoryClass: PersonnelSuiviRepository::class)]
#[ORM\Table(name: 'personnel_suivi')]
#[ORM\UniqueConstraint(name: 'uniq_personnel_suivi_user', columns: ['personnel_id', 'user_id'])]
#[ORM\Index(name: 'idx_personnel_suivi_personnel', columns: ['personnel_id'])]
#[ORM\Index(name: 'idx_personnel_suivi_user', columns: ['user_id'])]
class PersonnelSuivi
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: PersonnelSante::class)]
    #[ORM\JoinColumn(name: 'personnel_id', nullable: false, onDelete: 'CASCADE')]
    private ?PersonnelSante $personnel = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(name: 'user_id', nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(PersonnelSante $personnel, User $user)
    {
        $this->personnel = $personnel;
        $this->user = $user;
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPersonnel(): ?PersonnelSante
    {
        return $this->personnel;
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
