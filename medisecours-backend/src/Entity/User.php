<?php

namespace App\Entity;
use ApiPlatform\Doctrine\Orm\Filter\SearchFilter;
use ApiPlatform\Metadata\ApiFilter;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Patch;

use App\Repository\UserRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Security\Core\User\PasswordAuthenticatedUserInterface;
use Symfony\Component\Security\Core\User\UserInterface;
use Symfony\Component\Serializer\Annotation\Groups;
use Symfony\Component\Uid\Uuid;
use Symfony\Component\Validator\Constraints as Assert;
use Gedmo\Mapping\Annotation as Gedmo;

#[ApiFilter(SearchFilter::class, properties: [
    'nom' => 'partial',
    'prenom' => 'partial',
])]
#[ORM\Entity(repositoryClass: UserRepository::class)]
#[ORM\Table(name: '`user`')]
#[ORM\UniqueConstraint(name: 'UNIQ_IDENTIFIER_EMAIL', fields: ['email'])]
#[ORM\InheritanceType('SINGLE_TABLE')]
#[ORM\DiscriminatorColumn(name: 'type', type: 'string')]
#[ORM\DiscriminatorMap(['patient' => Patient::class, 'medecin' => Medecin::class, 'admin' => Admin::class, 'etablissement' => EtablissementManager::class, 'personnel' => PersonnelSante::class])]
#[Gedmo\Loggable]
#[ApiResource(
    operations: [
        // GET /api/users - réservé ADMIN uniquement (contient emails, téléphones, données personnelles)
        new GetCollection(security: "is_granted('ROLE_ADMIN')"),
        // GET /api/users/search - accessible à tout utilisateur connecté (id, nom, prénom, photo)
        new GetCollection(
            uriTemplate: '/users/search',
            security: "is_granted('ROLE_USER')",
            normalizationContext: ['groups' => ['user:search']],
            paginationEnabled: true,
            paginationItemsPerPage: 50,
            paginationMaximumItemsPerPage: 100,
        ),
        // GET /api/users/{id} - l'utilisateur peut voir son propre profil, admin voit tout
        new Get(security: "is_granted('ROLE_ADMIN') or object == user"),
        // PATCH /api/users/{id} - modification du profil, uniquement par le propriétaire ou admin
        new Patch(
            security: "is_granted('ROLE_ADMIN') or object == user",
            securityMessage: "Vous ne pouvez modifier que votre propre profil.",
            processor: \App\State\UserProfileProcessor::class
        )
    ],
    normalizationContext: ['groups' => ['user:read']],
    denormalizationContext: ['groups' => ['user:write']],
    paginationEnabled: true,
    paginationItemsPerPage: 30,
    paginationMaximumItemsPerPage: 100
)]
abstract class User implements UserInterface, PasswordAuthenticatedUserInterface
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid', unique: true)]
    #[ORM\GeneratedValue(strategy: 'CUSTOM')]
    #[ORM\CustomIdGenerator(class: 'doctrine.uuid_generator')]
    #[Groups(['user:read', 'user:search', 'consultation:read', 'message:read', 'conversation:read', 'prescription:read'])]
    private ?Uuid $id = null;

    #[ORM\Column(length: 180)]
    #[Assert\NotBlank(message: 'L\'email est obligatoire')]
    #[Assert\Email(message: 'L\'email n\'est pas valide')]
    #[Groups(['user:read'])]
    private ?string $email = null;

    /**
     * @var list<string> The user roles
     */
    #[ORM\Column]
    #[Groups(['user:read'])]
    private array $roles = [];

    /**
     * @var string The hashed password
     */
    #[ORM\Column]
    #[Assert\NotBlank(message: 'Le mot de passe est obligatoire')]
    #[Assert\Length(min: 8, minMessage: 'Le mot de passe doit contenir au moins {{ limit }} caractères')]
    #[Assert\Regex(
        pattern: '/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/',
        message: 'Le mot de passe doit contenir au moins une majuscule, une minuscule, un chiffre et un caractère spécial.'
    )]
    private ?string $password = null;

    /**
     * Indique si l'adresse email a été vérifiée.
     * Faux par défaut - mis à true après clic sur le lien de confirmation.
     */
    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    #[Groups(['user:read'])]
    private bool $emailVerified = false;

    /**
     * Éligibilité aux alertes SOS : un médecin (ou personnel) qui coupe ce
     * commutateur ne reçoit plus les incidents (toggle « Me signaler »).
     * Vrai par défaut - appliqué au triage à la lecture, jamais bloquant.
     */
    #[ORM\Column(type: 'boolean', options: ['default' => true])]
    private bool $sosAlertesActive = true;

    /**
     * Disponibilité opérationnelle (équipages ambulanciers, astreintes) :
     * hors service = exclu des relais et des listes d'intervenants.
     */
    #[ORM\Column(type: 'boolean', options: ['default' => true])]
    private bool $enService = true;

    /**
     * Identifiant Google (`sub` du token) pour les comptes créés ou liés via
     * OAuth. Null pour les comptes à mot de passe uniquement.
     */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $googleId = null;

    /**
     * Token de vérification d'email (UUID généré à l'inscription).
     * Effacé après vérification réussie.
     */
    #[ORM\Column(length: 100, nullable: true, unique: true)]
    private ?string $emailVerificationToken = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $emailVerificationTokenExpiresAt = null;

    /**
     * Token de réinitialisation de mot de passe.
     */
    #[ORM\Column(length: 100, nullable: true, unique: true)]
    private ?string $passwordResetToken = null;

    /**
     * Date d'expiration du token de réinitialisation (1h après émission).
     */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $passwordResetTokenExpiresAt = null;

    /** Tentatives de connexion échouées consécutives (remise à zéro après succès). */
    #[ORM\Column]
    private int $failedLoginAttempts = 0;

    /** Verrouillage temporaire du compte après trop d'échecs. */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $lockedUntil = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Assert\Length(min: 2, max: 255, minMessage: 'Le nom doit contenir au moins {{ limit }} caractères', maxMessage: 'Le nom ne peut pas dépasser {{ limit }} caractères')]
    #[Groups(['user:read', 'user:search', 'user:write', 'consultation:read', 'message:read', 'conversation:read', 'avis:read', 'prescription:read'])]
    #[Gedmo\Versioned]
    private ?string $nom = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Assert\Length(min: 2, max: 255, minMessage: 'Le prénom doit contenir au moins {{ limit }} caractères', maxMessage: 'Le prénom ne peut pas dépasser {{ limit }} caractères')]
    #[Groups(['user:read', 'user:search', 'user:write', 'consultation:read', 'message:read', 'conversation:read', 'avis:read', 'prescription:read'])]
    #[Gedmo\Versioned]
    private ?string $prenom = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Assert\Regex(
        pattern: '/^\+[1-9]\d{6,14}$/',
        message: 'Format international attendu, par exemple +237612345678.'
    )]
    #[Groups(['user:read', 'user:write'])]
    private ?string $telephone = null;

    /** Date de naissance : sert aux souhaits d'anniversaire automatiques dans la messagerie. */
    #[ORM\Column(name: 'date_naissance', type: 'date_immutable', nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?\DateTimeImmutable $dateNaissance = null;

    /** Sexe (M/F) : sert à personnaliser les formules de politesse des messages automatiques. */
    #[ORM\Column(length: 1, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $sexe = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Assert\Length(max: 255, maxMessage: 'Le quartier ne peut pas dépasser {{ limit }} caractères')]
    #[Groups(['user:read', 'user:write', 'prescription:read'])]
    private ?string $quartier = null;

    #[ORM\Column(length: 100, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $region = null;

    #[ORM\Column(length: 20, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $regionCode = null;

    #[ORM\Column(length: 100, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $departement = null;

    #[ORM\Column(length: 20, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $departementCode = null;

    #[ORM\Column(length: 120, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $arrondissement = null;

    #[ORM\Column(length: 20, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $arrondissementCode = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?float $latitude = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?float $longitude = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['user:read', 'user:search', 'consultation:read', 'conversation:read', 'prescription:read'])]
    private ?string $photoProfil = null;

    #[ORM\Column]
    #[Gedmo\Timestampable(on: 'create')]
    #[Groups(['user:read'])]
    private ?\DateTimeImmutable $createdAt = null;

    #[ORM\Column(type: 'boolean', options: ['default' => true])]
    #[Groups(['user:read'])]
    private bool $actif = true;

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    #[Groups(['user:read'])]
    private bool $banni = false;

    /**
     * Motif du bannissement (ex. : note moyenne inférieure au seuil).
     */
    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['user:read'])]
    private ?string $banniMotif = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['user:read'])]
    private ?\DateTimeImmutable $banniAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['user:read'])]
    private ?\DateTimeImmutable $compteFermeAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['user:read'])]
    private ?\DateTimeImmutable $suppressionDemandeeAt = null;

    /**
     * Note moyenne reçue (personnel de santé noté par les patients).
     */
    #[ORM\Column(options: ['default' => 0.0])]
    #[Groups(['user:read'])]
    private float $noteMoyenne = 0.0;

    /**
     * Nombre d'avis reçus (personnel de santé noté par les patients).
     */
    #[ORM\Column(options: ['default' => 0])]
    #[Groups(['user:read'])]
    private int $totalAvis = 0;

    /**
     * Image de couverture du profil public (page de profil professionnelle).
     */
    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['user:read'])]
    private ?string $photoCouverture = null;

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    // `user:write` : le médecin bascule lui-même sa présence (PATCH /api/users/{id}),
    // rien d'autre n'est exposé en écriture par ce champ.
    #[Groups(['user:read', 'user:search', 'conversation:read', 'user:write'])]
    private bool $estEnLigne = false;

    #[ORM\Column(nullable: true)]
    #[Groups(['user:read', 'user:search', 'conversation:read'])]
    private ?\DateTimeImmutable $dernierePresence = null;

    /**
     * Liens professionnels publics affichés sur le profil : site web et
     * réseaux sociaux. Chaque valeur est validée côté client avant l'envoi.
     */
    #[ORM\Column(length: 500, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $siteWeb = null;

    #[ORM\Column(length: 500, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $linkedinUrl = null;

    #[ORM\Column(length: 500, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $facebookUrl = null;

    #[ORM\Column(length: 500, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $instagramUrl = null;

    #[ORM\Column(length: 500, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $xUrl = null;

    #[ORM\Column(length: 500, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $tiktokUrl = null;

    #[ORM\Column(length: 500, nullable: true)]
    #[Groups(['user:read', 'user:write'])]
    private ?string $youtubeUrl = null;

    /**
     * @var Collection<int, Message>
     */
    #[ORM\OneToMany(targetEntity: Message::class, mappedBy: 'expediteur')]
    private Collection $messages;

    /**
     * @var Collection<int, Conversation>
     */
    #[ORM\ManyToMany(targetEntity: Conversation::class, mappedBy: 'participants')]
    private Collection $conversations;

    public function __construct()
    {
        $this->messages = new ArrayCollection();
        $this->conversations = new ArrayCollection();
    }
    public function getId(): ?Uuid
    {
        return $this->id;
    }

    public function getEmail(): ?string
    {
        return $this->email;
    }

    public function setEmail(string $email): static
    {
        $this->email = $email;

        return $this;
    }

    /**
     * A visual identifier that represents this user.
     *
     * @see UserInterface
     */
    public function getUserIdentifier(): string
    {
        return (string) $this->email;
    }

    /**
     * @see UserInterface
     */
    public function getRoles(): array
    {
        $roles = $this->roles;
        // guarantee every user at least has ROLE_USER
        $roles[] = 'ROLE_USER';

        return array_unique($roles);
    }

    /**
     * Compte d'administration de la plateforme.
     *
     * Sert à REFUSER un administrateur sur les formulaires grand public
     * (patient, médecin, personnel, établissement). Le portail dédié utilise
     * la même méthode, mais seulement après avoir vérifié le domaine email.
     */
    public function isPlatformAdmin(): bool
    {
        $roles = $this->getRoles();

        return in_array('ROLE_ADMIN', $roles, true) || in_array('ROLE_SUPER_ADMIN', $roles, true);
    }

    /**
     * @param list<string> $roles
     */
    public function setRoles(array $roles): static
    {
        $this->roles = $roles;

        return $this;
    }

    /**
     * @see PasswordAuthenticatedUserInterface
     */
    public function getPassword(): ?string
    {
        return $this->password;
    }

    public function setPassword(string $password): static
    {
        $this->password = $password;

        return $this;
    }

    public function getGoogleId(): ?string
    {
        return $this->googleId;
    }

    public function setGoogleId(?string $googleId): static
    {
        $this->googleId = $googleId;

        return $this;
    }

    /**
     * Ensure the session doesn't contain actual password hashes by CRC32C-hashing them, as supported since Symfony 7.3.
     */
    public function __serialize(): array
    {
        $data = (array) $this;
        $data["\0" . self::class . "\0password"] = hash('crc32c', $this->password);

        return $data;
    }

    #[\Deprecated]
    public function eraseCredentials(): void
    {
        // @deprecated, to be removed when upgrading to Symfony 8
    }

    public function getNom(): ?string
    {
        return $this->nom;
    }

    public function setNom(?string $nom): static
    {
        $this->nom = $nom;

        return $this;
    }

    public function getPrenom(): ?string
    {
        return $this->prenom;
    }

    public function setPrenom(?string $prenom): static
    {
        $this->prenom = $prenom;

        return $this;
    }

    public function getTelephone(): ?string
    {
        return $this->telephone;
    }

    public function setTelephone(?string $telephone): static
    {
        $this->telephone = $telephone;

        return $this;
    }

    public function getDateNaissance(): ?\DateTimeImmutable
    {
        return $this->dateNaissance;
    }

    public function setDateNaissance(?\DateTimeImmutable $dateNaissance): static
    {
        $this->dateNaissance = $dateNaissance;

        return $this;
    }

    public function getSexe(): ?string
    {
        return $this->sexe;
    }

    public function setSexe(?string $sexe): static
    {
        $sexe = $sexe !== null ? strtoupper(trim($sexe)) : null;
        $this->sexe = in_array($sexe, ['M', 'F'], true) ? $sexe : null;

        return $this;
    }

    public function getQuartier(): ?string
    {
        return $this->quartier;
    }

    public function setQuartier(?string $quartier): static
    {
        $this->quartier = $quartier;

        return $this;
    }

    public function getRegion(): ?string { return $this->region; }
    public function setRegion(?string $region): static { $this->region = $region; return $this; }
    public function getRegionCode(): ?string { return $this->regionCode; }
    public function setRegionCode(?string $regionCode): static { $this->regionCode = $regionCode; return $this; }
    public function getDepartement(): ?string { return $this->departement; }
    public function setDepartement(?string $departement): static { $this->departement = $departement; return $this; }
    public function getDepartementCode(): ?string { return $this->departementCode; }
    public function setDepartementCode(?string $departementCode): static { $this->departementCode = $departementCode; return $this; }
    public function getArrondissement(): ?string { return $this->arrondissement; }
    public function setArrondissement(?string $arrondissement): static { $this->arrondissement = $arrondissement; return $this; }
    public function getArrondissementCode(): ?string { return $this->arrondissementCode; }
    public function setArrondissementCode(?string $arrondissementCode): static { $this->arrondissementCode = $arrondissementCode; return $this; }
    public function getLatitude(): ?float { return $this->latitude; }
    public function setLatitude(?float $latitude): static { $this->latitude = $latitude; return $this; }
    public function getLongitude(): ?float { return $this->longitude; }
    public function setLongitude(?float $longitude): static { $this->longitude = $longitude; return $this; }

    public function getPhotoProfil(): ?string
    {
        return $this->photoProfil;
    }

    public function setPhotoProfil(?string $photoProfil): static
    {
        $this->photoProfil = $photoProfil;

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

    /**
     * @return Collection<int, Message>
     */
    public function getMessages(): Collection
    {
        return $this->messages;
    }

    public function addMessage(Message $message): static
    {
        if (!$this->messages->contains($message)) {
            $this->messages->add($message);
            $message->setExpediteur($this);
        }

        return $this;
    }

    public function removeMessage(Message $message): static
    {
        if ($this->messages->removeElement($message)) {
            if ($message->getExpediteur() === $this) {
                $message->setExpediteur(null);
            }
        }

        return $this;
    }

    public function isEstEnLigne(): bool
    {
        return $this->estEnLigne;
    }

    public function setEstEnLigne(bool $estEnLigne): static
    {
        $this->estEnLigne = $estEnLigne;
        return $this;
    }

    public function getDernierePresence(): ?\DateTimeImmutable
    {
        return $this->dernierePresence;
    }

    public function setDernierePresence(?\DateTimeImmutable $dernierePresence): static
    {
        $this->dernierePresence = $dernierePresence;
        return $this;
    }

    public function getSiteWeb(): ?string { return $this->siteWeb; }
    public function setSiteWeb(?string $siteWeb): static { $this->siteWeb = $siteWeb; return $this; }
    public function getLinkedinUrl(): ?string { return $this->linkedinUrl; }
    public function setLinkedinUrl(?string $linkedinUrl): static { $this->linkedinUrl = $linkedinUrl; return $this; }
    public function getFacebookUrl(): ?string { return $this->facebookUrl; }
    public function setFacebookUrl(?string $facebookUrl): static { $this->facebookUrl = $facebookUrl; return $this; }
    public function getInstagramUrl(): ?string { return $this->instagramUrl; }
    public function setInstagramUrl(?string $instagramUrl): static { $this->instagramUrl = $instagramUrl; return $this; }
    public function getXUrl(): ?string { return $this->xUrl; }
    public function setXUrl(?string $xUrl): static { $this->xUrl = $xUrl; return $this; }
    public function getTiktokUrl(): ?string { return $this->tiktokUrl; }
    public function setTiktokUrl(?string $tiktokUrl): static { $this->tiktokUrl = $tiktokUrl; return $this; }
    public function getYoutubeUrl(): ?string { return $this->youtubeUrl; }
    public function setYoutubeUrl(?string $youtubeUrl): static { $this->youtubeUrl = $youtubeUrl; return $this; }

    /**
     * @return Collection<int, Conversation>
     */
    public function getConversations(): Collection
    {
        return $this->conversations;
    }

    public function addConversation(Conversation $conversation): static
    {
        if (!$this->conversations->contains($conversation)) {
            $this->conversations->add($conversation);
        }
        return $this;
    }

    public function removeConversation(Conversation $conversation): static
    {
        $this->conversations->removeElement($conversation);
        return $this;
    }

    public function isEmailVerified(): bool
    {
        return $this->emailVerified;
    }

    public function setEmailVerified(bool $emailVerified): static
    {
        $this->emailVerified = $emailVerified;

        return $this;
    }

    public function isSosAlertesActive(): bool
    {
        return $this->sosAlertesActive;
    }

    public function setSosAlertesActive(bool $sosAlertesActive): static
    {
        $this->sosAlertesActive = $sosAlertesActive;

        return $this;
    }

    public function isEnService(): bool
    {
        return $this->enService;
    }

    public function setEnService(bool $enService): static
    {
        $this->enService = $enService;

        return $this;
    }

    public function getEmailVerificationToken(): ?string
    {
        return $this->emailVerificationToken;
    }

    public function setEmailVerificationToken(?string $emailVerificationToken): static
    {
        $this->emailVerificationToken = $emailVerificationToken;

        return $this;
    }

    public function getEmailVerificationTokenExpiresAt(): ?\DateTimeImmutable
    {
        return $this->emailVerificationTokenExpiresAt;
    }

    public function setEmailVerificationTokenExpiresAt(?\DateTimeImmutable $expiresAt): static
    {
        $this->emailVerificationTokenExpiresAt = $expiresAt;

        return $this;
    }

    public function getPasswordResetToken(): ?string
    {
        return $this->passwordResetToken;
    }

    public function setPasswordResetToken(?string $passwordResetToken): static
    {
        $this->passwordResetToken = $passwordResetToken;

        return $this;
    }

    public function getPasswordResetTokenExpiresAt(): ?\DateTimeImmutable
    {
        return $this->passwordResetTokenExpiresAt;
    }

    public function setPasswordResetTokenExpiresAt(?\DateTimeImmutable $passwordResetTokenExpiresAt): static
    {
        $this->passwordResetTokenExpiresAt = $passwordResetTokenExpiresAt;

        return $this;
    }

    public function getFailedLoginAttempts(): int
    {
        return $this->failedLoginAttempts;
    }

    public function setFailedLoginAttempts(int $failedLoginAttempts): static
    {
        $this->failedLoginAttempts = max(0, $failedLoginAttempts);

        return $this;
    }

    public function getLockedUntil(): ?\DateTimeImmutable
    {
        return $this->lockedUntil;
    }

    public function setLockedUntil(?\DateTimeImmutable $lockedUntil): static
    {
        $this->lockedUntil = $lockedUntil;

        return $this;
    }

    public function isLocked(): bool
    {
        return $this->lockedUntil !== null && $this->lockedUntil > new \DateTimeImmutable();
    }

    /** Enregistre un échec de connexion et verrouille le compte après 5 échecs. */
    public function registerFailedLogin(int $maxAttempts = 5, int $lockMinutes = 15): void
    {
        $this->failedLoginAttempts += 1;
        if ($this->failedLoginAttempts >= $maxAttempts) {
            $this->lockedUntil = new \DateTimeImmutable(sprintf('+%d minutes', $lockMinutes));
            $this->failedLoginAttempts = 0;
        }
    }

    /** Réinitialise les compteurs après une connexion réussie. */
    public function resetFailedLogins(): void
    {
        $this->failedLoginAttempts = 0;
        $this->lockedUntil = null;
    }

    public function isActif(): bool
    {
        return $this->actif;
    }

    public function setActif(bool $actif): static
    {
        $this->actif = $actif;

        return $this;
    }

    public function isBanni(): bool
    {
        return $this->banni;
    }

    public function setBanni(bool $banni): static
    {
        $this->banni = $banni;

        return $this;
    }

    public function getBanniMotif(): ?string
    {
        return $this->banniMotif;
    }

    public function setBanniMotif(?string $banniMotif): static
    {
        $this->banniMotif = $banniMotif;

        return $this;
    }

    public function getBanniAt(): ?\DateTimeImmutable
    {
        return $this->banniAt;
    }

    public function setBanniAt(?\DateTimeImmutable $banniAt): static
    {
        $this->banniAt = $banniAt;

        return $this;
    }

    public function getCompteFermeAt(): ?\DateTimeImmutable
    {
        return $this->compteFermeAt;
    }

    public function setCompteFermeAt(?\DateTimeImmutable $compteFermeAt): static
    {
        $this->compteFermeAt = $compteFermeAt;

        return $this;
    }

    public function getSuppressionDemandeeAt(): ?\DateTimeImmutable
    {
        return $this->suppressionDemandeeAt;
    }

    public function setSuppressionDemandeeAt(?\DateTimeImmutable $suppressionDemandeeAt): static
    {
        $this->suppressionDemandeeAt = $suppressionDemandeeAt;

        return $this;
    }

    public function getNoteMoyenne(): float
    {
        return $this->noteMoyenne;
    }

    public function setNoteMoyenne(float $noteMoyenne): static
    {
        $this->noteMoyenne = $noteMoyenne;

        return $this;
    }

    public function getTotalAvis(): int
    {
        return $this->totalAvis;
    }

    public function setTotalAvis(int $totalAvis): static
    {
        $this->totalAvis = $totalAvis;

        return $this;
    }

    public function getPhotoCouverture(): ?string
    {
        return $this->photoCouverture;
    }

    public function setPhotoCouverture(?string $photoCouverture): static
    {
        $this->photoCouverture = $photoCouverture;

        return $this;
    }

    #[Groups(['user:search', 'conversation:read'])]
    public function getDiscriminatorType(): string
    {
        return (new \ReflectionClass($this))->getShortName();
    }
}
