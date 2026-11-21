<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\CentreDeSante;
use App\Entity\HospitalBed;
use App\Entity\Hospitalisation;
use App\Entity\HospitalisationConfig;
use App\Entity\HospitalisationEvent;
use App\Entity\HospitalRoom;
use App\Entity\HospitalService;
use App\Entity\User;
use App\Repository\HospitalisationRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Règles métier partagées par les circuits établissement, personnel et admin.
 */
final class HospitalisationService
{
    public const STATUTS_LABELS = [
        Hospitalisation::STATUT_EN_ATTENTE => 'En attente',
        Hospitalisation::STATUT_ADMIS => 'Admis',
        Hospitalisation::STATUT_HOSPITALISE => 'Hospitalisé',
        Hospitalisation::STATUT_TRANSFERE => 'Transféré',
        Hospitalisation::STATUT_SORTIE_PREVUE => 'Sortie prévue',
        Hospitalisation::STATUT_SORTI => 'Sorti',
        Hospitalisation::STATUT_DECES => 'Décès',
        Hospitalisation::STATUT_CONTRE_AVIS => 'Contre avis médical',
        Hospitalisation::STATUT_ANNULE => 'Annulé',
    ];

    public const MODES_LABELS = [
        Hospitalisation::MODE_PROGRAMME => 'Programmée',
        Hospitalisation::MODE_CONSULTATION => 'Consultation',
        Hospitalisation::MODE_URGENCE => 'Urgence',
        Hospitalisation::MODE_TRANSFERT => 'Transfert',
        Hospitalisation::MODE_NAISSANCE => 'Naissance',
    ];

    public const SORTIES_LABELS = [
        Hospitalisation::SORTIE_GUERISON => 'Guérison',
        Hospitalisation::SORTIE_AMELIORE => 'Amélioré',
        Hospitalisation::SORTIE_STATIONNAIRE => 'État stationnaire',
        Hospitalisation::SORTIE_TRANSFERT => 'Transfert',
        Hospitalisation::SORTIE_DECES => 'Décès',
        Hospitalisation::SORTIE_CONTRE_AVIS => 'Contre avis médical',
        Hospitalisation::SORTIE_DEPART => 'Départ à la demande',
        Hospitalisation::SORTIE_DOMICILE_ACCOMPAGNE => 'Domicile avec accompagnement',
    ];

    public const LITS_LABELS = [
        HospitalBed::STATUT_LIBRE => 'Libre',
        HospitalBed::STATUT_OCCUPE => 'Occupé',
        HospitalBed::STATUT_NETTOYAGE => 'En nettoyage',
        HospitalBed::STATUT_RESERVE => 'Réservé',
        HospitalBed::STATUT_ISOLEMENT => 'Isolement',
        HospitalBed::STATUT_HORS_SERVICE => 'Hors service',
    ];

    public const CONFORTS_LABELS = [
        HospitalRoom::CONFORT_ORDINAIRE => 'Chambre ordinaire',
        HospitalRoom::CONFORT_INDIVIDUEL => 'Chambre individuelle',
        HospitalRoom::CONFORT_VIP => 'VIP',
        HospitalRoom::CONFORT_SUITE => 'Suite',
        HospitalRoom::CONFORT_REANIMATION => 'Réanimation',
    ];

    public function __construct(
        private readonly EntityManagerInterface $em,
    ) {
    }

    /** Crée la configuration d'un établissement si elle n'existe pas encore. */
    public function ensureConfig(CentreDeSante $centre): HospitalisationConfig
    {
        $config = $this->em->getRepository(HospitalisationConfig::class)->findOneBy(['centre' => $centre]);
        if ($config instanceof HospitalisationConfig) {
            return $config;
        }

        $config = (new HospitalisationConfig())
            ->setCentre($centre)
            ->setCommodites([
                ['code' => 'CLIM', 'libelle' => 'Climatisation', 'tarif' => 0],
                ['code' => 'TV', 'libelle' => 'Télévision', 'tarif' => 0],
                ['code' => 'WIFI', 'libelle' => 'Wi-Fi', 'tarif' => 0],
                ['code' => 'REPAS', 'libelle' => 'Repas accompagnant', 'tarif' => 0],
            ]);
        $this->em->persist($config);

        foreach ([
            ['MEDECINE', 'Médecine', HospitalService::TYPE_MEDECINE],
            ['URGENCES', 'Urgences', HospitalService::TYPE_URGENCES],
            ['MATERNITE', 'Maternité', HospitalService::TYPE_MATERNITE],
        ] as $index => $definition) {
            $service = (new HospitalService())
                ->setConfig($config)
                ->setCode($definition[0])
                ->setNom($definition[1])
                ->setType($definition[2])
                ->setOrdre($index + 1);
            $this->em->persist($service);

            $room = (new HospitalRoom())
                ->setService($service)
                ->setNumero('1')
                ->setLibelle('Chambre 1')
                ->setConfort(HospitalRoom::CONFORT_ORDINAIRE)
                ->setCapacite(2);
            $this->em->persist($room);
            $this->em->flush();

            for ($i = 1; $i <= 2; $i++) {
                $bed = (new HospitalBed())
                    ->setRoom($room)
                    ->setNumero((string) $i)
                    ->setStatut(HospitalBed::STATUT_LIBRE);
                $this->em->persist($bed);
            }
        }
        $this->em->flush();

        return $config;
    }

