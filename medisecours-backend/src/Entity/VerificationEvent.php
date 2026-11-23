<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Journal immuable des étapes de vérification d'un médecin. */
#[ORM\Entity]
#[ORM\Table(name: 'verification_event', indexes: [
    new ORM\Index(name: 'idx_verification_event_acc', columns: ['accreditation_id', 'created_at']),
])]
class VerificationEvent
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: AccreditationMedecin::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?AccreditationMedecin $accreditation = null;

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
    public function getAccreditation(): ?AccreditationMedecin { return $this->accreditation; }
    public function setAccreditation(?AccreditationMedecin $accreditation): static { $this->accreditation = $accreditation; return $this; }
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
