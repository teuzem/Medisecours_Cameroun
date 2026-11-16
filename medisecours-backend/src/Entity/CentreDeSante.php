<?php

namespace App\Entity;

use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Post;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Doctrine\Orm\Filter\SearchFilter;
use ApiPlatform\Doctrine\Orm\Filter\BooleanFilter;
use ApiPlatform\Doctrine\Orm\Filter\OrderFilter;
use ApiPlatform\Metadata\ApiFilter;
use App\Repository\CentreDeSanteRepository;
use App\State\CentreDeSanteCarteProvider;
use App\State\CentreDeSanteFicheProvider;
use App\State\CentreDeSanteProcheProvider;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Annotation\Groups;
use Symfony\Component\Validator\Constraints as Assert;

#[ApiResource(
    operations: [
        new GetCollection(),
        new GetCollection(
            uriTemplate: '/centres_de_santes/proches',
            provider: CentreDeSanteProcheProvider::class,
            normalizationContext: ['groups' => ['centre_sante:read', 'centre_sante:distance']]
        ),
        // Moteur de recherche de la carte Santé (q / type / region / ville / lat / lng)
        new GetCollection(
            uriTemplate: '/carte/etablissements',
            provider: CentreDeSanteCarteProvider::class,
            normalizationContext: ['groups' => ['centre_sante:read', 'centre_sante:distance', 'centre_sante:carte']],
            paginationEnabled: false
        ),
        new Get(),
        // Fiche détaillée (médias, note, médecins affiliés, stats)
        new Get(
            uriTemplate: '/centre_de_santes/{id}/fiche',
            provider: CentreDeSanteFicheProvider::class,
            normalizationContext: ['groups' => ['centre_sante:read', 'centre_sante:fiche']]
        ),
        new Post(security: "is_granted('ROLE_ADMIN')"),
        new Patch(security: "is_granted('ROLE_ADMIN')"),
        new Delete(security: "is_granted('ROLE_ADMIN')")
    ],
    normalizationContext: ['groups' => ['centre_sante:read']],
    denormalizationContext: ['groups' => ['centre_sante:write']],
    paginationEnabled: false
)]
#[ApiFilter(SearchFilter::class, properties: [
    'nom'    => 'partial',
    'ville'  => 'partial',
    'region' => 'exact',
    'type'   => 'exact',
])]
#[ApiFilter(BooleanFilter::class, properties: ['estActif', 'urgences24h'])]
#[ApiFilter(OrderFilter::class, properties: ['nom', 'ville'])]
#[ORM\Entity(repositoryClass: CentreDeSanteRepository::class)]
class CentreDeSante
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['centre_sante:read'])]
    private ?int $id = null;

    #[ORM\Column(length: 255)]
    #[Assert\NotBlank(message: 'Le nom est obligatoire')]
    #[Assert\Length(min: 2, max: 255)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $nom = null;

    #[ORM\Column(length: 50)]
    #[Assert\Choice(choices: [
        'hopital_general',
        'hopital_central',
        'hopital_regional',
        'hopital_de_district',
        'hopital',
        'chu',
        'cma',
        'dispensaire',
        'csi',
        'clinique_privee',
        'polyclinique',
        'cabinet_medical',
        'centre_de_sante',
        'pharmacie',
        'laboratoire',
        'centre_specialise',
    ], message: 'Type de centre invalide')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private string $type = 'hopital_general';

    #[ORM\Column(length: 255)]
    #[Assert\NotBlank(message: 'L\'adresse est obligatoire')]
    #[Assert\Length(min: 5, max: 255)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $adresse = null;

    #[ORM\Column(length: 100)]
    #[Assert\NotBlank(message: 'La ville est obligatoire')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $ville = null;

    #[ORM\Column(length: 100)]
    #[Assert\Choice(choices: [
        'Adamaoua', 'Centre', 'Est', 'Extrême-Nord', 'Littoral',
        'Nord', 'Nord-Ouest', 'Ouest', 'Sud', 'Sud-Ouest'
    ], message: 'Région invalide')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $region = null;

    #[ORM\Column(length: 20, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $regionCode = null;

    #[ORM\Column(length: 100, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $departement = null;

    #[ORM\Column(length: 20, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $departementCode = null;

    #[ORM\Column(length: 120, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $arrondissement = null;

    #[ORM\Column(length: 20, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $arrondissementCode = null;

    #[ORM\Column(nullable: true)]
    #[Assert\Range(min: -90, max: 90)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?float $latitude = null;

    #[ORM\Column(nullable: true)]
    #[Assert\Range(min: -180, max: 180)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?float $longitude = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $telephone = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $email = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $siteWeb = null;

    /** Identifiant unique au registre du commerce et du crédit mobilier. */
    #[ORM\Column(length: 64, nullable: true)]
    #[Assert\Length(max: 64)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $rccm = null;

    /** Numéro d'identifiant unique (contribuable). */
    #[ORM\Column(length: 64, nullable: true)]
    #[Assert\Length(max: 64)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $niu = null;

    /** Numéro d'agrément / autorisation d'exercice délivré par le MINSANTE. */
    #[ORM\Column(length: 190, nullable: true)]
    #[Assert\Length(max: 190)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $agrement = null;

    #[ORM\Column(length: 500, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $imageUrl = null;

    #[ORM\Column(length: 500, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $logoUrl = null;

    /**
     * Cachet officiel de l'établissement - data URI PNG détouré (fond transparent).
     * NON exposé dans centre_sante:read (payloads carte/lourds) - visible via
     * /api/carte/mon-etablissement et /api/documents/seaux.
     */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $cachetUrl = null;

    /** Nom du haut cadre dirigeant (Pr Manaouda Moussa, Sr Marielle Mve…). */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $dirigeantNom = null;

    /** Grade rattaché au nom du dirigeant (Directeur Général, Promoteur…). */
    #[ORM\Column(length: 120, nullable: true)]
    private ?string $dirigeantGrade = null;

    /** Utilisateur (manager/dirigeant) dont la signature officielle authentifie les documents. */
    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'dirigeant_id', nullable: true, onDelete: 'SET NULL')]
    private ?User $dirigeant = null;

    #[ORM\Column(length: 50, options: ['default' => 'prive'])]
    #[Assert\Choice(choices: ['public', 'prive', 'associatif'])]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private string $statut = 'prive';

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $quartier = null;

    #[ORM\Column(length: 255)]
    #[Assert\NotBlank(message: 'Les horaires sont obligatoires')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $horaires = null;

    #[ORM\Column(type: 'json', nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?array $horairesDetails = null;

    #[ORM\Column(type: 'json')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private array $specialites = [];

    #[ORM\Column(type: 'json')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private array $services = [];

    #[ORM\Column(type: 'json')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private array $accessibilite = [];

    #[ORM\Column(type: 'json')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private array $paiement = [];

    #[ORM\Column(type: 'json')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private array $assurance = [];

    #[ORM\Column(type: 'json')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private array $evacuationSanitaire = [];

    #[ORM\Column(type: 'json')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private array $accesRoute = [];

    #[ORM\Column(type: 'json')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private array $parking = [];

    #[ORM\Column(type: 'json')]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private array $langues = [];

    #[ORM\Column(options: ['default' => false])]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private bool $teleconsultation = false;

    #[ORM\Column(options: ['default' => false])]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private bool $priseRendezVous = false;

    #[ORM\Column(options: ['default' => false])]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private bool $ambulancesDisponibles = false;

    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $description = null;

    #[ORM\Column]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private bool $estActif = true;

    #[ORM\Column]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private bool $urgences24h = false;

    /**
     * Distance calculée à la volée lors d'une recherche géolocalisée.
     * NON persisté en base - injecté dynamiquement par CentreDeSanteProcheProvider.
     * Exposé uniquement dans le groupe 'centre_sante:distance'.
     */
    #[Groups(['centre_sante:distance'])]
    private ?float $distance = null;

    /**
     * Note moyenne recalculée à chaque avis publié (AvisEtablissementProcessor).
     */
    #[ORM\Column(type: 'float', options: ['default' => 0])]
    #[Groups(['centre_sante:read', 'centre_sante:fiche'])]
    private float $noteMoyenne = 0;

    /**
     * Nombre total d'avis publiés.
     */
    #[ORM\Column(type: 'integer', options: ['default' => 0])]
    #[Groups(['centre_sante:read', 'centre_sante:fiche'])]
    private int $totalAvis = 0;

    /**
     * Identifiant Google Place (interopérabilité / alignement avec un portail externe).
     */
    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private ?string $googlePlaceId = null;

    /**
     * Statut de vérification des informations : NON_VERIFIE, EN_COURS, VERIFIE.
     */
    #[ORM\Column(length: 30, options: ['default' => 'NON_VERIFIE'])]
    #[Groups(['centre_sante:read', 'centre_sante:write'])]
    private string $verificationStatut = 'NON_VERIFIE';

    /**
     * Origine des données : manuel (saisie/seed), csv (import), google_places (sync temps réel).
     */
    #[ORM\Column(length: 20, options: ['default' => 'manuel'])]
    private string $source = 'manuel';

    /**
     * Dernière mise à jour par la synchronisation temps réel des structures.
     */
    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $lastSyncedAt = null;

    /**
     * Médecins affiliés (vus à travers la fiche) - injecté par CentreDeSanteFicheProvider.
     * NON persisté. Tableau : [{"id":..., "fonction":..., "specialite":..., "nom":..., "prenom":..., "planning":..., "teleconsultation":...}]
     */
    #[Groups(['centre_sante:fiche'])]
    private ?array $medecins = [];

    /** @var Collection<int, MediaObject> */
    #[ORM\OneToMany(targetEntity: MediaObject::class, mappedBy: 'centre', cascade: ['persist', 'remove'])]
    #[Groups(['centre_sante:read'])]
    private Collection $images;

    /** @var Collection<int, AffiliationMedecin> */
    #[ORM\OneToMany(targetEntity: AffiliationMedecin::class, mappedBy: 'etablissement', cascade: ['persist', 'remove'])]
    private Collection $affiliations;

    /** @var Collection<int, EtablissementEquipe> */
    #[ORM\OneToMany(targetEntity: EtablissementEquipe::class, mappedBy: 'etablissement', cascade: ['persist', 'remove'])]
    private Collection $equipes;

    public function __construct()
    {
        $this->images = new ArrayCollection();
        $this->affiliations = new ArrayCollection();
        $this->equipes = new ArrayCollection();
    }

    // Getters et setters
    public function getId(): ?int { return $this->id; }

    public function getNom(): ?string { return $this->nom; }
    public function setNom(string $nom): static { $this->nom = $nom; return $this; }

    public function getType(): string { return $this->type; }
    public function setType(string $type): static { $this->type = $type; return $this; }

    public function getAdresse(): ?string { return $this->adresse; }
    public function setAdresse(string $adresse): static { $this->adresse = $adresse; return $this; }

    public function getVille(): ?string { return $this->ville; }
    public function setVille(string $ville): static { $this->ville = $ville; return $this; }

    public function getRegion(): ?string { return $this->region; }
    public function setRegion(string $region): static { $this->region = $region; return $this; }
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

    public function getTelephone(): ?string { return $this->telephone; }
    public function setTelephone(?string $telephone): static { $this->telephone = $telephone; return $this; }

    public function getHoraires(): ?string { return $this->horaires; }
    public function setHoraires(string $horaires): static { $this->horaires = $horaires; return $this; }

    public function getHorairesDetails(): ?array { return $this->horairesDetails; }
    public function setHorairesDetails(?array $horairesDetails): static { $this->horairesDetails = $horairesDetails; return $this; }

    public function getSpecialites(): array { return $this->specialites; }
    public function setSpecialites(array $specialites): static { $this->specialites = $specialites; return $this; }

    public function getServices(): array { return $this->services; }
    public function setServices(array $services): static { $this->services = $services; return $this; }

    public function getAccessibilite(): array { return $this->accessibilite; }
    public function setAccessibilite(array $accessibilite): static { $this->accessibilite = $accessibilite; return $this; }

    public function getPaiement(): array { return $this->paiement; }
    public function setPaiement(array $paiement): static { $this->paiement = $paiement; return $this; }

    public function getAssurance(): array { return $this->assurance; }
    public function setAssurance(array $assurance): static { $this->assurance = $assurance; return $this; }

    public function getEvacuationSanitaire(): array { return $this->evacuationSanitaire; }
    public function setEvacuationSanitaire(array $evacuationSanitaire): static { $this->evacuationSanitaire = $evacuationSanitaire; return $this; }

    public function getAccesRoute(): array { return $this->accesRoute; }
    public function setAccesRoute(array $accesRoute): static { $this->accesRoute = $accesRoute; return $this; }

    public function getParking(): array { return $this->parking; }
    public function setParking(array $parking): static { $this->parking = $parking; return $this; }

    public function getLangues(): array { return $this->langues; }
    public function setLangues(array $langues): static { $this->langues = $langues; return $this; }

    public function hasTeleconsultation(): bool { return $this->teleconsultation; }
    public function setTeleconsultation(bool $teleconsultation): static { $this->teleconsultation = $teleconsultation; return $this; }

    public function hasPriseRendezVous(): bool { return $this->priseRendezVous; }
    public function setPriseRendezVous(bool $priseRendezVous): static { $this->priseRendezVous = $priseRendezVous; return $this; }

    public function hasAmbulancesDisponibles(): bool { return $this->ambulancesDisponibles; }
    public function setAmbulancesDisponibles(bool $ambulancesDisponibles): static { $this->ambulancesDisponibles = $ambulancesDisponibles; return $this; }

    public function getDescription(): ?string { return $this->description; }
    public function setDescription(?string $description): static { $this->description = $description; return $this; }

    public function isEstActif(): bool { return $this->estActif; }
    public function setEstActif(bool $estActif): static { $this->estActif = $estActif; return $this; }

    public function isUrgences24h(): bool { return $this->urgences24h; }
    public function setUrgences24h(bool $urgences24h): static { $this->urgences24h = $urgences24h; return $this; }

    public function getDistance(): ?float { return $this->distance; }
    public function setDistance(?float $distance): static { $this->distance = $distance; return $this; }

    public function getEmail(): ?string { return $this->email; }
    public function setEmail(?string $email): static { $this->email = $email; return $this; }

    public function getSiteWeb(): ?string { return $this->siteWeb; }
    public function setSiteWeb(?string $siteWeb): static { $this->siteWeb = $siteWeb; return $this; }

    public function getRccm(): ?string { return $this->rccm; }
    public function setRccm(?string $rccm): static { $this->rccm = $rccm; return $this; }

    public function getNiu(): ?string { return $this->niu; }
    public function setNiu(?string $niu): static { $this->niu = $niu; return $this; }

    public function getAgrement(): ?string { return $this->agrement; }
    public function setAgrement(?string $agrement): static { $this->agrement = $agrement; return $this; }

    public function getImageUrl(): ?string { return $this->imageUrl; }
    public function setImageUrl(?string $imageUrl): static { $this->imageUrl = $imageUrl; return $this; }

    public function getLogoUrl(): ?string { return $this->logoUrl; }
    public function setLogoUrl(?string $logoUrl): static { $this->logoUrl = $logoUrl; return $this; }

    public function getCachetUrl(): ?string { return $this->cachetUrl; }
    public function setCachetUrl(?string $cachetUrl): static { $this->cachetUrl = $cachetUrl; return $this; }

    public function getDirigeantNom(): ?string { return $this->dirigeantNom; }
    public function setDirigeantNom(?string $dirigeantNom): static { $this->dirigeantNom = $dirigeantNom; return $this; }

    public function getDirigeantGrade(): ?string { return $this->dirigeantGrade; }
    public function setDirigeantGrade(?string $dirigeantGrade): static { $this->dirigeantGrade = $dirigeantGrade; return $this; }

    public function getDirigeant(): ?User { return $this->dirigeant; }
    public function setDirigeant(?User $dirigeant): static { $this->dirigeant = $dirigeant; return $this; }

    public function getStatut(): string { return $this->statut; }
    public function setStatut(string $statut): static { $this->statut = $statut; return $this; }

    public function getQuartier(): ?string { return $this->quartier; }
    public function setQuartier(?string $quartier): static { $this->quartier = $quartier; return $this; }

    /** @return Collection<int, MediaObject> */
    public function getImages(): Collection
    {
        return $this->images;
    }

    public function addImage(MediaObject $image): static
    {
        if (!$this->images->contains($image)) {
            $this->images->add($image);
            $image->setCentre($this);
        }
        return $this;
    }

    public function removeImage(MediaObject $image): static
    {
        if ($this->images->removeElement($image)) {
            $image->setCentre(null);
        }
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

    public function getGooglePlaceId(): ?string
    {
        return $this->googlePlaceId;
    }

    public function setGooglePlaceId(?string $googlePlaceId): static
    {
        $this->googlePlaceId = $googlePlaceId;
        return $this;
    }

    public function getVerificationStatut(): string
    {
        return $this->verificationStatut;
    }

    public function setVerificationStatut(string $verificationStatut): static
    {
        $this->verificationStatut = $verificationStatut;
        return $this;
    }

    public function getSource(): string
    {
        return $this->source;
    }

    public function setSource(string $source): static
    {
        $this->source = $source;
        return $this;
    }

    public function getLastSyncedAt(): ?\DateTimeImmutable
    {
        return $this->lastSyncedAt;
    }

    public function setLastSyncedAt(?\DateTimeImmutable $lastSyncedAt): static
    {
        $this->lastSyncedAt = $lastSyncedAt;
        return $this;
    }

    /**
     * @return array<int, array<string, mixed>>|null
     */
    public function getMedecins(): ?array
    {
        return $this->medecins;
    }

    /**
     * @param array<int, array<string, mixed>>|null $medecins
     */
    public function setMedecins(?array $medecins): static
    {
        $this->medecins = $medecins;
        return $this;
    }

    /** @return Collection<int, AffiliationMedecin> */
    public function getAffiliations(): Collection
    {
        return $this->affiliations;
    }

    public function addAffiliation(AffiliationMedecin $affiliation): static
    {
        if (!$this->affiliations->contains($affiliation)) {
            $this->affiliations->add($affiliation);
            $affiliation->setEtablissement($this);
        }
        return $this;
    }

    public function removeAffiliation(AffiliationMedecin $affiliation): static
    {
        if ($this->affiliations->removeElement($affiliation)) {
            $affiliation->setEtablissement(null);
        }
        return $this;
    }

    /** @return Collection<int, EtablissementEquipe> */
    public function getEquipes(): Collection
    {
        return $this->equipes;
    }

    public function addEquipe(EtablissementEquipe $equipe): static
    {
        if (!$this->equipes->contains($equipe)) {
            $this->equipes->add($equipe);
            $equipe->setEtablissement($this);
        }
        return $this;
    }

    public function removeEquipe(EtablissementEquipe $equipe): static
    {
        if ($this->equipes->removeElement($equipe)) {
            $equipe->setEtablissement(null);
        }
        return $this;
    }
}
