<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Portefeuille XAF d'un bénéficiaire de téléconsultation.
 *
 * Le solde est un entier en FCFA (jamais un flottant) et n'est modifié que
 * via TeleconsultationLedgerEntry, ce qui rend chaque mouvement auditable.
 */
#[ORM\Entity]
#[ORM\Table(name: 'teleconsultation_wallet')]
#[ORM\Index(name: 'IDX_TLC_WALLET_OWNER', columns: ['owner_type', 'admin_id', 'centre_id'])]
class TeleconsultationWallet
{
    public const OWNER_ADMIN = 'ADMIN';
    public const OWNER_ETABLISSEMENT = 'ETABLISSEMENT';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 20)]
    private string $ownerType = self::OWNER_ADMIN;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?User $admin = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $solde = 0;

    #[ORM\Column(length: 3, options: ['default' => 'XAF'])]
    private string $devise = 'XAF';

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $updatedAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getOwnerType(): string { return $this->ownerType; }
    public function setOwnerType(string $ownerType): static { $this->ownerType = $ownerType; return $this; }
    public function getAdmin(): ?User { return $this->admin; }
    public function setAdmin(?User $admin): static { $this->admin = $admin; return $this; }
    public function getCentre(): ?CentreDeSante { return $this->centre; }
    public function setCentre(?CentreDeSante $centre): static { $this->centre = $centre; return $this; }
    public function getSolde(): int { return $this->solde; }
    public function setSolde(int $solde): static { $this->solde = $solde; return $this; }
    public function getDevise(): string { return $this->devise; }
    public function setDevise(string $devise): static { $this->devise = $devise; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getUpdatedAt(): ?\DateTimeImmutable { return $this->updatedAt; }
    public function touch(): static { $this->updatedAt = new \DateTimeImmutable(); return $this; }
}
