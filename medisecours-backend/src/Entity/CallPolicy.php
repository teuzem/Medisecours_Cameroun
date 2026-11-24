<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Horaires et règles d'appels pour un établissement. */
#[ORM\Entity]
#[ORM\Table(name: 'call_policy', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_call_policy_etablissement', columns: ['etablissement_id']),
])]
class CallPolicy
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $etablissement = null;

    #[ORM\Column(length: 5, options: ['default' => '08:00'])]
    private string $heureDebut = '08:00';

    #[ORM\Column(length: 5, options: ['default' => '20:00'])]
    private string $heureFin = '20:00';

    #[ORM\Column(length: 120, options: ['default' => 'LUN,MAR,MER,JEU,VEN,SAM'])]
    private string $jours = 'LUN,MAR,MER,JEU,VEN,SAM';

    #[ORM\Column(options: ['default' => true])]
    private bool $exceptionSos = true;

    public function getId(): ?int { return $this->id; }
    public function getEtablissement(): ?CentreDeSante { return $this->etablissement; }
    public function setEtablissement(?CentreDeSante $etablissement): static { $this->etablissement = $etablissement; return $this; }
    public function getHeureDebut(): string { return $this->heureDebut; }
    public function setHeureDebut(string $heure): static { $this->heureDebut = $heure; return $this; }
    public function getHeureFin(): string { return $this->heureFin; }
    public function setHeureFin(string $heure): static { $this->heureFin = $heure; return $this; }
    public function getJours(): string { return $this->jours; }
    public function setJours(string $jours): static { $this->jours = $jours; return $this; }
    public function isExceptionSos(): bool { return $this->exceptionSos; }
    public function setExceptionSos(bool $exceptionSos): static { $this->exceptionSos = $exceptionSos; return $this; }
}
