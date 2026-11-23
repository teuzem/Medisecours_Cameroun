<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Controller\PersonnelAccessTrait;
use App\Entity\CentreDeSante;
use App\Entity\DossierMedical;
use App\Entity\HospitalBed;
use App\Entity\Hospitalisation;
use App\Entity\HospitalisationConfig;
use App\Entity\HospitalisationPret;
use App\Entity\HospitalRoom;
use App\Entity\HospitalService;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Repository\EtablissementEquipeRepository;
use App\Repository\HospitalisationRepository;
use App\Service\HospitalisationDischargeService;
use App\Service\HospitalisationService;
use App\Service\NotificationService;
use App\Service\SchemaSelfHeal;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Circuit des hospitalisations d'un établissement.
 *
 * Les managers gèrent la configuration, l'archiviste gère les séjours et les
 * archives, les autres types de personnel consultent. Les administrateurs
 * peuvent piloter tous les établissements via le contrôleur global.
 */
class HospitalisationController extends AbstractController
{
    use PersonnelAccessTrait;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly HospitalisationRepository $stays,
        private readonly HospitalisationService $domain,
        private readonly HospitalisationDischargeService $discharge,
        private readonly NotificationService $notifications,
        private readonly SchemaSelfHeal $schemaSelfHeal,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    // ---------------------------------------------------------------------
    // Accès
    // ---------------------------------------------------------------------

