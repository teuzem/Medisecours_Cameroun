<?php

declare(strict_types=1);

namespace App\Entity;

use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Post;
use App\Repository\DemandeSosRepository;
use App\State\DemandeSosProcessor;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Annotation\Groups;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * Demande SOS émise depuis la carte Santé.
 *
 * - Accessible sans authentification : n'importe qui peut demander de l'aide.
 * - Le processor calcule automatiquement les établissements les plus proches
 *   (rayon 50 km, limit 8) et les enregistre dans `proches` pour restitution immédiate.
 * - Cycle de vie complet (workflow SOS) :
 *     EN_COURS → VERIFIEE → EN_PRISE_EN_CHARGE → TRAITEE
 *              ↘ FRAUDULEUSE / CLOTUREE
 * - Vérification par la caméra : la preuve photo (`preuvePhoto`) est capturée
 *   côté client et l'équipe de l'établissement confirme la réalité (sirène)
 *   ou la fausseté (clôture frauduleuse, tracée).
 * - Prise en charge : validée en temps réel (affiliation ACCEPTEE) via
 *   /api/sos/{id}/prise-en-charge ; chaque transition est journalisée
 *   dans `sos_trace` (traçabilité complète).
 * - Flux temps réel : événements WebSocket ciblés à chaque transition.
 */
