<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Sortie et prêt d'un dossier d'hospitalisation, tracés par l'archiviste. */
#[ORM\Entity]
#[ORM\Table(name: 'hospitalisation_pret', indexes: [
    new ORM\Index(name: 'idx_hospitalisation_pret_statut', columns: ['statut']),
])]
class HospitalisationPret
{
    public const STATUT_EN_COURS = 'EN_COURS';
    public const STATUT_RESTITUE = 'RESTITUE';
    public const STATUT_PERDU = 'PERDU';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Hospitalisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Hospitalisation $hospitalisation = null;

    #[ORM\Column(length: 160)]
    private string $emprunteurNom = '';

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $emprunteurService = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $emprunteurContact = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $motif = null;

    #[ORM\Column(length: 30)]
    private string $statut = self::STATUT_EN_COURS;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $dateSortie;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dateRetourPrevue = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dateRetour = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $enregistrePar = null;

    public function __construct()
    {
        $this->dateSortie = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getHospitalisation(): ?Hospitalisation
    {
        return $this->hospitalisation;
    }

    public function setHospitalisation(?Hospitalisation $hospitalisation): static
    {
        $this->hospitalisation = $hospitalisation;

        return $this;
    }

    public function getEmprunteurNom(): string
    {
        return $this->emprunteurNom;
    }

    public function setEmprunteurNom(string $emprunteurNom): static
    {
        $this->emprunteurNom = trim(substr($emprunteurNom, 0, 160));

        return $this;
    }

    public function getEmprunteurService(): ?string
    {
        return $this->emprunteurService;
    }

    public function setEmprunteurService(?string $emprunteurService): static
    {
        $this->emprunteurService = $emprunteurService;

        return $this;
    }

    public function getEmprunteurContact(): ?string
    {
        return $this->emprunteurContact;
    }

    public function setEmprunteurContact(?string $emprunteurContact): static
    {
        $this->emprunteurContact = $emprunteurContact;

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
        $this->statut = in_array($statut, [self::STATUT_EN_COURS, self::STATUT_RESTITUE, self::STATUT_PERDU], true)
            ? $statut
            : self::STATUT_EN_COURS;

        return $this;
    }

    public function getDateSortie(): \DateTimeImmutable
    {
        return $this->dateSortie;
    }

    public function setDateSortie(\DateTimeImmutable $dateSortie): static
    {
        $this->dateSortie = $dateSortie;

        return $this;
    }

    public function getDateRetourPrevue(): ?\DateTimeImmutable
    {
        return $this->dateRetourPrevue;
    }

    public function setDateRetourPrevue(?\DateTimeImmutable $dateRetourPrevue): static
    {
        $this->dateRetourPrevue = $dateRetourPrevue;

        return $this;
    }

    public function getDateRetour(): ?\DateTimeImmutable
    {
        return $this->dateRetour;
    }

    public function setDateRetour(?\DateTimeImmutable $dateRetour): static
    {
        $this->dateRetour = $dateRetour;

        return $this;
    }

    public function getEnregistrePar(): ?User
    {
        return $this->enregistrePar;
    }

    public function setEnregistrePar(?User $enregistrePar): static
    {
        $this->enregistrePar = $enregistrePar;

        return $this;
    }
}
