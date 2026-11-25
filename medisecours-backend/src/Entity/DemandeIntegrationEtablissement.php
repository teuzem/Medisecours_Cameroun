<?php

declare(strict_types=1);

namespace App\Entity;

use ApiPlatform\Doctrine\Orm\Filter\OrderFilter;
use ApiPlatform\Doctrine\Orm\Filter\SearchFilter;
use ApiPlatform\Metadata\ApiFilter;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Post;
use App\Repository\DemandeIntegrationEtablissementRepository;
use App\State\DemandeIntegrationProcessor;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Annotation\Groups;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * Demande d'intégration d'un établissement de santé absent de la plateforme.
 *
 * Un médecin en exercice dans une structure non référencée peut soumettre
 * les coordonnées de celle-ci. La demande reste EN_ATTENTE jusqu'à la
 * vérification par un administrateur, qui la passe en VALIDEE ou REFUSEE.
 */
#[ORM\Entity(repositoryClass: DemandeIntegrationEtablissementRepository::class)]
#[ApiFilter(SearchFilter::class, properties: [
    'statut' => 'exact',
    'medecin' => 'exact',
])]
#[ApiFilter(OrderFilter::class, properties: ['createdAt' => 'DESC'])]
#[ApiResource(
    operations: [
        new GetCollection(security: "is_granted('ROLE_ADMIN')"),
        new Get(security: "is_granted('ROLE_ADMIN') or object.getMedecin() == user"),
        new Post(
            security: "is_granted('ROLE_MEDECIN')",
            processor: DemandeIntegrationProcessor::class
        ),
        new Patch(security: "is_granted('ROLE_ADMIN')"),
    ],
    normalizationContext: ['groups' => ['demande_integration:read']],
    denormalizationContext: ['groups' => ['demande_integration:write']],
    cacheHeaders: ['max_age' => 60]
)]
class DemandeIntegrationEtablissement
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['demande_integration:read'])]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    #[Groups(['demande_integration:read'])]
    private ?User $medecin = null;

    #[ORM\Column(length: 255)]
    #[Assert\NotBlank(message: 'Le nom de l’établissement est obligatoire')]
    #[Assert\Length(min: 2, max: 255)]
    #[Groups(['demande_integration:read', 'demande_integration:write'])]
    private ?string $nom = null;

    #[ORM\Column(length: 100, nullable: true)]
    #[Groups(['demande_integration:read', 'demande_integration:write'])]
    private ?string $ville = null;

    #[ORM\Column(length: 100, nullable: true)]
    #[Groups(['demande_integration:read', 'demande_integration:write'])]
    private ?string $region = null;

    #[ORM\Column(length: 50, nullable: true)]
    #[Groups(['demande_integration:read', 'demande_integration:write'])]
    private ?string $type = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['demande_integration:read', 'demande_integration:write'])]
    private ?string $adresse = null;

    #[ORM\Column(length: 50, nullable: true)]
    #[Groups(['demande_integration:read', 'demande_integration:write'])]
    private ?string $telephone = null;

    #[ORM\Column(length: 180, nullable: true)]
    #[Assert\Email(message: 'L’adresse email professionnelle n’est pas valide')]
    #[Groups(['demande_integration:read', 'demande_integration:write'])]
    private ?string $emailPro = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['demande_integration:read', 'demande_integration:write'])]
    private ?string $fonction = null;

    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['demande_integration:read', 'demande_integration:write'])]
    private ?string $motif = null;

    #[ORM\Column(length: 20, options: ['default' => 'EN_ATTENTE'])]
    #[Groups(['demande_integration:read'])]
    private string $statut = 'EN_ATTENTE';

    #[ORM\Column]
    #[Groups(['demande_integration:read'])]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    #[Groups(['demande_integration:read'])]
    private ?\DateTimeImmutable $updatedAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['demande_integration:read'])]
    private ?\DateTimeImmutable $traiteeAt = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['demande_integration:read'])]
    private ?User $traiteePar = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getMedecin(): ?User
    {
        return $this->medecin;
    }

    public function setMedecin(?User $medecin): static
    {
        $this->medecin = $medecin;

        return $this;
    }

    public function getNom(): ?string
    {
        return $this->nom;
    }

    public function setNom(string $nom): static
    {
        $this->nom = $nom;

        return $this;
    }

    public function getVille(): ?string
    {
        return $this->ville;
    }

    public function setVille(?string $ville): static
    {
        $this->ville = $ville;

        return $this;
    }

    public function getRegion(): ?string
    {
        return $this->region;
    }

    public function setRegion(?string $region): static
    {
        $this->region = $region;

        return $this;
    }

    public function getType(): ?string
    {
        return $this->type;
    }

    public function setType(?string $type): static
    {
        $this->type = $type;

        return $this;
    }

    public function getAdresse(): ?string
    {
        return $this->adresse;
    }

    public function setAdresse(?string $adresse): static
    {
        $this->adresse = $adresse;

        return $this;
    }

    public function getTelephone(): ?string
    {
        return $this->telephone;
    }

    public function setTelephone(?string $telephone): static
    {
        $this->telephone = $telephone;

        return $this;
    }

    public function getEmailPro(): ?string
    {
        return $this->emailPro;
    }

    public function setEmailPro(?string $emailPro): static
    {
        $this->emailPro = $emailPro;

        return $this;
    }

    public function getFonction(): ?string
    {
        return $this->fonction;
    }

    public function setFonction(?string $fonction): static
    {
        $this->fonction = $fonction;

        return $this;
    }

    public function getMotif(): ?string
    {
        return $this->motif;
    }

    public function setMotif(?string $motif): static
    {
        $this->motif = $motif;

        return $this;
    }

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $this->statut = $statut;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function setCreatedAt(\DateTimeImmutable $createdAt): static
    {
        $this->createdAt = $createdAt;

        return $this;
    }

    public function getUpdatedAt(): ?\DateTimeImmutable
    {
        return $this->updatedAt;
    }

    public function setUpdatedAt(?\DateTimeImmutable $updatedAt): static
    {
        $this->updatedAt = $updatedAt;

        return $this;
    }

    public function getTraiteeAt(): ?\DateTimeImmutable
    {
        return $this->traiteeAt;
    }

    public function setTraiteeAt(?\DateTimeImmutable $traiteeAt): static
    {
        $this->traiteeAt = $traiteeAt;

        return $this;
    }

    public function getTraiteePar(): ?User
    {
        return $this->traiteePar;
    }

    public function setTraiteePar(?User $traiteePar): static
    {
        $this->traiteePar = $traiteePar;

        return $this;
    }
}
