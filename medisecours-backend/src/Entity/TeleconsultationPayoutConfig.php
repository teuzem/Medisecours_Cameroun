<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Mode de paiement de retrait choisi par un établissement.
 *
 * Les secrets des aggregateurs ne sont PAS stockés ici : ils sont lus depuis
 * les variables d'environnement du backend. La configuration ne contient que
 * le fournisseur, le bénéficiaire et le profil de credentials à utiliser.
 */
#[ORM\Entity]
#[ORM\Table(name: 'teleconsultation_payout_config')]
#[ORM\UniqueConstraint(name: 'UNIQ_TLC_PAYOUT_CONFIG_CENTRE', columns: ['centre_id', 'provider'])]
class TeleconsultationPayoutConfig
{
    public const PROVIDERS = ['MTN_MOMO', 'PAWAPAY', 'FLUTTERWAVE', 'ORANGE_MONEY', 'WAVE', 'MANUAL'];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    #[ORM\Column(length: 40)]
    private string $provider = 'MTN_MOMO';

    /** Numéro ou identifiant du compte de retrait, chiffré côté serveur. */
    #[ORM\Column(type: 'text')]
    private string $beneficiaire = '';

    /** Suffixe des variables d'environnement à utiliser (ex. PROD, ROSAIRE). */
    #[ORM\Column(length: 40, options: ['default' => 'DEFAULT'])]
    private string $envProfile = 'DEFAULT';

    #[ORM\Column(options: ['default' => true])]
    private bool $actif = true;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $updatedAt = null;

    public function getId(): ?int { return $this->id; }
    public function getCentre(): ?CentreDeSante { return $this->centre; }
    public function setCentre(?CentreDeSante $centre): static { $this->centre = $centre; return $this; }
    public function getProvider(): string { return $this->provider; }
    public function setProvider(string $provider): static { $this->provider = $provider; return $this; }
    public function getBeneficiaire(): string { return $this->beneficiaire; }
    public function setBeneficiaire(string $beneficiaire): static { $this->beneficiaire = $beneficiaire; return $this; }
    public function getEnvProfile(): string { return $this->envProfile; }
    public function setEnvProfile(string $envProfile): static { $this->envProfile = $envProfile; return $this; }
    public function isActif(): bool { return $this->actif; }
    public function setActif(bool $actif): static { $this->actif = $actif; return $this; }
    public function getUpdatedAt(): ?\DateTimeImmutable { return $this->updatedAt; }
    public function touch(): static { $this->updatedAt = new \DateTimeImmutable(); return $this; }
}
