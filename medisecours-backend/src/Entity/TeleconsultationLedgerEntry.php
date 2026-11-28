<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Mouvement trace d'un portefeuille de téléconsultation. */
#[ORM\Entity]
#[ORM\Table(name: 'teleconsultation_ledger_entry')]
#[ORM\UniqueConstraint(name: 'UNIQ_TLC_LEDGER_REFERENCE', columns: ['reference'])]
#[ORM\Index(name: 'IDX_TLC_LEDGER_WALLET', columns: ['wallet_id', 'created_at'])]
class TeleconsultationLedgerEntry
{
    public const TYPE_CREDIT = 'CREDIT';
    public const TYPE_DEBIT = 'DEBIT';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: TeleconsultationWallet::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?TeleconsultationWallet $wallet = null;

    #[ORM\ManyToOne(targetEntity: Consultation::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Consultation $consultation = null;

    #[ORM\Column(length: 10)]
    private string $type = self::TYPE_CREDIT;

    #[ORM\Column(type: Types::INTEGER)]
    private int $montant = 0;

    #[ORM\Column(length: 120)]
    private string $reference = '';

    #[ORM\Column(length: 255)]
    private string $libelle = '';

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getWallet(): ?TeleconsultationWallet { return $this->wallet; }
    public function setWallet(?TeleconsultationWallet $wallet): static { $this->wallet = $wallet; return $this; }
    public function getConsultation(): ?Consultation { return $this->consultation; }
    public function setConsultation(?Consultation $consultation): static { $this->consultation = $consultation; return $this; }
    public function getType(): string { return $this->type; }
    public function setType(string $type): static { $this->type = $type; return $this; }
    public function getMontant(): int { return $this->montant; }
    public function setMontant(int $montant): static { $this->montant = $montant; return $this; }
    public function getReference(): string { return $this->reference; }
    public function setReference(string $reference): static { $this->reference = $reference; return $this; }
    public function getLibelle(): string { return $this->libelle; }
    public function setLibelle(string $libelle): static { $this->libelle = $libelle; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
}
