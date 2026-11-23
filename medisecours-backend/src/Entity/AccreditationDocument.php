<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Pièce justificative déposée pour une accréditation. */
#[ORM\Entity]
#[ORM\Table(name: 'accreditation_document', indexes: [
    new ORM\Index(name: 'idx_accreditation_document_acc', columns: ['accreditation_id']),
])]
class AccreditationDocument
{
    public const TYPE_DIPLOME = 'DIPLOME';
    public const TYPE_ATTESTATION_ORDRE = 'ATTESTATION_ORDRE';
    public const TYPE_CARTE_PROFESSIONNELLE = 'CARTE_PROFESSIONNELLE';
    public const TYPE_CNI = 'CNI';
    public const TYPE_PHOTO = 'PHOTO';
    public const TYPE_EQUIVALENCE = 'EQUIVALENCE';
    public const TYPE_CASIER_JUDICIAIRE = 'CASIER_JUDICIAIRE';
    public const TYPE_ATTESTATION_FORMATION = 'ATTESTATION_FORMATION';
    public const TYPE_AUTRE = 'AUTRE';

    public const TYPES = [
        self::TYPE_DIPLOME, self::TYPE_ATTESTATION_ORDRE, self::TYPE_CARTE_PROFESSIONNELLE,
        self::TYPE_CNI, self::TYPE_PHOTO, self::TYPE_EQUIVALENCE,
        self::TYPE_CASIER_JUDICIAIRE, self::TYPE_ATTESTATION_FORMATION, self::TYPE_AUTRE,
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: AccreditationMedecin::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?AccreditationMedecin $accreditation = null;

    #[ORM\Column(length: 40)]
    private string $type = self::TYPE_AUTRE;

    #[ORM\Column(length: 255)]
    private string $nomOriginal = '';

    #[ORM\Column(length: 120)]
    private string $mimeType = '';

    #[ORM\Column(type: Types::INTEGER)]
    private int $taille = 0;

    #[ORM\Column(length: 64)]
    private string $hashSha256 = '';

    #[ORM\Column(type: Types::TEXT)]
    private string $contenu = '';

    #[ORM\Column(length: 20, options: ['default' => 'VALIDE'])]
    private string $statutControle = 'VALIDE';

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $noteControle = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getAccreditation(): ?AccreditationMedecin { return $this->accreditation; }
    public function setAccreditation(?AccreditationMedecin $accreditation): static { $this->accreditation = $accreditation; return $this; }
    public function getType(): string { return $this->type; }
    public function setType(string $type): static { $this->type = in_array($type, self::TYPES, true) ? $type : self::TYPE_AUTRE; return $this; }
    public function getNomOriginal(): string { return $this->nomOriginal; }
    public function setNomOriginal(string $nom): static { $this->nomOriginal = substr($nom, 0, 255); return $this; }
    public function getMimeType(): string { return $this->mimeType; }
    public function setMimeType(string $mime): static { $this->mimeType = substr($mime, 0, 120); return $this; }
    public function getTaille(): int { return $this->taille; }
    public function setTaille(int $taille): static { $this->taille = $taille; return $this; }
    public function getHashSha256(): string { return $this->hashSha256; }
    public function setHashSha256(string $hash): static { $this->hashSha256 = $hash; return $this; }
    public function getContenu(): string { return $this->contenu; }
    public function setContenu(string $contenu): static { $this->contenu = $contenu; return $this; }
    public function getStatutControle(): string { return $this->statutControle; }
    public function setStatutControle(string $statut): static { $this->statutControle = $statut; return $this; }
    public function getNoteControle(): ?string { return $this->noteControle; }
    public function setNoteControle(?string $note): static { $this->noteControle = $note; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
}
