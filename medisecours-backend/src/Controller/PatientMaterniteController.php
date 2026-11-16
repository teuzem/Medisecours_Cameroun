<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\ConsultationPrenatale;
use App\Entity\Grossesse;
use App\Entity\Patient;
use App\Entity\VaccinationEnfant;
use App\Entity\VisitePostnatale;
use App\Service\CalendrierPrenatal;
use App\Service\MaterniteAlerteService;
use App\Service\ReminderService;
use DateTimeImmutable;
use DateTimeZone;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Espace maternité côté patient : suivi de grossesse, carnet de vaccination
 * de l'enfant, rappels santé.
 *
 * Toutes les données exposées sont celles du patient connecté (ROLE_PATIENT).
 * La création et la modification des suivis restent réservées aux équipes
 * soignantes ; le patient consulte, suit son calendrier et reçoit ses
 * rappels (notification, email, push, calendrier).
 */
#[Route('/api/patient')]
#[IsGranted('ROLE_PATIENT')]
class PatientMaterniteController extends AbstractController
{
    public function __construct(
        private readonly \Doctrine\ORM\EntityManagerInterface $em,
        private readonly MaterniteAlerteService $alertes,
        private readonly ReminderService $reminders,
    ) {
    }

    /** Suivi complet de grossesse (en cours, post-accouchement, clôturées). */
    #[Route('/maternite', name: 'api_patient_maternite', methods: ['GET'])]
    public function maternite(): JsonResponse
    {
        $patient = $this->currentPatient();
        if ($patient === null) {
            return new JsonResponse(['error' => 'Compte patient requis.'], 403);
        }

        $grossesses = $this->em->getRepository(Grossesse::class)
            ->createQueryBuilder('g')
            ->andWhere('g.patient = :patient')
            ->setParameter('patient', $patient)
            ->orderBy('g.ddr', 'DESC')
            ->getQuery()
            ->getResult();

        $today = ReminderService::doualaToday();
        $out = [];
        foreach ($grossesses as $grossesse) {
            $out[] = $this->serializeGrossesse($grossesse, $today);
        }

        return new JsonResponse([
            'grossesses' => $out,
            'generatedAt' => (new DateTimeImmutable('now', new DateTimeZone('Africa/Douala')))->format('c'),
        ]);
    }

    /** Carnet de vaccination de chaque enfant né sur la plateforme. */
    #[Route('/vaccinations', name: 'api_patient_vaccinations', methods: ['GET'])]
    public function vaccinations(): JsonResponse
    {
        $patient = $this->currentPatient();
        if ($patient === null) {
            return new JsonResponse(['error' => 'Compte patient requis.'], 403);
        }

        $grossesses = $this->em->getRepository(Grossesse::class)
            ->createQueryBuilder('g')
            ->andWhere('g.patient = :patient')
            ->andWhere('g.dateAccouchement IS NOT NULL')
            ->setParameter('patient', $patient)
            ->orderBy('g.dateAccouchement', 'DESC')
            ->getQuery()
            ->getResult();

        $today = ReminderService::doualaToday();
        $enfants = [];
        foreach ($grossesses as $grossesse) {
            $enfants[] = $this->serializeEnfant($grossesse, $today);
        }

        return new JsonResponse(['enfants' => $enfants]);
    }

    /** Rappels santé à venir (ANC, DPA, CPON, vaccins) + indicateur agenda. */
    #[Route('/rappels', name: 'api_patient_rappels', methods: ['GET'])]
    public function rappels(): JsonResponse
    {
        $patient = $this->currentPatient();
        if ($patient === null) {
            return new JsonResponse(['error' => 'Compte patient requis.'], 403);
        }

        $today = ReminderService::doualaToday();
        $rappels = $this->reminders->computeForPatient($patient, $today, 400, 60);

        return new JsonResponse([
            'rappels' => array_map(static fn (array $rappel): array => [
                'type' => $rappel['type'],
                'referenceId' => $rappel['referenceId'],
                'grossesseId' => $rappel['grossesseId'],
                'code' => $rappel['code'],
                'titre' => $rappel['titre'],
                'detail' => $rappel['detail'],
                'date' => $rappel['date']->format('c'),
                'dateDay' => $rappel['dateDay'],
                'joursAvant' => $rappel['joursAvant'],
                'enRetard' => $rappel['enRetard'],
                'linkPath' => $rappel['linkPath'],
                'googleCalendarUrl' => $rappel['googleCalendarUrl'],
                'eventIcsUrl' => sprintf('/api/agenda/event.ics?type=%s&ref=%d', rawurlencode($rappel['type']), $rappel['referenceId']),
                'location' => $rappel['location'],
            ], $rappels),
        ]);
    }

