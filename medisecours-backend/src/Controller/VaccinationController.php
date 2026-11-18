<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\DossierEvenement;
use App\Entity\Grossesse;
use App\Entity\PersonnelSante;
use App\Entity\VaccinationEnfant;
use App\Message\WebSocketNotification;
use App\Repository\EtablissementEquipeRepository;
use App\Service\ClinicalMailerService;
use App\Service\NotificationService;
use App\Service\ReminderService;
use DateTimeImmutable;
use DateTimeZone;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Service de vaccination EPI de l'établissement (sage-femme, infirmier,
 * aide-soignant).
 *
 * Les doses sont générées automatiquement à l'accouchement (calendrier EPI
 * Cameroun). Ce contrôleur expose la file de travail du service : doses du
 * jour, retards, planning à venir, enregistrement d'une dose administrée
 * (date, lot, site) et report d'échéance. Chaque administration est tracée
 * au dossier médical de l'enfant et notifiée à la mère.
 */
#[Route('/api/personnel/vaccinations')]
class VaccinationController extends AbstractController
{
    use PersonnelAccessTrait;

    private const TYPES_VACCINATION = [
        PersonnelSante::TYPE_SAGE_FEMME,
        PersonnelSante::TYPE_INFIRMIER,
        PersonnelSante::TYPE_AIDE_SOIGNANT,
    ];

    public function __construct(
        private readonly \Doctrine\ORM\EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly NotificationService $notifications,
        private readonly MessageBusInterface $messageBus,
        private readonly ClinicalMailerService $clinicalMailer,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    private function guard(): PersonnelSante
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::TYPES_VACCINATION, 'Accès réservé aux sages-femmes, infirmiers et aides-soignants de l’établissement.');

