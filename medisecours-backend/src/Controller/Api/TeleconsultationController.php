<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Admin;
use App\Entity\CentreDeSante;
use App\Entity\Consultation;
use App\Entity\ConsultationReminder;
use App\Entity\ConsultationTarif;
use App\Entity\EtablissementManager;
use App\Entity\Medecin;
use App\Entity\MedecinDisponibilite;
use App\Entity\MedecinIndisponibilite;
use App\Entity\MeetingConnection;
use App\Entity\Patient;
use App\Entity\PaymentTransaction;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Repository\EtablissementEquipeRepository;
use App\Service\ConsultationClosureService;
use App\Service\MeetingService;
use App\Service\TeleconsultationAvailabilityService;
use App\Service\TeleconsultationAnalyticsService;
use App\Service\TeleconsultationRevenueService;
use App\Service\TeleconsultationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

class TeleconsultationController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly TeleconsultationAvailabilityService $availability,
        private readonly TeleconsultationService $service,
        private readonly TeleconsultationAnalyticsService $analytics,
        private readonly MeetingService $meetings,
        private readonly ConsultationClosureService $closure,
        private readonly string $appUrl = '',
    ) {
    }

    private function user(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        return $user;
    }

    private function patient(): Patient
    {
        $user = $this->user();
        if (!$user instanceof Patient) {
            throw new AccessDeniedHttpException('Espace réservé aux patients.');
        }

        return $user;
    }

    private function medecin(): Medecin
    {
        $user = $this->user();
        if (!$user instanceof Medecin) {
            throw new AccessDeniedHttpException('Espace réservé aux médecins.');
        }

        return $user;
    }

    private function manager(Request $request): CentreDeSante
    {
        $user = $this->user();
        if ($user instanceof Admin) {
            $id = (int) $request->query->get('centre', $request->request->get('centre', 0));
            $centre = $id > 0 ? $this->em->getRepository(CentreDeSante::class)->find($id) : null;
        } elseif ($user instanceof EtablissementManager) {
            $centre = $this->equipe->findManagedCentre($user);
        } else {
            throw new AccessDeniedHttpException('Espace réservé aux responsables d\'établissement.');
        }
        if (!$centre instanceof CentreDeSante) {
            throw new BadRequestHttpException('Établissement introuvable.');
        }

        return $centre;
    }

    // -----------------------------------------------------------------
    // Disponibilités et créneaux
    // -----------------------------------------------------------------

    /**
     * Recherche de médecins pour la réservation. Contrairement à l'annuaire
     * public, ne dépend pas du statut « disponible maintenant » et remonte
     * les tarifs réels du établissement.
     */
    #[Route('/api/teleconsultation/medecins', name: 'api_teleconsultation_doctors', methods: ['GET'])]
    public function doctors(Request $request): JsonResponse
    {
        $this->user();
        $q = trim(mb_strtolower((string) $request->query->get('q', '')));
        $specialite = trim((string) $request->query->get('specialite', ''));
        $centreId = (int) $request->query->get('centre', 0);
        $service = trim((string) $request->query->get('service', ''));
        $dateFilter = trim((string) $request->query->get('date', ''));
        $hourFilter = trim((string) $request->query->get('heure', ''));
        $meetingFilter = trim((string) $request->query->get('meeting', ''));
        $limit = min(100, max(1, (int) $request->query->get('limit', 50)));

        try {
            $filterDate = $dateFilter !== '' ? new \DateTimeImmutable($dateFilter) : new \DateTimeImmutable();
        } catch (\Throwable) {
            $filterDate = new \DateTimeImmutable();
        }

        $qb = $this->em->createQueryBuilder()
            ->select('m')
            ->from(Medecin::class, 'm')
            ->where('m.estValide = true')
            ->andWhere('m.actif = true')
            ->orderBy('m.nom', 'ASC')
            ->setMaxResults($limit);

        if ($q !== '') {
            $qb->andWhere('(LOWER(m.nom) LIKE :q OR LOWER(m.prenom) LIKE :q OR LOWER(m.specialite) LIKE :q OR LOWER(m.email) LIKE :q)')
                ->setParameter('q', '%' . mb_substr($q, 0, 80) . '%');
        }
        if ($specialite !== '') {
            $qb->andWhere('LOWER(m.specialite) LIKE :specialite')
                ->setParameter('specialite', '%' . mb_strtolower($specialite) . '%');
        }

        $items = [];
        foreach ($qb->getQuery()->getResult() as $medecin) {
            if (!$medecin instanceof Medecin) {
                continue;
            }
            $centres = [];
            foreach ($this->em->getRepository(\App\Entity\AffiliationMedecin::class)->findBy([
                'medecin' => $medecin,
                'statut' => 'ACCEPTEE',
            ]) as $affiliation) {
                if (!$affiliation instanceof \App\Entity\AffiliationMedecin) {
                    continue;
                }
                $centre = $affiliation->getEtablissement();
                if ($centre instanceof CentreDeSante && ($centreId === 0 || $centre->getId() === $centreId)) {
                    $centres[] = [
                        'id' => $centre->getId(),
                        'nom' => $centre->getNom(),
                        'ville' => $centre->getVille(),
                        'teleconsultation' => $affiliation->isTeleconsultation(),
                        'planning' => $affiliation->getPlanning(),
                    ];
                }
            }
            if ($centreId > 0 && $centres === []) {
                continue;
            }
            $tariffs = [];
            foreach ($this->em->getRepository(ConsultationTarif::class)->findBy(['actif' => true]) as $tarif) {
                if (!$tarif instanceof ConsultationTarif) {
                    continue;
                }
                $tarifCentre = $tarif->getCentre();
                if ($centreId > 0 && $tarifCentre?->getId() !== $centreId) {
                    continue;
                }
                if ($service !== '' && $tarif->getSpecialite() !== $service) {
                    continue;
                }
                $tariffs[] = [
                    'id' => $tarif->getId(),
                    'centreId' => $tarifCentre?->getId(),
                    'centreNom' => $tarifCentre?->getNom(),
                    'specialite' => $tarif->getSpecialite(),
                    'montant' => $tarif->getMontant(),
                    'montantTotal' => (int) $tarif->getMontant() + TeleconsultationRevenueService::margeFrom((int) $tarif->getMontant()),
                    'dureeMinutes' => $tarif->getDureeMinutes(),
                ];
            }
            if ($service !== '' && $tariffs === []) {
                continue;
            }
            // Jitsi est toujours disponible : gratuit, open-source, sans OAuth.
            $meeting = [MeetingConnection::PROVIDER_JITSI];
            foreach ($this->em->getRepository(MeetingConnection::class)->findBy(['user' => $medecin, 'actif' => true]) as $connection) {
                if ($connection instanceof MeetingConnection) {
                    $meeting[] = $connection->getProvider();
                }
            }
            $meeting = array_values(array_unique($meeting));
            if ($meetingFilter !== '' && !in_array($meetingFilter, $meeting, true)) {
                continue;
            }

            $tarifCentre = $tariffs[0]['centreId'] ?? ($centres[0]['id'] ?? null);
            $centreObj = $tarifCentre !== null ? $this->em->getRepository(CentreDeSante::class)->find($tarifCentre) : null;
            $slotList = $this->availability->slots(
                $medecin,
                $filterDate,
                $tariffs[0]['dureeMinutes'] ?? 30,
                $centreObj instanceof CentreDeSante ? $centreObj : null,
            );
            $available = array_values(array_filter($slotList, static fn (array $slot): bool => $slot['disponible']));
            if ($hourFilter !== '') {
                $available = array_values(array_filter($available, static fn (array $slot): bool => substr($slot['start'], 11, 5) >= $hourFilter));
            }
            if (($dateFilter !== '' || $hourFilter !== '') && $available === []) {
                continue;
            }
            $items[] = [
                'id' => (string) $medecin->getId(),
                'nom' => $medecin->getNom(),
                'prenom' => $medecin->getPrenom(),
                'specialite' => $medecin->getSpecialite(),
                'specialites' => $medecin->getSpecialites(),
                'photoProfil' => $medecin->getPhotoProfil(),
                'noteMoyenne' => $medecin->getNoteMoyenne(),
                'totalAvis' => $medecin->getTotalAvis(),
                'centres' => $centres,
                'tarifs' => $tariffs,
                'meetingProviders' => $meeting,
                'disponibilitesLabel' => $medecin->getDisponibilitesLabel(),
                'verified' => $medecin->isEstValide(),
                'numeroOrdre' => $medecin->getNumeroOrdre(),
                'prochainCreneau' => $available[0]['start'] ?? null,
                'creneauxDisponibles' => count($available),
            ];
        }

        return new JsonResponse(['items' => $items, 'total' => count($items)]);
    }

    #[Route('/api/teleconsultation/medecins/{id}/slots', name: 'api_teleconsultation_slots', methods: ['GET'])]
    public function slots(string $id, Request $request): JsonResponse
    {
        $medecin = $this->em->getRepository(Medecin::class)->find($id);
        if (!$medecin instanceof Medecin || !$medecin->isEstValide()) {
            throw new NotFoundHttpException('Médecin introuvable.');
        }
        $date = $this->date((string) $request->query->get('date', (new \DateTimeImmutable())->format('Y-m-d')));
        $minutes = min(240, max(1, (int) $request->query->get('duree', 30)));
        $centreId = (int) $request->query->get('centre', 0);
        $centre = $centreId > 0 ? $this->em->getRepository(CentreDeSante::class)->find($centreId) : null;
        $slots = $this->availability->slots($medecin, $date, $minutes, $centre instanceof CentreDeSante ? $centre : null);
        if ($centre instanceof CentreDeSante) {
            $opening = $this->openingFor($centre, $date, (string) $request->query->get('service', ''));
            $slots = array_values(array_filter($slots, static function (array $slot) use ($opening): bool {
                if ($opening === null) {
                    return false;
                }
                $start = substr($slot['start'], 11, 5);
                $end = substr($slot['end'], 11, 5);

                return $start >= $opening[0] && $end <= $opening[1];
            }));
        }

        return new JsonResponse([
            'date' => $date->format('Y-m-d'),
            'duree' => $minutes,
            'creneaux' => $slots,
        ]);
    }

    #[Route('/api/teleconsultation/medecins/{id}/disponibilites', name: 'api_teleconsultation_disponibilites', methods: ['GET'])]
    public function disponibilites(string $id): JsonResponse
    {
        $medecin = $this->findMedecin($id);
        $rows = $this->em->getRepository(MedecinDisponibilite::class)->findBy(['medecin' => $medecin]);

        return new JsonResponse(['items' => array_map(static fn (MedecinDisponibilite $d): array => [
            'id' => $d->getId(),
            'jourSemaine' => $d->getJourSemaine(),
            'dateExacte' => $d->getDateExacte()?->format('Y-m-d'),
            'heureDebut' => $d->getHeureDebut(),
            'heureFin' => $d->getHeureFin(),
            'centreId' => $d->getCentre()?->getId(),
            'actif' => $d->isActif(),
        ], $rows)]);
    }

    #[Route('/api/teleconsultation/medecins/{id}/disponibilites', name: 'api_teleconsultation_disponibilites_save', methods: ['PUT'])]
    public function saveDisponibilites(string $id, Request $request): JsonResponse
    {
        $user = $this->user();
        $medecin = $this->findMedecin($id);
        if ($user->getId() !== $medecin->getId() && !$user instanceof Admin) {
            throw new AccessDeniedHttpException('Vous ne pouvez modifier que vos propres disponibilités.');
        }
        $blocks = $request->toArray()['items'] ?? null;
        if (!is_array($blocks)) {
            throw new BadRequestHttpException('Liste de créneaux attendue.');
        }

        $existing = $this->em->getRepository(MedecinDisponibilite::class)->findBy(['medecin' => $medecin]);
        foreach ($existing as $row) {
            if ($row instanceof MedecinDisponibilite) {
                $this->em->remove($row);
            }
        }
        $this->em->flush();

        $affiliation = $this->em->getRepository(\App\Entity\AffiliationMedecin::class)->findOneBy([
            'medecin' => $medecin,
            'statut' => 'ACCEPTEE',
        ]);
        $centre = $affiliation instanceof \App\Entity\AffiliationMedecin ? $affiliation->getEtablissement() : null;
        foreach ($blocks as $block) {
            if (!is_array($block)) {
                continue;
            }
            $entity = (new MedecinDisponibilite())
                ->setMedecin($medecin)
                ->setCentre($centre)
                ->setJourSemaine(isset($block['jourSemaine']) && $block['jourSemaine'] !== '' ? (int) $block['jourSemaine'] : null)
                ->setHeureDebut((string) ($block['heureDebut'] ?? '08:00'))
                ->setHeureFin((string) ($block['heureFin'] ?? '17:00'))
                ->setActif((bool) ($block['actif'] ?? true));
            if (!empty($block['dateExacte'])) {
                $entity->setDateExacte(new \DateTimeImmutable((string) $block['dateExacte']));
            }
            $this->em->persist($entity);
        }
        $this->em->flush();

        return new JsonResponse(['ok' => true, 'total' => count($blocks)]);
    }

    #[Route('/api/teleconsultation/medecins/{id}/indisponibilites', name: 'api_teleconsultation_indisponibilites', methods: ['GET'])]
    public function indisponibilites(string $id): JsonResponse
    {
        $medecin = $this->findMedecin($id);
        $rows = $this->em->getRepository(MedecinIndisponibilite::class)->findBy(['medecin' => $medecin], ['dateDebut' => 'DESC']);

        return new JsonResponse(['items' => array_map(static fn (MedecinIndisponibilite $d): array => [
            'id' => $d->getId(),
            'dateDebut' => $d->getDateDebut()->format('Y-m-d'),
            'dateFin' => $d->getDateFin()->format('Y-m-d'),
            'type' => $d->getType(),
            'motif' => $d->getMotif(),
        ], $rows)]);
    }

    #[Route('/api/teleconsultation/medecins/{id}/indisponibilites', name: 'api_teleconsultation_indisponibilites_create', methods: ['POST'])]
    public function createIndisponibilite(string $id, Request $request): JsonResponse
    {
        $user = $this->user();
        $medecin = $this->findMedecin($id);
        if ($user->getId() !== $medecin->getId() && !$user instanceof Admin) {
            throw new AccessDeniedHttpException('Vous ne pouvez modifier que vos propres absences.');
        }
        $data = $request->toArray();
        $debut = $this->date((string) ($data['dateDebut'] ?? ''));
        $fin = $this->date((string) ($data['dateFin'] ?? $debut->format('Y-m-d')));
        if ($fin < $debut) {
            throw new BadRequestHttpException('La date de fin doit suivre la date de début.');
        }
        $entity = (new MedecinIndisponibilite())
            ->setMedecin($medecin)
            ->setDateDebut($debut)
            ->setDateFin($fin)
            ->setType((string) ($data['type'] ?? MedecinIndisponibilite::TYPE_CONGE))
            ->setMotif($data['motif'] ?? null);
        $this->em->persist($entity);
        $this->em->flush();

        return new JsonResponse(['ok' => true], Response::HTTP_CREATED);
    }

    #[Route('/api/teleconsultation/indisponibilites/{id}', name: 'api_teleconsultation_indisponibilites_delete', methods: ['DELETE'])]
    public function deleteIndisponibilite(int $id): JsonResponse
    {
        $row = $this->em->getRepository(MedecinIndisponibilite::class)->find($id);
        if (!$row instanceof MedecinIndisponibilite) {
            throw new NotFoundHttpException('Absence introuvable.');
        }
        $user = $this->user();
        if ($user->getId() !== $row->getMedecin()?->getId() && !$user instanceof Admin) {
            throw new AccessDeniedHttpException('Suppression non autorisée.');
        }
        $this->em->remove($row);
        $this->em->flush();

        return new JsonResponse(['ok' => true]);
    }

    // -----------------------------------------------------------------
    // Tarifs
    // -----------------------------------------------------------------

    /**
     * Catalogue des services : ceux déclarés par l'établissement, ceux qui
     * ont des horaires propres, ceux déjà tarifés, et un référentiel large.
     * La recherche est faite côté serveur pour rester rapide sur de longues
     * listes.
     *
     * @return list<array<string, mixed>>
     */
    private function serviceCatalog(CentreDeSante $centre): array
    {
        $reference = [
            'Médecine générale', 'Consultation médicale', 'Urgences', 'Soins intensifs', 'Réanimation',
            'Chirurgie générale', 'Chirurgie orthopédique', 'Chirurgie pédiatrique', 'Neurochirurgie',
            'Cardiologie', 'Pneumologie', 'Gastro-entérologie', 'Endocrinologie', 'Neurologie',
            'Dermatologie', 'Ophtalmologie', 'ORL', 'Stomatologie', 'Rhumatologie', 'Néphrologie',
            'Hématologie', 'Oncologie', 'Radiothérapie', 'Psychiatrie', 'Psychologie clinique',
            'Pédiatrie', 'Néonatologie', 'Maternité', 'Obstétrique', 'Gynécologie', 'Planning familial',
            'Sage-femme', 'Nutrition', 'Diabétologie', 'Allergologie', 'Infectiologie', 'Tropicale', 'Médecine du travail',
            'Laboratoire', 'Imagerie médicale', 'Échographie', 'Radiologie', 'Scanner', 'IRM',
            'Pharmacie', 'Kinésithérapie', 'Rééducation', 'Orthophonie', 'Soins infirmiers',
            'Pansements', 'Vaccination', 'Nursing', 'Consultation prénatale', 'Suivi postnatal',
            'Dépistage cancer', 'Dépistage VIH', 'Paludisme', 'Tuberculose', 'Médecine du travail',
            'Téléconsultation', 'Télémédecine', 'Consultation à domicile', 'Ambulance', 'Transport médical',
        ];
        $declared = array_map('strval', $centre->getServices() ?? []);
        $hours = $centre->getHorairesDetails();
        $hourServices = [];
        if (is_array($hours) && isset($hours['services']) && is_array($hours['services'])) {
            foreach ($hours['services'] as $entry) {
                if (is_array($entry) && isset($entry['nom'])) {
                    $hourServices[(string) $entry['nom']] = $entry;
                }
            }
        }
        $tariffs = $this->em->getRepository(ConsultationTarif::class)->findBy(['centre' => $centre]);
        $tarifByService = [];
        foreach ($tariffs as $tarif) {
            $tarifByService[$tarif->getSpecialite()] = $tarif;
        }
        $names = array_unique(array_merge($declared, array_keys($hourServices), array_keys($tarifByService), $reference));
        sort($names, SORT_NATURAL | SORT_FLAG_CASE);

        $items = [];
        foreach ($names as $name) {
            $name = trim($name);
            if ($name === '') {
                continue;
            }
            $tarif = $tarifByService[$name] ?? null;
            $items[] = [
                'nom' => $name,
                'declare' => in_array($name, $declared, true),
                'horaires' => $hourServices[$name]['weekly'] ?? null,
                'note' => $hourServices[$name]['note'] ?? null,
                'tarif' => $tarif instanceof ConsultationTarif ? [
                    'id' => $tarif->getId(),
                    'montant' => $tarif->getMontant(),
                    'dureeMinutes' => $tarif->getDureeMinutes(),
                    'actif' => $tarif->isActif(),
                ] : null,
            ];
        }

        return $items;
    }

    #[Route('/api/teleconsultation/services', name: 'api_teleconsultation_services', methods: ['GET'])]
    public function services(Request $request): JsonResponse
    {
        $centreId = (int) $request->query->get('centre', 0);
        if ($centreId <= 0 && $this->user() instanceof EtablissementManager) {
            $centreId = (int) ($this->equipe->findManagedCentre($this->user())?->getId() ?? 0);
        }
        $centre = $this->em->getRepository(CentreDeSante::class)->find($centreId);
        if (!$centre instanceof CentreDeSante) {
            throw new BadRequestHttpException('Établissement introuvable.');
        }
        $items = $this->serviceCatalog($centre);
        $query = trim(mb_strtolower((string) $request->query->get('q', '')));
        if ($query !== '') {
            $query = str_replace(['à', 'â', 'é', 'è', 'ê', 'î', 'ô', 'ù', 'û', 'ç'], ['a', 'a', 'e', 'e', 'e', 'i', 'o', 'u', 'u', 'c'], $query);
            $items = array_values(array_filter($items, static function (array $item) use ($query): bool {
                $name = mb_strtolower(str_replace(['à', 'â', 'é', 'è', 'ê', 'î', 'ô', 'ù', 'û', 'ç'], ['a', 'a', 'e', 'e', 'e', 'i', 'o', 'u', 'u', 'c'], (string) $item['nom']));

                return str_contains($name, $query);
            }));
        }

        return new JsonResponse(['items' => $items, 'total' => count($items)]);
    }

    #[Route('/api/teleconsultation/services', name: 'api_teleconsultation_services_save', methods: ['POST'])]
    public function saveService(Request $request): JsonResponse
    {
        $centre = $this->manager($request);
        $data = $request->toArray();
        $nom = trim((string) ($data['nom'] ?? ''));
        if ($nom === '') {
            throw new BadRequestHttpException('Le nom du service est obligatoire.');
        }
        $services = $centre->getServices() ?? [];
        if (!in_array($nom, $services, true)) {
            $services[] = $nom;
            $centre->setServices($services);
        }
        if (isset($data['horaires']) && is_array($data['horaires'])) {
            $details = $centre->getHorairesDetails() ?? [];
            if (!isset($details['services']) || !is_array($details['services'])) {
                $details['services'] = [];
            }
            $updated = false;
            foreach ($details['services'] as $index => $entry) {
                if (is_array($entry) && ($entry['nom'] ?? '') === $nom) {
                    $details['services'][$index]['weekly'] = $data['horaires'];
                    $updated = true;
                    break;
                }
            }
            if (!$updated) {
                $details['services'][] = ['nom' => $nom, 'weekly' => $data['horaires']];
            }
            $centre->setHorairesDetails($details);
        }
        $this->em->flush();

        return new JsonResponse(['ok' => true, 'nom' => $nom], Response::HTTP_CREATED);
    }

    /**
     * Horaires d'ouverture d'un établissement, utilisés par le planning
     * partagé du manager et de l'archiviste.
     */
    #[Route('/api/teleconsultation/etablissements/{id}/horaires', name: 'api_teleconsultation_facility_hours', methods: ['GET'])]
    public function facilityHours(int $id): JsonResponse
    {
        $centre = $this->facilityAccess($id);
        $details = $centre->getHorairesDetails();

        return new JsonResponse([
            'centre' => ['id' => $centre->getId(), 'nom' => $centre->getNom()],
            'horaires' => $centre->getHoraires(),
            'weekly' => is_array($details) && is_array($details['weekly'] ?? null) ? $details['weekly'] : [],
            'holidays' => is_array($details) ? ($details['holidays'] ?? []) : [],
            'exceptions' => is_array($details) ? ($details['exceptions'] ?? []) : [],
        ]);
    }

    #[Route('/api/teleconsultation/etablissements/{id}/horaires', name: 'api_teleconsultation_facility_hours_save', methods: ['PUT'])]
    public function saveFacilityHours(int $id, Request $request): JsonResponse
    {
        $centre = $this->facilityAccess($id, true);
        $data = $request->toArray();
        $weekly = $data['weekly'] ?? null;
        if (!is_array($weekly)) {
            throw new BadRequestHttpException('Les horaires hebdomadaires sont attendus.');
        }
        $clean = [];
        foreach (['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'] as $day) {
            $row = is_array($weekly[$day] ?? null) ? $weekly[$day] : [];
            $clean[$day] = [
                'open' => (string) ($row['open'] ?? ''),
                'close' => (string) ($row['close'] ?? ''),
                'closed' => (bool) ($row['closed'] ?? false),
            ];
        }
        $details = $centre->getHorairesDetails() ?? [];
        if (!is_array($details)) {
            $details = [];
        }
        $details['weekly'] = $clean;
        if (isset($data['holidays']) && is_array($data['holidays'])) {
            $details['holidays'] = array_values(array_filter(array_map('strval', $data['holidays'])));
        }
        if (isset($data['exceptions']) && is_array($data['exceptions'])) {
            $details['exceptions'] = array_values(array_filter(array_map('strval', $data['exceptions'])));
        }
        $centre->setHorairesDetails($details);
        if (isset($data['horaires'])) {
            $centre->setHoraires((string) $data['horaires']);
        }
        $this->em->flush();

        return new JsonResponse(['ok' => true, 'weekly' => $clean]);
    }

    #[Route('/api/teleconsultation/tarifs', name: 'api_teleconsultation_tarifs', methods: ['GET'])]
    public function tarifs(Request $request): JsonResponse
    {
        $centreId = (int) $request->query->get('centre', 0);
        if ($centreId <= 0 && $this->user() instanceof EtablissementManager) {
            $centreId = (int) ($this->equipe->findManagedCentre($this->user())?->getId() ?? 0);
        }
        $criteria = $centreId > 0 ? ['centre' => $centreId] : [];
        $rows = $this->em->getRepository(ConsultationTarif::class)->findBy($criteria, ['specialite' => 'ASC']);

        return new JsonResponse(['items' => array_map(static fn (ConsultationTarif $t): array => [
            'id' => $t->getId(),
            'centreId' => $t->getCentre()?->getId(),
            'centreNom' => $t->getCentre()?->getNom(),
            'specialite' => $t->getSpecialite(),
            'montant' => $t->getMontant(),
            'devise' => 'XAF',
            'dureeMinutes' => $t->getDureeMinutes(),
            'teleconsultation' => $t->isTeleconsultation(),
            'actif' => $t->isActif(),
        ], $rows)]);
    }

    #[Route('/api/teleconsultation/tarifs', name: 'api_teleconsultation_tarifs_save', methods: ['POST'])]
    public function saveTarif(Request $request): JsonResponse
    {
        $centre = $this->manager($request);
        $data = $request->toArray();
        $specialite = trim((string) ($data['specialite'] ?? ''));
        if ($specialite === '') {
            throw new BadRequestHttpException('La spécialité est obligatoire.');
        }
        $tarif = $this->em->getRepository(ConsultationTarif::class)->findOneBy(['centre' => $centre, 'specialite' => $specialite]);
        if (!$tarif instanceof ConsultationTarif) {
            $tarif = (new ConsultationTarif())->setCentre($centre)->setSpecialite($specialite);
            $this->em->persist($tarif);
        }
        $tarif->setMontant((float) ($data['montant'] ?? 0))
            ->setDureeMinutes((int) ($data['dureeMinutes'] ?? 30))
            ->setTeleconsultation((bool) ($data['teleconsultation'] ?? true))
            ->setActif((bool) ($data['actif'] ?? true))
            ->setUpdatedBy($this->user())
            ->touch();
        if ($tarif->getMontant() <= 0) {
            throw new BadRequestHttpException('Le montant doit être supérieur à zéro.');
        }
        $this->em->flush();

        return new JsonResponse(['ok' => true, 'specialite' => $specialite, 'montant' => $tarif->getMontant()], Response::HTTP_CREATED);
    }

    // -----------------------------------------------------------------
    // Réservations
    // -----------------------------------------------------------------

    #[Route('/api/teleconsultation/reservations', name: 'api_teleconsultation_book', methods: ['POST'])]
    public function book(Request $request): JsonResponse
    {
        $consultation = $this->service->book($this->patient(), $request->toArray());

        return new JsonResponse(['consultation' => $this->serialize($consultation)], Response::HTTP_CREATED);
    }

    #[Route('/api/teleconsultation/reservations', name: 'api_teleconsultation_list', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $user = $this->user();
        $criteria = [];
        if ($user instanceof Patient) {
            $criteria['patient'] = $user;
        } elseif ($user instanceof Medecin) {
            $criteria['medecin'] = $user;
        } elseif ($user instanceof EtablissementManager) {
            $centre = $this->equipe->findManagedCentre($user);
            if ($centre !== null) {
                $criteria['etablissement'] = $centre;
            }
        } elseif (!$user instanceof Admin) {
            throw new AccessDeniedHttpException('Accès non autorisé.');
        }
        $rows = $this->em->getRepository(Consultation::class)->findBy($criteria, ['dateDebut' => 'DESC'], 100);

        return new JsonResponse(['items' => array_map(fn (Consultation $c) => $this->serialize($c), $rows)]);
    }

    #[Route('/api/teleconsultation/reservations/{id}', name: 'api_teleconsultation_show', methods: ['GET'])]
    public function show(int $id): JsonResponse
    {
        return new JsonResponse(['consultation' => $this->serialize($this->findConsultation($id))]);
    }

    #[Route('/api/teleconsultation/reservations/{id}/payer', name: 'api_teleconsultation_pay', methods: ['POST'])]
    public function pay(int $id, Request $request): JsonResponse
    {
        $consultation = $this->findConsultation($id);
        $patient = $this->patient();
        if ($consultation->getPatient()?->getId() !== $patient->getId()) {
            throw new AccessDeniedHttpException('Cette consultation ne vous appartient pas.');
        }
        $data = $request->toArray();
        // Le retour du payeur doit rouvrir l'onglet des réservations, pas le
        // tableau général : c'est là que se trouvent le paiement et le lien.
        $callback = rtrim($this->appUrl !== '' ? $this->appUrl : 'https://medisecours.batirlepays.com', '/') . '/patient/teleconsultation#reservations';
        $result = $this->service->initiatePayment(
            $consultation,
            $patient,
            (string) ($data['provider'] ?? PaymentTransaction::PROVIDER_FLUTTERWAVE),
            (string) ($data['telephone'] ?? ''),
            $callback,
        );

        return new JsonResponse($result);
    }

    #[Route('/api/teleconsultation/reservations/{id}/paiement', name: 'api_teleconsultation_payment_status', methods: ['GET'])]
    public function paymentStatus(int $id): JsonResponse
    {
        $consultation = $this->findConsultation($id);
        $rows = $this->em->getRepository(PaymentTransaction::class)->findBy(['consultation' => $consultation], ['createdAt' => 'DESC'], 10);

        return new JsonResponse([
            'statut' => $consultation->getPaymentStatus(),
            'transactions' => array_map(static fn (PaymentTransaction $t): array => [
                'id' => $t->getId(),
                'reference' => $t->getReference(),
                'provider' => $t->getProvider(),
                'montant' => $t->getMontant(),
                'devise' => $t->getDevise(),
                'statut' => $t->getStatut(),
                'url' => $t->getUrlPaiement(),
                'createdAt' => $t->getCreatedAt()->format('c'),
                'numeroFacture' => $t->getNumeroFacture(),
                'factureGenereeAt' => $t->getFactureGenereeAt()?->format('c'),
            ], $rows),
        ]);
    }

    #[Route('/api/teleconsultation/paiements/{id}/verifier', name: 'api_teleconsultation_payment_verify', methods: ['POST'])]
    public function verifyPayment(int $id): JsonResponse
    {
        $transaction = $this->em->getRepository(PaymentTransaction::class)->find($id);
        if (!$transaction instanceof PaymentTransaction || $transaction->getPayeur()?->getId() !== $this->user()->getId()) {
            throw new AccessDeniedHttpException('Transaction introuvable.');
        }

        return new JsonResponse($this->service->checkPayment($id));
    }

    #[Route('/api/teleconsultation/reservations/{id}/annuler', name: 'api_teleconsultation_cancel', methods: ['POST'])]
    public function cancel(int $id): JsonResponse
    {
        $consultation = $this->findConsultation($id);
        $user = $this->user();
        if (!in_array($user->getId(), array_filter([
            $consultation->getPatient()?->getId(),
            $consultation->getMedecin()?->getId(),
        ]), true) && !$user instanceof Admin) {
            throw new AccessDeniedHttpException('Annulation non autorisée.');
        }
        $this->service->cancel($consultation);

        return new JsonResponse(['ok' => true]);
    }

    #[Route('/api/teleconsultation/reservations/{id}/ouvrir', name: 'api_teleconsultation_open', methods: ['POST'])]
    public function openMeeting(int $id): JsonResponse
    {
        $consultation = $this->findConsultation($id);
        $user = $this->user();
        if (!in_array($user->getId(), array_filter([
            $consultation->getPatient()?->getId(),
            $consultation->getMedecin()?->getId(),
        ]), true)) {
            throw new AccessDeniedHttpException('Réunion non autorisée.');
        }
        $start = $consultation->getDateDebut();
        $end = $consultation->getDateFin();
        $now = new \DateTimeImmutable();
        if ($start === null || $end === null || $now < $start->modify('-5 minutes') || $now > $end) {
            throw new BadRequestHttpException('La réunion n\'est pas encore accessible.');
        }
        if ($consultation->getMeetingUrl() === null) {
            throw new BadRequestHttpException('Lien de réunion indisponible.');
        }
        $consultation->setReunionOuverteAt($now);
        $this->em->flush();

        return new JsonResponse([
            'url' => $consultation->getMeetingUrl(),
            'room' => $consultation->getMeetingId(),
            'provider' => $consultation->getMeetingProvider(),
        ]);
    }

    /**
     * Notes de travail du médecin pour UNE consultation donnée. Elles sont
     * distinctes du compte rendu final transmis au patient à la clôture.
     */
    #[Route('/api/teleconsultation/reservations/{id}/notes', name: 'api_teleconsultation_notes', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function saveNotes(int $id, Request $request): JsonResponse
    {
        $consultation = $this->findConsultation($id);
        if ($consultation->getMedecin()?->getId() !== $this->user()->getId()
            && !$this->user() instanceof Admin) {
            throw new AccessDeniedHttpException('Seul le médecin de la consultation peut saisir ses notes.');
        }
        if (in_array($consultation->getStatutRendezVous(), ['ANNULE', 'TERMINE'], true)) {
            throw new BadRequestHttpException('Cette consultation est clos, ses notes ne peuvent plus être modifiées.');
        }

        $data = $request->toArray();
        $notes = $data['notes'] ?? null;
        if ($notes !== null && !is_string($notes)) {
            throw new BadRequestHttpException('Le format des notes est invalide.');
        }
        $consultation->setNotesTeleconsultation($notes === null ? null : trim($notes));
        $this->em->flush();

        return new JsonResponse(['consultation' => $this->serialize($consultation)]);
    }

    #[Route('/api/teleconsultation/reservations/{id}/terminer', name: 'api_teleconsultation_finish', methods: ['POST'])]
    public function finish(int $id, Request $request): JsonResponse
    {
        $consultation = $this->findConsultation($id);
        $doctor = $consultation->getMedecin();
        if ($doctor?->getId() !== $this->user()->getId() && !$this->user() instanceof Admin) {
            throw new AccessDeniedHttpException('Seul le médecin peut clôturer la consultation.');
        }
        $data = $request->toArray();
        if (isset($data['compteRendu'])) {
            $consultation->setCompteRendu((string) $data['compteRendu']);
        }
        if (isset($data['ordonnanceSortie']) && is_string($data['ordonnanceSortie']) && trim($data['ordonnanceSortie']) !== '') {
            $compteRendu = (string) ($consultation->getCompteRendu() ?? '');
            $compteRendu .= ($compteRendu !== '' ? "\n\n" : '') . 'Ordonnance de sortie : ' . trim($data['ordonnanceSortie']);
            $consultation->setCompteRendu($compteRendu);
        }
        $consultation->setTermineeAt(new \DateTimeImmutable())
            ->setStatut(Consultation::STATUT_TERMINEE)
            ->setStatutRendezVous('TERMINE');
        $this->em->flush();

        // Le rapport est propre à cette consultation et déclenche les mêmes
        // effets que la clôture du circuit classique : acte au dossier,
        // notification patient et email avec l'ordonnance si elle existe.
        $this->closure->finalize($consultation);

        return new JsonResponse(['consultation' => $this->serialize($consultation)]);
    }

    #[Route('/api/teleconsultation/webhooks/payment/{provider}', name: 'api_teleconsultation_payment_webhook', methods: ['POST'])]
    public function paymentWebhook(string $provider, Request $request): JsonResponse
    {
        $headers = [];
        foreach ($request->headers->all() as $name => $values) {
            $headers[strtolower($name)] = $values;
        }
        $this->service->handlePaymentWebhook($provider, $request->getContent(), $headers, $request->query->all());

        return new JsonResponse(['ok' => true]);
    }

    // -----------------------------------------------------------------
    // Réunions
    // -----------------------------------------------------------------

    /** Diagnostic à la demande, sans activer ni désactiver la connexion. */
    #[Route('/api/teleconsultation/meeting/verify', name: 'api_teleconsultation_meeting_verify', methods: ['GET'])]
    public function meetingVerify(Request $request): JsonResponse
    {
        $provider = (string) $request->query->get('provider', MeetingConnection::PROVIDER_ZOOM);
        if ($provider !== MeetingConnection::PROVIDER_ZOOM) {
            return new JsonResponse([
                'provider' => $provider, 'configured' => true, 'reachable' => true,
                'ok' => true, 'message' => 'Compte relié via OAuth.',
            ]);
        }

        return new JsonResponse($this->meetings->verifyZoom($this->user()));
    }

    #[Route('/api/teleconsultation/meeting/connect', name: 'api_teleconsultation_meeting_connect', methods: ['GET'])]
    public function meetingConnect(Request $request): JsonResponse
    {
        $user = $this->user();
        $provider = (string) $request->query->get('provider', MeetingConnection::PROVIDER_GOOGLE);
        if ($provider === MeetingConnection::PROVIDER_ZOOM) {
            $result = $this->meetings->activateZoom($user);
        } else {
            $url = $this->meetings->connectUrl($user, $provider, (string) $request->query->get('returnPath', ''));
            if ($url === null) {
                throw new BadRequestHttpException('Google Meet n\'est pas configuré sur le serveur.');
            }
            return new JsonResponse(['url' => $url]);
        }

        return new JsonResponse($result);
    }

    #[Route('/api/teleconsultation/meeting/callback', name: 'api_teleconsultation_meeting_callback', methods: ['GET'])]
    public function meetingCallback(Request $request): JsonResponse
    {
        $code = (string) $request->query->get('code', '');
        $state = (string) $request->query->get('state', '');
        if ($code === '' || $state === '') {
            throw new BadRequestHttpException('Paramètres de connexion manquants.');
        }

        $result = $this->meetings->handleGoogleCallback($code, $state);
        $path = is_string($result['path'] ?? null) && $result['path'] !== ''
            ? $result['path']
            : '/medecin/teleconsultation';

        return new RedirectResponse(rtrim($this->appUrl, '/') . $path);
    }

    #[Route('/api/teleconsultation/meeting/status', name: 'api_teleconsultation_meeting_status', methods: ['GET'])]
    public function meetingStatus(): JsonResponse
    {
        return new JsonResponse(['items' => $this->meetings->status($this->user())]);
    }

    #[Route('/api/teleconsultation/meeting/{provider}', name: 'api_teleconsultation_meeting_disconnect', methods: ['DELETE'])]
    public function meetingDisconnect(string $provider): JsonResponse
    {
        $this->meetings->disconnect($this->user(), $provider);

        return new JsonResponse(['ok' => true]);
    }

    #[Route('/api/teleconsultation/webhooks/meeting/zoom', name: 'api_teleconsultation_zoom_webhook', methods: ['POST'])]
    public function zoomWebhook(Request $request): JsonResponse
    {
        $raw = $request->getContent();
        $headers = [];
        foreach ($request->headers->all() as $name => $values) {
            $headers[strtolower($name)] = $values;
        }
        // La validation d'endpoint fait l'objet d'une signature Zoom au même
        // titre qu'un événement. La vérifier avant de répondre évite qu'un
        // tiers utilise cette route comme oracle HMAC pour forger un webhook.
        if (!$this->meetings->verifyZoomWebhook($raw, $headers)) {
            throw new BadRequestHttpException('Signature Zoom invalide.');
        }
        $data = json_decode($raw, true);
        if (is_array($data) && ($data['event'] ?? '') === 'endpoint.url_validation') {
            return new JsonResponse($this->meetings->zoomUrlValidation((string) ($data['payload']['plainToken'] ?? '')));
        }
        $event = $this->meetings->parseZoomWebhook($raw);
        $this->recordMeetingEvent('ZOOM', $event);

        return new JsonResponse(['ok' => true]);
    }

    #[Route('/api/teleconsultation/webhooks/meeting/google', name: 'api_teleconsultation_google_webhook', methods: ['POST'])]
    public function googleWebhook(Request $request): JsonResponse
    {
        $headers = [];
        foreach ($request->headers->all() as $name => $values) {
            $headers[strtolower($name)] = $values;
        }
        if (!$this->meetings->verifyGoogleWebhook($headers)) {
            throw new BadRequestHttpException('Notification Google invalide.');
        }
        if (($headers['x-goog-resource-state'][0] ?? '') === 'sync') {
            return new JsonResponse(['ok' => true]);
        }
        $eventId = (string) ($headers['x-goog-message-number'][0] ?? '') . ':' . (string) ($headers['x-goog-channel-id'][0] ?? '');
        $this->recordMeetingEvent('GOOGLE_MEET', ['eventId' => $eventId, 'meetingId' => null, 'statut' => 'exists']);

        return new JsonResponse(['ok' => true]);
    }

    /** @param array{eventId: string, meetingId: ?string, statut: ?string} $event */
    private function recordMeetingEvent(string $provider, array $event): void
    {
        $row = $this->em->getRepository(\App\Entity\MeetingWebhookEvent::class)->findOneBy([
            'provider' => $provider,
            'eventId' => $event['eventId'],
        ]);
        if ($row instanceof \App\Entity\MeetingWebhookEvent) {
            return;
        }
        $row = (new \App\Entity\MeetingWebhookEvent())
            ->setProvider($provider)
            ->setEventId($event['eventId'])
            ->setMeetingId($event['meetingId'])
            ->setStatut($event['statut']);
        $this->em->persist($row);

        if ($event['meetingId'] !== null) {
            $consultation = $this->em->getRepository(Consultation::class)->findOneBy(['meetingId' => $event['meetingId']]);
            if ($consultation instanceof Consultation && in_array($event['statut'], ['meeting.ended', 'meeting.deleted'], true)) {
                $consultation->setTermineeAt(new \DateTimeImmutable())->setStatutRendezVous('TERMINE');
            }
        }
        $this->em->flush();
    }

    // -----------------------------------------------------------------
    // Analytiques
    // -----------------------------------------------------------------

    #[Route('/api/teleconsultation/analytics', name: 'api_teleconsultation_analytics', methods: ['GET'])]
    public function analytics(Request $request): JsonResponse
    {
        $user = $this->user();
        $centre = null;
        $medecin = null;
        $days = min(365, max(1, (int) $request->query->get('days', 30)));
        if ($user instanceof Medecin) {
            $medecin = $user;
        } elseif ($user instanceof EtablissementManager) {
            $centre = $this->equipe->findManagedCentre($user);
        } elseif ($user instanceof Admin && (int) $request->query->get('centre', 0) > 0) {
            $centre = $this->em->getRepository(CentreDeSante::class)->find((int) $request->query->get('centre'));
        } elseif (!$user instanceof Admin) {
            throw new AccessDeniedHttpException('Analytiques non autorisées.');
        }

        return new JsonResponse($this->analytics->build(
            $centre instanceof CentreDeSante ? $centre : null,
            $medecin,
            $days,
        ));
    }

    private function facilityAccess(int $id, bool $write = false): CentreDeSante
    {
        $centre = $this->em->getRepository(CentreDeSante::class)->find($id);
        if (!$centre instanceof CentreDeSante) {
            throw new NotFoundHttpException('Établissement introuvable.');
        }
        $user = $this->user();
        if ($user instanceof Admin) {
            return $centre;
        }
        if ($user instanceof EtablissementManager && $this->equipe->findManagedCentre($user)?->getId() === $centre->getId()) {
            return $centre;
        }
        if ($user instanceof PersonnelSante
            && $user->getEtablissement()?->getId() === $centre->getId()
            && $this->equipe->findActiveMember($user, $centre) !== null
            && (!$write || $user->getTypePersonnel() === PersonnelSante::TYPE_ARCHIVISTE)) {
            return $centre;
        }

        throw new AccessDeniedHttpException('Accès à cet établissement non autorisé.');
    }

    /** @return array{0: string, 1: string}|null */
    private function openingFor(CentreDeSante $centre, \DateTimeImmutable $date, string $service): ?array
    {
        $names = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
        $day = $names[(int) $date->format('w')];
        $details = $centre->getHorairesDetails();
        if (!is_array($details)) {
            return ['08:00', '18:00'];
        }
        $source = null;
        if ($service !== '' && isset($details['services']) && is_array($details['services'])) {
            foreach ($details['services'] as $entry) {
                if (is_array($entry) && ($entry['nom'] ?? '') === $service) {
                    $source = is_array($entry['weekly'] ?? null) ? $entry['weekly'] : null;
                    break;
                }
            }
        }
        if ($source === null) {
            $source = is_array($details['weekly'] ?? null) ? $details['weekly'] : null;
        }
        if ($source === null || !isset($source[$day]) || !is_array($source[$day])) {
            return ['08:00', '18:00'];
        }
        $row = $source[$day];
        if (!empty($row['closed'])) {
            return null;
        }
        $open = (string) ($row['open'] ?? '');
        $close = (string) ($row['close'] ?? '');

        return $open !== '' && $close !== '' ? [$open, $close] : ['08:00', '18:00'];
    }

    private function findMedecin(string $id): Medecin
    {
        $medecin = $this->em->getRepository(Medecin::class)->find($id);
        if (!$medecin instanceof Medecin) {
            throw new NotFoundHttpException('Médecin introuvable.');
        }

        return $medecin;
    }

    private function findConsultation(int $id): Consultation
    {
        $consultation = $this->em->getRepository(Consultation::class)->find($id);
        if (!$consultation instanceof Consultation) {
            throw new NotFoundHttpException('Consultation introuvable.');
        }
        $user = $this->user();
        if (!$user instanceof Admin
            && $consultation->getPatient()?->getId() !== $user->getId()
            && $consultation->getMedecin()?->getId() !== $user->getId()
            && !($user instanceof EtablissementManager && $consultation->getEtablissement()?->getId() === $this->equipe->findManagedCentre($user)?->getId())) {
            throw new AccessDeniedHttpException('Consultation non autorisée.');
        }

        return $consultation;
    }

    /** @return array<string, mixed> */
    private function serialize(Consultation $c): array
    {
        $now = new \DateTimeImmutable();
        $start = $c->getDateDebut();
        $end = $c->getDateFin();
        $accessible = $start !== null && $end !== null && $now >= $start->modify('-5 minutes') && $now <= $end;
        $reminders = $this->em->getRepository(ConsultationReminder::class)->findBy(['consultation' => $c]);

        return [
            'id' => $c->getId(),
            'statut' => $c->getStatut(),
            'motif' => $c->getMotif(),
            'compteRendu' => $c->getCompteRendu(),
            // Les notes de travail restent privées au médecin et aux admins.
            'notesTeleconsultation' => ($this->user() instanceof Medecin || $this->user() instanceof Admin)
                ? $c->getNotesTeleconsultation()
                : null,
            'specialite' => $c->getSpecialite(),
            'mode' => $c->getMode(),
            'montant' => $c->getMontant(),
            'devise' => $c->getDevise(),
            'dateDebut' => $start?->format('c'),
            'dateFin' => $end?->format('c'),
            'dateConsultation' => $c->getDateConsultation()?->format('c'),
            'statutRendezVous' => $c->getStatutRendezVous(),
            'paymentProvider' => $c->getPaymentProvider(),
            'paymentReference' => $c->getPaymentReference(),
            'paymentStatus' => $c->getPaymentStatus(),
            'meetingProvider' => $c->getMeetingProvider(),
            'meetingUrl' => $c->getMeetingUrl(),
            'meetingAccessible' => $accessible,
            'meetingId' => $c->getMeetingId(),
            'googleEventId' => $c->getGoogleEventId(),
            'reunionOuverteAt' => $c->getReunionOuverteAt()?->format('c'),
            'termineeAt' => $c->getTermineeAt()?->format('c'),
            'reminderOffsets' => $c->getReminderOffsets(),
            'rappels' => array_map(static fn (ConsultationReminder $r): array => [
                'offset' => $r->getOffsetMinutes(),
                'statut' => $r->getStatut(),
                'fireAt' => $r->getFireAt()->format('c'),
            ], $reminders),
            'patient' => $this->identity($c->getPatient()),
            'medecin' => $this->identity($c->getMedecin()),
            'etablissement' => [
                'id' => $c->getEtablissement()?->getId(),
                'nom' => $c->getEtablissement()?->getNom(),
            ],
        ];
    }

    /** @return array<string, mixed> */
    private function identity(?User $user): array
    {
        return [
            'id' => $user?->getId(),
            'nom' => $user?->getNom(),
            'prenom' => $user?->getPrenom(),
            'email' => $user?->getEmail(),
        ];
    }

    private function date(string $value): \DateTimeImmutable
    {
        try {
            return new \DateTimeImmutable($value);
        } catch (\Throwable) {
            throw new BadRequestHttpException('Date invalide.');
        }
    }
}