    private function currentPatient(): ?Patient
    {
        $user = $this->getUser();

        return $user instanceof Patient ? $user : null;
    }

    /** @return array<string, mixed> */
    private function serializeGrossesse(Grossesse $grossesse, DateTimeImmutable $today): array
    {
        $cpns = $this->em->getRepository(ConsultationPrenatale::class)
            ->createQueryBuilder('c')
            ->andWhere('c.grossesse = :g')
            ->setParameter('g', $grossesse)
            ->orderBy('c.date', 'ASC')
            ->getQuery()
            ->getResult();
        $cpnCount = count($cpns);

        $centre = $grossesse->getCentre();
        $sa = $grossesse->saAt($today);

        // Calendrier ANC OMS 2016.
        $anc = [];
        $nextAnc = null;
        foreach (CalendrierPrenatal::contacts($grossesse->getDdr()) as $contact) {
            $done = $cpnCount >= $contact['numero'];
            $dateAttendue = $contact['dateAttendue'];
            $joursAvant = (int) $today->diff($dateAttendue)->format('%r%a');
            $statut = $done ? 'done' : ($joursAvant < 0 ? 'en_retard' : 'a_venir');
            $entry = [
                'numero' => $contact['numero'],
                'sa' => $contact['sa'],
                'dateAttendue' => $dateAttendue->format('Y-m-d'),
                'joursAvant' => $joursAvant,
                'statut' => $statut,
            ];
            $anc[] = $entry;
            if (!$done && $nextAnc === null) {
                $nextAnc = $entry;
            }
        }

        // Alertes patient (miroir des alertes sage-femme).
        $alertes = [];
        if ($grossesse->getStatut() === Grossesse::STATUT_SUIVI && $cpnCount > 0) {
            $derniere = $cpns[$cpnCount - 1];
            $alertes = $this->alertes->analyserConsultationPrenatale(
                $sa,
                $derniere->getHauteurUterineCm(),
                $derniere->getTensionSystolique(),
                $derniere->getTensionDiastolique(),
                $derniere->getBcfParMinute(),
                $derniere->getMouvementsActifs(),
                $derniere->getAlbuminurie(),
            );
            $alertes = array_merge($alertes, $this->alertes->termeDepasse($grossesse->getStatut(), $sa));
            $dernierRdv = $derniere->getProchainRdv();
            $alertes = array_merge($alertes, $this->alertes->rendezVousNonHonore($dernierRdv, $today));
        }

        // Post-natal (si accouchée) : échéances CPON et vaccination.
        $postnatales = [];
        $vaccination = null;
        if ($grossesse->getDateAccouchement() !== null) {
            $naissance = $grossesse->getDateAccouchement();
            $visitees = $this->em->getRepository(VisitePostnatale::class)->findBy(['grossesse' => $grossesse]);
            $parType = [];
            foreach ($visitees as $visite) {
                $parType[$visite->getTypeEcheance()] = $visite;
            }
            foreach ([
                ['type' => VisitePostnatale::TYPE_J2, 'jours' => 2, 'label' => '48h'],
                ['type' => VisitePostnatale::TYPE_J7, 'jours' => 7, 'label' => 'J7'],
                ['type' => VisitePostnatale::TYPE_J42, 'jours' => 42, 'label' => 'J42'],
                ['type' => VisitePostnatale::TYPE_J180, 'jours' => 180, 'label' => 'J180'],
            ] as $echeance) {
                $visite = $parType[$echeance['type']] ?? null;
                $jour = $naissance->setTime(0, 0, 0)->modify('+' . $echeance['jours'] . ' days');
                $joursAvant = (int) $today->diff($jour)->format('%r%a');
                $postnatales[] = [
                    'type' => $echeance['type'],
                    'label' => $echeance['label'],
                    'dateAttendue' => $jour->format('Y-m-d'),
                    'joursAvant' => $joursAvant,
                    'statut' => $visite !== null ? 'done' : ($joursAvant < 0 ? 'en_retard' : 'a_venir'),
                    'date' => $visite?->getDate()->format('c'),
                ];
            }

            $vaccination = $this->vaccinationSummary($grossesse, $today);
        }

        // Progression de la grossesse en pourcentage (DDR -> DPA).
        $total = 280;
        $ecoules = (int) $grossesse->getDdr()->diff($today)->days;
        $progression = $grossesse->getStatut() === Grossesse::STATUT_SUIVI
            ? max(0, min(100, (int) round($ecoules / $total * 100)))
            : 100;

        return [
            'id' => $grossesse->getId(),
            'numero' => $grossesse->getNumero(),
            'statut' => $grossesse->getStatut(),
            'ddr' => $grossesse->getDdr()->format('Y-m-d'),
            'dpa' => $grossesse->getDpa()->format('Y-m-d'),
            'sa' => $sa,
            'joursAvantDpa' => $grossesse->joursAvantDpa($today),
            'progression' => $progression,
            'parite' => $grossesse->getParite(),
            'antecedents' => $grossesse->getAntecedents(),
            'risque' => $grossesse->getRisque(),
            'notes' => $grossesse->getNotes(),
            'dateAccouchement' => $grossesse->getDateAccouchement()?->format('c'),
            'voieAccouchement' => $grossesse->getVoieAccouchement(),
            'poidsNouveauNeGrams' => $grossesse->getPoidsNouveauNeGrams(),
            'apgarCinq' => $grossesse->getApgarCinq(),
            'sexeNouveauNe' => $grossesse->getSexeNouveauNe(),
            'allaitementImmediat' => $grossesse->isAllaitementImmediat(),
            'centre' => $centre ? self::serializeCentrePublic($centre) : null,
            'cpnCount' => $cpnCount,
            'derniereCpnDate' => $cpnCount > 0 ? $cpns[$cpnCount - 1]->getDate()->format('c') : null,
            'prochainRdv' => $cpnCount > 0 ? $cpns[$cpnCount - 1]->getProchainRdv()?->format('Y-m-d') : null,
            'ancSchedule' => $anc,
            'prochainContact' => $nextAnc,
            'alertes' => $alertes,
            'postnatales' => $postnatales,
            'vaccination' => $vaccination,
        ];
    }

