<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Règle d'ouverture superposée pour un établissement.
 *
 * Une règle s'applique à tous les services (TOUS), à un groupe de services
 * (GROUPE) ou à un service précis (SERVICE). Elle peut être permanente ou
 * limitée à une plage de dates (exception, fermeture temporaire, horaires
 * de jour férié). Le calcul effectif applique les règles dans cet ordre :
 * TOUS → GROUPE → SERVICE → exceptions datées.
 */
#[ORM\Entity]
#[ORM\Table(name: 'horaire_service_regle')]
#[ORM\Index(name: 'IDX_HORAIRE_REGLE_CENTRE', columns: ['centre_id'])]
final class HoraireServiceRegle
{
    public const PORTEE_TOUS = 'TOUS';
    public const PORTEE_GROUPE = 'GROUPE';
    public const PORTEE_SERVICE = 'SERVICE';

    public const TYPE_HORAIRE = 'HORAIRE';
    public const TYPE_FERMETURE = 'FERMETURE';
    public const TYPE_HORAIRE_EXCEPTION = 'HORAIRE_EXCEPTION';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(name: 'centre_id', nullable: false, onDelete: 'CASCADE')]
    private ?CentreDeSante $centre = null;

    #[ORM\Column(length: 20, options: ['default' => 'SERVICE'])]
    private string $portee = self::PORTEE_SERVICE;

    /** Nom du service ou du groupe concerné. */
    #[ORM\Column(length: 120)]
    private string $cible = '';

    /** Groupe d'appartenance d'un service (ex. Consultations, Urgences). */
    #[ORM\Column(length: 120, nullable: true)]
    private ?string $groupe = null;

    #[ORM\Column(length: 20, options: ['default' => 'HORAIRE'])]
    private string $type = self::TYPE_HORAIRE;

    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dateDebut = null;

    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dateFin = null;

    /** @var list<array{jour: int, debut: string, fin: string}> */
    #[ORM\Column(type: Types::JSON)]
    private array $creneaux = [];

    #[ORM\Column(length: 500, nullable: true)]
    private ?string $note = null;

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

    public function getPortee(): string
    {
        return $this->portee;
    }

    public function setPortee(string $portee): static
    {
        $this->portee = in_array($portee, [self::PORTEE_TOUS, self::PORTEE_GROUPE, self::PORTEE_SERVICE], true)
            ? $portee
            : self::PORTEE_SERVICE;

        return $this;
    }

    public function getCible(): string
    {
        return $this->cible;
    }

    public function setCible(string $cible): static
    {
        $this->cible = mb_substr(trim($cible), 0, 120);

        return $this;
    }

    public function getGroupe(): ?string
    {
        return $this->groupe;
    }

    public function setGroupe(?string $groupe): static
    {
        $value = $groupe === null ? null : trim($groupe);
        $this->groupe = $value === null || $value === '' ? null : mb_substr($value, 0, 120);

        return $this;
    }

    public function getType(): string
    {
        return $this->type;
    }

    public function setType(string $type): static
    {
        $this->type = in_array($type, [self::TYPE_HORAIRE, self::TYPE_FERMETURE, self::TYPE_HORAIRE_EXCEPTION], true)
            ? $type
            : self::TYPE_HORAIRE;

        return $this;
    }

    public function getDateDebut(): ?\DateTimeImmutable
    {
        return $this->dateDebut;
    }

    public function setDateDebut(?\DateTimeImmutable $date): static
    {
        $this->dateDebut = $date;

        return $this;
    }

    public function getDateFin(): ?\DateTimeImmutable
    {
        return $this->dateFin;
    }

    public function setDateFin(?\DateTimeImmutable $date): static
    {
        $this->dateFin = $date;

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
        $this->creneaux = VisiteHoraire::normalizeCreneaux($creneaux);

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

    public function getUpdatedAt(): \DateTimeImmutable
    {
        return $this->updatedAt;
    }

    public function touch(): static
    {
        $this->updatedAt = new \DateTimeImmutable();

        return $this;
    }

    public function getUpdatedBy(): ?User
    {
        return $this->updatedBy;
    }

    public function setUpdatedBy(?User $user): static
    {
        $this->updatedBy = $user;

        return $this;
    }

    public function isActiveOn(\DateTimeImmutable $day): bool
    {
        if ($this->dateDebut !== null && $day < $this->dateDebut->setTime(0, 0)) {
            return false;
        }

        return $this->dateFin === null || $day <= $this->dateFin->setTime(23, 59);
    }
}
