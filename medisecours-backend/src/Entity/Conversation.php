<?php

namespace App\Entity;

use ApiPlatform\Doctrine\Orm\Filter\SearchFilter;
use ApiPlatform\Metadata\ApiFilter;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Post;
use App\State\ConversationProcessor;
use App\Repository\ConversationRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Annotation\Groups;

#[ORM\Entity(repositoryClass: ConversationRepository::class)]
#[ApiResource(
    operations: [
        new GetCollection(security: "is_granted('ROLE_USER')"),
        new Get(security: "is_granted('ROLE_ADMIN') or object.getParticipants().contains(user)"),
        new Post(security: "is_granted('ROLE_USER')", processor: ConversationProcessor::class),
    ],
    normalizationContext: ['groups' => ['conversation:read']],
    denormalizationContext: ['groups' => ['conversation:write']],
    paginationEnabled: true,
    paginationItemsPerPage: 30,
    paginationMaximumItemsPerPage: 100,
    order: ['updatedAt' => 'DESC']
)]
class Conversation
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['conversation:read'])]
    private ?int $id = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['conversation:read', 'conversation:write'])]
    private ?string $titre = null;

    #[ORM\Column]
    #[Groups(['conversation:read'])]
    private ?\DateTimeImmutable $createdAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['conversation:read'])]
    private ?\DateTimeImmutable $updatedAt = null;

    #[ORM\ManyToMany(targetEntity: User::class, inversedBy: 'conversations')]
    #[ORM\JoinTable(name: 'conversation_participants')]
    #[Groups(['conversation:read', 'conversation:write'])]
    private Collection $participants;

    #[ORM\Column(length: 73, nullable: true, unique: true)]
    private ?string $pairKey = null;

    #[ORM\OneToMany(targetEntity: Message::class, mappedBy: 'conversation', cascade: ['remove'])]
    #[ORM\OrderBy(['createdAt' => 'ASC'])]
    private Collection $messages;

    #[ORM\ManyToOne(targetEntity: Message::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['conversation:read'])]
    private ?Message $dernierMessage = null;

    // ---------------------------------------------------------------------
    // Messagerie de santé contextuelle (Phase 0)
    // Les anciens champs restent pour compatibilité avec les conversations
    // patient-médecin existantes. Les nouveaux champs sont nullable.
    // ---------------------------------------------------------------------

    public const TYPE_DIRECT_SOINS = 'DIRECT_SOINS';
    public const TYPE_EQUIPE_SOINS = 'EQUIPE_SOINS';
    public const TYPE_SOS = 'SOS';
    public const TYPE_SUPPORT_ADMIN = 'SUPPORT_ADMIN';
    public const TYPE_GROUPE = 'GROUPE';
    public const TYPE_COMMUNAUTE = 'COMMUNAUTE';
    public const TYPE_DIFFUSION = 'DIFFUSION';

    public const TYPES = [
        self::TYPE_DIRECT_SOINS, self::TYPE_EQUIPE_SOINS, self::TYPE_SOS,
        self::TYPE_SUPPORT_ADMIN, self::TYPE_GROUPE, self::TYPE_COMMUNAUTE,
        self::TYPE_DIFFUSION,
    ];

    #[ORM\Column(length: 30, options: ['default' => 'DIRECT_SOINS'])]
    #[Groups(['conversation:read'])]
    private string $type = self::TYPE_DIRECT_SOINS;

    #[ORM\ManyToOne(targetEntity: Consultation::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['conversation:read'])]
    private ?Consultation $consultation = null;

    #[ORM\ManyToOne(targetEntity: Consultation::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Consultation $teleconsultation = null;

    #[ORM\ManyToOne(targetEntity: Hospitalisation::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['conversation:read'])]
    private ?Hospitalisation $hospitalisation = null;

    #[ORM\ManyToOne(targetEntity: ExamenLaboratoire::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?ExamenLaboratoire $examenLaboratoire = null;

    #[ORM\ManyToOne(targetEntity: ExamenImagerie::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?ExamenImagerie $examenImagerie = null;

    #[ORM\ManyToOne(targetEntity: DemandeSos::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['conversation:read'])]
    private ?DemandeSos $sos = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['conversation:read'])]
    private ?CentreDeSante $etablissement = null;

    #[ORM\Column(length: 120, nullable: true)]
    #[Groups(['conversation:read'])]
    private ?string $service = null;

    #[ORM\Column(length: 160, nullable: true, unique: true)]
    private ?string $contexteKey = null;

    #[ORM\Column(length: 40, nullable: true)]
    #[Groups(['conversation:read'])]
    private ?string $contexteKeyLabel = null;

    /** Jeton de partage permettant de rejoindre un groupe ou une communauté. */
    #[ORM\Column(length: 40, nullable: true, unique: true)]
    #[Groups(['conversation:read'])]
    private ?string $shareToken = null;

    /** Icône du groupe, enregistrée en data URL. */
    #[ORM\Column(name: 'group_icon', type: 'text', nullable: true)]
    #[Groups(['conversation:read'])]
    private ?string $groupIcon = null;

    #[ORM\Column(name: 'group_description', type: 'text', nullable: true)]
    #[Groups(['conversation:read'])]
    private ?string $groupDescription = null;

    /** Les nouveaux membres doivent être approuvés par un administrateur. */
    #[ORM\Column(name: 'approval_required', options: ['default' => false])]
    #[Groups(['conversation:read'])]
    private bool $approvalRequired = false;

    /** Les membres peuvent modifier les paramètres du groupe (nom, icône, description). */
    #[ORM\Column(name: 'members_can_edit_settings', options: ['default' => true])]
    private bool $membersCanEditSettings = true;

    /** Les membres peuvent envoyer de nouveaux messages (sinon, admins uniquement). */
    #[ORM\Column(name: 'members_can_send', options: ['default' => true])]
    private bool $membersCanSend = true;

    /** Les membres peuvent ajouter d'autres membres au groupe. */
    #[ORM\Column(name: 'members_can_add_members', options: ['default' => true])]
    private bool $membersCanAddMembers = true;

    /** L'invitation via un lien de partage est activée. */
    #[ORM\Column(name: 'link_invite_enabled', options: ['default' => true])]
    private bool $linkInviteEnabled = true;

    /** L'historique des messages est partagé avec les nouveaux membres. */
    #[ORM\Column(name: 'share_history_new_members', options: ['default' => true])]
    private bool $shareHistoryNewMembers = true;

    /** Communauté parente lorsqu'un groupe y est rattaché (groupes et communautés). */
    #[ORM\ManyToOne(targetEntity: self::class)]
    #[ORM\JoinColumn(name: 'community_id', referencedColumnName: 'id', nullable: true, onDelete: 'SET NULL')]
    private ?self $community = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['conversation:read'])]
    private ?\DateTimeImmutable $archiveAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['conversation:read'])]
    private ?\DateTimeImmutable $closedAt = null;

    /** Durée de vie des messages éphémères en secondes (null = désactivé). */
    #[ORM\Column(name: 'ephemeral_seconds', nullable: true)]
    private ?int $ephemeralSeconds = null;

    /** Instant d'activation du minuteur : seuls les messages postérieurs vivent. */
    #[ORM\Column(name: 'ephemeral_since', nullable: true)]
    private ?\DateTimeImmutable $ephemeralSince = null;

    #[ORM\OneToMany(targetEntity: ConversationParticipant::class, mappedBy: 'conversation', cascade: ['persist', 'remove'])]
    private Collection $participantRows;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->participants = new ArrayCollection();
        $this->messages = new ArrayCollection();
        $this->participantRows = new ArrayCollection();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getTitre(): ?string
    {
        return $this->titre;
    }

    public function setTitre(?string $titre): static
    {
        $this->titre = $titre;
        return $this;
    }

    public function getCreatedAt(): ?\DateTimeImmutable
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

    public function getParticipants(): Collection
    {
        return $this->participants;
    }

    public function addParticipant(User $participant): static
    {
        if (!$this->participants->contains($participant)) {
            $this->participants->add($participant);
        }
        return $this;
    }

    public function removeParticipant(User $participant): static
    {
        $this->participants->removeElement($participant);
        return $this;
    }

    public function getPairKey(): ?string
    {
        return $this->pairKey;
    }

    public function setPairKey(?string $pairKey): static
    {
        $this->pairKey = $pairKey;

        return $this;
    }

    public function getMessages(): Collection
    {
        return $this->messages;
    }

    public function getDernierMessage(): ?Message
    {
        return $this->dernierMessage;
    }

    public function setDernierMessage(?Message $dernierMessage): static
    {
        $this->dernierMessage = $dernierMessage;
        return $this;
    }

    public function getType(): string { return $this->type; }
    public function setType(string $type): static { $this->type = in_array($type, self::TYPES, true) ? $type : self::TYPE_DIRECT_SOINS; return $this; }

    public function getConsultation(): ?Consultation { return $this->consultation; }
    public function setConsultation(?Consultation $consultation): static { $this->consultation = $consultation; return $this; }

    public function getTeleconsultation(): ?Consultation { return $this->teleconsultation; }
    public function setTeleconsultation(?Consultation $consultation): static { $this->teleconsultation = $consultation; return $this; }

    public function getHospitalisation(): ?Hospitalisation { return $this->hospitalisation; }
    public function setHospitalisation(?Hospitalisation $hospitalisation): static { $this->hospitalisation = $hospitalisation; return $this; }

    public function getExamenLaboratoire(): ?ExamenLaboratoire { return $this->examenLaboratoire; }
    public function setExamenLaboratoire(?ExamenLaboratoire $examen): static { $this->examenLaboratoire = $examen; return $this; }

    public function getExamenImagerie(): ?ExamenImagerie { return $this->examenImagerie; }
    public function setExamenImagerie(?ExamenImagerie $examen): static { $this->examenImagerie = $examen; return $this; }

    public function getSos(): ?DemandeSos { return $this->sos; }
    public function setSos(?DemandeSos $sos): static { $this->sos = $sos; return $this; }

    public function getEtablissement(): ?CentreDeSante { return $this->etablissement; }
    public function setEtablissement(?CentreDeSante $etablissement): static { $this->etablissement = $etablissement; return $this; }

    public function getService(): ?string { return $this->service; }
    public function setService(?string $service): static { $this->service = $service; return $this; }

    public function getContexteKey(): ?string { return $this->contexteKey; }
    public function setContexteKey(?string $key): static { $this->contexteKey = $key; return $this; }
    public function getContexteKeyLabel(): ?string { return $this->contexteKeyLabel; }
    public function setContexteKeyLabel(?string $label): static { $this->contexteKeyLabel = $label; return $this; }
    public function getShareToken(): ?string { return $this->shareToken; }
    public function setShareToken(?string $token): static { $this->shareToken = $token; return $this; }
    public function getGroupIcon(): ?string { return $this->groupIcon; }
    public function setGroupIcon(?string $icon): static { $this->groupIcon = $icon; return $this; }
    public function getGroupDescription(): ?string { return $this->groupDescription; }
    public function setGroupDescription(?string $description): static { $this->groupDescription = $description; return $this; }
    public function isApprovalRequired(): bool { return $this->approvalRequired; }
    public function setApprovalRequired(bool $required): static { $this->approvalRequired = $required; return $this; }

    public function isMembersCanEditSettings(): bool { return $this->membersCanEditSettings; }
    public function setMembersCanEditSettings(bool $value): static { $this->membersCanEditSettings = $value; return $this; }

    public function isMembersCanSend(): bool { return $this->membersCanSend; }
    public function setMembersCanSend(bool $value): static { $this->membersCanSend = $value; return $this; }

    public function isMembersCanAddMembers(): bool { return $this->membersCanAddMembers; }
    public function setMembersCanAddMembers(bool $value): static { $this->membersCanAddMembers = $value; return $this; }

    public function isLinkInviteEnabled(): bool { return $this->linkInviteEnabled; }
    public function setLinkInviteEnabled(bool $value): static { $this->linkInviteEnabled = $value; return $this; }

    public function isShareHistoryNewMembers(): bool { return $this->shareHistoryNewMembers; }
    public function setShareHistoryNewMembers(bool $value): static { $this->shareHistoryNewMembers = $value; return $this; }

    public function getCommunity(): ?self { return $this->community; }
    public function setCommunity(?self $community): static { $this->community = $community; return $this; }

    public function getArchiveAt(): ?\DateTimeImmutable { return $this->archiveAt; }
    public function setArchiveAt(?\DateTimeImmutable $date): static { $this->archiveAt = $date; return $this; }

    public function getClosedAt(): ?\DateTimeImmutable { return $this->closedAt; }
    public function setClosedAt(?\DateTimeImmutable $date): static { $this->closedAt = $date; return $this; }

    public function getEphemeralSeconds(): ?int { return $this->ephemeralSeconds; }
    public function setEphemeralSeconds(?int $seconds): static { $this->ephemeralSeconds = $seconds; return $this; }
    public function getEphemeralSince(): ?\DateTimeImmutable { return $this->ephemeralSince; }
    public function setEphemeralSince(?\DateTimeImmutable $since): static { $this->ephemeralSince = $since; return $this; }

    /** @return Collection<int, ConversationParticipant> */
    public function getParticipantRows(): Collection { return $this->participantRows; }

    public function addParticipantRow(ConversationParticipant $row): static
    {
        if (!$this->participantRows->contains($row)) {
            $this->participantRows->add($row);
            $row->setConversation($this);
        }

        return $this;
    }

    public function removeParticipantRow(ConversationParticipant $row): static
    {
        $this->participantRows->removeElement($row);
        return $this;
    }

    /**
     * Libellé lisible du contexte, utilisé dans le bandeau du chat.
     */
    public function getContexteLabel(): string
    {
        return match (true) {
            $this->sos !== null => 'Alerte SOS',
            $this->hospitalisation !== null => 'Hospitalisation en cours',
            $this->consultation !== null => 'Consultation',
            $this->teleconsultation !== null => 'Téléconsultation',
            $this->examenLaboratoire !== null, $this->examenImagerie !== null => 'Examen',
            default => $this->etablissement !== null ? 'Établissement ' . $this->etablissement->getNom() : '',
        };
    }
}
