<?php

namespace App\Entity;

use ApiPlatform\Doctrine\Orm\Filter\SearchFilter;
use ApiPlatform\Doctrine\Orm\Filter\OrderFilter;
use ApiPlatform\Metadata\ApiFilter;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Post;
use App\Repository\ConsultationRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Annotation\Groups;
use Symfony\Component\Validator\Constraints as Assert;

#[ORM\Entity(repositoryClass: ConsultationRepository::class)]
#[ApiFilter(SearchFilter::class, properties: ['statut' => 'exact', 'etablissement' => 'exact', 'mode' => 'exact'])]
#[ApiFilter(OrderFilter::class, properties: ['createdAt', 'id'])]
#[ApiResource(
    operations: [
        new GetCollection(),
        new Get(security: "is_granted('ROLE_ADMIN') or object.getPatient() == user or object.getMedecin() == user or (is_granted('ROLE_MEDECIN') and object.getMedecin() == null)"),
        new Post(security: "is_granted('ROLE_PATIENT')", processor: \App\State\ConsultationProcessor::class),
        new Patch(security: "is_granted('ROLE_ADMIN') or object.getPatient() == user or object.getMedecin() == user or (is_granted('ROLE_MEDECIN') and object.getMedecin() == null)", processor: \App\State\ConsultationProcessor::class),
        new Delete(security: "is_granted('ROLE_ADMIN') or object.getPatient() == user or object.getMedecin() == user")
    ],
    normalizationContext: ['groups' => ['consultation:read']],
    denormalizationContext: ['groups' => ['consultation:write']],
    order: ['createdAt' => 'DESC', 'id' => 'DESC'],
    paginationEnabled: true,
    paginationItemsPerPage: 30,
    paginationMaximumItemsPerPage: 100
)]
class Consultation
{
    public const STATUT_OUVERTE = 'OUVERTE';
    public const STATUT_EN_COURS = 'EN_COURS';
    public const STATUT_TERMINEE = 'TERMINEE';
    public const STATUT_ANNULEE = 'ANNULEE';

    public const PRIORITE_NORMALE = 'NORMALE';
    public const PRIORITE_URGENTE = 'URGENTE';
    public const PRIORITE_CRITIQUE = 'CRITIQUE';

