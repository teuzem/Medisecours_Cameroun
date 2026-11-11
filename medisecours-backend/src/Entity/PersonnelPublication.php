<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\PersonnelPublicationRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Publication du fil d'activité d'un professionnel de santé.
 *
 * Le profil public d'un soignant ne se limite pas aux avis : le soignant
 * partage des actualités professionnelles, des conseils de prévention ou des
 * informations utiles à ses patients. Seul le propriétaire du profil peut
 * publier ; les patients et les autres utilisateurs connectés peuvent aimer et
 * commenter, exactement comme sur un fil social professionnel.
 *
 * Le contenu est volontairement stocké en texte brut : il est échappé par le
 * client React, jamais interprété comme du HTML.
 */
#[ORM\Entity(repositoryClass: PersonnelPublicationRepository::class)]
#[ORM\Table(name: 'personnel_publication')]
#[ORM\Index(name: 'idx_publication_personnel_created', columns: ['personnel_id', 'created_at'])]
class PersonnelPublication
{
    public const MAX_CONTENU = 3000;

    public const TYPE_ACTUALITE = 'actualite';
    public const TYPE_CONSEIL = 'conseil';
    public const TYPE_DISPONIBILITE = 'disponibilite';
    public const TYPE_FORMATION = 'formation';
    public const TYPE_VIDEO = 'video';
    public const TYPE_SONDAGE = 'sondage';

    public const TYPES = [
        self::TYPE_ACTUALITE,
        self::TYPE_CONSEIL,
        self::TYPE_DISPONIBILITE,
        self::TYPE_FORMATION,
        self::TYPE_VIDEO,
        self::TYPE_SONDAGE,
    ];

    public const MAX_OPTIONS_SONDAGE = 6;
    public const MIN_OPTIONS_SONDAGE = 2;
    public const MAX_OPTION_LENGTH = 120;

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: PersonnelSante::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?PersonnelSante $personnel = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $auteur = null;

    #[ORM\Column(type: 'text')]
    private string $contenu = '';

    #[ORM\Column(length: 20, options: ['default' => self::TYPE_ACTUALITE])]
    private string $type = self::TYPE_ACTUALITE;

    #[ORM\ManyToOne(targetEntity: MediaObject::class)]
    #[ORM\JoinColumn(name: 'image_media_id', nullable: true, onDelete: 'SET NULL')]
    private ?MediaObject $imageMedia = null;

    #[ORM\ManyToOne(targetEntity: MediaObject::class)]
    #[ORM\JoinColumn(name: 'video_media_id', nullable: true, onDelete: 'SET NULL')]
    private ?MediaObject $videoMedia = null;

    /** Libellés des réponses d'un sondage, dans l'ordre d'affichage. */
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $sondageOptions = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPersonnel(): ?PersonnelSante
    {
        return $this->personnel;
    }

    public function setPersonnel(PersonnelSante $personnel): static
    {
        $this->personnel = $personnel;

        return $this;
    }

    public function getAuteur(): ?User
    {
        return $this->auteur;
    }

    public function setAuteur(User $auteur): static
    {
        $this->auteur = $auteur;

        return $this;
    }

    public function getContenu(): string
    {
        return $this->contenu;
    }

    public function setContenu(string $contenu): static
    {
        $this->contenu = $contenu;

        return $this;
    }

    public function getType(): string
    {
        return $this->type;
    }

    public function setType(string $type): static
    {
        $this->type = in_array($type, self::TYPES, true) ? $type : self::TYPE_ACTUALITE;

        return $this;
    }

    public function getImageMedia(): ?MediaObject
    {
        return $this->imageMedia;
    }

    public function setImageMedia(?MediaObject $imageMedia): static
    {
        $this->imageMedia = $imageMedia;

        return $this;
    }

    public function getVideoMedia(): ?MediaObject
    {
        return $this->videoMedia;
    }

    public function setVideoMedia(?MediaObject $videoMedia): static
    {
        $this->videoMedia = $videoMedia;

        return $this;
    }

    /**
     * @return list<string>
     */
    public function getSondageOptions(): array
    {
        $options = $this->sondageOptions;
        if (!is_array($options)) {
            return [];
        }

        return array_values(array_filter(array_map(
            static fn (mixed $option): ?string => is_string($option) && trim($option) !== '' ? trim($option) : null,
            $options
        )));
    }

    /**
     * @param list<string>|null $options
     */
    public function setSondageOptions(?array $options): static
    {
        $this->sondageOptions = $options === null
            ? null
            : array_values(array_map(static fn (string $option): string => trim($option), $options));

        return $this;
    }

    public function hasSondage(): bool
    {
        return count($this->getSondageOptions()) >= self::MIN_OPTIONS_SONDAGE;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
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
}