        return $personnel;
    }

    /** Indicateurs de la file de vaccination (jour, retard, semaine, mois). */
    #[Route('/tableau', name: 'api_personnel_vaccinations_tableau', methods: ['GET'])]
    public function tableau(): JsonResponse
    {
        $personnel = $this->guard();
        $centre = $personnel->getEtablissement();
        $today = ReminderService::doualaToday();
        $semaine = $today->modify('+7 days');
        $debutMois = $today->setTime(0, 0, 0)->modify('first day of this month');

        $repo = $this->em->getRepository(VaccinationEnfant::class);

        $countFor = function (callable $configure) use ($repo, $centre): int {
            $qb = $repo->createQueryBuilder('v')
                ->select('COUNT(v.id)')
                ->andWhere('v.centre = :centre')
                ->setParameter('centre', $centre);
            $configure($qb);

            return (int) $qb->getQuery()->getSingleScalarResult();
        };

        $duJour = $countFor(function ($qb) use ($today): void {
            $qb->andWhere('v.statut = :s')->andWhere('v.datePrevue = :d')
                ->setParameter('s', VaccinationEnfant::STATUT_PREVUE)->setParameter('d', $today);
        });
        $retards = $countFor(function ($qb) use ($today): void {
            $qb->andWhere('v.statut = :s')->andWhere('v.datePrevue < :d')
                ->setParameter('s', VaccinationEnfant::STATUT_PREVUE)->setParameter('d', $today);
        });
        $semaineQ = $countFor(function ($qb) use ($today, $semaine): void {
            $qb->andWhere('v.statut = :s')->andWhere('v.datePrevue > :d0')->andWhere('v.datePrevue <= :d1')
                ->setParameter('s', VaccinationEnfant::STATUT_PREVUE)->setParameter('d0', $today)->setParameter('d1', $semaine);
        });
        $administreesMois = $countFor(function ($qb) use ($debutMois): void {
            $qb->andWhere('v.statut = :s')->andWhere('v.dateAdministration >= :m')
                ->setParameter('s', VaccinationEnfant::STATUT_ADMINISTREE)->setParameter('m', $debutMois);
        });
        $enfantsSuivis = (int) $repo->createQueryBuilder('v')
            ->select('COUNT(DISTINCT v.grossesse)')
            ->andWhere('v.centre = :centre')
            ->setParameter('centre', $centre)
            ->getQuery()->getSingleScalarResult();

        return new JsonResponse([
            'duJour' => $duJour,
            'retards' => $retards,
            'cetteSemaine' => $semaineQ,
            'administreesMois' => $administreesMois,
            'enfantsSuivis' => $enfantsSuivis,
        ]);
    }

    /**
     * File de travail : doses à venir et en retard.
     * ?horizon=21 (jours futurs) &retards=90 (jours passés) &q= (mère/enfant/code)
     */
    #[Route('/planning', name: 'api_personnel_vaccinations_planning', methods: ['GET'])]
    public function planning(Request $request): JsonResponse
    {
        $personnel = $this->guard();
        $centre = $personnel->getEtablissement();
        $today = ReminderService::doualaToday();
        $horizon = max(0, min(120, (int) $request->query->get('horizon', 21)));
        $retards = max(0, min(365, (int) $request->query->get('retards', 90)));
        $q = trim((string) $request->query->get('q', ''));

        $qb = $this->em->getRepository(VaccinationEnfant::class)
            ->createQueryBuilder('v')
            ->andWhere('v.centre = :centre')
            ->andWhere('v.statut = :s')
            ->andWhere('v.datePrevue >= :from')
            ->andWhere('v.datePrevue <= :to')
            ->setParameter('centre', $centre)
            ->setParameter('s', VaccinationEnfant::STATUT_PREVUE)
            ->setParameter('from', $today->modify('-' . $retards . ' days'))
            ->setParameter('to', $today->modify('+' . $horizon . ' days'))
            ->orderBy('v.datePrevue', 'ASC')
            ->setMaxResults(300);

        /** @var VaccinationEnfant[] $doses */
        $doses = $qb->getQuery()->getResult();

        $out = [];
        foreach ($doses as $dose) {
            $grossesse = $dose->getGrossesse();
            if (!$grossesse instanceof Grossesse) {
                continue;
            }
            $nomEnfant = $this->nomEnfant($grossesse);
            $mother = $grossesse->getPatient();
            $nomMere = trim(($mother?->getPrenom() ?? '') . ' ' . ($mother?->getNom() ?? ''));
            $naissance = $grossesse->getDateAccouchement();

            if ($q !== '') {
                $haystack = mb_strtolower($nomEnfant . ' ' . $nomMere . ' ' . $dose->getVaccinCode() . ' ' . $dose->getVaccinLabel());
                if (!str_contains($haystack, mb_strtolower($q))) {
                    continue;
                }
            }

            $joursAvant = (int) $today->diff($dose->getDatePrevue())->format('%r%a');
            $out[] = [
                'id' => $dose->getId(),
                'grossesseId' => $grossesse->getId(),
                'enfant' => $nomEnfant,
                'sexe' => $grossesse->getSexeNouveauNe(),
                'naissance' => $naissance?->format('Y-m-d'),
                'ageMois' => $naissance ? (int) floor($naissance->diff($today)->days / 30.44) : null,
                'mere' => $nomMere !== '' ? $nomMere : null,
                'mereId' => $mother ? (string) $mother->getId() : null,
                'vaccinCode' => $dose->getVaccinCode(),
                'vaccinLabel' => $dose->getVaccinLabel(),
                'ageLabel' => $dose->getAgeLabel(),
                'datePrevue' => $dose->getDatePrevue()->format('Y-m-d'),
                'joursAvant' => $joursAvant,
                'enRetard' => $joursAvant < 0,
            ];
        }

        return new JsonResponse([
            'doses' => $out,
            'total' => count($out),
            'duJour' => count(array_filter($out, static fn (array $d): bool => $d['joursAvant'] === 0)),
            'retards' => count(array_filter($out, static fn (array $d): bool => $d['enRetard'])),
        ]);
    }

    /** Carnet complet d'un enfant (par identifiant de grossesse). */
    #[Route('/grossesse/{grossesseId}', name: 'api_personnel_vaccinations_grossesse', methods: ['GET'], requirements: ['grossesseId' => '\d+'])]
    public function grossesse(int $grossesseId): JsonResponse
    {
        $personnel = $this->guard();
        $centre = $personnel->getEtablissement();

        $grossesse = $this->em->getRepository(Grossesse::class)->find($grossesseId);
        if (!$grossesse instanceof Grossesse || $grossesse->getCentre()?->getId() !== $centre?->getId()) {
            return new JsonResponse(['error' => 'Enfant introuvable dans votre établissement.'], 404);
        }

        $doses = $this->em->getRepository(VaccinationEnfant::class)
            ->createQueryBuilder('v')
            ->andWhere('v.grossesse = :g')
            ->setParameter('g', $grossesse)
            ->orderBy('v.datePrevue', 'ASC')
            ->getQuery()
            ->getResult();

        $today = ReminderService::doualaToday();
        $naissance = $grossesse->getDateAccouchement();
        $mother = $grossesse->getPatient();

        $out = [];
        $administrees = 0;
        foreach ($doses as $dose) {
            if ($dose->isAdministree()) {
                $administrees++;
            }
            $out[] = $this->serializeDose($dose, $today);
        }

        return new JsonResponse([
            'grossesseId' => $grossesse->getId(),
            'enfant' => $this->nomEnfant($grossesse),
            'sexe' => $grossesse->getSexeNouveauNe(),
            'naissance' => $naissance?->format('Y-m-d'),
            'poidsNaissanceGrams' => $grossesse->getPoidsNouveauNeGrams(),
            'apgarCinq' => $grossesse->getApgarCinq(),
            'mere' => trim(($mother?->getPrenom() ?? '') . ' ' . ($mother?->getNom() ?? '')),
            'mereId' => $mother ? (string) $mother->getId() : null,
            'dossierId' => $grossesse->getDossier()?->getId(),
            'doses' => $out,
            'dosesAdministrees' => $administrees,
            'dosesTotal' => count($out),
        ]);
    }

    /** Enregistre une dose administrée et notifie la mère. */
    #[Route('/{id}/administrer', name: 'api_personnel_vaccinations_administrer', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function administrer(int $id, Request $request): JsonResponse
    {
        $personnel = $this->guard();
        $centre = $personnel->getEtablissement();

        $dose = $this->em->getRepository(VaccinationEnfant::class)->find($id);
        if (!$dose instanceof VaccinationEnfant) {
            return new JsonResponse(['error' => 'Dose introuvable.'], 404);
        }
        $grossesse = $dose->getGrossesse();
        if (!$grossesse instanceof Grossesse || $grossesse->getCentre()?->getId() !== $centre?->getId()) {
            return new JsonResponse(['error' => 'Dose hors de votre établissement.'], 403);
        }
        if ($dose->isAdministree()) {
            return new JsonResponse(['error' => 'Dose déjà enregistrée comme administrée.'], 409);
        }

        $data = json_decode($request->getContent(), true);
        $data = is_array($data) ? $data : [];

        $dateAdministration = $this->parseDate($data['dateAdministration'] ?? null) ?? ReminderService::doualaToday();
        $lot = isset($data['lot']) && is_string($data['lot']) ? trim($data['lot']) : null;
        $site = isset($data['siteAdministration']) && is_string($data['siteAdministration']) ? trim($data['siteAdministration']) : null;
        $notes = isset($data['notes']) && is_string($data['notes']) ? trim($data['notes']) : null;

        $dose
            ->setStatut(VaccinationEnfant::STATUT_ADMINISTREE)
            ->setDateAdministration($dateAdministration)
            ->setAdministrePar($personnel)
            ->setLot($lot)
            ->setSiteAdministration($site)
            ->setNotes($notes);

        $nomEnfant = $this->nomEnfant($grossesse);
        $dossier = $grossesse->getDossier();

        if ($dossier !== null) {
            $this->em->persist((new DossierEvenement())
                ->setDossier($dossier)
                ->setPatient($grossesse->getPatient())
                ->setCentre($centre)
                ->setType(DossierEvenement::TYPE_VACCINATION)
                ->setTitre(sprintf('Vaccin administré : %s', $dose->getVaccinLabel()))
                ->setDetails([
                    'grossesseId' => $grossesse->getId(),
                    'vaccin' => $dose->getVaccinCode(),
                    'lot' => $dose->getLot(),
                    'site' => $dose->getSiteAdministration(),
                    'dateAdministration' => $dateAdministration->format('Y-m-d'),
                ])
                ->setAuteur($personnel));
        }

        $mother = $grossesse->getPatient();
        if ($mother !== null) {
            $this->notifications->create(
                $mother,
                'vaccination',
                'Vaccin enregistré',
                sprintf('Le vaccin « %s » pour %s a été enregistré le %s.', $dose->getVaccinLabel(), $nomEnfant, $dateAdministration->format('d/m/Y')),
                '/patient/vaccination-enfant',
            );
            try {
                $this->clinicalMailer->sendDoseAdministeredEmail(
                    $mother,
                    $nomEnfant,
                    (string) $dose->getVaccinLabel(),
                    $dateAdministration->format('d/m/Y'),
                    $grossesse->getCentre(),
                );
            } catch (\Throwable) {
                // L'email ne bloque pas l'enregistrement.
            }
        }

        $this->em->flush();

        if ($dossier !== null) {
            $this->messageBus->dispatch(new WebSocketNotification('dossier_mis_a_jour', [
                'etablissementId' => $centre?->getId(),
                'dossierId' => $dossier->getId(),
                'numero' => $dossier->getNumero(),
                'type' => DossierEvenement::TYPE_VACCINATION,
                'grossesseId' => $grossesse->getId(),
                'phase' => 'VACCINATION',
                'auteur' => trim(($personnel->getNom() ?? '') . ' ' . ($personnel->getPrenom() ?? '')),
                'at' => (new DateTimeImmutable('now', new DateTimeZone('Africa/Douala')))->format('c'),
            ], $mother !== null ? [(string) $mother->getId()] : []));
        }

        return new JsonResponse(['dose' => $this->serializeDose($dose, ReminderService::doualaToday())]);
    }

    /** Reporte une dose non administrée à une nouvelle date. */
    #[Route('/{id}/reporter', name: 'api_personnel_vaccinations_reporter', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function reporter(int $id, Request $request): JsonResponse
    {
        $personnel = $this->guard();
        $centre = $personnel->getEtablissement();

        $dose = $this->em->getRepository(VaccinationEnfant::class)->find($id);
        if (!$dose instanceof VaccinationEnfant) {
            return new JsonResponse(['error' => 'Dose introuvable.'], 404);
        }
        $grossesse = $dose->getGrossesse();
        if (!$grossesse instanceof Grossesse || $grossesse->getCentre()?->getId() !== $centre?->getId()) {
            return new JsonResponse(['error' => 'Dose hors de votre établissement.'], 403);
        }
        if ($dose->isAdministree()) {
            return new JsonResponse(['error' => 'Dose déjà administrée : impossible de la reporter.'], 409);
        }

        $data = json_decode($request->getContent(), true);
        $date = $this->parseDate(is_array($data) ? ($data['datePrevue'] ?? null) : null);
        if ($date === null) {
            return new JsonResponse(['error' => 'Date prévue invalide (format AAAA-MM-JJ attendu).'], 422);
        }

        $dose->setDatePrevue($date);
        $this->em->flush();

        return new JsonResponse(['dose' => $this->serializeDose($dose, ReminderService::doualaToday())]);
    }

    /** @return array<string, mixed> */
    private function serializeDose(VaccinationEnfant $dose, DateTimeImmutable $today): array
    {
        return [
            'id' => $dose->getId(),
            'code' => $dose->getVaccinCode(),
            'label' => $dose->getVaccinLabel(),
            'ageLabel' => $dose->getAgeLabel(),
            'ageJours' => $dose->getAgeJours(),
            'datePrevue' => $dose->getDatePrevue()->format('Y-m-d'),
            'dateAdministration' => $dose->getDateAdministration()?->format('Y-m-d'),
            'statut' => $dose->getStatut(),
            'enRetard' => $dose->estEnRetard($today),
            'joursAvant' => (int) $today->diff($dose->getDatePrevue())->format('%r%a'),
            'lot' => $dose->getLot(),
            'siteAdministration' => $dose->getSiteAdministration(),
            'notes' => $dose->getNotes(),
        ];
    }

    private function nomEnfant(Grossesse $grossesse): string
    {
        $sexe = $grossesse->getSexeNouveauNe();
        if ($sexe === 'M') {
            return 'Garçon';
        }
        if ($sexe === 'F') {
            return 'Fille';
        }

        return 'Enfant';
    }

    private function parseDate(mixed $value): ?DateTimeImmutable
    {
        if (!is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return new DateTimeImmutable(trim($value) . ' 00:00:00', new DateTimeZone('Africa/Douala'));
        } catch (\Throwable) {
            return null;
        }
    }
}