    /**
     * Sous-ensemble « carte de visite » de l'établissement : identité
     * publique complète (logo, adresse, contacts, identifiants
     * administratifs) pour les synthèses/carnets imprimés côté patient.
     * Jamais le cachet ni la signature du dirigeant (réservés aux documents
     * officiels émis par l'établissement).
     *
     * @return array<string, mixed>
     */
    private static function serializeCentrePublic(CentreDeSante $centre): array
    {
        return [
            'id' => $centre->getId(),
            // Doublon `centreId` : le bloc "sceau d'établissement" côté front
            // consomme directement cette forme (EstablishmentSeal).
            'centreId' => $centre->getId(),
            'nom' => $centre->getNom(),
            'type' => $centre->getType(),
            'adresse' => $centre->getAdresse(),
            'quartier' => $centre->getQuartier(),
            'ville' => $centre->getVille(),
            'region' => $centre->getRegion(),
            'telephone' => $centre->getTelephone(),
            'email' => $centre->getEmail(),
            'siteWeb' => $centre->getSiteWeb(),
            'logoUrl' => $centre->getLogoUrl(),
            'verificationStatut' => $centre->getVerificationStatut(),
            'rccm' => $centre->getRccm(),
            'niu' => $centre->getNiu(),
            'agrement' => $centre->getAgrement(),
        ];
    }

