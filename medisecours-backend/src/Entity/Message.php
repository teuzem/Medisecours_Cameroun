<?php

namespace App\Entity;

use ApiPlatform\Doctrine\Orm\Filter\OrderFilter;
use ApiPlatform\Doctrine\Orm\Filter\SearchFilter;
use ApiPlatform\Metadata\ApiFilter;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Post;
use App\Repository\MessageRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Annotation\Groups;
use Symfony\Component\Validator\Constraints as Assert;
use Gedmo\Mapping\Annotation as Gedmo;

#[ORM\Entity(repositoryClass: MessageRepository::class)]
#[Gedmo\SoftDeleteable(fieldName: 'deletedAt', timeAware: false)]
#[ApiFilter(SearchFilter::class, properties: ['conversation' => 'exact'])]
#[ApiFilter(OrderFilter::class, properties: ['createdAt', 'id'])]
#[ApiResource(
    operations: [
        new GetCollection(),
        new Get(security: "is_granted('ROLE_ADMIN') or object.getExpediteur() == user or object.getConversation().getParticipants().contains(user)"),
        new Post(processor: \App\State\MessageProcessor::class),
    ],
    normalizationContext: ['groups' => ['message:read']],
    denormalizationContext: ['groups' => ['message:create']],
    paginationEnabled: true,
    paginationItemsPerPage: 100,
    paginationMaximumItemsPerPage: 200,
    order: ['createdAt' => 'DESC', 'id' => 'DESC']
)]
class Message
{
    public const STATUT_ENVOYE = 'ENVOYE';
    public const STATUT_LIVRE = 'LIVRE';
    public const STATUT_LU = 'LU';
    public const STATUT_PLANIFIE = 'PLANIFIE';

    public const TYPE_TEXTE = 'TEXTE';
    public const TYPE_VOIX = 'VOIX';
    public const TYPE_IMAGE = 'IMAGE';
    public const TYPE_VIDEO = 'VIDEO';
    public const TYPE_FICHIER = 'FICHIER';
    public const TYPE_LOCALISATION = 'LOCALISATION';
    public const TYPE_CONTACT = 'CONTACT';
    public const TYPE_INTERACTIF = 'INTERACTIF';
    public const TYPE_APPEL = 'APPEL';
    public const TYPE_SYSTEME = 'SYSTEME';
    public const TYPE_SONDAGE = 'SONDAGE';
    public const TYPE_STICKER = 'STICKER';