    private function currentUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        return $user;
    }

    private function isAdmin(User $user): bool
    {
        return in_array('ROLE_ADMIN', $user->getRoles(), true);
    }

    private function facility(Request $request, bool $write = false): CentreDeSante
    {
        $user = $this->currentUser();

        if ($this->isAdmin($user)) {
            $id = (int) $request->query->get('centre', $request->request->get('centre', 0));
            $centre = $id > 0 ? $this->em->getRepository(CentreDeSante::class)->find($id) : null;
            if (!$centre instanceof CentreDeSante) {
                throw new BadRequestHttpException('Précisez l’établissement à piloter.');
            }

            return $centre;
        }

        if (in_array('ROLE_ETABLISSEMENT', $user->getRoles(), true)) {
            $centre = $this->equipe->findManagedCentre($user);
            if (!$centre instanceof CentreDeSante) {
                throw new AccessDeniedHttpException('Aucun établissement rattaché à votre compte.');
            }

            return $centre;
        }

        if (in_array('ROLE_PERSONNEL', $user->getRoles(), true)) {
            $personnel = $this->requireActivePersonnel();
            $centre = $personnel->getEtablissement();
            if (!$centre instanceof CentreDeSante) {
                throw new AccessDeniedHttpException('Aucun établissement rattaché à votre compte.');
            }
            if ($write && !in_array($personnel->getTypePersonnel(), [
                PersonnelSante::TYPE_ARCHIVISTE,
                PersonnelSante::TYPE_RECEPTIONNISTE,
                PersonnelSante::TYPE_INFIRMIER,
            ], true)) {
                throw new AccessDeniedHttpException('La gestion des hospitalisations est réservée à l’archiviste et à l’accueil.');
            }

            return $centre;
        }

        throw new AccessDeniedHttpException('Accès réservé aux espaces établissement, personnel et administration.');
    }

    private function requireManagerOrArchivist(Request $request): CentreDeSante
    {
        $user = $this->currentUser();
        $centre = $this->facility($request, true);

        if ($this->isAdmin($user) || in_array('ROLE_ETABLISSEMENT', $user->getRoles(), true)) {
            return $centre;
        }

        $personnel = $this->requireActivePersonnel();
        if ($personnel->getTypePersonnel() !== PersonnelSante::TYPE_ARCHIVISTE) {
            throw new AccessDeniedHttpException('La signature des sorties est réservée à l’archiviste et au responsable de l’établissement.');
        }

        return $centre;
    }

    private function resolveStay(int $id, CentreDeSante $centre): Hospitalisation
    {
        $stay = $this->em->getRepository(Hospitalisation::class)->find($id);
        if (!$stay instanceof Hospitalisation || $stay->getCentre()?->getId() !== $centre->getId()) {
            throw new NotFoundHttpException('Séjour introuvable dans cet établissement.');
        }

        return $stay;
    }

    private function resolveService(mixed $id, HospitalisationConfig $config): ?HospitalService
    {
        if (!$id) {
            return null;
        }
        $service = $this->em->getRepository(HospitalService::class)->find((int) $id);

        return $service instanceof HospitalService && $service->getConfig()?->getId() === $config->getId()
            ? $service
            : null;
    }

    private function resolveRoom(mixed $id, HospitalisationConfig $config): ?HospitalRoom
    {
        if (!$id) {
            return null;
        }
        $room = $this->em->getRepository(HospitalRoom::class)->find((int) $id);

        return $room instanceof HospitalRoom && $room->getService()?->getConfig()?->getId() === $config->getId()
            ? $room
            : null;
    }

    private function resolveBed(mixed $id, HospitalisationConfig $config): ?HospitalBed
    {
        if (!$id) {
            return null;
        }
        $bed = $this->em->getRepository(HospitalBed::class)->find((int) $id);

        return $bed instanceof HospitalBed && $bed->getRoom()?->getService()?->getConfig()?->getId() === $config->getId()
            ? $bed
            : null;
    }

    // ---------------------------------------------------------------------
    // Configuration
    // ---------------------------------------------------------------------

    #[Route('/api/hospitalisation/tableau', name: 'api_hospitalisation_tableau', methods: ['GET'])]
    public function tableau(Request $request): JsonResponse
    {
        $centre = $this->facility($request);
        $config = $this->domain->ensureConfig($centre);
        $this->em->flush();

        $services = $this->em->getRepository(HospitalService::class)->findBy(
            ['config' => $config, 'actif' => true],
            ['ordre' => 'ASC'],
        );
        $beds = $this->em->getRepository(HospitalBed::class)->findBy(['room' => array_map(
            static fn (HospitalRoom $room) => $room,
            $this->em->getRepository(HospitalRoom::class)->findBy(['service' => $services]),
        )]);

        $bedCounters = [];
        foreach ($beds as $bed) {
            $statut = $bed->getStatut();
            $bedCounters[$statut] = ($bedCounters[$statut] ?? 0) + 1;
        }

        $recent = $this->stays->search($centre, [], 1, 8)['items'];

        return new JsonResponse([
            'config' => $this->serializeConfig($config),
            'counters' => $this->stays->counters($centre),
            'beds' => [
                'total' => count($beds),
                'libres' => $bedCounters[HospitalBed::STATUT_LIBRE] ?? 0,
                'occupes' => $bedCounters[HospitalBed::STATUT_OCCUPE] ?? 0,
                'nettoyage' => $bedCounters[HospitalBed::STATUT_NETTOYAGE] ?? 0,
                'horsService' => $bedCounters[HospitalBed::STATUT_HORS_SERVICE] ?? 0,
            ],
            'services' => array_map(fn (HospitalService $s) => $this->serializeService($s), $services),
            'recent' => array_map(fn (Hospitalisation $h) => $this->domain->serialize($h), $recent),
        ]);
    }

    #[Route('/api/hospitalisation/config', name: 'api_hospitalisation_config', methods: ['GET'])]
    public function config(Request $request): JsonResponse
    {
        $centre = $this->facility($request);
        $config = $this->domain->ensureConfig($centre);
        $this->em->flush();

        return new JsonResponse([
            'config' => $this->serializeConfig($config),
            'services' => $this->serializeTree($config),
        ]);
    }

    #[Route('/api/hospitalisation/config', name: 'api_hospitalisation_config_update', methods: ['PUT'])]
    public function updateConfig(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        $centre = $this->facility($request, true);
        if (!$this->isAdmin($user) && !in_array('ROLE_ETABLISSEMENT', $user->getRoles(), true)) {
            throw new AccessDeniedHttpException('La configuration est réservée au responsable de l’établissement.');
        }

        $config = $this->domain->ensureConfig($centre);
        $data = $request->toArray();

        $config->setPrefixeNumero((string) ($data['prefixeNumero'] ?? $config->getPrefixeNumero()));
        $config->setDevise((string) ($data['devise'] ?? $config->getDevise()));
        $config->setTarifNuitDefaut((float) ($data['tarifNuitDefaut'] ?? $config->getTarifNuitDefaut()));
        $config->setCautionDefaut((float) ($data['cautionDefaut'] ?? $config->getCautionDefaut()));
        $config->setConservationAnnees((int) ($data['conservationAnnees'] ?? $config->getConservationAnnees()));
        $config->setGardeMaladeAutorise((bool) ($data['gardeMaladeAutorise'] ?? true));
        $config->setGardeMaladeNuitAutorisee((bool) ($data['gardeMaladeNuitAutorisee'] ?? false));
        $config->setActif((bool) ($data['actif'] ?? true));
        if (isset($data['commodites']) && is_array($data['commodites'])) {
            $config->setCommodites($data['commodites']);
        }
        if (isset($data['regles']) && is_array($data['regles'])) {
            $config->setRegles($data['regles']);
        }
        $config->setUpdatedBy($user)->touch();

        $this->em->flush();

        return new JsonResponse(['config' => $this->serializeConfig($config)]);
    }

    #[Route('/api/hospitalisation/services', name: 'api_hospitalisation_services_create', methods: ['POST'])]
    public function createService(Request $request): JsonResponse
    {
        $centre = $this->facility($request, true);
        $config = $this->domain->ensureConfig($centre);
        $data = $request->toArray();

        $service = (new HospitalService())
            ->setConfig($config)
            ->setCode((string) ($data['code'] ?? ''))
            ->setNom((string) ($data['nom'] ?? ''))
            ->setType((string) ($data['type'] ?? HospitalService::TYPE_MEDECINE))
            ->setOrdre((int) ($data['ordre'] ?? 0))
            ->setDescription($data['description'] ?? null)
            ->setActif((bool) ($data['actif'] ?? true));

        if ($service->getCode() === '' || $service->getNom() === '') {
            throw new BadRequestHttpException('Le code et le nom du service sont obligatoires.');
        }

        $this->em->persist($service);
        $this->em->flush();

        return new JsonResponse(['service' => $this->serializeService($service)], Response::HTTP_CREATED);
    }

    #[Route('/api/hospitalisation/services/{id}', name: 'api_hospitalisation_services_update', methods: ['PUT'])]
    public function updateService(int $id, Request $request): JsonResponse
    {
        $centre = $this->facility($request, true);
        $config = $this->domain->ensureConfig($centre);
        $service = $this->em->getRepository(HospitalService::class)->find($id);
        if (!$service instanceof HospitalService || $service->getConfig()?->getId() !== $config->getId()) {
            throw new NotFoundHttpException('Service introuvable.');
        }
        $data = $request->toArray();

        if (isset($data['code'])) {
            $service->setCode((string) $data['code']);
        }
        if (isset($data['nom'])) {
            $service->setNom((string) $data['nom']);
        }
        if (isset($data['type'])) {
            $service->setType((string) $data['type']);
        }
        if (isset($data['ordre'])) {
            $service->setOrdre((int) $data['ordre']);
        }
        if (array_key_exists('description', $data)) {
            $service->setDescription($data['description'] !== null ? (string) $data['description'] : null);
        }
        if (isset($data['actif'])) {
            $service->setActif((bool) $data['actif']);
        }
        if (array_key_exists('gardeMaladeNuitAutorisee', $data)) {
            $service->setGardeMaladeNuitAutorisee($data['gardeMaladeNuitAutorisee'] === null
                ? null
                : (bool) $data['gardeMaladeNuitAutorisee']);
        }

        $this->em->flush();

        return new JsonResponse(['service' => $this->serializeService($service)]);
    }

    #[Route('/api/hospitalisation/chambres', name: 'api_hospitalisation_rooms_create', methods: ['POST'])]
    public function createRoom(Request $request): JsonResponse
    {
        $centre = $this->facility($request, true);
        $config = $this->domain->ensureConfig($centre);
        $data = $request->toArray();
        $service = $this->resolveService($data['serviceId'] ?? null, $config);
        if ($service === null) {
            throw new BadRequestHttpException('Choisissez un service de cet établissement.');
        }

        $room = (new HospitalRoom())
            ->setService($service)
            ->setNumero((string) ($data['numero'] ?? ''))
            ->setLibelle($data['libelle'] ?? null)
            ->setConfort((string) ($data['confort'] ?? HospitalRoom::CONFORT_ORDINAIRE))
            ->setCapacite((int) ($data['capacite'] ?? 1))
            ->setTarifNuit((float) ($data['tarifNuit'] ?? $config->getTarifNuitDefaut()))
            ->setEquipements(is_array($data['equipements'] ?? null) ? $data['equipements'] : [])
            ->setNotes($data['notes'] ?? null);

        if ($room->getNumero() === '') {
            throw new BadRequestHttpException('Le numéro de chambre est obligatoire.');
        }

        $this->em->persist($room);
        $this->em->flush();

        return new JsonResponse(['chambre' => $this->serializeRoom($room)], Response::HTTP_CREATED);
    }

    #[Route('/api/hospitalisation/chambres/{id}', name: 'api_hospitalisation_rooms_update', methods: ['PUT'])]
    public function updateRoom(int $id, Request $request): JsonResponse
    {
        $centre = $this->facility($request, true);
        $config = $this->domain->ensureConfig($centre);
        $room = $this->em->getRepository(HospitalRoom::class)->find($id);
        if (!$room instanceof HospitalRoom || $room->getService()?->getConfig()?->getId() !== $config->getId()) {
            throw new NotFoundHttpException('Chambre introuvable.');
        }
        $data = $request->toArray();

        if (isset($data['numero'])) {
            $room->setNumero((string) $data['numero']);
        }
        if (array_key_exists('libelle', $data)) {
            $room->setLibelle($data['libelle'] !== null ? (string) $data['libelle'] : null);
        }
        if (isset($data['confort'])) {
            $room->setConfort((string) $data['confort']);
        }
        if (isset($data['capacite'])) {
            $room->setCapacite((int) $data['capacite']);
        }
        if (isset($data['tarifNuit'])) {
            $room->setTarifNuit((float) $data['tarifNuit']);
        }
        if (isset($data['equipements']) && is_array($data['equipements'])) {
            $room->setEquipements($data['equipements']);
        }
        if (array_key_exists('notes', $data)) {
            $room->setNotes($data['notes'] !== null ? (string) $data['notes'] : null);
        }
        if (isset($data['actif'])) {
            $room->setActif((bool) $data['actif']);
        }

        $this->em->flush();

        return new JsonResponse(['chambre' => $this->serializeRoom($room)]);
    }

    #[Route('/api/hospitalisation/lits', name: 'api_hospitalisation_beds_create', methods: ['POST'])]
    public function createBed(Request $request): JsonResponse
    {
        $centre = $this->facility($request, true);
        $config = $this->domain->ensureConfig($centre);
        $data = $request->toArray();
        $room = $this->resolveRoom($data['chambreId'] ?? null, $config);
        if ($room === null) {
            throw new BadRequestHttpException('Choisissez une chambre de cet établissement.');
        }

        $bed = (new HospitalBed())
            ->setRoom($room)
            ->setNumero((string) ($data['numero'] ?? ''))
            ->setStatut((string) ($data['statut'] ?? HospitalBed::STATUT_LIBRE))
            ->setType((string) ($data['type'] ?? HospitalBed::TYPE_STANDARD))
            ->setNotes($data['notes'] ?? null);

        if ($bed->getNumero() === '') {
            throw new BadRequestHttpException('Le numéro du lit est obligatoire.');
        }

        $this->em->persist($bed);
        $this->em->flush();

        return new JsonResponse(['lit' => $this->serializeBed($bed)], Response::HTTP_CREATED);
    }

    #[Route('/api/hospitalisation/lits/{id}/statut', name: 'api_hospitalisation_beds_status', methods: ['PUT'])]
    public function updateBedStatus(int $id, Request $request): JsonResponse
    {
        $centre = $this->facility($request, true);
        $config = $this->domain->ensureConfig($centre);
        $bed = $this->em->getRepository(HospitalBed::class)->find($id);
        if (!$bed instanceof HospitalBed || $bed->getRoom()?->getService()?->getConfig()?->getId() !== $config->getId()) {
            throw new NotFoundHttpException('Lit introuvable.');
        }
        $data = $request->toArray();
        $bed->setStatut((string) ($data['statut'] ?? HospitalBed::STATUT_LIBRE));
        if (array_key_exists('notes', $data)) {
            $bed->setNotes($data['notes'] !== null ? (string) $data['notes'] : null);
        }
        $this->em->flush();

        return new JsonResponse(['lit' => $this->serializeBed($bed)]);
    }

    // ---------------------------------------------------------------------
    // Séjours
    // ---------------------------------------------------------------------

    #[Route('/api/hospitalisation/patients', name: 'api_hospitalisation_patients', methods: ['GET'])]
    public function patients(Request $request): JsonResponse
    {
        $this->facility($request);
        $query = trim((string) $request->query->get('q', ''));
        if (mb_strlen($query) < 2) {
            return new JsonResponse(['items' => []]);
        }

        $normalized = '%' . mb_substr(HospitalisationRepository::normalize($query), 0, 80) . '%';
        $patients = $this->em->createQueryBuilder()
            ->select('p.id', 'p.nom', 'p.prenom', 'p.telephone', 'p.email', 'p.photoProfil',
                'p.quartier', 'p.region', 'p.departement', 'p.groupeSanguin', 'p.allergies',
                'p.contactsUrgence', 'p.grossesseDeclaree', 'p.createdAt')
            ->from(Patient::class, 'p')
            ->where('LOWER(p.nom) LIKE :query')
            ->orWhere('LOWER(p.prenom) LIKE :query')
            ->orWhere('p.telephone LIKE :query')
            ->orWhere('p.email LIKE :query')
            ->setParameter('query', $normalized)
            ->orderBy('p.nom', 'ASC')
            ->setMaxResults(15)
            ->getQuery()
            ->getArrayResult();

        return new JsonResponse(['items' => $patients]);
    }

    #[Route('/api/hospitalisation/equipe', name: 'api_hospitalisation_team', methods: ['GET'])]
    public function team(Request $request): JsonResponse
    {
        $centre = $this->facility($request);
        $items = [];
        foreach ($this->equipe->findActiveByCentre($centre->getId()) as $member) {
            $personnel = $member->getUser();
            if ($personnel instanceof PersonnelSante) {
                $items[] = [
                    'id' => $personnel->getId(),
                    'nom' => trim($personnel->getPrenom() . ' ' . $personnel->getNom()),
                    'type' => $personnel->getTypePersonnel(),
                ];
            }
        }

        return new JsonResponse(['items' => $items]);
    }

    #[Route('/api/hospitalisation/sejours', name: 'api_hospitalisation_stays_list', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $centre = $this->facility($request);
        $filters = $this->filters($request);
        $page = max(1, (int) $request->query->get('page', 1));
        $limit = min(100, max(1, (int) $request->query->get('itemsPerPage', 25)));
        $result = $this->stays->search($centre, $filters, $page, $limit);

        return new JsonResponse([
            'items' => array_map(fn (Hospitalisation $h) => $this->domain->serialize($h), $result['items']),
            'totalItems' => $result['total'],
            'page' => $page,
            'itemsPerPage' => $limit,
            'totalPages' => (int) ceil($result['total'] / $limit),
        ]);
    }

    #[Route('/api/hospitalisation/recherche', name: 'api_hospitalisation_quick_search', methods: ['GET'])]
    public function quickSearch(Request $request): JsonResponse
    {
        $centre = $this->facility($request);
        $query = trim((string) $request->query->get('q', ''));
        if (mb_strlen($query) < 2) {
            return new JsonResponse(['items' => []]);
        }
        $limit = min(30, max(1, (int) $request->query->get('limit', 12)));
        $items = $this->stays->quickSearch($centre, $query, $limit);

        return new JsonResponse([
            'items' => array_map(fn (Hospitalisation $h) => $this->domain->serialize($h), $items),
        ]);
    }

    #[Route('/api/hospitalisation/sejours/{id}', name: 'api_hospitalisation_stays_show', methods: ['GET'])]
    public function show(int $id, Request $request): JsonResponse
    {
        $centre = $this->facility($request);
        $stay = $this->resolveStay($id, $centre);

        return new JsonResponse([
            'sejour' => $this->domain->serialize($stay),
            'evenements' => $this->domain->serializeEvents($stay),
            'prets' => $this->serializeLoans($stay),
        ]);
    }

    #[Route('/api/hospitalisation/sejours', name: 'api_hospitalisation_stays_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $centre = $this->facility($request, true);
        $config = $this->domain->ensureConfig($centre);
        $data = $request->toArray();
        $user = $this->currentUser();

        $stay = (new Hospitalisation())
            ->setCentre($centre)
            ->setNumero($this->domain->nextNumber($config))
            ->setModeEntree((string) ($data['modeEntree'] ?? Hospitalisation::MODE_CONSULTATION))
            ->setProvenance($data['provenance'] ?? null)
            ->setMotif($data['motif'] ?? null)
            ->setDiagnosticEntree($data['diagnosticEntree'] ?? null)
            ->setAntecedents($data['antecedents'] ?? null)
            ->setAvance((float) ($data['avance'] ?? $config->getCautionDefaut()))
            ->setDevise($config->getDevise())
            ->setNotes($data['notes'] ?? null)
            ->setCreePar($user)
            ->setStatut(Hospitalisation::STATUT_ADMIS);

        $patientId = trim((string) ($data['patientId'] ?? ''));
        if ($patientId !== '') {
            $patient = $this->em->getRepository(Patient::class)->find($patientId);
            if ($patient instanceof Patient) {
                $stay->setPatient($patient);
                $dossier = $this->em->getRepository(DossierMedical::class)->findOneBy(['centre' => $centre, 'patient' => $patient]);
                if ($dossier instanceof DossierMedical) {
                    $stay->setDossier($dossier);
                }
            }
        }

        $stay->setService($this->resolveService($data['serviceId'] ?? null, $config));
        $stay->setRoom($this->resolveRoom($data['chambreId'] ?? null, $config));
        $stay->setBed($this->resolveBed($data['litId'] ?? null, $config));

        if (isset($data['dateAdmission']) && $data['dateAdmission'] !== '') {
            try {
                $stay->setDateAdmission(new \DateTimeImmutable((string) $data['dateAdmission']));
            } catch (\Throwable) {
                throw new BadRequestHttpException('Date d’admission invalide.');
            }
        }
        if (!empty($data['dateSortiePrevue'])) {
            try {
                $stay->setDateSortiePrevue(new \DateTimeImmutable((string) $data['dateSortiePrevue']));
            } catch (\Throwable) {
                throw new BadRequestHttpException('Date de sortie prévue invalide.');
            }
        }

        $this->applyCaregiver($stay, $data, $config);
        if (isset($data['commodites']) && is_array($data['commodites'])) {
            $stay->setCommodites($data['commodites']);
            $stay->setTarifCommodites($this->commodityTotal($config, $data['commodites']));
        }

        $bed = $stay->getBed();
        if ($bed instanceof HospitalBed) {
            $bed->setStatut(HospitalBed::STATUT_OCCUPE);
        }

        $this->domain->syncSearch($stay);
        $this->em->persist($stay);
        $this->domain->logEvent(
            $stay,
            'ADMISSION',
            sprintf('Admission enregistrée sous le numéro %s.', $stay->getNumero()),
            $user,
            ['mode' => $stay->getModeEntree()],
        );
        $this->em->flush();

        $this->notifyTeam($centre, $user, 'hospitalisation_admission', 'Nouvelle admission', $this->stayLabel($stay), '/espace-etablissement/hospitalisations');
        if ($stay->getPatient() instanceof User) {
            $this->notifications->create(
                $stay->getPatient(),
                'hospitalisation_admission',
                'Votre admission',
                'Votre séjour est enregistré sous le numéro ' . $stay->getNumero() . '.',
                '/patient/dossier',
                ['tag' => 'admission-' . $stay->getId(), 'url' => '/patient/dossier'],
            );
        }

        return new JsonResponse([
            'sejour' => $this->domain->serialize($stay),
        ], Response::HTTP_CREATED);
    }

    #[Route('/api/hospitalisation/sejours/{id}', name: 'api_hospitalisation_stays_update', methods: ['PUT'])]
    public function update(int $id, Request $request): JsonResponse
    {
        $centre = $this->facility($request, true);
        $config = $this->domain->ensureConfig($centre);
        $stay = $this->resolveStay($id, $centre);
        $data = $request->toArray();
        $user = $this->currentUser();

        if (isset($data['statut'])) {
            $stay->setStatut((string) $data['statut']);
        }
        if (isset($data['modeEntree'])) {
            $stay->setModeEntree((string) $data['modeEntree']);
        }
        if (array_key_exists('provenance', $data)) {
            $stay->setProvenance($data['provenance'] !== null ? (string) $data['provenance'] : null);
        }
        if (array_key_exists('motif', $data)) {
            $stay->setMotif($data['motif'] !== null ? (string) $data['motif'] : null);
        }
        if (array_key_exists('diagnosticEntree', $data)) {
            $stay->setDiagnosticEntree($data['diagnosticEntree'] !== null ? (string) $data['diagnosticEntree'] : null);
        }
        if (array_key_exists('diagnosticPrincipal', $data)) {
            $stay->setDiagnosticPrincipal($data['diagnosticPrincipal'] !== null ? (string) $data['diagnosticPrincipal'] : null);
        }
        if (isset($data['diagnosticsSecondaires']) && is_array($data['diagnosticsSecondaires'])) {
            $stay->setDiagnosticsSecondaires($data['diagnosticsSecondaires']);
        }
        if (array_key_exists('notes', $data)) {
            $stay->setNotes($data['notes'] !== null ? (string) $data['notes'] : null);
        }
        if (isset($data['avance'])) {
            $stay->setAvance((float) $data['avance']);
        }
        if (isset($data['montantTotal'])) {
            $stay->setMontantTotal((float) $data['montantTotal']);
        }
        if (isset($data['modePaiement'])) {
            $stay->setModePaiement((string) $data['modePaiement']);
        }
        if (isset($data['quittanceNumero'])) {
            $stay->setQuittanceNumero((string) $data['quittanceNumero']);
        }
        if (isset($data['regle'])) {
            $stay->setRegle((bool) $data['regle']);
        }
        if (isset($data['commodites']) && is_array($data['commodites'])) {
            $stay->setCommodites($data['commodites']);
            $stay->setTarifCommodites($this->commodityTotal($config, $data['commodites']));
        }
        if (isset($data['dateSortiePrevue'])) {
            try {
                $stay->setDateSortiePrevue($data['dateSortiePrevue'] !== ''
                    ? new \DateTimeImmutable((string) $data['dateSortiePrevue'])
                    : null);
            } catch (\Throwable) {
                throw new BadRequestHttpException('Date de sortie prévue invalide.');
            }
        }

        $this->applyCaregiver($stay, $data, $config);

        $medecinId = trim((string) ($data['medecinId'] ?? ''));
        if ($medecinId !== '') {
            $medecin = $this->em->getRepository(PersonnelSante::class)->find($medecinId);
            if ($medecin instanceof PersonnelSante && $medecin->getEtablissement()?->getId() === $centre->getId()) {
                $stay->setMedecinTraitant($medecin);
            }
        }

        $this->domain->syncSearch($stay);
        $stay->touch();
        $this->domain->logEvent($stay, 'MODIFICATION', 'Fiche du séjour mise à jour.', $user);
        $this->em->flush();

        return new JsonResponse(['sejour' => $this->domain->serialize($stay)]);
    }

    #[Route('/api/hospitalisation/sejours/{id}/transfert', name: 'api_hospitalisation_stays_transfer', methods: ['POST'])]
    public function transfer(int $id, Request $request): JsonResponse
    {
        $centre = $this->facility($request, true);
        $config = $this->domain->ensureConfig($centre);
        $stay = $this->resolveStay($id, $centre);
        $data = $request->toArray();
        $user = $this->currentUser();

        $oldBed = $stay->getBed();
        $service = $this->resolveService($data['serviceId'] ?? null, $config);
        $room = $this->resolveRoom($data['chambreId'] ?? null, $config);
        $bed = $this->resolveBed($data['litId'] ?? null, $config);

        if ($service === null) {
            throw new BadRequestHttpException('Choisissez un service de cet établissement.');
        }
        if ($bed instanceof HospitalBed && $bed->getRoom()?->getId() !== $room?->getId()) {
            throw new BadRequestHttpException('Le lit choisi n’appartient pas à la chambre indiquée.');
        }
        if ($bed instanceof HospitalBed && in_array($bed->getStatut(), [
            HospitalBed::STATUT_OCCUPE, HospitalBed::STATUT_HORS_SERVICE, HospitalBed::STATUT_ISOLEMENT,
        ], true) && $bed->getId() !== $oldBed?->getId()) {
            throw new BadRequestHttpException('Ce lit n’est pas disponible.');
        }

        $stay->setService($service)->setRoom($room)->setBed($bed);
        $stay->setStatut(Hospitalisation::STATUT_TRANSFERE);
        if ($oldBed instanceof HospitalBed && $oldBed->getId() !== $bed?->getId()) {
            $oldBed->setStatut(HospitalBed::STATUT_NETTOYAGE);
        }
        if ($bed instanceof HospitalBed) {
            $bed->setStatut(HospitalBed::STATUT_OCCUPE);
        }

        $this->domain->syncSearch($stay);
        $stay->touch();
        $this->domain->logEvent($stay, 'TRANSFERT', sprintf(
            'Transfert vers %s, chambre %s, lit %s.',
            $service->getNom(),
            $room?->getNumero() ?? 'non attribuée',
            $bed?->getNumero() ?? 'non attribué',
        ), $user);
        $this->em->flush();

        return new JsonResponse(['sejour' => $this->domain->serialize($stay)]);
    }

    #[Route('/api/hospitalisation/sejours/{id}/sortie', name: 'api_hospitalisation_stays_discharge', methods: ['POST'])]
    public function discharge(int $id, Request $request): JsonResponse
    {
        $centre = $this->requireManagerOrArchivist($request);
        $stay = $this->resolveStay($id, $centre);
        $data = $request->toArray();
        $user = $this->currentUser();

        if (in_array($stay->getStatut(), [Hospitalisation::STATUT_SORTI, Hospitalisation::STATUT_DECES, Hospitalisation::STATUT_CONTRE_AVIS, Hospitalisation::STATUT_ANNULE], true)) {
            throw new BadRequestHttpException('Ce séjour est déjà clos.');
        }
        $typeSortie = (string) ($data['typeSortie'] ?? '');
        if (!in_array($typeSortie, Hospitalisation::TYPES_SORTIE, true)) {
            throw new BadRequestHttpException('Choisissez un motif de sortie.');
        }

        $stay->setTypeSortie($typeSortie)
            ->setMotifSortie($data['motifSortie'] ?? null)
            ->setDestination($data['destination'] ?? null)
            ->setTransport($data['transport'] ?? null)
            ->setCompteRenduSortie($data['compteRenduSortie'] ?? null)
            ->setOrdonnanceSortie($data['ordonnanceSortie'] ?? null)
            ->setSignataireNom((string) ($data['signataireNom'] ?? trim($user->getPrenom() . ' ' . $user->getNom())))
            ->setSignataireFonction((string) ($data['signataireFonction'] ?? 'Archiviste médicale'))
            ->setDateSignature(new \DateTimeImmutable());

        try {
            $stay->setDateSortieReelle(new \DateTimeImmutable((string) ($data['dateSortie'] ?? 'now')));
        } catch (\Throwable) {
            $stay->setDateSortieReelle(new \DateTimeImmutable());
        }

        $admission = $stay->getDateAdmission();
        $sortie = $stay->getDateSortieReelle() ?? new \DateTimeImmutable();
        $stay->setJournees(max(1, (int) $admission->diff($sortie)->format('%a') + 1));

        if (isset($data['montantTotal'])) {
            $stay->setMontantTotal((float) $data['montantTotal']);
        }
        if (isset($data['avance'])) {
            $stay->setAvance((float) $data['avance']);
        }
        if (isset($data['quittanceNumero'])) {
            $stay->setQuittanceNumero((string) $data['quittanceNumero']);
        }
        if (isset($data['regle'])) {
            $stay->setRegle((bool) $data['regle']);
        }
        if ($stay->getMontantTotal() <= 0) {
            $tarif = $stay->getRoom()?->getTarifNuit() ?? $this->domain->ensureConfig($centre)->getTarifNuitDefaut();
            $stay->setMontantTotal(round(($tarif * $stay->getJournees()) + $stay->getTarifCommodites(), 2));
        }
        if ($stay->getBulletinNumero() === null || $stay->getBulletinNumero() === '') {
            $stay->setBulletinNumero(strtoupper('BS-' . date('Y') . '-' . str_pad((string) $stay->getId(), 5, '0', STR_PAD_LEFT)));
        }

        $stay->setStatut(match ($typeSortie) {
            Hospitalisation::SORTIE_DECES => Hospitalisation::STATUT_DECES,
            Hospitalisation::SORTIE_CONTRE_AVIS => Hospitalisation::STATUT_CONTRE_AVIS,
            default => Hospitalisation::STATUT_SORTI,
        });

        $bed = $stay->getBed();
        if ($bed instanceof HospitalBed) {
            $bed->setStatut(HospitalBed::STATUT_NETTOYAGE);
        }

        $this->domain->syncSearch($stay);
        $stay->touch();
        $this->domain->logEvent($stay, 'SORTIE', sprintf(
            'Sortie signée : %s. Bulletin %s.',
            HospitalisationService::SORTIES_LABELS[$typeSortie] ?? $typeSortie,
            (string) $stay->getBulletinNumero(),
        ), $user);
        $this->em->flush();

        $channels = $this->discharge->send($stay, $user);
        $this->em->flush();

        $this->notifyTeam($centre, $user, 'hospitalisation_sortie', 'Sortie signée', $this->stayLabel($stay), '/espace-etablissement/hospitalisations');

        return new JsonResponse([
            'sejour' => $this->domain->serialize($stay),
            'envoi' => $channels,
        ]);
    }

    #[Route('/api/hospitalisation/sejours/{id}/archiver', name: 'api_hospitalisation_stays_archive', methods: ['POST'])]
    public function archive(int $id, Request $request): JsonResponse
    {
        $centre = $this->requireManagerOrArchivist($request);
        $config = $this->domain->ensureConfig($centre);
        $stay = $this->resolveStay($id, $centre);
        $data = $request->toArray();
        $user = $this->currentUser();

        if (!in_array($stay->getStatut(), [Hospitalisation::STATUT_SORTI, Hospitalisation::STATUT_DECES, Hospitalisation::STATUT_CONTRE_AVIS], true)) {
            throw new BadRequestHttpException('Seuls les séjours clos peuvent être archivés.');
        }

        $cote = trim((string) ($data['cote'] ?? ''));
        if ($cote === '') {
            $cote = sprintf('%s/%d/%04d', $config->getPrefixeNumero(), (int) $stay->getDateAdmission()->format('Y'), $stay->getId());
        }

        $stay->setArchiveCote($cote)
            ->setArchiveStatut('ARCHIVE')
            ->setArchiveDate(new \DateTimeImmutable())
            ->setConservationJusquA((new \DateTimeImmutable())->modify('+' . $config->getConservationAnnees() . ' years'))
            ->setArchiviste($user)
            ->touch();

        $this->domain->logEvent($stay, 'ARCHIVAGE', 'Dossier transmis aux archives sous la cote ' . $cote . '.', $user);
        $this->em->flush();

        return new JsonResponse(['sejour' => $this->domain->serialize($stay)]);
    }

    #[Route('/api/hospitalisation/sejours/{id}/pret', name: 'api_hospitalisation_stays_loan', methods: ['POST'])]
    public function loan(int $id, Request $request): JsonResponse
    {
        $centre = $this->requireManagerOrArchivist($request);
        $stay = $this->resolveStay($id, $centre);
        $data = $request->toArray();
        $user = $this->currentUser();

        if ($stay->getArchiveStatut() !== 'ARCHIVE') {
            throw new BadRequestHttpException('Seuls les dossiers archivés peuvent être prêtés.');
        }

        $loan = (new HospitalisationPret())
            ->setHospitalisation($stay)
            ->setEmprunteurNom((string) ($data['emprunteurNom'] ?? ''))
            ->setEmprunteurService($data['emprunteurService'] ?? null)
            ->setEmprunteurContact($data['emprunteurContact'] ?? null)
            ->setMotif($data['motif'] ?? null)
            ->setEnregistrePar($user);

        if ($loan->getEmprunteurNom() === '') {
            throw new BadRequestHttpException('Indiquez le nom de l’emprunteur.');
        }
        if (!empty($data['dateRetourPrevue'])) {
            try {
                $loan->setDateRetourPrevue(new \DateTimeImmutable((string) $data['dateRetourPrevue']));
            } catch (\Throwable) {
                // Date facultative : on continue sans échéance.
            }
        }

        $stay->setArchiveStatut('PRETE');
        $this->em->persist($loan);
        $this->domain->logEvent($stay, 'PRETS', 'Dossier prêté à ' . $loan->getEmprunteurNom() . '.', $user);
        $this->em->flush();

        return new JsonResponse(['sejour' => $this->domain->serialize($stay), 'pret' => $this->serializeLoan($loan)], Response::HTTP_CREATED);
    }

    #[Route('/api/hospitalisation/prets/{id}/restitution', name: 'api_hospitalisation_loans_return', methods: ['POST'])]
    public function returnLoan(int $id, Request $request): JsonResponse
    {
        $this->requireManagerOrArchivist($request);
        $loan = $this->em->getRepository(HospitalisationPret::class)->find($id);
        if (!$loan instanceof HospitalisationPret) {
            throw new NotFoundHttpException('Prêt introuvable.');
        }
        $stay = $loan->getHospitalisation();
        if (!$stay instanceof Hospitalisation) {
            throw new NotFoundHttpException('Séjour associé introuvable.');
        }

        $loan->setStatut(HospitalisationPret::STATUT_RESTITUE)->setDateRetour(new \DateTimeImmutable());
        $stay->setArchiveStatut('ARCHIVE');
        $this->domain->logEvent($stay, 'RETOUR', 'Dossier restitué aux archives.', $this->currentUser());
        $this->em->flush();

        return new JsonResponse(['pret' => $this->serializeLoan($loan)]);
    }

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    /** @return array<string, mixed> */
    private function filters(Request $request): array
    {
        $keys = ['q', 'statut', 'service', 'modeEntree', 'typeSortie', 'archiveStatut', 'gardeMalade', 'soldeOuvert', 'dateFrom', 'dateTo', 'chambre', 'centre'];

        return array_intersect_key($request->query->all(), array_flip($keys));
    }

    /** @param array<string, mixed> $data */
    private function applyCaregiver(Hospitalisation $stay, array $data, HospitalisationConfig $config): void
    {
        $present = (bool) ($data['gardeMaladePresent'] ?? $stay->isGardeMaladePresent());
        if (!$config->isGardeMaladeAutorise()) {
            $present = false;
        }
        $stay->setGardeMaladePresent($present);

        if (array_key_exists('gardeMaladeNom', $data)) {
            $stay->setGardeMaladeNom($data['gardeMaladeNom'] !== null ? (string) $data['gardeMaladeNom'] : null);
        }
        if (array_key_exists('gardeMaladeLien', $data)) {
            $stay->setGardeMaladeLien($data['gardeMaladeLien'] !== null ? (string) $data['gardeMaladeLien'] : null);
        }
        if (array_key_exists('gardeMaladeTelephone', $data)) {
            $stay->setGardeMaladeTelephone($data['gardeMaladeTelephone'] !== null ? (string) $data['gardeMaladeTelephone'] : null);
        }
        if (isset($data['gardeMaladePresence'])) {
            $presence = (string) $data['gardeMaladePresence'];
            if ($presence === Hospitalisation::GARDE_PRESENCE_NUIT
                && !$config->isGardeMaladeNuitAutorisee()
                && $stay->getService()?->getGardeMaladeNuitAutorisee() !== true) {
                $presence = Hospitalisation::GARDE_PRESENCE_JOUR;
            }
            $stay->setGardeMaladePresence($presence);
        }
    }

    /** @param mixed $commodites @return float */
    private function commodityTotal(HospitalisationConfig $config, mixed $commodites): float
    {
        if (!is_array($commodites)) {
            return 0.0;
        }
        $catalog = [];
        foreach ($config->getCommodites() as $option) {
            if (is_array($option) && isset($option['code'])) {
                $catalog[(string) $option['code']] = (float) ($option['tarif'] ?? 0);
            }
        }
        $total = 0.0;
        foreach ($commodites as $item) {
            $code = is_array($item) ? (string) ($item['code'] ?? '') : (string) $item;
            $quantity = is_array($item) ? max(1, (int) ($item['quantite'] ?? 1)) : 1;
            $total += ($catalog[$code] ?? 0) * $quantity;
        }

        return round($total, 2);
    }

    /** @return array<string, mixed> */
    private function serializeConfig(HospitalisationConfig $config): array
    {
        return [
            'id' => $config->getId(),
            'centreId' => $config->getCentre()?->getId(),
            'prefixeNumero' => $config->getPrefixeNumero(),
            'devise' => $config->getDevise(),
            'tarifNuitDefaut' => $config->getTarifNuitDefaut(),
            'cautionDefaut' => $config->getCautionDefaut(),
            'conservationAnnees' => $config->getConservationAnnees(),
            'gardeMaladeAutorise' => $config->isGardeMaladeAutorise(),
            'gardeMaladeNuitAutorisee' => $config->isGardeMaladeNuitAutorisee(),
            'commodites' => $config->getCommodites(),
            'regles' => $config->getRegles(),
            'actif' => $config->isActif(),
            'updatedAt' => $config->getUpdatedAt()->format('c'),
        ];
    }

    /** @return array<string, mixed> */
    private function serializeService(HospitalService $service): array
    {
        return [
            'id' => $service->getId(),
            'code' => $service->getCode(),
            'nom' => $service->getNom(),
            'type' => $service->getType(),
            'ordre' => $service->getOrdre(),
            'actif' => $service->isActif(),
            'description' => $service->getDescription(),
            'responsable' => $service->getResponsable() !== null
                ? trim($service->getResponsable()->getPrenom() . ' ' . $service->getResponsable()->getNom())
                : null,
            'gardeMaladeNuitAutorisee' => $service->getGardeMaladeNuitAutorisee(),
        ];
    }

    /** @return array<string, mixed> */
    private function serializeRoom(HospitalRoom $room): array
    {
        return [
            'id' => $room->getId(),
            'serviceId' => $room->getService()?->getId(),
            'numero' => $room->getNumero(),
            'libelle' => $room->getLibelle(),
            'confort' => $room->getConfort(),
            'capacite' => $room->getCapacite(),
            'tarifNuit' => $room->getTarifNuit(),
            'equipements' => $room->getEquipements(),
            'actif' => $room->isActif(),
            'notes' => $room->getNotes(),
        ];
    }

    /** @return array<string, mixed> */
    private function serializeBed(HospitalBed $bed): array
    {
        return [
            'id' => $bed->getId(),
            'chambreId' => $bed->getRoom()?->getId(),
            'numero' => $bed->getNumero(),
            'statut' => $bed->getStatut(),
            'type' => $bed->getType(),
            'statutAt' => $bed->getStatutAt()->format('c'),
            'notes' => $bed->getNotes(),
        ];
    }

    /** @return list<array<string, mixed>> */
    private function serializeTree(HospitalisationConfig $config): array
    {
        $services = $this->em->getRepository(HospitalService::class)->findBy(['config' => $config], ['ordre' => 'ASC']);
        $rooms = $this->em->getRepository(HospitalRoom::class)->findBy(['service' => $services]);
        $beds = $this->em->getRepository(HospitalBed::class)->findBy(['room' => $rooms]);

        $bedsByRoom = [];
        foreach ($beds as $bed) {
            $bedsByRoom[$bed->getRoom()?->getId()][] = $this->serializeBed($bed);
        }
        $roomsByService = [];
        foreach ($rooms as $room) {
            $roomsByService[$room->getService()?->getId()][] = $this->serializeRoom($room) + ['lits' => $bedsByRoom[$room->getId()] ?? []];
        }

        return array_map(static function (HospitalService $service) use ($roomsByService): array {
            $serialized = [
                'id' => $service->getId(),
                'code' => $service->getCode(),
                'nom' => $service->getNom(),
                'type' => $service->getType(),
                'ordre' => $service->getOrdre(),
                'actif' => $service->isActif(),
            ];

            return $serialized + ['chambres' => $roomsByService[$service->getId()] ?? []];
        }, $services);
    }

    /** @return list<array<string, mixed>> */
    private function serializeLoans(Hospitalisation $stay): array
    {
        $loans = $this->em->getRepository(HospitalisationPret::class)->findBy(
            ['hospitalisation' => $stay],
            ['dateSortie' => 'DESC'],
            50,
        );

        return array_map(fn (HospitalisationPret $loan) => $this->serializeLoan($loan), $loans);
    }

    /** @return array<string, mixed> */
    private function serializeLoan(HospitalisationPret $loan): array
    {
        return [
            'id' => $loan->getId(),
            'emprunteurNom' => $loan->getEmprunteurNom(),
            'emprunteurService' => $loan->getEmprunteurService(),
            'motif' => $loan->getMotif(),
            'statut' => $loan->getStatut(),
            'dateSortie' => $loan->getDateSortie()->format('c'),
            'dateRetourPrevue' => $loan->getDateRetourPrevue()?->format('c'),
            'dateRetour' => $loan->getDateRetour()?->format('c'),
        ];
    }

    private function stayLabel(Hospitalisation $stay): string
    {
        $patient = $stay->getPatient();
        $name = $patient !== null ? trim($patient->getPrenom() . ' ' . $patient->getNom()) : 'Patient non identifié';

        return $stay->getNumero() . ' · ' . $name . ' · ' . ($stay->getService()?->getNom() ?? 'service à attribuer');
    }

    private function notifyTeam(CentreDeSante $centre, User $exclude, string $type, string $title, string $body, string $link): void
    {
        foreach ($this->equipe->findActiveByCentre($centre->getId()) as $member) {
            $user = $member->getUser();
            if (!$user instanceof User || $user->getId() === $exclude->getId()) {
                continue;
            }
            $this->notifications->create($user, $type, $title, $body, $link, [
                'tag' => $type . '-' . $centre->getId(),
                'url' => $link,
                'requireInteraction' => false,
            ]);
        }
    }
}