    /** Numéro de séjour unique par établissement et par année. */
    public function nextNumber(HospitalisationConfig $config): string
    {
        $year = (string) date('Y');
        $prefix = $config->getPrefixeNumero() . '-' . $year . '-';
        $count = (int) $this->em->createQueryBuilder()
            ->select('COUNT(h.id)')
            ->from(Hospitalisation::class, 'h')
            ->where('h.centre = :centre')
            ->andWhere('h.numero LIKE :prefix')
            ->setParameter('centre', $config->getCentre())
            ->setParameter('prefix', $prefix . '%')
            ->getQuery()
            ->getSingleScalarResult();

        $last = 0;
        if ($count > 0) {
            $candidate = (string) $this->em->createQueryBuilder()
                ->select('h.numero')
                ->from(Hospitalisation::class, 'h')
                ->where('h.centre = :centre')
                ->andWhere('h.numero LIKE :prefix')
                ->setParameter('centre', $config->getCentre())
                ->setParameter('prefix', $prefix . '%')
                ->orderBy('h.numero', 'DESC')
                ->setMaxResults(1)
                ->getQuery()
                ->getSingleScalarResult();
            $last = (int) substr($candidate, -4);
        }

        return $prefix . str_pad((string) ($last + 1), 4, '0', STR_PAD_LEFT);
    }

    /** Construit la colonne normalisée utilisée par la recherche instantanée. */
    public function syncSearch(Hospitalisation $hospitalisation): void
    {
        $patient = $hospitalisation->getPatient();
        $identity = $patient !== null
            ? trim($patient->getPrenom() . ' ' . $patient->getNom())
            : '';
        $parts = [
            $hospitalisation->getNumero(),
            $identity,
            $patient?->getTelephone() ?? '',
            $patient?->getEmail() ?? '',
            $hospitalisation->getDiagnosticEntree() ?? '',
            $hospitalisation->getDiagnosticPrincipal() ?? '',
            $hospitalisation->getService()?->getNom() ?? '',
            $hospitalisation->getRoom()?->getNumero() ?? '',
            $hospitalisation->getBed()?->getNumero() ?? '',
            $hospitalisation->getGardeMaladeNom() ?? '',
        ];
        $hospitalisation->setSearchNorm(HospitalisationRepository::normalize(implode(' ', $parts)));
    }

    /** Ajoute une ligne au registre des mouvements du séjour. */
    public function logEvent(
        Hospitalisation $hospitalisation,
        string $type,
        string $description,
        ?User $auteur = null,
        array $donnees = [],
    ): HospitalisationEvent {
        $event = (new HospitalisationEvent())
            ->setHospitalisation($hospitalisation)
            ->setType($type)
            ->setDescription($description)
            ->setAuteur($auteur)
            ->setDonnees($donnees);
        $this->em->persist($event);

        return $event;
    }