    public const TYPES = [
        self::TYPE_TEXTE, self::TYPE_VOIX, self::TYPE_IMAGE, self::TYPE_VIDEO, self::TYPE_FICHIER,
        self::TYPE_LOCALISATION, self::TYPE_CONTACT, self::TYPE_INTERACTIF, self::TYPE_APPEL, self::TYPE_SYSTEME,
        self::TYPE_SONDAGE, self::TYPE_STICKER,
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['message:read', 'conversation:read'])]
    private ?int $id = null;

    #[ORM\Column(type: Types::TEXT)]
    #[Assert\Length(max: 10000)]
    #[Groups(['message:read', 'message:create', 'conversation:read'])]
    private ?string $contenu = null;

    #[ORM\Column(length: 20)]
    #[Assert\Choice(choices: [self::STATUT_ENVOYE, self::STATUT_LIVRE, self::STATUT_LU, self::STATUT_PLANIFIE])]
    #[Groups(['message:read', 'conversation:read'])]
    private string $statut = self::STATUT_ENVOYE;

    #[ORM\Column(length: 20)]
    #[Assert\Choice(choices: self::TYPES)]
    #[Groups(['message:read', 'message:create', 'conversation:read'])]
    private string $typeMessage = self::TYPE_TEXTE;

    #[ORM\Column(length: 36, nullable: true, unique: true)]
    #[Groups(['message:read', 'message:create', 'conversation:read'])]
    private ?string $uuid = null;

    #[ORM\Column(type: Types::JSON, nullable: true)]
    #[Groups(['message:read', 'message:create', 'conversation:read'])]
    private ?array $payload = null;

    /** Date d'ouverture d'un média en vue unique (null = jamais ouvert). */
    #[ORM\Column(name: 'vu_unique_at', type: 'datetime_immutable', nullable: true)]
    #[Groups(['message:read'])]
    private ?\DateTimeImmutable $vuUniqueAt = null;

    /** Date et heure prévues pour un message planifié (null = envoi immédiat). */
    #[ORM\Column(name: 'planifie_pour', type: 'datetime_immutable', nullable: true)]
    #[Groups(['message:read', 'message:create'])]
    private ?\DateTimeImmutable $planifiePour = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['message:read'])]
    private ?\DateTimeImmutable $supprimePourTousAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['message:read', 'message:create', 'conversation:read'])]
    private ?int $dureeVoix = null;

    #[ORM\Column]
    #[Groups(['message:read', 'conversation:read'])]
    private ?\DateTimeImmutable $createdAt = null;

    /** Date à laquelle le message a été épinglé dans la conversation. */
    #[ORM\Column(nullable: true)]
    #[Groups(['message:read', 'conversation:read'])]
    private ?\DateTimeImmutable $pineAt = null;

    /** Fin de validité de l'épinglage (null = épinglé pour toujours). */
    #[ORM\Column(nullable: true)]
    #[Groups(['message:read', 'conversation:read'])]
    private ?\DateTimeImmutable $pinUntil = null;

    /** @var Collection<int, Reaction> */
    #[ORM\OneToMany(mappedBy: 'message', targetEntity: Reaction::class, cascade: ['remove'])]
    private Collection $reactions;

    #[ORM\ManyToOne(targetEntity: User::class, inversedBy: 'messages')]
    #[ORM\JoinColumn(nullable: false)]
    #[Groups(['message:read', 'conversation:read'])]
    private ?User $expediteur = null;

    #[ORM\ManyToOne(targetEntity: Conversation::class, inversedBy: 'messages')]
    #[ORM\JoinColumn(nullable: false)]
    #[Groups(['message:read', 'message:create'])]
    private ?Conversation $conversation = null;

    #[ORM\ManyToOne(targetEntity: Consultation::class, inversedBy: 'messages')]
    #[Groups(['message:read', 'message:create'])]
    private ?Consultation $consultation = null;

    #[ORM\ManyToOne(targetEntity: MediaObject::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['message:read', 'message:create', 'conversation:read'])]
    private ?MediaObject $media = null;

    #[ORM\ManyToOne(targetEntity: Message::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['message:read', 'message:create'])]
    private ?Message $messageParent = null;

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    #[Groups(['message:read'])]
    private bool $estModifie = false;

    #[ORM\Column(nullable: true)]
    #[Groups(['message:read'])]
    private ?\DateTimeImmutable $modifieAt = null;

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    #[Groups(['message:read'])]
    private bool $estTransfere = false;

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    private bool $supprimePourExpediteur = false;

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    private bool $supprimePourDestinataire = false;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $deletedAt = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->reactions = new ArrayCollection();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getUuid(): ?string { return $this->uuid; }
    public function setUuid(?string $uuid): static { $this->uuid = $uuid; return $this; }
    public function getPayload(): ?array { return $this->payload; }
    public function setPayload(?array $payload): static { $this->payload = $payload; return $this; }
    public function getVuUniqueAt(): ?\DateTimeImmutable { return $this->vuUniqueAt; }
    public function setVuUniqueAt(?\DateTimeImmutable $vuUniqueAt): static { $this->vuUniqueAt = $vuUniqueAt; return $this; }
    public function getPlanifiePour(): ?\DateTimeImmutable { return $this->planifiePour; }
    public function setPlanifiePour(?\DateTimeImmutable $planifiePour): static { $this->planifiePour = $planifiePour; return $this; }
    public function isPlanifie(): bool { return $this->statut === self::STATUT_PLANIFIE && $this->planifiePour !== null; }
    public function getSupprimePourTousAt(): ?\DateTimeImmutable { return $this->supprimePourTousAt; }
    public function setSupprimePourTousAt(?\DateTimeImmutable $date): static { $this->supprimePourTousAt = $date; return $this; }

    /** Vrai si le message ne doit plus être affiché dans le fil. */
    public function estSupprimePourTous(): bool
    {
        return $this->supprimePourTousAt !== null;
    }

    public function getContenu(): ?string
    {
        return $this->contenu;
    }

    public function setContenu(string $contenu): static
    {
        $this->contenu = $contenu;
        return $this;
    }

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $this->statut = $statut;
        return $this;
    }

    public function getTypeMessage(): string
    {
        return $this->typeMessage;
    }

    public function setTypeMessage(string $typeMessage): static
    {
        $this->typeMessage = $typeMessage;
        return $this;
    }

    public function getDureeVoix(): ?int
    {
        return $this->dureeVoix;
    }

    public function setDureeVoix(?int $dureeVoix): static
    {
        $this->dureeVoix = $dureeVoix;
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

    public function getPineAt(): ?\DateTimeImmutable
    {
        return $this->pineAt;
    }

    public function setPineAt(?\DateTimeImmutable $pineAt): static
    {
        $this->pineAt = $pineAt;
        return $this;
    }

    public function getPinUntil(): ?\DateTimeImmutable
    {
        return $this->pinUntil;
    }

    public function setPinUntil(?\DateTimeImmutable $pinUntil): static
    {
        $this->pinUntil = $pinUntil;
        return $this;
    }

    /** @return Collection<int, Reaction> */
    public function getReactions(): Collection
    {
        return $this->reactions;
    }

    public function addReaction(Reaction $reaction): static
    {
        if (!$this->reactions->contains($reaction)) {
            $this->reactions->add($reaction);
            $reaction->setMessage($this);
        }
        return $this;
    }

    /** Réactions agrégées, exposées dans `message:read` pour la messagerie. */
    #[Groups(['message:read', 'conversation:read'])]
    public function getReactionSummary(): array
    {
        $counts = [];
        foreach ($this->reactions as $reaction) {
            $emoji = $reaction->getEmoji();
            $counts[$emoji] = ($counts[$emoji] ?? 0) + 1;
        }
        $out = [];
        foreach ($counts as $emoji => $count) {
            $out[] = ['emoji' => $emoji, 'count' => $count];
        }
        return $out;
    }

    public function getExpediteur(): ?User
    {
        return $this->expediteur;
    }

    public function setExpediteur(?User $expediteur): static
    {
        $this->expediteur = $expediteur;
        return $this;
    }

    public function getConversation(): ?Conversation
    {
        return $this->conversation;
    }

    public function setConversation(?Conversation $conversation): static
    {
        $this->conversation = $conversation;
        return $this;
    }

    public function getConsultation(): ?Consultation
    {
        return $this->consultation;
    }

    public function setConsultation(?Consultation $consultation): static
    {
        $this->consultation = $consultation;
        return $this;
    }

    public function getMedia(): ?MediaObject
    {
        return $this->media;
    }

    public function setMedia(?MediaObject $media): static
    {
        $this->media = $media;
        return $this;
    }

    public function getMessageParent(): ?self
    {
        return $this->messageParent;
    }

    public function setMessageParent(?self $messageParent): static
    {
        $this->messageParent = $messageParent;
        return $this;
    }

    public function isEstModifie(): bool
    {
        return $this->estModifie;
    }

    public function setEstModifie(bool $estModifie): static
    {
        $this->estModifie = $estModifie;
        return $this;
    }

    public function getModifieAt(): ?\DateTimeImmutable
    {
        return $this->modifieAt;
    }

    public function setModifieAt(?\DateTimeImmutable $modifieAt): static
    {
        $this->modifieAt = $modifieAt;
        return $this;
    }

    public function isEstTransfere(): bool
    {
        return $this->estTransfere;
    }

    public function setEstTransfere(bool $estTransfere): static
    {
        $this->estTransfere = $estTransfere;
        return $this;
    }

    public function isSupprimePourExpediteur(): bool
    {
        return $this->supprimePourExpediteur;
    }

    public function setSupprimePourExpediteur(bool $supprimePourExpediteur): static
    {
        $this->supprimePourExpediteur = $supprimePourExpediteur;
        return $this;
    }

    public function isSupprimePourDestinataire(): bool
    {
        return $this->supprimePourDestinataire;
    }

    public function setSupprimePourDestinataire(bool $supprimePourDestinataire): static
    {
        $this->supprimePourDestinataire = $supprimePourDestinataire;
        return $this;
    }

    public function getDeletedAt(): ?\DateTimeImmutable
    {
        return $this->deletedAt;
    }

    public function setDeletedAt(?\DateTimeImmutable $deletedAt): static
    {
        $this->deletedAt = $deletedAt;
        return $this;
    }
}
