<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Événement partagé dans une discussion, avec lien public et réponses des participants. */
#[ORM\Entity]
#[ORM\Table(name: 'evenement_partage')]
#[ORM\UniqueConstraint(name: 'UNIQ_EVENEMENT_TOKEN', columns: ['share_token'])]
class EvenementPartage
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(name: 'organisateur_id', nullable: false, onDelete: 'CASCADE')]
    private ?User $organisateur = null;

    #[ORM\ManyToOne(targetEntity: Conversation::class)]
    #[ORM\JoinColumn(name: 'conversation_id', nullable: true, onDelete: 'SET NULL')]
    private ?Conversation $conversation = null;

    #[ORM\Column(length: 180)]
    private string $titre = '';

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $description = null;

    #[ORM\Column(name: 'date_debut', nullable: true)]
    private ?\DateTimeImmutable $dateDebut = null;

    #[ORM\Column(name: 'date_fin', nullable: true)]
    private ?\DateTimeImmutable $dateFin = null;

    #[ORM\Column(type: 'json', options: ['default' => '{}'])]
    private array $lieu = [];

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    private bool $lienAppel = false;

    #[ORM\Column(name: 'lien_appel_url', length: 500, nullable: true)]
    private ?string $lienAppelUrl = null;

    #[ORM\Column(name: 'share_token', length: 40)]
    private string $shareToken = '';

    #[ORM\Column(name: 'created_at')]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->shareToken = bin2hex(random_bytes(16));
    }

    public function getId(): ?int { return $this->id; }
    public function getOrganisateur(): ?User { return $this->organisateur; }
    public function setOrganisateur(?User $organisateur): static { $this->organisateur = $organisateur; return $this; }
    public function getConversation(): ?Conversation { return $this->conversation; }
    public function setConversation(?Conversation $conversation): static { $this->conversation = $conversation; return $this; }
    public function getTitre(): string { return $this->titre; }
    public function setTitre(string $titre): static { $this->titre = $titre; return $this; }
    public function getDescription(): ?string { return $this->description; }
    public function setDescription(?string $description): static { $this->description = $description; return $this; }
    public function getDateDebut(): ?\DateTimeImmutable { return $this->dateDebut; }
    public function setDateDebut(?\DateTimeImmutable $dateDebut): static { $this->dateDebut = $dateDebut; return $this; }
    public function getDateFin(): ?\DateTimeImmutable { return $this->dateFin; }
    public function setDateFin(?\DateTimeImmutable $dateFin): static { $this->dateFin = $dateFin; return $this; }
    public function getLieu(): array { return $this->lieu; }
    public function setLieu(array $lieu): static { $this->lieu = $lieu; return $this; }
    public function isLienAppel(): bool { return $this->lienAppel; }
    public function setLienAppel(bool $lienAppel): static { $this->lienAppel = $lienAppel; return $this; }
    public function getLienAppelUrl(): ?string { return $this->lienAppelUrl; }
    public function setLienAppelUrl(?string $url): static { $this->lienAppelUrl = $url; return $this; }
    public function getShareToken(): string { return $this->shareToken; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
}