#[ORM\Entity(repositoryClass: DemandeSosRepository::class)]
#[ApiResource(
    operations: [
        // Fil d'actualité SOS : admin uniquement (monitoring central)
        new GetCollection(security: "is_granted('ROLE_ADMIN')", paginationEnabled: false, order: ['createdAt' => 'DESC']),
        new Get(security: "is_granted('ROLE_ADMIN') or (object.getUser() != null and object.getUser() == user)"),
        // Envoi d'une alerte : public (authentifié ou non)
        new Post(
            processor: DemandeSosProcessor::class,
            write: true,
            normalizationContext: ['groups' => ['demande_sos:read']]
        ),
        new Delete(security: "is_granted('ROLE_ADMIN')")
    ],
    normalizationContext: ['groups' => ['demande_sos:read']],
    denormalizationContext: ['groups' => ['demande_sos:write']]
)]
class DemandeSos
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['demande_sos:read'])]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['demande_sos:read'])]
    private ?User $user = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['demande_sos:read', 'demande_sos:write'])]
    private ?string $nom = null;

    #[ORM\Column(length: 255, nullable: true)]
    #[Groups(['demande_sos:read', 'demande_sos:write'])]
    private ?string $telephone = null;

    #[ORM\Column]
    #[Assert\NotBlank(message: 'La latitude est obligatoire')]
    #[Assert\Range(min: -90, max: 90)]
    #[Groups(['demande_sos:read', 'demande_sos:write'])]
    private ?float $latitude = null;

    #[ORM\Column]
    #[Assert\NotBlank(message: 'La longitude est obligatoire')]
    #[Assert\Range(min: -180, max: 180)]
    #[Groups(['demande_sos:read', 'demande_sos:write'])]
    private ?float $longitude = null;

    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['demande_sos:read', 'demande_sos:write'])]
    private ?string $description = null;

    #[ORM\Column(length: 20, options: ['default' => 'EN_COURS'])]
    #[Groups(['demande_sos:read'])]
    private string $statut = 'EN_COURS';

    /**
     * Gravité issue du triage : LEGERE (défaut, transport sans risque →
     * ambulanciers), URGENTE (médecins disponibles), CRITIQUE (confirmée par
     * le manager uniquement). Calculée à la création (âge, grossesse) puis
     * confirmée/forcée par le manager à la vérification.
     */
    public const GRAVITE_LEGERE = 'LEGERE';
    public const GRAVITE_URGENTE = 'URGENTE';
    public const GRAVITE_CRITIQUE = 'CRITIQUE';
    public const GRAVITES = [self::GRAVITE_LEGERE, self::GRAVITE_URGENTE, self::GRAVITE_CRITIQUE];

    /** Niveaux de triage clinique : ROUGE = prise en charge immédiate sur place. */
    public const TRIAGE_ROUGE = 'ROUGE';
    public const TRIAGE_ORANGE = 'ORANGE';
    public const TRIAGE_JAUNE = 'JAUNE';
    public const TRIAGE_VERT = 'VERT';
    public const TRIAGES = [self::TRIAGE_ROUGE, self::TRIAGE_ORANGE, self::TRIAGE_JAUNE, self::TRIAGE_VERT];

    public const SPECIALITE_REANIMATION = 'REANIMATION';
    public const SPECIALITE_CHIRURGIE = 'CHIRURGIE';
    public const SPECIALITE_OBSTETRIQUE = 'OBSTETRIQUE';
    public const SPECIALITE_CARDIOLOGIE = 'CARDIOLOGIE';
    public const SPECIALITE_NEONATOLOGIE = 'NEONATOLOGIE';
    public const SPECIALITE_NEUROLOGIE = 'NEUROLOGIE';
    public const SPECIALITES = [
        self::SPECIALITE_REANIMATION, self::SPECIALITE_CHIRURGIE, self::SPECIALITE_OBSTETRIQUE,
        self::SPECIALITE_CARDIOLOGIE, self::SPECIALITE_NEONATOLOGIE, self::SPECIALITE_NEUROLOGIE,
    ];

    public const PREUVE_SUFFISANTE = 'SUFFISANTE';
    public const PREUVE_FAIBLE = 'FAIBLE';
    public const PREUVE_INDISPONIBLE = 'INDISPONIBLE';

    #[ORM\Column(length: 20, options: ['default' => 'LEGERE'])]
    #[Groups(['demande_sos:read'])]
    private string $gravite = self::GRAVITE_LEGERE;

    /**
     * Âge du patient déclaré dans le modal SOS (triage : <6 ou ≥65 ans).
     */
    #[ORM\Column(nullable: true)]
    #[Groups(['demande_sos:read', 'demande_sos:write'])]
    private ?int $agePatient = null;

    /**
     * Grossesse déclarée dans le modal SOS (triage prioritaire).
     */
    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    #[Groups(['demande_sos:read', 'demande_sos:write'])]
    private bool $enceinte = false;

    /**
     * Urgence vitale déclarée par le demandeur (« C'est une urgence
     * vitale ») : bascule le triage automatique en URGENTE, même sans
     * facteur d'âge ou grossesse. Le manager peut toujours requalifier.
     */
    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    #[Groups(['demande_sos:read', 'demande_sos:write'])]
    private bool $urgenceVitale = false;

    /**
     * Établissements les plus proches calculés au moment de l'alerte.
     * Format : [{"id": 12, "nom": "...", "distance": 1.2, "telephone": "...", "type": "...", "ville": "...", "adresse": "...", "urgences24h": true}]
     */
    #[ORM\Column(type: 'json', nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?array $proches = null;

    /**
     * Établissement ciblé par l'alerte (choisi sur la fiche ou le plus proche).
     * L'équipe de cet établissement reçoit les événements temps réel et
     * peut vérifier la réalité de l'urgence (sirène) et la prendre en charge.
     */
    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['demande_sos:read'])]
    private ?CentreDeSante $etablissement = null;

    /**
     * Propriété transitoire de confort pour la création :
     * `{"etablissementId": 12}` - convertie en relation par le processor.
     */
    #[Groups(['demande_sos:write'])]
    private ?int $etablissementId = null;

    /**
     * Preuve capturée par le demandeur : photo (JPEG base64) ou vidéo
     * (MP4/WebM base64). Permet à l'équipe de vérifier la réalité de
     * l'urgence avant de lancer la sirène.
     */
    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['demande_sos:write'])]
    private ?string $preuvePhoto = null;

    public const PREUVE_PHOTO = 'PHOTO';
    public const PREUVE_VIDEO = 'VIDEO';

    /**
     * Nature de la preuve jointe. Calculée par le processor à partir de la
     * data-URL : sans elle, l'interface devait deviner le type en reniflant
     * la chaîne base64, et une vidéo se faisait afficher comme une image
     * (icône cassée, relecture impossible côté équipe de secours).
     */
    #[ORM\Column(length: 10, nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?string $preuveType = null;

    /**
     * Propriété transitoire : le client déclare l'absence de caméra
     * (aucun appareil / permission refusée) - tracé dans sos_trace.
     */
    #[Groups(['demande_sos:write'])]
    private bool $preuveIndisponible = false;

    #[ORM\Column(length: 10, options: ['default' => 'A_EVALUER'])]
    #[Groups(['demande_sos:read'])]
    private string $triageNiveau = 'A_EVALUER';

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $triagePar = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $triageAt = null;

    #[ORM\Column(type: Types::JSON, nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?array $signesVitaux = null;

    #[ORM\Column(type: Types::JSON, nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?array $recommandations = null;

    #[ORM\Column(options: ['default' => false])]
    #[Groups(['demande_sos:read'])]
    private bool $besoinEquipeSpecialisee = false;

    #[ORM\Column(length: 80, nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?string $specialiteRequise = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $motifSpecialisation = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $equipeSpecialiseeDemandeeAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $equipeSpecialiseeSurPlaceAt = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $remiseAmbulanceAt = null;

    #[ORM\Column(type: Types::JSON, nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?array $deterioration = null;

    #[ORM\Column(length: 20, nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?string $preuveQualite = null;

    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    #[Groups(['demande_sos:read', 'demande_sos:write'])]
    private ?int $preuveDureeSec = null;

    #[ORM\Column(length: 20, options: ['default' => 'AUTOMATIQUE'])]
    #[Groups(['demande_sos:read'])]
    private string $triageSource = 'AUTOMATIQUE';

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['demande_sos:read'])]
    private ?User $verifiePar = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?\DateTimeImmutable $verifieAt = null;

    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?string $verificationComment = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['demande_sos:read'])]
    private ?User $prisEnChargePar = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?\DateTimeImmutable $prisEnChargeAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?\DateTimeImmutable $resoluAt = null;

    /**
     * Suivi opérationnel de l'intervention
     *
     * La prise en charge ouvre la fenêtre d'intervention ; ces horodatages en
     * mesurent le délai de départ et le délai d'arrivée sur les lieux, qui
     * sont les deux indicateurs que les équipes suivent en continu. Ils sont
     * posés par le répondant lui-même (médecin ou ambulancier) au fil de
     * l'intervention, jamais par le demandeur.
     */

    /**
     * Type d'intervenant : MEDECIN ou AMBULANCIER. Figé à la prise en charge
     * pour que le tableau de bord puisse séparer les deux Flux.
     */
    #[ORM\Column(length: 20, nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?string $priseEnChargeType = null;

    /** Départ effectif de l'équipage ou du médecin. */
    #[ORM\Column(nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?\DateTimeImmutable $departAt = null;

    /** Arrivée physique sur les lieux de l'incident. */
    #[ORM\Column(nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?\DateTimeImmutable $arriveeAt = null;

    /** Patient pris en charge par l'équipage et transporté. */
    #[ORM\Column(nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?\DateTimeImmutable $patientEmbarqueAt = null;

    /** Note libre de l'intervenant (état du patient, moyen utilisé…). */
    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?string $noteIntervention = null;

    /**
     * Sirène active sur les postes de l'établissement (après confirmation).
     */
    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    #[Groups(['demande_sos:read'])]
    private bool $sireneActive = false;

    /**
     * Jeton de suivi anonyme (SOS sans compte) - renvoyé à la création,
     * permet de suivre l'alerte via /api/sos/{id}/suivi?token=… sans auth.
     */
    #[ORM\Column(length: 64, nullable: true)]
    #[Groups(['demande_sos:read'])]
    private ?string $suiviToken = null;

    #[ORM\Column]
    #[Groups(['demande_sos:read'])]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getUser(): ?User
    {
        return $this->user;
    }

    public function setUser(?User $user): static
    {
        $this->user = $user;

        return $this;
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

    public function getTelephone(): ?string
    {
        return $this->telephone;
    }

    public function setTelephone(?string $telephone): static
    {
        $this->telephone = $telephone;

        return $this;
    }

    public function getLatitude(): ?float
    {
        return $this->latitude;
    }

    public function setLatitude(?float $latitude): static
    {
        $this->latitude = $latitude;

        return $this;
    }

    public function getLongitude(): ?float
    {
        return $this->longitude;
    }

    public function setLongitude(?float $longitude): static
    {
        $this->longitude = $longitude;

        return $this;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function setDescription(?string $description): static
    {
        $this->description = $description;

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

    public function getGravite(): string
    {
        return $this->gravite;
    }

    public function setGravite(string $gravite): static
    {
        $this->gravite = $gravite;

        return $this;
    }

    public function getAgePatient(): ?int
    {
        return $this->agePatient;
    }

    public function setAgePatient(?int $agePatient): static
    {
        $this->agePatient = $agePatient;

        return $this;
    }

    public function isEnceinte(): bool
    {
        return $this->enceinte;
    }

    public function setEnceinte(bool $enceinte): static
    {
        $this->enceinte = $enceinte;

        return $this;
    }

    public function isUrgenceVitale(): bool
    {
        return $this->urgenceVitale;
    }

    public function setUrgenceVitale(bool $urgenceVitale): static
    {
        $this->urgenceVitale = $urgenceVitale;

        return $this;
    }

    public function getProches(): ?array
    {
        return $this->proches;
    }

    public function setProches(?array $proches): static
    {
        $this->proches = $proches;

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function setCreatedAt(\DateTimeImmutable $createdAt): static
    {
        $this->createdAt = $createdAt;

        return $this;
    }

    public function getEtablissement(): ?CentreDeSante
    {
        return $this->etablissement;
    }

    public function setEtablissement(?CentreDeSante $etablissement): static
    {
        $this->etablissement = $etablissement;

        return $this;
    }

    public function getEtablissementId(): ?int
    {
        return $this->etablissementId;
    }

    public function setEtablissementId(?int $etablissementId): static
    {
        $this->etablissementId = $etablissementId;

        return $this;
    }

    public function getPreuvePhoto(): ?string
    {
        return $this->preuvePhoto;
    }

    public function setPreuvePhoto(?string $preuvePhoto): static
    {
        $this->preuvePhoto = $preuvePhoto;

        return $this;
    }

    public function getPreuveType(): ?string
    {
        return $this->preuveType;
    }

    public function setPreuveType(?string $preuveType): static
    {
        $this->preuveType = $preuveType;

        return $this;
    }

    public function isPreuveIndisponible(): bool
    {
        return $this->preuveIndisponible;
    }

    public function setPreuveIndisponible(bool $preuveIndisponible): static
    {
        $this->preuveIndisponible = $preuveIndisponible;

        return $this;
    }

    public function getVerifiePar(): ?User
    {
        return $this->verifiePar;
    }

    public function setVerifiePar(?User $verifiePar): static
    {
        $this->verifiePar = $verifiePar;

        return $this;
    }

    public function getVerifieAt(): ?\DateTimeImmutable
    {
        return $this->verifieAt;
    }

    public function setVerifieAt(?\DateTimeImmutable $verifieAt): static
    {
        $this->verifieAt = $verifieAt;

        return $this;
    }

    public function getVerificationComment(): ?string
    {
        return $this->verificationComment;
    }

    public function setVerificationComment(?string $verificationComment): static
    {
        $this->verificationComment = $verificationComment;

        return $this;
    }

    public function getPrisEnChargePar(): ?User
    {
        return $this->prisEnChargePar;
    }

    public function setPrisEnChargePar(?User $prisEnChargePar): static
    {
        $this->prisEnChargePar = $prisEnChargePar;

        return $this;
    }

    public function getPrisEnChargeAt(): ?\DateTimeImmutable
    {
        return $this->prisEnChargeAt;
    }

    public function setPrisEnChargeAt(?\DateTimeImmutable $prisEnChargeAt): static
    {
        $this->prisEnChargeAt = $prisEnChargeAt;

        return $this;
    }

    public function getResoluAt(): ?\DateTimeImmutable
    {
        return $this->resoluAt;
    }

    public function setResoluAt(?\DateTimeImmutable $resoluAt): static
    {
        $this->resoluAt = $resoluAt;

        return $this;
    }

    public function isSireneActive(): bool
    {
        return $this->sireneActive;
    }

    public function setSireneActive(bool $sireneActive): static
    {
        $this->sireneActive = $sireneActive;

        return $this;
    }

    public function getPriseEnChargeType(): ?string
    {
        return $this->priseEnChargeType;
    }

    public function setPriseEnChargeType(?string $priseEnChargeType): static
    {
        $this->priseEnChargeType = $priseEnChargeType;

        return $this;
    }

    public function getDepartAt(): ?\DateTimeImmutable
    {
        return $this->departAt;
    }

    public function setDepartAt(?\DateTimeImmutable $departAt): static
    {
        $this->departAt = $departAt;

        return $this;
    }

    public function getArriveeAt(): ?\DateTimeImmutable
    {
        return $this->arriveeAt;
    }

    public function setArriveeAt(?\DateTimeImmutable $arriveeAt): static
    {
        $this->arriveeAt = $arriveeAt;

        return $this;
    }

    public function getPatientEmbarqueAt(): ?\DateTimeImmutable
    {
        return $this->patientEmbarqueAt;
    }

    public function setPatientEmbarqueAt(?\DateTimeImmutable $patientEmbarqueAt): static
    {
        $this->patientEmbarqueAt = $patientEmbarqueAt;

        return $this;
    }

    public function getNoteIntervention(): ?string
    {
        return $this->noteIntervention;
    }

    public function setNoteIntervention(?string $noteIntervention): static
    {
        $this->noteIntervention = $noteIntervention;

        return $this;
    }

    public function getSuiviToken(): ?string
    {
        return $this->suiviToken;
    }

    public function setSuiviToken(?string $suiviToken): static
    {
        $this->suiviToken = $suiviToken;

        return $this;
    }

    public function getTriageNiveau(): string { return $this->triageNiveau; }
    public function setTriageNiveau(string $niveau): static { $this->triageNiveau = in_array($niveau, self::TRIAGES, true) ? $niveau : 'A_EVALUER'; return $this; }

    public function getTriagePar(): ?User { return $this->triagePar; }
    public function setTriagePar(?User $user): static { $this->triagePar = $user; return $this; }

    public function getTriageAt(): ?\DateTimeImmutable { return $this->triageAt; }
    public function setTriageAt(?\DateTimeImmutable $date): static { $this->triageAt = $date; return $this; }

    public function getSignesVitaux(): ?array { return $this->signesVitaux; }
    public function setSignesVitaux(?array $signes): static { $this->signesVitaux = $signes; return $this; }

    public function getRecommandations(): ?array { return $this->recommandations; }
    public function setRecommandations(?array $recommandations): static { $this->recommandations = $recommandations; return $this; }

    public function isBesoinEquipeSpecialisee(): bool { return $this->besoinEquipeSpecialisee; }
    public function setBesoinEquipeSpecialisee(bool $besoin): static { $this->besoinEquipeSpecialisee = $besoin; return $this; }

    public function getSpecialiteRequise(): ?string { return $this->specialiteRequise; }
    public function setSpecialiteRequise(?string $specialite): static { $this->specialiteRequise = $specialite; return $this; }

    public function getMotifSpecialisation(): ?string { return $this->motifSpecialisation; }
    public function setMotifSpecialisation(?string $motif): static { $this->motifSpecialisation = $motif; return $this; }

    public function getEquipeSpecialiseeDemandeeAt(): ?\DateTimeImmutable { return $this->equipeSpecialiseeDemandeeAt; }
    public function setEquipeSpecialiseeDemandeeAt(?\DateTimeImmutable $date): static { $this->equipeSpecialiseeDemandeeAt = $date; return $this; }

    public function getEquipeSpecialiseeSurPlaceAt(): ?\DateTimeImmutable { return $this->equipeSpecialiseeSurPlaceAt; }
    public function setEquipeSpecialiseeSurPlaceAt(?\DateTimeImmutable $date): static { $this->equipeSpecialiseeSurPlaceAt = $date; return $this; }

    public function getRemiseAmbulanceAt(): ?\DateTimeImmutable { return $this->remiseAmbulanceAt; }
    public function setRemiseAmbulanceAt(?\DateTimeImmutable $date): static { $this->remiseAmbulanceAt = $date; return $this; }

    public function getDeterioration(): ?array { return $this->deterioration; }
    public function setDeterioration(?array $deterioration): static { $this->deterioration = $deterioration; return $this; }

    public function getPreuveQualite(): ?string { return $this->preuveQualite; }
    public function setPreuveQualite(?string $qualite): static { $this->preuveQualite = $qualite; return $this; }

    public function getPreuveDureeSec(): ?int { return $this->preuveDureeSec; }
    public function setPreuveDureeSec(?int $duree): static { $this->preuveDureeSec = $duree; return $this; }

    public function getTriageSource(): string { return $this->triageSource; }
    public function setTriageSource(string $source): static { $this->triageSource = $source; return $this; }
}