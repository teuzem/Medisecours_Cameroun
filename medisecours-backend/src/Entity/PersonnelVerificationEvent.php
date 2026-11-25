<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Journal immuable des étapes de vérification d'un personnel de santé. */
#[ORM\Entity]
#[ORM\Table(name: 'personnel_verification_event', indexes: [
    new ORM\Index(name: 'idx_personnel_verif_event', columns: ['personnel_id', 'created_at']),
])]
class PersonnelVerificationEvent
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: PersonnelSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?PersonnelSante $personnel = null;

    #[ORM\Column(length: 60)]
    private string $action = '';

    #[ORM\Column(type: Types::TEXT)]
    private string $detail = '';

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $auteur = null;

    #[ORM\Column(type: Types::JSON, options: ['default' => '[]'])]
    private array $donnees = [];

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getPersonnel(): ?PersonnelSante { return $this->personnel; }
    public function setPersonnel(?PersonnelSante $personnel): static { $this->personnel = $personnel; return $this; }
    public function getAction(): string { return $this->action; }
    public function setAction(string $action): static { $this->action = $action; return $this; }
    public function getDetail(): string { return $this->detail; }
    public function setDetail(string $detail): static { $this->detail = $detail; return $this; }
    public function getAuteur(): ?User { return $this->auteur; }
    public function setAuteur(?User $user): static { $this->auteur = $user; return $this; }
    public function getDonnees(): array { return $this->donnees; }
    public function setDonnees(array $donnees): static { $this->donnees = $donnees; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
}