    /** @return array<string, mixed> */
    private function serializeEnfant(Grossesse $grossesse, DateTimeImmutable $today): array
    {
        $naissance = $grossesse->getDateAccouchement();
        $centre = $grossesse->getCentre();

        $doses = $this->em->getRepository(VaccinationEnfant::class)
            ->createQueryBuilder('v')
            ->andWhere('v.grossesse = :g')
            ->setParameter('g', $grossesse)
            ->orderBy('v.datePrevue', 'ASC')
            ->addOrderBy('v.id', 'ASC')
            ->getQuery()
            ->getResult();

        $dosesOut = [];
        $administrees = 0;
        $prochaine = null;
        foreach ($doses as $dose) {
            $enRetard = $dose->estEnRetard($today);
            if ($dose->isAdministree()) {
                $administrees++;
            } elseif ($prochaine === null) {
                $prochaine = [
                    'id' => $dose->getId(),
                    'code' => $dose->getVaccinCode(),
                    'label' => $dose->getVaccinLabel(),
                    'ageLabel' => $dose->getAgeLabel(),
                    'datePrevue' => $dose->getDatePrevue()->format('Y-m-d'),
                    'enRetard' => $enRetard,
                    'joursAvant' => (int) $today->diff($dose->getDatePrevue())->format('%r%a'),
                ];
            }
            $dosesOut[] = [
                'id' => $dose->getId(),
                'code' => $dose->getVaccinCode(),
                'label' => $dose->getVaccinLabel(),
                'ageLabel' => $dose->getAgeLabel(),
                'ageJours' => $dose->getAgeJours(),
                'datePrevue' => $dose->getDatePrevue()->format('Y-m-d'),
                'dateAdministration' => $dose->getDateAdministration()?->format('Y-m-d'),
                'statut' => $dose->getStatut(),
                'enRetard' => $enRetard,
                'lot' => $dose->getLot(),
                'siteAdministration' => $dose->getSiteAdministration(),
            ];
        }

        $total = count($dosesOut);

        return [
            'grossesseId' => $grossesse->getId(),
            'naissance' => $naissance?->format('Y-m-d'),
            'sexe' => $grossesse->getSexeNouveauNe(),
            'poidsNaissanceGrams' => $grossesse->getPoidsNouveauNeGrams(),
            'apgarCinq' => $grossesse->getApgarCinq(),
            'centre' => $centre ? self::serializeCentrePublic($centre) : null,
            'doses' => $dosesOut,
            'dosesTotal' => $total,
            'dosesAdministrees' => $administrees,
            'progression' => $total > 0 ? (int) round($administrees / $total * 100) : 0,
            'prochaineDose' => $prochaine,
            'complet' => $total > 0 && $administrees === $total,
        ];
    }

    /** @return array<string, mixed> */
    private function vaccinationSummary(Grossesse $grossesse, DateTimeImmutable $today): array
    {
        $doses = $this->em->getRepository(VaccinationEnfant::class)->findBy(['grossesse' => $grossesse]);
        $total = count($doses);
        $administrees = 0;
        $retards = 0;
        $prochaine = null;
        foreach ($doses as $dose) {
            if ($dose->isAdministree()) {
                $administrees++;
                continue;
            }
            if ($dose->estEnRetard($today)) {
                $retards++;
            }
            if ($prochaine === null || $dose->getDatePrevue() < $prochaine->getDatePrevue()) {
                $prochaine = $dose;
            }
        }

        return [
            'total' => $total,
            'administrees' => $administrees,
            'retards' => $retards,
            'prochaine' => $prochaine ? [
                'id' => $prochaine->getId(),
                'code' => $prochaine->getVaccinCode(),
                'label' => $prochaine->getVaccinLabel(),
                'datePrevue' => $prochaine->getDatePrevue()->format('Y-m-d'),
            ] : null,
            'complet' => $total > 0 && $administrees === $total,
        ];
    }
}