    /**
     * @return array<string, mixed>
     */
    public function serialize(Hospitalisation $h): array
    {
        $patient = $h->getPatient();
        $bed = $h->getBed();

        return [
            'id' => $h->getId(),
            'numero' => $h->getNumero(),
            'centreId' => $h->getCentre()?->getId(),
            'centreNom' => $h->getCentre()?->getNom(),
            'dossierId' => $h->getDossier()?->getId(),
            'patientId' => $patient?->getId(),
            'patientNom' => $patient !== null ? trim($patient->getPrenom() . ' ' . $patient->getNom()) : '',
            'patientTelephone' => $patient?->getTelephone(),
            'serviceId' => $h->getService()?->getId(),
            'serviceNom' => $h->getService()?->getNom(),
            'serviceType' => $h->getService()?->getType(),
            'chambreId' => $h->getRoom()?->getId(),
            'chambreNumero' => $h->getRoom()?->getNumero(),
            'chambreConfort' => $h->getRoom()?->getConfort(),
            'litId' => $bed?->getId(),
            'litNumero' => $bed?->getNumero(),
            'litStatut' => $bed?->getStatut(),
            'medecinTraitant' => $h->getMedecinTraitant() !== null
                ? trim($h->getMedecinTraitant()->getPrenom() . ' ' . $h->getMedecinTraitant()->getNom())
                : null,
            'statut' => $h->getStatut(),
            'statutLabel' => self::STATUTS_LABELS[$h->getStatut()] ?? $h->getStatut(),
            'modeEntree' => $h->getModeEntree(),
            'modeEntreeLabel' => self::MODES_LABELS[$h->getModeEntree()] ?? $h->getModeEntree(),
            'provenance' => $h->getProvenance(),
            'motif' => $h->getMotif(),
            'diagnosticEntree' => $h->getDiagnosticEntree(),
            'diagnosticPrincipal' => $h->getDiagnosticPrincipal(),
            'diagnosticsSecondaires' => $h->getDiagnosticsSecondaires(),
            'antecedents' => $h->getAntecedents(),
            'dateAdmission' => $h->getDateAdmission()->format('c'),
            'dateSortiePrevue' => $h->getDateSortiePrevue()?->format('c'),
            'dateSortieReelle' => $h->getDateSortieReelle()?->format('c'),
            'journees' => $h->getJournees(),
            'gardeMaladePresent' => $h->isGardeMaladePresent(),
            'gardeMaladeNom' => $h->getGardeMaladeNom(),
            'gardeMaladeLien' => $h->getGardeMaladeLien(),
            'gardeMaladeTelephone' => $h->getGardeMaladeTelephone(),
            'gardeMaladePresence' => $h->getGardeMaladePresence(),
            'gardeMaladeBadge' => $h->getGardeMaladeBadge(),
            'avance' => $h->getAvance(),
            'montantTotal' => $h->getMontantTotal(),
            'solde' => $h->getSolde(),
            'devise' => $h->getDevise(),
            'modePaiement' => $h->getModePaiement(),
            'quittanceNumero' => $h->getQuittanceNumero(),
            'regle' => $h->isRegle(),
            'commodites' => $h->getCommodites(),
            'tarifCommodites' => $h->getTarifCommodites(),
            'typeSortie' => $h->getTypeSortie(),
            'typeSortieLabel' => $h->getTypeSortie() !== null
                ? (self::SORTIES_LABELS[$h->getTypeSortie()] ?? $h->getTypeSortie())
                : null,
            'motifSortie' => $h->getMotifSortie(),
            'destination' => $h->getDestination(),
            'transport' => $h->getTransport(),
            'compteRenduSortie' => $h->getCompteRenduSortie(),
            'ordonnanceSortie' => $h->getOrdonnanceSortie(),
            'signataireNom' => $h->getSignataireNom(),
            'signataireFonction' => $h->getSignataireFonction(),
            'dateSignature' => $h->getDateSignature()?->format('c'),
            'bulletinNumero' => $h->getBulletinNumero(),
            'mailEnvoye' => $h->isMailEnvoye(),
            'pushEnvoye' => $h->isPushEnvoye(),
            'archiveCote' => $h->getArchiveCote(),
            'archiveStatut' => $h->getArchiveStatut(),
            'archiveDate' => $h->getArchiveDate()?->format('c'),
            'conservationJusquA' => $h->getConservationJusquA()?->format('c'),
            'notes' => $h->getNotes(),
            'createdAt' => $h->getCreatedAt()->format('c'),
            'updatedAt' => $h->getUpdatedAt()->format('c'),
        ];
    }

    /** @return list<array<string, mixed>> */
    public function serializeEvents(Hospitalisation $hospitalisation): array
    {
        $events = $this->em->getRepository(HospitalisationEvent::class)->findBy(
            ['hospitalisation' => $hospitalisation],
            ['createdAt' => 'DESC'],
            100,
        );

        return array_map(static fn (HospitalisationEvent $event): array => [
            'id' => $event->getId(),
            'type' => $event->getType(),
            'description' => $event->getDescription(),
            'auteur' => $event->getAuteur() !== null
                ? trim($event->getAuteur()->getPrenom() . ' ' . $event->getAuteur()->getNom())
                : 'Système',
            'donnees' => $event->getDonnees(),
            'createdAt' => $event->getCreatedAt()->format('c'),
        ], $events);
    }
}
