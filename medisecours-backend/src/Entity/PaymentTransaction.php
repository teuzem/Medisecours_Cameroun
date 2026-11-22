<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Transaction de paiement mobile money d'une consultation. */
#[ORM\Entity]
#[ORM\Table(name: 'payment_transaction', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_payment_reference', columns: ['reference']),
], indexes: [
    new ORM\Index(name: 'idx_payment_status', columns: ['statut', 'created_at']),
])]
class PaymentTransaction
{
    public const PROVIDER_FLUTTERWAVE = 'FLUTTERWAVE';
    public const PROVIDER_MTN_MOMO = 'MTN_MOMO';
    public const PROVIDER_PAWAPAY = 'PAWAPAY';
    public const PROVIDER_PAYSTACK = 'PAYSTACK';
    public const PROVIDERS = [
        self::PROVIDER_FLUTTERWAVE,
        self::PROVIDER_MTN_MOMO,
        self::PROVIDER_PAWAPAY,
        self::PROVIDER_PAYSTACK,
    ];

    public const STATUT_EN_ATTENTE = 'EN_ATTENTE';
    public const STATUT_SUCCES = 'SUCCES';
    public const STATUT_ECHEC = 'ECHEC';
    public const STATUT_REMBOURSE = 'REMBOURSE';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Consultation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Consultation $consultation = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $payeur = null;

    #[ORM\Column(length: 30)]
    private string $provider = self::PROVIDER_FLUTTERWAVE;

    #[ORM\Column(length: 120)]
    private string $reference = '';

    #[ORM\Column(type: Types::FLOAT)]
    private float $montant = 0.0;

    #[ORM\Column(length: 10)]
    private string $devise = 'XAF';

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $numeroPayeur = null;

    #[ORM\Column(length: 30)]
    private string $statut = self::STATUT_EN_ATTENTE;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $urlPaiement = null;

    #[ORM\Column(length: 64, nullable: true)]
    private ?string $empreinteNotification = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $valideeAt = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $numeroFacture = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $factureGenereeAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getConsultation(): ?Consultation { return $this->consultation; }
    public function setConsultation(?Consultation $consultation): static { $this->consultation = $consultation; return $this; }
    public function getPayeur(): ?User { return $this->payeur; }
    public function setPayeur(?User $user): static { $this->payeur = $user; return $this; }
    public function getProvider(): string { return $this->provider; }
    public function setProvider(string $provider): static { $this->provider = in_array($provider, self::PROVIDERS, true) ? $provider : self::PROVIDER_FLUTTERWAVE; return $this; }
    public function getReference(): string { return $this->reference; }
    public function setReference(string $reference): static { $this->reference = substr(trim($reference), 0, 120); return $this; }
    public function getMontant(): float { return $this->montant; }
    public function setMontant(float $montant): static { $this->montant = round(max(0.0, $montant), 2); return $this; }
    public function getDevise(): string { return $this->devise; }
    public function setDevise(string $devise): static { $this->devise = strtoupper($devise); return $this; }
    public function getNumeroPayeur(): ?string { return $this->numeroPayeur; }
    public function setNumeroPayeur(?string $numero): static { $this->numeroPayeur = $numero; return $this; }
    public function getStatut(): string { return $this->statut; }
    public function setStatut(string $statut): static { $this->statut = $statut; return $this; }
    public function getUrlPaiement(): ?string { return $this->urlPaiement; }
    public function setUrlPaiement(?string $url): static { $this->urlPaiement = $url; return $this; }
    public function getEmpreinteNotification(): ?string { return $this->empreinteNotification; }
    public function setEmpreinteNotification(?string $value): static { $this->empreinteNotification = $value; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getValideeAt(): ?\DateTimeImmutable { return $this->valideeAt; }
    public function setValideeAt(?\DateTimeImmutable $date): static { $this->valideeAt = $date; return $this; }
    public function getNumeroFacture(): ?string { return $this->numeroFacture; }
    public function setNumeroFacture(?string $numero): static { $this->numeroFacture = $numero; return $this; }
    public function getFactureGenereeAt(): ?\DateTimeImmutable { return $this->factureGenereeAt; }
    public function setFactureGenereeAt(?\DateTimeImmutable $date): static { $this->factureGenereeAt = $date; return $this; }
}
