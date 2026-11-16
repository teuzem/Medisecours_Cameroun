<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Journal de sortie du fonds d'archives.
 *
 * Chaque consultation d'archive hors rayonnage crée une entrée avec le motif
 * obligatoire. La sortie est ouverte (retourAt NULL) tant que le document
 * n'est pas revenu ; la restitution clôture l'entrée. L'historique complet
 * reste auditable, conformément aux obligations de traçabilité des
 * établissements de santé.
 */
#[ORM\Entity]
#[ORM\Index(name: 'idx_archive_consultation_archive', columns: ['archive_id'])]
#[ORM\Index(name: 'idx_archive_consultation_sortie', columns: ['centre_id', 'sortie_at'])]
class ArchiveConsultation
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: ArchiveDossier::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?ArchiveDossier $archive = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $consultePar = null;

    /** Motif de consultation : recherche, expert judiciaire, assurance, … */
    #[ORM\Column(type: 'text')]
    private string $motif = '';

    #[ORM\Column]
    private \DateTimeImmutable $sortieAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $retourAt = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->sortieAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getArchive(): ?ArchiveDossier
    {
        return $this->archive;
    }

    public function setArchive(?ArchiveDossier $archive): static
    {
        $this->archive = $archive;

        return $this;
    }

    public function getCentre(): ?CentreDeSante
    {
        return $this->centre;
    }

    public function setCentre(?CentreDeSante $centre): static
    {
        $this->centre = $centre;

        return $this;
    }

    public function getConsultePar(): ?User
    {
        return $this->consultePar;
    }

    public function setConsultePar(?User $consultePar): static
    {
        $this->consultePar = $consultePar;

        return $this;
    }

    public function getMotif(): string
    {
        return $this->motif;
    }

    public function setMotif(string $motif): static
    {
        $this->motif = $motif;

        return $this;
    }

    public function getSortieAt(): \DateTimeImmutable
    {
        return $this->sortieAt;
    }

    public function setSortieAt(\DateTimeImmutable $sortieAt): static
    {
        $this->sortieAt = $sortieAt;

        return $this;
    }

    public function getRetourAt(): ?\DateTimeImmutable
    {
        return $this->retourAt;
    }

    public function setRetourAt(?\DateTimeImmutable $retourAt): static
    {
        $this->retourAt = $retourAt;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