    public const MODE_PRESENTIEL = 'PRESENTIEL';
    public const MODE_TELECONSULTATION = 'TELECONSULTATION';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['consultation:read', 'message:read', 'prescription:read'])]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Patient::class)]
    #[ORM\JoinColumn(nullable: false)]
    #[Groups(['consultation:read'])]
    private ?Patient $patient = null;

    #[ORM\ManyToOne(targetEntity: Medecin::class)]
    #[ORM\JoinColumn(nullable: true)]
    #[Groups(['consultation:read', 'consultation:write', 'message:read'])]
    private ?Medecin $medecin = null;

    #[ORM\ManyToOne(targetEntity: CentreDeSante::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['consultation:read', 'consultation:write', 'message:read'])]
    private ?CentreDeSante $etablissement = null;

    /**
     * Dossier medical rattache : c'est lui qui porte la chaine de suivi du
     * patient dans l'etablissement (accueil, consultation, soins,
     * pharmacie). Une consultation rattachee incremente le compteur de
     * visites du dossier.
     */
    #[ORM\ManyToOne(targetEntity: DossierMedical::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    #[Groups(['consultation:read', 'consultation:write'])]
    private ?DossierMedical $dossier = null;

    #[ORM\Column(length: 30)]
    #[Assert\Choice(choices: [
        self::STATUT_OUVERTE,
        self::STATUT_EN_COURS,
        self::STATUT_TERMINEE,
        self::STATUT_ANNULEE,
    ])]
    #[Groups(['consultation:read', 'consultation:write', 'prescription:read'])]
    private string $statut = self::STATUT_OUVERTE;

    #[ORM\Column(length: 255, nullable: true)]
    #[Assert\Length(max: 255)]
    #[Groups(['consultation:read', 'consultation:write'])]
    private ?string $motif = null;

    #[ORM\Column]
    #[Groups(['consultation:read', 'prescription:read'])]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    #[Groups(['consultation:read'])]
    private ?\DateTimeImmutable $closedAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['consultation:read', 'consultation:write', 'prescription:read'])]
    private ?\DateTimeImmutable $dateConsultation = null;

    #[ORM\Column(length: 20, options: ['default' => 'NORMALE'])]
    #[Assert\Choice(choices: [
        self::PRIORITE_NORMALE,
        self::PRIORITE_URGENTE,
        self::PRIORITE_CRITIQUE,
    ])]
    #[Groups(['consultation:read', 'consultation:write'])]
    private string $priorite = self::PRIORITE_NORMALE;

    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['consultation:read', 'consultation:write'])]
    private ?string $compteRendu = null;

    /**
     * Notes de travail du médecin, propres à cette consultation. Elles ne
     * sont pas le rapport final : celui-ci reste `compteRendu`.
     */
    #[ORM\Column(name: 'notes_teleconsultation', type: 'text', nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $notesTeleconsultation = null;

    /**
     * Canal de la consultation : PRESENTIEL (en établissement) ou
     * TELECONSULTATION (télémédecine à distance).
     */
    #[ORM\Column(length: 20, options: ['default' => self::MODE_PRESENTIEL])]
    #[Assert\Choice(choices: [
        self::MODE_PRESENTIEL,
        self::MODE_TELECONSULTATION,
    ])]
    #[Groups(['consultation:read', 'consultation:write', 'message:read'])]
    private string $mode = self::MODE_PRESENTIEL;

    // Circuit de réservation et de télémédecine. Ces champs restent nuls sur
    // une consultation créée à la main par un médecin.

    #[ORM\Column(nullable: true)]
    #[Groups(['consultation:read'])]
    private ?\DateTimeImmutable $dateDebut = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['consultation:read'])]
    private ?\DateTimeImmutable $dateFin = null;

    #[ORM\Column(length: 30, options: ['default' => 'LIBRE'])]
    #[Groups(['consultation:read'])]
    private string $statutRendezVous = 'LIBRE';

    #[ORM\Column(type: 'float', options: ['default' => 0])]
    #[Groups(['consultation:read'])]
    private float $montant = 0.0;

    #[ORM\Column(length: 10, options: ['default' => 'XAF'])]
    #[Groups(['consultation:read'])]
    private string $devise = 'XAF';

    /** Marge plateforme de 20% ajoutée au tarif de l'établissement. */
    #[ORM\Column(type: 'integer', options: ['default' => 0])]
    #[Groups(['consultation:read'])]
    private int $montantMarge = 0;

    /** Total payé par le patient = montant + marge. */
    #[ORM\Column(type: 'integer', options: ['default' => 0])]
    #[Groups(['consultation:read'])]
    private int $montantTotal = 0;

    /** Référence commune pour une demande multi-spécialistes. */
    #[ORM\Column(length: 80, nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $groupeRef = null;

    /** Segments de transcription (Web Speech API, gratuit). */
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $transcription = null;

    /** Notes de synthèse générées à partir de la transcription. */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $notesAuto = null;

    /** Motif d'absence / annulation, distinct du compte rendu médical. */
    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $motifAbsence = null;

    #[ORM\Column(length: 30, nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $specialite = null;

    /** Service médical d'exercice au moment de la consultation. */
    #[ORM\Column(length: 120, nullable: true)]
    #[Groups(['consultation:read', 'consultation:write'])]
    private ?string $serviceMedical = null;

    /** Origine de la demande : patient, accueil, soins, SOS, suivi. */
    #[ORM\Column(length: 30, options: ['default' => 'PATIENT'])]
    #[Groups(['consultation:read'])]
    private string $sourceOrientation = 'PATIENT';

    /** Référence d'hospitalisation si la consultation a donné lieu à une admission. */
    #[ORM\Column(length: 60, nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $hospitalisationNumero = null;

    #[ORM\Column(length: 30, nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $paymentProvider = null;

    #[ORM\Column(length: 120, nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $paymentReference = null;

    #[ORM\Column(length: 30, options: ['default' => 'NON_REQUIS'])]
    #[Groups(['consultation:read'])]
    private string $paymentStatus = 'NON_REQUIS';

    #[ORM\Column(length: 30, nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $meetingProvider = null;

    #[ORM\Column(type: 'text', nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $meetingUrl = null;

    #[ORM\Column(length: 120, nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $meetingId = null;

    #[ORM\Column(length: 160, nullable: true)]
    #[Groups(['consultation:read'])]
    private ?string $googleEventId = null;

    #[ORM\Column(type: 'json', options: ['default' => '[]'])]
    #[Groups(['consultation:read'])]
    private array $reminderOffsets = [];

    #[ORM\Column(nullable: true)]
    #[Groups(['consultation:read'])]
    private ?\DateTimeImmutable $reunionOuverteAt = null;

    #[ORM\Column(nullable: true)]
    #[Groups(['consultation:read'])]
    private ?\DateTimeImmutable $termineeAt = null;

    /**
     * Messages liés à cette consultation.
     *
     * NON inclus dans la sérialisation par défaut pour éviter le chargement eager
     * de centaines de messages. Utiliser GET /api/messages?consultation={id} à la place.
     *
     * @var Collection<int, Message>
     */
    #[ORM\OneToMany(targetEntity: Message::class, mappedBy: 'consultation', cascade: ['remove'])]
    private Collection $messages;

    /**
     * @var Collection<int, Prescription>
     */
    #[ORM\OneToMany(targetEntity: Prescription::class, mappedBy: 'consultation', cascade: ['remove'])]
    #[Groups(['consultation:read'])]
    private Collection $prescriptions;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->messages = new ArrayCollection();
        $this->prescriptions = new ArrayCollection();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPatient(): ?Patient
    {
        return $this->patient;
    }

    public function setPatient(?Patient $patient): static
    {
        $this->patient = $patient;

        return $this;
    }

    public function getMedecin(): ?Medecin
    {
        return $this->medecin;
    }

    public function setMedecin(?Medecin $medecin): static
    {
        $this->medecin = $medecin;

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

    public function getDossier(): ?DossierMedical
    {
        return $this->dossier;
    }

    public function setDossier(?DossierMedical $dossier): static
    {
        $this->dossier = $dossier;

        return $this;
    }

    public function getStatut(): string
    {
        return $this->statut;
    }

    public function setStatut(string $statut): static
    {
        $this->statut = $statut;
        $this->closedAt = $statut === self::STATUT_TERMINEE ? new \DateTimeImmutable() : null;

        return $this;
    }

    public function getMotif(): ?string
    {
        return $this->motif;
    }

    public function setMotif(?string $motif): static
    {
        $this->motif = $motif;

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

    public function getClosedAt(): ?\DateTimeImmutable
    {
        return $this->closedAt;
    }

    public function setClosedAt(?\DateTimeImmutable $closedAt): static
    {
        $this->closedAt = $closedAt;

        return $this;
    }

    public function getDateConsultation(): ?\DateTimeImmutable
    {
        return $this->dateConsultation;
    }

    public function setDateConsultation(?\DateTimeImmutable $dateConsultation): static
    {
        $this->dateConsultation = $dateConsultation;

        return $this;
    }

    public function getPriorite(): string
    {
        return $this->priorite;
    }

    public function setPriorite(string $priorite): static
    {
        $this->priorite = $priorite;

        return $this;
    }

    public function getCompteRendu(): ?string
    {
        return $this->compteRendu;
    }

    public function setCompteRendu(?string $compteRendu): static
    {
        $this->compteRendu = $compteRendu;

        return $this;
    }

    public function getNotesTeleconsultation(): ?string
    {
        return $this->notesTeleconsultation;
    }

    public function setNotesTeleconsultation(?string $notes): static
    {
        $this->notesTeleconsultation = $notes === null ? null : mb_substr($notes, 0, 20000);

        return $this;
    }

    public function getMode(): string
    {
        return $this->mode;
    }

    public function setMode(string $mode): static
    {
        $this->mode = $mode;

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
            $message->setConsultation($this);
        }

        return $this;
    }

    public function removeMessage(Message $message): static
    {
        if ($this->messages->removeElement($message) && $message->getConsultation() === $this) {
            $message->setConsultation(null);
        }

        return $this;
    }

    /**
     * @return Collection<int, Prescription>
     */
    public function getPrescriptions(): Collection
    {
        return $this->prescriptions;
    }

    public function addPrescription(Prescription $prescription): static
    {
        if (!$this->prescriptions->contains($prescription)) {
            $this->prescriptions->add($prescription);
            $prescription->setConsultation($this);
        }

        return $this;
    }

    public function removePrescription(Prescription $prescription): static
    {
        if ($this->prescriptions->removeElement($prescription) && $prescription->getConsultation() === $this) {
            $prescription->setConsultation(null);
        }

        return $this;
    }

    public function getDateDebut(): ?\DateTimeImmutable { return $this->dateDebut; }
    public function setDateDebut(?\DateTimeImmutable $value): static { $this->dateDebut = $value; return $this; }
    public function getDateFin(): ?\DateTimeImmutable { return $this->dateFin; }
    public function setDateFin(?\DateTimeImmutable $value): static { $this->dateFin = $value; return $this; }
    public function getStatutRendezVous(): string { return $this->statutRendezVous; }
    public function setStatutRendezVous(string $value): static { $this->statutRendezVous = $value; return $this; }
    public function getMontant(): float { return $this->montant; }
    public function setMontant(float $value): static { $this->montant = max(0.0, $value); return $this; }
    public function getDevise(): string { return $this->devise; }
    public function setDevise(string $value): static { $this->devise = $value; return $this; }

    public function getMontantMarge(): int { return $this->montantMarge; }
    public function setMontantMarge(int $value): static { $this->montantMarge = max(0, $value); return $this; }
    public function getMontantTotal(): int { return $this->montantTotal; }
    public function setMontantTotal(int $value): static { $this->montantTotal = max(0, $value); return $this; }
    public function getGroupeRef(): ?string { return $this->groupeRef; }
    public function setGroupeRef(?string $value): static { $this->groupeRef = $value; return $this; }
    public function getTranscription(): ?array { return $this->transcription; }
    public function setTranscription(?array $value): static { $this->transcription = $value; return $this; }
    public function getNotesAuto(): ?string { return $this->notesAuto; }
    public function setNotesAuto(?string $value): static { $this->notesAuto = $value; return $this; }
    public function getMotifAbsence(): ?string { return $this->motifAbsence; }
    public function setMotifAbsence(?string $value): static { $this->motifAbsence = $value; return $this; }

    public function getSpecialite(): ?string { return $this->specialite; }
    public function setSpecialite(?string $value): static { $this->specialite = $value; return $this; }

    public function getServiceMedical(): ?string { return $this->serviceMedical; }
    public function setServiceMedical(?string $value): static { $this->serviceMedical = $value; return $this; }

    public function getSourceOrientation(): string { return $this->sourceOrientation; }
    public function setSourceOrientation(string $value): static { $this->sourceOrientation = $value; return $this; }

    public function getHospitalisationNumero(): ?string { return $this->hospitalisationNumero; }
    public function setHospitalisationNumero(?string $value): static { $this->hospitalisationNumero = $value; return $this; }
    public function getPaymentProvider(): ?string { return $this->paymentProvider; }
    public function setPaymentProvider(?string $value): static { $this->paymentProvider = $value; return $this; }
    public function getPaymentReference(): ?string { return $this->paymentReference; }
    public function setPaymentReference(?string $value): static { $this->paymentReference = $value; return $this; }
    public function getPaymentStatus(): string { return $this->paymentStatus; }
    public function setPaymentStatus(string $value): static { $this->paymentStatus = $value; return $this; }
    public function getMeetingProvider(): ?string { return $this->meetingProvider; }
    public function setMeetingProvider(?string $value): static { $this->meetingProvider = $value; return $this; }
    public function getMeetingUrl(): ?string { return $this->meetingUrl; }
    public function setMeetingUrl(?string $value): static { $this->meetingUrl = $value; return $this; }
    public function getMeetingId(): ?string { return $this->meetingId; }
    public function setMeetingId(?string $value): static { $this->meetingId = $value; return $this; }
    public function getGoogleEventId(): ?string { return $this->googleEventId; }
    public function setGoogleEventId(?string $value): static { $this->googleEventId = $value; return $this; }
    /** @return list<int> */
    public function getReminderOffsets(): array { return $this->reminderOffsets; }
    /** @param list<int> $value */
    public function setReminderOffsets(array $value): static { $this->reminderOffsets = array_values(array_unique(array_map('intval', $value))); return $this; }
    public function getReunionOuverteAt(): ?\DateTimeImmutable { return $this->reunionOuverteAt; }
    public function setReunionOuverteAt(?\DateTimeImmutable $value): static { $this->reunionOuverteAt = $value; return $this; }
    public function getTermineeAt(): ?\DateTimeImmutable { return $this->termineeAt; }
    public function setTermineeAt(?\DateTimeImmutable $value): static { $this->termineeAt = $value; return $this; }
}
