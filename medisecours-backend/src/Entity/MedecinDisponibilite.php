<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Créneau de disponibilité hebdomadaire d'un médecin.
 *
 * Une date précise peut remplacer le jour de la semaine pour gérer une
 * exception. Les blocs qui se touchent sont fusionnés avant enregistrement.
 */
#[ORM\Entity]
#[ORM\Table(name: 'medecin_disponibilite', indexes: [
    new ORM\Index(name: 'idx_medecin_dispo_medecin', columns: ['medecin_id', 'jour_semaine']),
])]
class MedecinDisponibilite
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Medecin::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Medecin $medecin = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?CentreDeSante $centre = null;

    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $jourSemaine = null;

    #[ORM\Column(type: 'date', nullable: true)]
    private ?\DateTimeInterface $dateExacte = null;

    #[ORM\Column(length: 5)]
    private string $heureDebut = '08:00';

    #[ORM\Column(length: 5)]
    private string $heureFin = '17:00';

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $actif = true;

    public function getId(): ?int { return $this->id; }
    public function getMedecin(): ?Medecin { return $this->medecin; }
    public function setMedecin(?Medecin $medecin): static { $this->medecin = $medecin; return $this; }
    public function getCentre(): ?CentreDeSante { return $this->centre; }
    public function setCentre(?CentreDeSante $centre): static { $this->centre = $centre; return $this; }
    public function getJourSemaine(): ?int { return $this->jourSemaine; }
    public function setJourSemaine(?int $jour): static { $this->jourSemaine = $jour !== null ? max(0, min(6, $jour)) : null; return $this; }
    public function getDateExacte(): ?\DateTimeInterface { return $this->dateExacte; }
    public function setDateExacte(?\DateTimeInterface $date): static { $this->dateExacte = $date; return $this; }
    public function getHeureDebut(): string { return $this->heureDebut; }
    public function setHeureDebut(string $heure): static { $this->heureDebut = self::time($heure); return $this; }
    public function getHeureFin(): string { return $this->heureFin; }
    public function setHeureFin(string $heure): static { $this->heureFin = self::time($heure); return $this; }
    public function isActif(): bool { return $this->actif; }
    public function setActif(bool $actif): static { $this->actif = $actif; return $this; }

    private static function time(string $value): string
    {
        if (!preg_match('/^([01]?\d|2[0-3]):([0-5]\d)$/', trim($value), $m)) {
            return '08:00';
        }

        return sprintf('%02d:%02d', (int) $m[1], (int) $m[2]);
    }
}
