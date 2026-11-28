<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Retrait instantané depuis un portefeuille de téléconsultation. */
#[ORM\Entity]
#[ORM\Table(name: 'teleconsultation_payout')]
#[ORM\UniqueConstraint(name: 'UNIQ_TLC_PAYOUT_REFERENCE', columns: ['reference'])]
#[ORM\Index(name: 'IDX_TLC_PAYOUT_WALLET', columns: ['wallet_id', 'created_at'])]
class TeleconsultationPayout
{
    public const STATUT_EN_ATTENTE = 'EN_ATTENTE';
    public const STATUT_ENVOYE = 'ENVOYE';
    public const STATUT_SUCCES = 'SUCCES';
    public const STATUT_ECHEC = 'ECHEC';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: TeleconsultationWallet::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?TeleconsultationWallet $wallet = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $demandePar = null;

    #[ORM\Column(type: Types::INTEGER)]
    private int $montant = 0;

    #[ORM\Column(length: 40)]
    private string $provider = 'MTN_MOMO';

    /** Numéro Mobile Money ou identifiant de compte du bénéficiaire (chiffré si PII). */
    #[ORM\Column(length: 255)]
    private string $beneficiaire = '';

    #[ORM\Column(length: 20, options: ['default' => 'EN_ATTENTE'])]
    private string $statut = self::STATUT_EN_ATTENTE;

    #[ORM\Column(length: 120)]
    private string $reference = '';

    #[ORM\Column(length: 160, nullable: true)]
    private ?string $referenceExterne = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $message = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $traiteAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getWallet(): ?TeleconsultationWallet { return $this->wallet; }
    public function setWallet(?TeleconsultationWallet $wallet): static { $this->wallet = $wallet; return $this; }
    public function getDemandePar(): ?User { return $this->demandePar; }
    public function setDemandePar(?User $demandePar): static { $this->demandePar = $demandePar; return $this; }
    public function getMontant(): int { return $this->montant; }
    public function setMontant(int $montant): static { $this->montant = $montant; return $this; }
    public function getProvider(): string { return $this->provider; }
    public function setProvider(string $provider): static { $this->provider = $provider; return $this; }
    public function getBeneficiaire(): string { return $this->beneficiaire; }
    public function setBeneficiaire(string $beneficiaire): static { $this->beneficiaire = $beneficiaire; return $this; }
    public function getStatut(): string { return $this->statut; }
    public function setStatut(string $statut): static { $this->statut = $statut; return $this; }
    public function getReference(): string { return $this->reference; }
    public function setReference(string $reference): static { $this->reference = $reference; return $this; }
    public function getReferenceExterne(): ?string { return $this->referenceExterne; }
    public function setReferenceExterne(?string $referenceExterne): static { $this->referenceExterne = $referenceExterne; return $this; }
    public function getMessage(): ?string { return $this->message; }
    public function setMessage(?string $message): static { $this->message = $message; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getTraiteAt(): ?\DateTimeImmutable { return $this->traiteAt; }
    public function setTraiteAt(?\DateTimeImmutable $traiteAt): static { $this->traiteAt = $traiteAt; return $this; }
}
