<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\CentreDeSanteRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Horaires de visite des proches, par service, dans un établissement.
 *
 * Un établissement publie autant de fiches qu'il a de services ouverts aux
 * visites. Les créneaux hebdomadaires sont stockés en JSON :
 * [{"jour":1,"debut":"14:00","fin":"16:00"}], jour 0 = dimanche.
 * Les chevauchements sont fusionnés côté contrôleur avant persistance.
 */
#[ORM\Entity]
#[ORM\Table(
    name: 'visite_horaire',
    uniqueConstraints: [new ORM\UniqueConstraint(name: 'UNIQ_VISITE_HORAIRE_CENTRE_SERVICE', columns: ['centre_id', 'service'])]
)]
#[ORM\Index(name: 'IDX_VISITE_HORAIRE_CENTRE', columns: ['centre_id'])]
final class VisiteHoraire
{
    private const TIME_PATTERN = '/^([01]\d|2[0-3]):[0-5]\d$/';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(name: 'centre_id', nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    #[ORM\Column(length: 120)]
    private string $service = '';

    #[ORM\Column(length: 500, nullable: true)]
    private ?string $note = null;

    /** @var list<array{jour: int, debut: string, fin: string}> */
    #[ORM\Column(type: Types::JSON)]
    private array $creneaux = [];

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $updatedAt;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(name: 'updated_by_id', nullable: true, onDelete: 'SET NULL')]
    private ?User $updatedBy = null;

    public function __construct()
    {
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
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

    public function getService(): string
    {
        return $this->service;
    }

    public function setService(string $service): static
    {
        $this->service = mb_substr(trim($service), 0, 120);

        return $this;
    }

    public function getNote(): ?string
    {
        return $this->note;
    }

    public function setNote(?string $note): static
    {
        $value = $note === null ? null : trim($note);
        $this->note = $value === null || $value === '' ? null : mb_substr($value, 0, 500);

        return $this;
    }

    /** @return list<array{jour: int, debut: string, fin: string}> */
    public function getCreneaux(): array
    {
        return $this->creneaux;
    }

    /** @param mixed $creneaux */
    public function setCreneaux($creneaux): static
    {
        $this->creneaux = self::normalizeCreneaux($creneaux);

        return $this;
    }

    public function getUpdatedAt(): \DateTimeImmutable
    {
        return $this->updatedAt;
    }

    public function touch(\DateTimeImmutable|null $at = null): static
    {
        $this->updatedAt = $at ?? new \DateTimeImmutable();

        return $this;
    }

    public function getUpdatedBy(): ?User
    {
        return $this->updatedBy;
    }

    public function setUpdatedBy(?User $updatedBy): static
    {
        $this->updatedBy = $updatedBy;

        return $this;
    }

    /**
     * Nettoie, valide et fusionne les chevauchements d'une liste de créneaux.
     * Au plus 120 créneaux par service, pour rester dans des limites raisonnables.
     *
     * @param mixed $input
     * @return list<array{jour: int, debut: string, fin: string}>
     */
    public static function normalizeCreneaux($input): array
    {
        if (!is_array($input)) {
            return [];
        }

        $clean = [];
        foreach ($input as $item) {
            if (!is_array($item)) {
                continue;
            }
            $jour = $item['jour'] ?? $item['day'] ?? null;
            $debut = $item['debut'] ?? $item['start'] ?? null;
            $fin = $item['fin'] ?? $item['end'] ?? null;
            if (!is_int($jour) && !ctype_digit((string) $jour)) {
                continue;
            }
            $jour = (int) $jour;
            if ($jour < 0 || $jour > 6 || !is_string($debut) || !is_string($fin)) {
                continue;
            }
            if (!preg_match(self::TIME_PATTERN, $debut) || !preg_match(self::TIME_PATTERN, $fin)) {
                continue;
            }
            $startMinutes = ((int) substr($debut, 0, 2)) * 60 + (int) substr($debut, 3, 2);
            $endMinutes = ((int) substr($fin, 0, 2)) * 60 + (int) substr($fin, 3, 2);
            if ($endMinutes <= $startMinutes) {
                continue;
            }
            $clean[] = ['jour' => $jour, 'debut' => $debut, 'fin' => $fin];
        }

        usort($clean, static function (array $a, array $b): int {
            $byDay = $a['jour'] <=> $b['jour'];

            return $byDay !== 0 ? $byDay : strcmp($a['debut'], $b['debut']);
        });

        $merged = [];
        foreach ($clean as $slot) {
            $last = $merged[count($merged) - 1] ?? null;
            if ($last !== null && $last['jour'] === $slot['jour'] && strcmp($slot['debut'], $last['fin']) <= 0) {
                if (strcmp($slot['fin'], $last['fin']) > 0) {
                    $merged[count($merged) - 1]['fin'] = $slot['fin'];
                }
                continue;
            }
            $merged[] = $slot;
            if (count($merged) >= 120) {
                break;
            }
        }

        return $merged;
    }
}
