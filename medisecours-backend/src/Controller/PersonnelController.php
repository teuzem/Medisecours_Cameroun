<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\DocumentValidation;
use App\Entity\EtablissementEquipe;
use App\Entity\OrdonnancePharmacie;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\SigneVitaux;
use App\Entity\SoinAdministre;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Repository\CentreDeSanteRepository;
use App\Repository\DossierMedicalRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Repository\UserRepository;
use App\Service\NotificationService;
use App\Service\SchemaSelfHeal;
use App\Service\PdfGeneratorService;
use App\Service\SecureDocumentMime;
use App\Service\UserSerializer;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Circuit « personnels d'établissement » (hors médecins).
 *
 *  - POST /api/personnel/register             : inscription (pièces + établissement),
 *  - GET  /api/personnel/moi                  : profil + statut de validation,
 *  - POST /api/personnel/documents            : dépôt (ou dépôt) d'une pièce,
 *  - GET  /api/personnel/dashboard            : indicateurs du poste,
 *  - GET  /api/personnel/patients             : recherche patient (réception),
 *  - POST /api/personnel/dossiers             : admission (dossier + signes vitaux),
 *  - GET  /api/personnel/dossiers             : liste des dossiers,
 *  - GET  /api/personnel/dossiers/{id}        : dossier + herodates.
 */
class PersonnelController extends AbstractController
{
    use PersonnelAccessTrait;

    public const TYPES_DOCUMENTS = DocumentValidation::TYPES;

    private const DOCUMENT_MAX_BYTES = 3_145_728; // 3 Mo

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly UserRepository $users,
        private readonly CentreDeSanteRepository $centres,
        private readonly DossierMedicalRepository $dossiers,
        private readonly NotificationService $notifications,
        private readonly UserSerializer $userSerializer,
        private readonly MessageBusInterface $messageBus,
        private readonly PdfGeneratorService $pdfGenerator,
        private readonly SchemaSelfHeal $schemaSelfHeal,
        private readonly \App\Service\EmailVerificationService $emailVerificationService,
        private readonly SecureDocumentMime $secureMime,
        #[Autowire(service: 'limiter.auth_register')]
        private readonly RateLimiterFactory $registerLimiter,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    // Inscription

    /**
     * POST /api/personnel/register
     *
     * body: { email, password, nom, prenom, telephone, typePersonnel,
     *         etablissementId, fonction?, numeroOrdre?,
     *         documents: [{ typeDocument, titre?, fichierData }] }
     */
    #[Route('/api/personnel/register', name: 'api_personnel_register', methods: ['POST'])]
    public function register(Request $request, UserPasswordHasherInterface $passwordHasher): JsonResponse
    {
        $limiter = $this->registerLimiter->create($request->getClientIp());
        if (!$limiter->consume(1)->isAccepted()) {
            return new JsonResponse(
                ['error' => 'Trop de créations de compte. Réessayez dans une heure.'],
                Response::HTTP_TOO_MANY_REQUESTS
            );
        }

        $data = $request->toArray();

        $email = strtolower(trim((string) ($data['email'] ?? '')));
        $password = (string) ($data['password'] ?? '');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return new JsonResponse(['error' => 'Adresse email invalide.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        if (!preg_match('/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/', $password)) {
            return new JsonResponse([
                'error' => 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        if ($this->users->findOneBy(['email' => $email])) {
            return new JsonResponse(['error' => 'Un compte existe déjà avec cet email.'], Response::HTTP_CONFLICT);
        }

        $typePersonnel = strtoupper(trim((string) ($data['typePersonnel'] ?? '')));
        if (!in_array($typePersonnel, PersonnelSante::TYPES, true)) {
            return new JsonResponse(['error' => 'Type de personnel invalide.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $etablissementId = filter_var($data['etablissementId'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($etablissementId === false || $etablissementId === null) {
            return new JsonResponse(['error' => 'L\'établissement de rattachement est obligatoire.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $centre = $this->centres->find($etablissementId);
        if (!$centre instanceof CentreDeSante) {
            return new JsonResponse(['error' => 'Établissement introuvable.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $documents = $data['documents'] ?? [];
        if (!is_array($documents) || $documents === []) {
            return new JsonResponse(['error' => 'Au moins une pièce justificative est requise.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user = (new PersonnelSante())
            ->setTypePersonnel($typePersonnel)
            ->setEtablissement($centre)
            ->setStatutValidation(PersonnelSante::VALIDATION_EN_ATTENTE);
        $user->setEmail($email);
        $user->setPassword($passwordHasher->hashPassword($user, $password));
        if (isset($data['nom'])) {
            $user->setNom((string) $data['nom']);
        }
        if (isset($data['prenom'])) {
            $user->setPrenom((string) $data['prenom']);
        }
        if (isset($data['telephone'])) {
            $user->setTelephone((string) $data['telephone']);
        }
        if (isset($data['fonction'])) {
            $user->setFonction(trim((string) $data['fonction']));
        }
        if (isset($data['numeroOrdre'])) {
            $user->setNumeroOrdre(trim((string) $data['numeroOrdre']));
        }

        $documentEntities = [];
        foreach ($documents as $raw) {
            if (!is_array($raw)) {
                continue;
            }
            $typeDocument = strtoupper(trim((string) ($raw['typeDocument'] ?? '')));
            if (!in_array($typeDocument, self::TYPES_DOCUMENTS, true)) {
                return new JsonResponse(['error' => 'Type de document invalide : '.$typeDocument], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            $fichierData = trim((string) ($raw['fichierData'] ?? ''));
            if ($fichierData === '') {
                return new JsonResponse(['error' => 'Chaque pièce doit être une image encodée en base64.'], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            if (strlen($fichierData) > self::DOCUMENT_MAX_BYTES) {
                return new JsonResponse(['error' => 'La pièce « '.$typeDocument.' » dépasse la taille maximale de 3 Mo.'], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            $normalized = $this->secureMime->normalizeDataUrl($fichierData);
            if ($normalized === null) {
                return new JsonResponse(['error' => 'Format de pièce refusé. Utilisez un JPEG, un PNG, un WebP ou un PDF.'], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            $documentEntities[] = (new DocumentValidation())
                ->setPersonnel($user)
                ->setTypeDocument($typeDocument)
                ->setTitre(isset($raw['titre']) ? trim((string) $raw['titre']) : null)
                ->setOriginalName($typeDocument)
                ->setFichierData($normalized)
                ->setStatut(DocumentValidation::STATUT_EN_ATTENTE);
        }
        if ($documentEntities === []) {
            return new JsonResponse(['error' => 'Aucune pièce valide reçue.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $membership = (new EtablissementEquipe())
            ->setEtablissement($centre)
            ->setUser($user)
            ->setRole(PersonnelSante::ROLE_EQUIPE_MAP[$typePersonnel])
            ->setStatut('INVITE')
            ->setInvitePar($user)
            ->setUpdatedAt(new \DateTimeImmutable());

        $connection = $this->em->getConnection();
        $connection->beginTransaction();
        try {
            $this->em->persist($user);
            foreach ($documentEntities as $document) {
                $this->em->persist($document);
            }
            $this->em->persist($membership);
            $this->em->flush();
            $connection->commit();
        } catch (\Throwable) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            return new JsonResponse(['error' => 'Impossible de finaliser l\'inscription pour le moment.'], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        $this->notifyManagersOfCentre($centre, 'Nouvelle demande de personnel', sprintf(
            '%s %s (%s) demande à rejoindre l\'établissement.',
            $user->getNom() ?? '',
            $user->getPrenom() ?? '',
            $typePersonnel
        ), '/espace-etablissement');

        return new JsonResponse([
            'message' => 'Demande enregistrée. Elle sera examinée par un manager de l\'établissement.',
            'user' => $this->userSerializer->serialize($user),
            'statutValidation' => $user->getStatutValidation(),
        ], Response::HTTP_CREATED);
    }

    // Profil

    /**
     * GET /api/personnel/moi
     */
    #[Route('/api/personnel/moi', name: 'api_personnel_moi', methods: ['GET'])]
    public function moi(): JsonResponse
    {
        $user = $this->requireUser();
        if (!$user instanceof PersonnelSante) {
            throw new AccessDeniedHttpException('Accès réservé au personnel d\'établissement.');
        }

        $membership = $user->getEtablissement()
            ? $this->equipe->findActiveMember($user, $user->getEtablissement())
            : null;

        return new JsonResponse([
            'user' => $this->userSerializer->serialize($user),
            'typePersonnel' => $user->getTypePersonnel(),
            'fonction' => $user->getFonction(),
            'numeroOrdre' => $user->getNumeroOrdre(),
            'statutValidation' => $user->getStatutValidation(),
            'validationMotif' => $user->getValidationMotif(),
            'etablissement' => $user->getEtablissement() ? [
                'id' => $user->getEtablissement()->getId(),
                'nom' => $user->getEtablissement()->getNom(),
                'ville' => $user->getEtablissement()->getVille(),
                'verificationStatut' => $user->getEtablissement()->getVerificationStatut(),
            ] : null,
            'equipeStatut' => $membership?->getStatut(),
            'documents' => array_map(
                fn (DocumentValidation $d): array => self::serializeDocument($d),
                $this->em->getRepository(DocumentValidation::class)->findBy(['personnel' => $user], ['createdAt' => 'DESC'])
            ),
        ]);
    }

    // Dépôt de pièce

    /**
     * POST /api/personnel/documents
     * body: { typeDocument, titre?, fichierData }
     */
    #[Route('/api/personnel/documents', name: 'api_personnel_documents', methods: ['POST'])]
    public function addDocument(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        if (!$user instanceof PersonnelSante) {
            throw new AccessDeniedHttpException('Accès réservé au personnel d\'établissement.');
        }
        if ($user->getStatutValidation() === PersonnelSante::VALIDATION_VALIDE) {
            throw new BadRequestHttpException('Vos pièces sont déjà validées.');
        }

        $data = $request->toArray();
        $typeDocument = strtoupper(trim((string) ($data['typeDocument'] ?? '')));
        $fichierData = trim((string) ($data['fichierData'] ?? ''));
        if (!in_array($typeDocument, self::TYPES_DOCUMENTS, true)) {
            throw new BadRequestHttpException('Type de document invalide.');
        }
        if ($fichierData === '') {
            throw new BadRequestHttpException('La pièce doit être une image encodée en base64.');
        }
        if (strlen($fichierData) > self::DOCUMENT_MAX_BYTES) {
            throw new BadRequestHttpException('La pièce dépasse la taille maximale de 3 Mo.');
        }
        $normalized = $this->secureMime->normalizeDataUrl($fichierData);
        if ($normalized === null) {
            throw new BadRequestHttpException('Format de pièce refusé. Utilisez un JPEG, un PNG, un WebP ou un PDF.');
        }

        if ($user->getStatutValidation() === PersonnelSante::VALIDATION_REJETE) {
            $user->setStatutValidation(PersonnelSante::VALIDATION_EN_ATTENTE)->setValidationMotif(null);
        }

        $document = (new DocumentValidation())
            ->setPersonnel($user)
            ->setTypeDocument($typeDocument)
            ->setTitre(isset($data['titre']) ? trim((string) $data['titre']) : null)
            ->setOriginalName($typeDocument)
            ->setFichierData($normalized)
            ->setStatut(DocumentValidation::STATUT_EN_ATTENTE);
        $this->em->persist($document);
        $this->em->flush();

        if ($user->getEtablissement()) {
            $this->notifyManagersOfCentre(
                $user->getEtablissement(),
                'Nouvelle pièce de personnel',
                sprintf('%s %s a déposé une pièce (%s).', $user->getNom() ?? '', $user->getPrenom() ?? '', $typeDocument),
                '/espace-etablissement'
            );
        }

        return new JsonResponse(['document' => self::serializeDocument($document)], Response::HTTP_CREATED);
    }

    // Tableau de bord poste

    /**
     * GET /api/personnel/dashboard
     */
    #[Route('/api/personnel/dashboard', name: 'api_personnel_dashboard', methods: ['GET'])]
    public function dashboard(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $centre = $personnel->getEtablissement();
        // Le tableau de bord lit des colonnes de suivi ajoutées après coup :
        // sur un schéma partiellement appliqué, il se répare lui-même.
        $this->schemaSelfHeal->ensureWriteSchema('dashboard');

        $today = new \DateTimeImmutable('today');
        $stats = match ($personnel->getTypePersonnel()) {
            PersonnelSante::TYPE_RECEPTIONNISTE => $this->receptionDashboard($centre, $today),
            PersonnelSante::TYPE_INFIRMIER => $this->careDashboard($centre, $today),
            PersonnelSante::TYPE_AIDE_SOIGNANT => $this->nursingDashboard($centre, $today),
            PersonnelSante::TYPE_SAGE_FEMME => $this->materniteDashboard($centre, $today),
            PersonnelSante::TYPE_PHARMACIEN => $this->pharmacyDashboard($centre, $today),
            PersonnelSante::TYPE_AMBULANCIER => $this->ambulanceDashboard($centre, $today),
            PersonnelSante::TYPE_TECHNICIEN_LABO => $this->specialisedDashboard($centre, $today),
            PersonnelSante::TYPE_MANIPULATEUR_RADIO => $this->imagerieDashboard($centre, $today),
            PersonnelSante::TYPE_ARCHIVISTE => $this->archivesDashboard($centre, $today),
            default => [],
        };

        return new JsonResponse([
            'typePersonnel' => $personnel->getTypePersonnel(),
            'etablissement' => ['id' => $centre->getId(), 'nom' => $centre->getNom()],
            'stats' => $stats,
            // Séries et répartitions pour les graphiques du tableau de bord.
            'activite' => $this->activiteDashboard($centre),
            'dossiers' => $this->dossiersDashboard($centre),
            'notation' => [
                'noteMoyenne' => $personnel->getNoteMoyenne(),
                'totalAvis' => $personnel->getTotalAvis(),
                'distribution' => $this->em->getRepository(\App\Entity\AvisPersonnel::class)
                    ->getNoteDistribution($personnel),
            ],
            'identite' => [
                'id' => (string) $personnel->getId(),
                'photoProfil' => $personnel->getPhotoProfil(),
                'photoCouverture' => $personnel->getPhotoCouverture(),
                'fonction' => $personnel->getFonction(),
                'numeroOrdre' => $personnel->getNumeroOrdre(),
                'nom' => $personnel->getNom(),
                'prenom' => $personnel->getPrenom(),
            ],
        ]);
    }

    /**
     * Activité des 14 derniers jours : admissions, soins, consultations et
     * actes de pharmacie, par jour. Alimente les graphiques du tableau de bord.
     */
    private function activiteDashboard(CentreDeSante $centre): array
    {
        $debut = new \DateTimeImmutable('-13 days');
        $series = [];
        for ($i = 0; $i < 14; ++$i) {
            $jour = $debut->modify('+'.$i.' days');
            $series[$jour->format('Y-m-d')] = [
                'date' => $jour->format('Y-m-d'),
                'admissions' => 0,
                'soins' => 0,
                'consultations' => 0,
                'pharmacie' => 0,
            ];
        }

        $compter = static function (array &$series, iterable $dates, string $cle): void {
            foreach ($dates as $date) {
                $jour = match (true) {
                    $date instanceof \DateTimeInterface => $date->format('Y-m-d'),
                    is_string($date) && $date !== '' => substr($date, 0, 10),
                    default => null,
                };
                if ($jour !== null && isset($series[$jour])) {
                    ++$series[$jour][$cle];
                }
            }
        };

        $admissions = $this->em->getRepository(DossierMedical::class)->createQueryBuilder('d')
            ->select('d.createdAt')
            ->where('d.centre = :centre')
            ->setParameter('centre', $centre)
            ->andWhere('d.createdAt >= :debut')
            ->setParameter('debut', $debut)
            ->getQuery()
            ->getScalarResult();
        $compter($series, array_column($admissions, 'createdAt'), 'admissions');

        $soins = $this->em->getRepository(\App\Entity\SoinAdministre::class)->createQueryBuilder('s')
            ->select('s.createdAt', 's.realisedAt')
            ->join('s.dossier', 'd')
            ->where('d.centre = :centre')
            ->setParameter('centre', $centre)
            ->getQuery()
            ->getArrayResult();
        $compter($series, array_column($soins, 'realisedAt'), 'soins');
        $compter($series, array_column($soins, 'createdAt'), 'soins');

        $consultations = $this->em->getRepository(\App\Entity\Consultation::class)->createQueryBuilder('c')
            ->select('c.createdAt')
            ->where('c.etablissement = :centre')
            ->setParameter('centre', $centre)
            ->andWhere('c.createdAt >= :debut')
            ->setParameter('debut', $debut)
            ->getQuery()
            ->getScalarResult();
        $compter($series, array_column($consultations, 'createdAt'), 'consultations');

        $pharmacie = $this->em->getRepository(\App\Entity\OrdonnancePharmacie::class)->createQueryBuilder('o')
            ->select('o.createdAt')
            ->where('o.centre = :centre')
            ->setParameter('centre', $centre)
            ->andWhere('o.createdAt >= :debut')
            ->setParameter('debut', $debut)
            ->getQuery()
            ->getScalarResult();
        $compter($series, array_column($pharmacie, 'createdAt'), 'pharmacie');

        return array_values($series);
    }

    /**
     * Répartition des dossiers de l'établissement : statut et nombre de visites.
     */
    private function dossiersDashboard(CentreDeSante $centre): array
    {
        $dossiers = $this->dossiers->searchByCentre($centre, null, 2000);

        $statuts = [DossierMedical::STATUT_OUVERT => 0, DossierMedical::STATUT_CLOS => 0];
        $visites = 0;
        foreach ($dossiers as $row) {
            $dossier = $row['dossier'];
            $statuts[$dossier->getStatut()] = ($statuts[$dossier->getStatut()] ?? 0) + 1;
            $visites += $dossier->getNombreVisites();
        }

        return [
            'statuts' => $statuts,
            'total' => count($dossiers),
            'visites' => $visites,
        ];
    }

    /**
     * Tableau de bord de l'ambulancier : prises en charge SOS et Interventions.
     */
    private function ambulanceDashboard(CentreDeSante $centre, \DateTimeImmutable $today): array
    {
        $demandes = $this->em->getRepository(\App\Entity\DemandeSos::class)->createQueryBuilder('d')
            ->where('d.etablissement = :centre')
            ->setParameter('centre', $centre)
            ->getQuery()
            ->getResult();

        $statuts = [];
        $jour = 0;
        foreach ($demandes as $demande) {
            $statut = $demande->getStatut();
            $statuts[$statut] = ($statuts[$statut] ?? 0) + 1;
            if ($demande->getCreatedAt()?->format('Y-m-d') === $today->format('Y-m-d')) {
                ++$jour;
            }
        }

        return ['sos' => $statuts, 'interventionsJour' => $jour];
    }

    // Patients (recherche accueil)

    /**
     * GET /api/personnel/patients?q=
     *
     * Sans q : liste immédiate des patients affiliés à l'établissement.
     * Avec q : recherche sur tous les patients de la plateforme, avec le
     * dossier du centre déjà ouvert lorsqu'il existe.
     */
    #[Route('/api/personnel/patients', name: 'api_personnel_patients', methods: ['GET'])]
    public function searchPatients(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_ACCUEIL, 'Recherche patient réservée à l\'accueil et aux soignants.');

        $centre = $personnel->getEtablissement();
        $this->schemaSelfHeal->ensureWriteSchema('recherche_patients');
        $query = trim((string) $request->query->get('q', ''));

        // Sans requête : patients déjà affiliés au centre (dossiers existants),
        // triés par dernière visite. Une seule requête, sans N+1. Le tri
        // final est refait en PHP (la fusion COALESCE(derniereVisiteAt,
        // createdAt) en DQL dépend du moteur ; l'ordre correct est
        // garanti ici, le LIMIT s'applique ensuite après tri).
        if ($query === '') {
            $dossiers = $this->em->getRepository(DossierMedical::class)->createQueryBuilder('d')
                ->addSelect('p')
                ->leftJoin('d.patient', 'p')
                ->where('d.centre = :centre')
                ->setParameter('centre', $centre)
                ->orderBy('d.createdAt', 'DESC')
                ->getQuery()
                ->getResult();

            usort($dossiers, static function ($a, $b): int {
                $a = $a instanceof DossierMedical ? $a : null;
                $b = $b instanceof DossierMedical ? $b : null;
                $left = $a?->getDerniereVisiteAt() ?? $a?->getCreatedAt();
                $right = $b?->getDerniereVisiteAt() ?? $b?->getCreatedAt();
                if ($left === $right) {
                    return 0;
                }
                if ($left === null) return 1;
                if ($right === null) return -1;
                return $right <=> $left;
            });
            $dossiers = array_slice($dossiers, 0, 120);

            $affiliated = [];
            foreach ($dossiers as $dossier) {
                if (!$dossier instanceof DossierMedical || !$dossier->getPatient() instanceof Patient) {
                    continue;
                }
                $affiliated[] = $dossier->getPatient();
            }
            $maternite = $this->materniteFlags($affiliated);

            $patients = [];
            foreach ($dossiers as $dossier) {
                if (!$dossier instanceof DossierMedical || !$dossier->getPatient() instanceof Patient) {
                    continue;
                }
                $patients[] = self::serializePatientSearch($dossier->getPatient(), $dossier, $maternite[(string) $dossier->getPatient()->getId()] ?? null);
            }

            return new JsonResponse([
                'patients' => $patients,
                'total' => count($patients),
                'scope' => 'etablissement',
            ]);
        }

        // Recherche plateforme : une requête patients + une requête dossiers
        // pour rattacher les affiliations du centre, sans boucle en base.
        $patients = $this->users->createQueryBuilder('u')
            ->where('u INSTANCE OF App\Entity\Patient')
            ->andWhere('LOWER(u.nom) LIKE :q OR LOWER(u.prenom) LIKE :q OR LOWER(u.email) LIKE :q OR u.telephone LIKE :q')
            ->setParameter('q', '%'.mb_strtolower($query).'%')
            ->orderBy('u.nom', 'ASC')
            ->addOrderBy('u.prenom', 'ASC')
            ->setMaxResults(40)
            ->getQuery()
            ->getResult();

        $dossiers = [];
        if ($patients !== []) {
            $rows = $this->em->getRepository(DossierMedical::class)->createQueryBuilder('d')
                ->where('d.centre = :centre')
                ->andWhere('d.patient IN (:patients)')
                ->setParameter('centre', $centre)
                ->setParameter('patients', $patients)
                ->getQuery()
                ->getResult();
            foreach ($rows as $dossier) {
                if (!$dossier instanceof DossierMedical || !$dossier->getPatient() instanceof Patient) {
                    continue;
                }
                $dossiers[(string) $dossier->getPatient()->getId()] = $dossier;
            }
        }

        $maternite = $this->materniteFlags($patients);

        return new JsonResponse([
            'patients' => array_map(
                fn (Patient $patient): array => self::serializePatientSearch(
                    $patient,
                    $dossiers[(string) $patient->getId()] ?? null,
                    $maternite[(string) $patient->getId()] ?? null
                ),
                $patients
            ),
            'total' => count($patients),
            'scope' => 'plateforme',
        ]);
    }

    /**
     * Signalement maternité pour la réception : une patiente est signalée
     * « enceinte » si elle a déclaré sa grossesse ou si un suivi est ouvert
     * (statut SUIVI) ; « mère de bébé » si un accouchement a été enregistré
     * dans les 24 derniers mois (suivi postnatal et vaccinations du
     * nourrisson). Une seule requête batch, sans N+1.
     *
     * @param array<int, Patient> $patients
     *
     * @return array<string, array{enceinte: bool, ddr: ?string, dpa: ?string, statutGrossesse: ?string, dateAccouchement: ?string, mereBebe: bool}>
     */
    private function materniteFlags(array $patients): array
    {
        $patients = array_values(array_filter(
            $patients,
            static fn ($patient): bool => $patient instanceof Patient
        ));
        if ($patients === []) {
            return [];
        }

        $grossesses = $this->em->getRepository(\App\Entity\Grossesse::class)
            ->createQueryBuilder('g')
            ->where('g.patient IN (:patients)')
            ->setParameter('patients', $patients)
            ->getQuery()
            ->getResult();

        $byPatient = [];
        foreach ($grossesses as $grossesse) {
            if (!$grossesse instanceof \App\Entity\Grossesse) {
                continue;
            }
            $pid = (string) ($grossesse->getPatient()?->getId() ?? '');
            if ($pid === '') {
                continue;
            }
            $byPatient[$pid][] = $grossesse;
        }

        $limit = new \DateTimeImmutable('-2 years');
        $flags = [];
        foreach ($patients as $patient) {
            $pid = (string) $patient->getId();
            $suivi = null;
            $accouchement = null;
            foreach ($byPatient[$pid] ?? [] as $grossesse) {
                if ($grossesse->getStatut() === \App\Entity\Grossesse::STATUT_SUIVI) {
                    // Un suivi ouvert prime : la date d'accouchement prévue la plus proche est conservée.
                    if ($suivi === null || $grossesse->getDpa() < $suivi->getDpa()) {
                        $suivi = $grossesse;
                    }
                } elseif ($grossesse->getDateAccouchement() !== null && $grossesse->getDateAccouchement() >= $limit) {
                    if ($accouchement === null || $grossesse->getDateAccouchement() > $accouchement->getDateAccouchement()) {
                        $accouchement = $grossesse;
                    }
                }
            }

            $flags[$pid] = [
                'enceinte' => (bool) $patient->getGrossesseDeclaree() || $suivi !== null,
                'ddr' => $patient->getGrossesseDeclareeDdr()?->format('Y-m-d') ?? $suivi?->getDdr()?->format('Y-m-d'),
                'dpa' => $suivi?->getDpa()?->format('Y-m-d'),
                'statutGrossesse' => $suivi?->getStatut() ?? $accouchement?->getStatut(),
                'dateAccouchement' => $accouchement?->getDateAccouchement()?->format(\DateTimeInterface::RFC3339),
                'mereBebe' => $accouchement !== null,
            ];
        }

        return $flags;
    }

    /**
     * Signalement par défaut (patient sans suivi maternité enregistré) :
     * seule la déclaration de la patiente est prise en compte.
     *
     * @return array{enceinte: bool, ddr: ?string, dpa: ?string, statutGrossesse: ?string, dateAccouchement: ?string, mereBebe: bool}
     */
    private static function materniteDefault(Patient $patient): array
    {
        return [
            'enceinte' => (bool) $patient->getGrossesseDeclaree(),
            'ddr' => $patient->getGrossesseDeclareeDdr()?->format('Y-m-d'),
            'dpa' => null,
            'statutGrossesse' => null,
            'dateAccouchement' => null,
            'mereBebe' => false,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function serializePatientSearch(Patient $patient, ?DossierMedical $dossier = null, ?array $maternite = null): array
    {
        return [
            'id' => (string) $patient->getId(),
            'nom' => $patient->getNom(),
            'prenom' => $patient->getPrenom(),
            'email' => $patient->getEmail(),
            'telephone' => $patient->getTelephone(),
            'photoProfil' => $patient->getPhotoProfil(),
            'dossierId' => $dossier?->getId(),
            'dossierNumero' => $dossier?->getNumero(),
            'dossierStatut' => $dossier?->getStatut(),
            'nombreVisites' => $dossier?->getNombreVisites() ?? 0,
            'derniereVisiteAt' => $dossier?->getDerniereVisiteAt()?->format(\DateTimeInterface::RFC3339),
            'dossierCreeLe' => $dossier?->getCreatedAt()->format(\DateTimeInterface::RFC3339),
            'maternite' => $maternite ?? self::materniteDefault($patient),
        ];
    }

    // Dossiers (accueil)

    /**
     * GET /api/personnel/dossiers?q=&page=1
     */
    #[Route('/api/personnel/dossiers', name: 'api_personnel_dossiers', methods: ['GET'])]
    public function listDossiers(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_DOSSIER_LECTURE, 'Liste des dossiers réservée aux rôles du circuit patient.');
        $centre = $personnel->getEtablissement();
        $this->schemaSelfHeal->ensureWriteSchema('dossiers_list');
        $query = trim((string) $request->query->get('q', ''));
        $page = max(1, (int) $request->query->get('page', 1));
        $perPage = 20;

        $rows = $this->dossiers->searchByCentre($centre, $query !== '' ? $query : null, 200);
        $slice = array_slice($rows, ($page - 1) * $perPage, $perPage);
        $maternite = $this->materniteFlags(array_column($slice, 'patient'));

        return new JsonResponse([
            'total' => count($rows),
            'page' => $page,
            'perPage' => $perPage,
            'dossiers' => array_map(
                static fn (array $row): array => self::serializeDossier(
                    $row['dossier'],
                    $row['patient'],
                    is_object($row['patient']) ? ($maternite[(string) $row['patient']->getId()] ?? null) : null
                ),
                $slice
            ),
        ]);
    }

    /**
     * POST /api/personnel/dossiers
     *
     * Admission : ouvre (ou réutilise) le dossier du patient pour l'établissement,
     * enregistre les constantes vitales et écrit les événements ACCUEIL +
     * SIGNE_VITAUX dans l'herodates.
     *
     * body: { patientId, motifs?, signesVitaux: { ... } }
     */
    #[Route('/api/personnel/dossiers', name: 'api_personnel_dossier_admission', methods: ['POST'])]
    public function admitPatient(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_ACCUEIL, 'Admission réservée à l\'accueil et aux soignants.');

        $centre = $personnel->getEtablissement();
        // Le chemin d'écriture (dossier + événements + constantes) doit
        // s'auto-réparer sur une base au schéma partiellement appliqué.
        $this->schemaSelfHeal->ensureWriteSchema('admission');
        $data = $request->toArray();

        $patientId = (string) ($data['patientId'] ?? '');
        $patient = $this->em->getRepository(Patient::class)->find($patientId);
        if (!$patient instanceof Patient) {
            throw new NotFoundHttpException('Patient introuvable.');
        }

        $connection = $this->em->getConnection();
        $connection->beginTransaction();
        $wasReopened = false;
        try {
            $dossier = $this->dossiers->findOneByCentrePatient($centre, $patient);
            $isNew = $dossier === null;
            if ($isNew) {
                $dossier = (new DossierMedical())
                    ->setCentre($centre)
                    ->setPatient($patient)
                    ->setOpenedBy($personnel);
                $this->em->persist($dossier);
                $this->em->flush();
            } elseif ($dossier->getStatut() === DossierMedical::STATUT_CLOS) {
                // Une nouvelle admission rouvre le dossier clôturé : la
                // prise en charge reste possible depuis l'accueil.
                $dossier->setStatut(DossierMedical::STATUT_OUVERT)->setClosedAt(null);
                $wasReopened = true;
            }

            // Une admission/consultation compte comme une visite du patient :
            // le compteur de suivi et la date de dernière visite doivent
            // refléter la réalité (sinon le tableau de bord affiche toujours
            // zéro visite).
            $dossier
                ->setNombreVisites($dossier->getNombreVisites() + 1)
                ->setDerniereVisiteAt(new \DateTimeImmutable());

            $this->em->persist((new DossierEvenement())
                ->setDossier($dossier)
                ->setPatient($patient)
                ->setCentre($centre)
                ->setType(DossierEvenement::TYPE_ACCUEIL)
                ->setTitre($wasReopened ? 'Réouverture du dossier - admission' : ($isNew ? 'Ouverture du dossier - admission' : 'Passage à l\'accueil'))
                ->setDetails(['motifs' => $data['motifs'] ?? null, 'nouveau' => $isNew, 'reouverture' => $wasReopened])
                ->setAuteur($personnel));

            $signesRaw = is_array($data['signesVitaux'] ?? null) ? $data['signesVitaux'] : [];
            $signes = null;
            if ($signesRaw !== []) {
                $signes = (new SigneVitaux())
                    ->setDossier($dossier)
                    ->setPatient($patient)
                    ->setCentre($centre)
                    ->setSaisiPar($personnel)
                    ->setAgeAns(self::toIntOrNull($signesRaw['ageAns'] ?? null))
                    ->setPoidsKg(self::toFloatOrNull($signesRaw['poidsKg'] ?? null))
                    ->setTailleCm(self::toFloatOrNull($signesRaw['tailleCm'] ?? null))
                    ->setTemperatureC(self::toFloatOrNull($signesRaw['temperatureC'] ?? null))
                    ->setTensionArterialeGauche(isset($signesRaw['tensionArterialeGauche']) ? trim((string) $signesRaw['tensionArterialeGauche']) : null)
                    ->setTensionArterialeDroite(isset($signesRaw['tensionArterialeDroite']) ? trim((string) $signesRaw['tensionArterialeDroite']) : null)
                    ->setPoulsParMin(self::toIntOrNull($signesRaw['poulsParMin'] ?? null))
                    ->setSpo2(self::toIntOrNull($signesRaw['spo2'] ?? null))
                    ->setGlycemieMmol(self::toFloatOrNull($signesRaw['glycemieMmol'] ?? null))
                    ->setNotes(isset($signesRaw['notes']) ? trim((string) $signesRaw['notes']) : null);
                $this->em->persist($signes);

                $this->em->persist((new DossierEvenement())
                    ->setDossier($dossier)
                    ->setPatient($patient)
                    ->setCentre($centre)
                    ->setType(DossierEvenement::TYPE_SIGNE_VITAUX)
                    ->setTitre('Constantes vitales enregistrées')
                    ->setDetails($signes->toSummaryArray())
                    ->setAuteur($personnel));
            }

            $this->em->flush();
            $connection->commit();
        } catch (\Throwable $e) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            // La cause réelle (SQLSTATE, message Doctrine) doit être visible
            // dans les logs, pas seulement dans un générique 400.
            error_log(sprintf('[medisecours] admettre patient %s -> %s: %s', $patientId, $e::class, $e->getMessage()));

            throw new BadRequestHttpException('Impossible d\'enregistrer l\'admission pour le moment.');
        }

        $this->publishDossier($personnel, $dossier, DossierEvenement::TYPE_ACCUEIL, 0);

        $maternite = $this->materniteFlags([$patient]);

        return new JsonResponse([
            'dossier' => self::serializeDossier($dossier, $patient, $maternite[(string) $patient->getId()] ?? null),
            'signesVitaux' => $signes?->toSummaryArray(),
            'ouvert' => $isNew,
            'reouvert' => $wasReopened,
        ], Response::HTTP_CREATED);
    }

    /**
     * GET /api/personnel/dossiers/{id}
     */
    #[Route('/api/personnel/dossiers/{id}', name: 'api_personnel_dossier_show', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function showDossier(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_DOSSIER_LECTURE, 'Lecture des dossiers réservée aux rôles du circuit patient.');
        $centre = $personnel->getEtablissement();
        $this->schemaSelfHeal->ensureWriteSchema('dossier_show');

        $dossier = $this->dossiers->find($id);
        if (!$dossier instanceof DossierMedical || $dossier->getCentre()?->getId() !== $centre->getId()) {
            throw new NotFoundHttpException('Dossier introuvable dans votre établissement.');
        }

        $evenements = $this->em->getRepository(DossierEvenement::class)->createQueryBuilder('e')
            ->where('e.dossier = :dossier')
            ->setParameter('dossier', $dossier)
            ->orderBy('e.createdAt', 'DESC')
            ->setMaxResults(200)
            ->getQuery()
            ->getResult();

        // Historique complet des constantes, récupéré à l'ouverture du
        // dossier : TA main gauche et droite, poids, taille, glycémie, notes…
        // (le front affiche l'intégralité, pas seulement quelques champs).
        $signesRows = $this->em->getRepository(SigneVitaux::class)->createQueryBuilder('s')
            ->where('s.dossier = :dossier')
            ->setParameter('dossier', $dossier)
            ->orderBy('s.recordedAt', 'DESC')
            ->setMaxResults(100)
            ->getQuery()
            ->getResult();

        $patient = $dossier->getPatient();
        $maternite = $patient instanceof Patient ? $this->materniteFlags([$patient]) : [];

        return new JsonResponse([
            'dossier' => self::serializeDossier($dossier, $patient, $maternite[(string) ($patient?->getId() ?? '')] ?? null),
            'signesVitaux' => array_map(static fn (SigneVitaux $s): array => [
                'id' => $s->getId(),
                'recordedAt' => $s->getRecordedAt()->format('c'),
                'saisiPar' => $s->getSaisiPar() ? trim(($s->getSaisiPar()->getNom() ?? '').' '.($s->getSaisiPar()->getPrenom() ?? '')) : null,
            ] + $s->toSummaryArray(), $signesRows),
            'evenements' => array_map(static fn (DossierEvenement $e): array => [
                'id' => $e->getId(),
                'type' => $e->getType(),
                'titre' => $e->getTitre(),
                'details' => $e->getDetails(),
                'auteur' => $e->getAuteur() instanceof User
                    ? trim(($e->getAuteur()->getNom() ?? '').' '.($e->getAuteur()->getPrenom() ?? ''))
                    : null,
                'signatureHash' => $e->getSignatureHash(),
                // Cachet de l'etablissement appose sur l'acte.
                'cachetUrl' => $e->getCachetUrl(),
                'createdAt' => $e->getCreatedAt()->format('c'),
            ], $evenements),
            'cachet' => $centre->getCachetUrl(),
        ]);
    }

    /**
     * Clôture signée du dossier médical.
     *
     * POST /api/personnel/dossiers/{id}/cloture
     *
     * La clôture porte la signature du personnel (empreinte SHA-256) et le
     * cachet de l'établissement : elle est donc non répudiable. L'acte de
     * clôture est lui-même inscrit dans la chronologie du dossier.
     */
    #[Route('/api/personnel/dossiers/{id}/cloture', name: 'api_personnel_dossier_cloture', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function closeDossier(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_CERTIFIES, 'La clôture de dossier est réservée aux infirmiers et aux sages-femmes.');
        $centre = $personnel->getEtablissement();
        $this->schemaSelfHeal->ensureWriteSchema('dossier_cloture');

        $dossier = $this->dossiers->find($id);
        if (!$dossier instanceof DossierMedical || $dossier->getCentre()?->getId() !== $centre->getId()) {
            throw new NotFoundHttpException('Dossier introuvable dans votre établissement.');
        }
        if ($dossier->getStatut() === DossierMedical::STATUT_CLOS) {
            throw new BadRequestHttpException('Ce dossier est déjà clôturé.');
        }

        $data = $request->toArray();
        $signature = trim((string) ($data['signature'] ?? ''));
        $motif = trim((string) ($data['motif'] ?? ''));

        if ($signature === '') {
            throw new BadRequestHttpException('La signature du personnel est obligatoire pour clôturer un dossier.');
        }
        if (mb_strlen($signature) > 2_000_000) {
            throw new BadRequestHttpException('La signature fournie est trop volumineuse.');
        }

        $maintenant = new \DateTimeImmutable();
        $empreinte = hash('sha256', implode('|', [
            $signature,
            (string) $dossier->getId(),
            (string) $dossier->getNumero(),
            (string) $personnel->getId(),
            $maintenant->format('c'),
        ]));

        $dossier
            ->setStatut(DossierMedical::STATUT_CLOS)
            ->setClosedAt($maintenant)
            ->setClotureSignatureHash($empreinte)
            ->setClotureCachet($centre->getCachetUrl());

        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($centre)
            ->setType(DossierEvenement::TYPE_NOTE)
            ->setTitre('Clôture du dossier')
            ->setDetails([
                'motif' => $motif !== '' ? $motif : null,
                'nombreVisites' => $dossier->getNombreVisites(),
                'signatureHash' => $empreinte,
            ])
            ->setAuteur($personnel)
            ->setSignatureHash($empreinte)
            ->setCachetUrl($centre->getCachetUrl()));

        $this->em->flush();

        $patient = $dossier->getPatient();
        $maternite = $patient instanceof Patient ? $this->materniteFlags([$patient]) : [];

        return new JsonResponse([
            'dossier' => self::serializeDossier($dossier, $patient, $maternite[(string) ($patient?->getId() ?? '')] ?? null),
            'signatureHash' => $empreinte,
            'cachetUrl' => $centre->getCachetUrl(),
        ]);
    }

    // Suivi temps réel de l'établissement

    /**
     * GET /api/personnel/suivi
     *
     * Pilote temps réel accessible à tout personnel actif : admissions du
     * jour, dossiers ouverts, soins en attente, ordonnances pharmacie en
     * attente, alertes SOS ouvertes et dernières actions tracées au dossier
     * (avec auteur). Les pages consomment ce payload et se rafraîchissent
     * via l'événement WebSocket `dossier_mis_a_jour` (polling de secours à
     * 15 s côté client).
     */
    #[Route('/api/personnel/suivi', name: 'api_personnel_suivi', methods: ['GET'])]
    public function suivi(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_ACCUEIL, 'Le suivi temps réel est réservé à l\'accueil et aux soignants.');
        $centre = $personnel->getEtablissement();
        $today = (new \DateTimeImmutable())->setTime(0, 0, 0);

        $count = function (string $table, string $where, array $params = []) use ($centre): int {
            return (int) $this->em->createQueryBuilder()
                ->select('COUNT(1)')
                ->from($table, 'x')
                ->where($where)
                ->setParameter('centre', $centre)
                ->setParameters(new \Doctrine\Common\Collections\ArrayCollection($params))
                ->getQuery()
                ->getSingleScalarResult();
        };

        $soinsPlanifies = (int) $this->em->createQueryBuilder()
            ->select('COUNT(s.id)')
            ->from(SoinAdministre::class, 's')
            ->innerJoin('s.dossier', 'd')
            ->where('d.centre = :centre AND s.statut = :statut')
            ->setParameter('centre', $centre)
            ->setParameter('statut', SoinAdministre::STATUT_PLANIFIE)
            ->getQuery()
            ->getSingleScalarResult();

        $actions = $this->em->getRepository(DossierEvenement::class)->createQueryBuilder('e')
            ->leftJoin('e.patient', 'p')
            ->addSelect('p')
            ->where('e.centre = :centre')
            ->setParameter('centre', $centre)
            ->orderBy('e.createdAt', 'DESC')
            ->setMaxResults(15)
            ->getQuery()
            ->getResult();

        return new JsonResponse([
            'compteurs' => [
                'admissionsJour' => $count(DossierMedical::class, 'x.centre = :centre AND x.createdAt >= :today', ['today' => $today]),
                'dossiersOuverts' => $count(DossierMedical::class, 'x.centre = :centre AND x.statut = :statut', ['statut' => DossierMedical::STATUT_OUVERT]),
                'soinsPlanifies' => $soinsPlanifies,
                'pharmacieEnAttente' => $count(OrdonnancePharmacie::class, 'x.centre = :centre AND x.statut IN (:statuts)', ['statuts' => [OrdonnancePharmacie::STATUT_RECUE, OrdonnancePharmacie::STATUT_FACTUREE]]),
                'sosOuvertes' => $count(\App\Entity\DemandeSos::class, 'x.etablissement = :centre AND x.statut IN (:statuts)', ['statuts' => ['EN_COURS', 'VERIFIEE', 'EN_PRISE_EN_CHARGE']]),
            ],
            'dernieresActions' => array_map(static fn (DossierEvenement $e): array => [
                'id' => $e->getId(),
                'type' => $e->getType(),
                'titre' => $e->getTitre(),
                'dossierId' => $e->getDossier()?->getId(),
                'patient' => $e->getPatient() ? trim(($e->getPatient()->getPrenom() ?? '').' '.($e->getPatient()->getNom() ?? '')) : null,
                'auteur' => $e->getAuteur() ? trim(($e->getAuteur()->getNom() ?? '').' '.($e->getAuteur()->getPrenom() ?? '')) : null,
                'createdAt' => $e->getCreatedAt()->format('c'),
            ], $actions),
        ]);
    }

    /**
     * GET /api/personnel/dossiers/{id}/signes-vitaux
     *
     * Historique des constantes du dossier (une ligne par passage).
     */
    #[Route('/api/personnel/dossiers/{id}/signes-vitaux', name: 'api_personnel_dossier_vitaux_list', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function listSignesVitaux(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_DOSSIER_LECTURE, 'Historique des constantes réservé aux rôles du circuit patient.');
        $dossier = $this->resolveOwnDossier($id);

        $rows = $this->em->getRepository(SigneVitaux::class)->createQueryBuilder('s')
            ->where('s.dossier = :dossier')
            ->setParameter('dossier', $dossier)
            ->orderBy('s.recordedAt', 'DESC')
            ->setMaxResults(50)
            ->getQuery()
            ->getResult();

        return new JsonResponse([
            'signesVitaux' => array_map(static fn (SigneVitaux $s): array => [
                'id' => $s->getId(),
                'recordedAt' => $s->getRecordedAt()->format('c'),
                'saisiPar' => $s->getSaisiPar() ? trim(($s->getSaisiPar()->getNom() ?? '').' '.($s->getSaisiPar()->getPrenom() ?? '')) : null,
            ] + $s->toSummaryArray(), $rows),
        ]);
    }

    /**
     * POST /api/personnel/dossiers/{id}/signes-vitaux
     *
     * Recueil de constantes en cours de prise en charge (soignants, sage-
     * femmes). Écrit l'événement pertinent et notifie l'équipe + le patient.
     */
    #[Route('/api/personnel/dossiers/{id}/signes-vitaux', name: 'api_personnel_dossier_vitaux_add', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function addSignesVitaux(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_ACCUEIL, 'Recueil de signes vitaux réservé à l\'accueil et aux soignants.');

        $this->schemaSelfHeal->ensureWriteSchema('dossier_vitaux_add');

        $dossier = $this->resolveOwnDossier($id);
        $data = $request->toArray();
        $raw = is_array($data['signesVitaux'] ?? null) ? $data['signesVitaux'] : $data;

        $signes = (new SigneVitaux())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($dossier->getCentre())
            ->setSaisiPar($personnel)
            ->setAgeAns(self::toIntOrNull($raw['ageAns'] ?? null))
            ->setPoidsKg(self::toFloatOrNull($raw['poidsKg'] ?? null))
            ->setTailleCm(self::toFloatOrNull($raw['tailleCm'] ?? null))
            ->setTemperatureC(self::toFloatOrNull($raw['temperatureC'] ?? null))
            ->setTensionArterialeGauche(isset($raw['tensionArterialeGauche']) ? trim((string) $raw['tensionArterialeGauche']) : null)
            ->setTensionArterialeDroite(isset($raw['tensionArterialeDroite']) ? trim((string) $raw['tensionArterialeDroite']) : null)
            ->setPoulsParMin(self::toIntOrNull($raw['poulsParMin'] ?? null))
            ->setSpo2(self::toIntOrNull($raw['spo2'] ?? null))
            ->setGlycemieMmol(self::toFloatOrNull($raw['glycemieMmol'] ?? null))
            ->setNotes(isset($raw['notes']) ? trim((string) $raw['notes']) : null);

        $evenement = (new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($dossier->getCentre())
            ->setType(DossierEvenement::TYPE_SIGNE_VITAUX)
            ->setTitre('Constantes vitales (suivi)')
            ->setDetails($signes->toSummaryArray())
            ->setAuteur($personnel);

        $this->em->persist($signes);
        $this->em->persist($evenement);
        $this->em->flush();

        $this->publishDossier($personnel, $dossier, DossierEvenement::TYPE_SIGNE_VITAUX, $evenement->getId());

        return new JsonResponse(['signeVitaux' => $signes->toSummaryArray()], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/dossiers/{id}/notes
     *
     * Note clinique horodatée et tracée (auteur + établissement) : notes de
     * soins (NOTE), résultats d'analyses (LABO) ou d'imagerie (RADIO).
     */
    #[Route('/api/personnel/dossiers/{id}/notes', name: 'api_personnel_dossier_notes', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function addNote(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('dossier_notes');

        $personnel = $this->requireActivePersonnel();
        $dossier = $this->resolveOwnDossier($id);
        $data = $request->toArray();

        $type = strtoupper(trim((string) ($data['type'] ?? DossierEvenement::TYPE_NOTE)));
        if (!in_array($type, [DossierEvenement::TYPE_NOTE, DossierEvenement::TYPE_LABO, DossierEvenement::TYPE_RADIO], true)) {
            throw new BadRequestHttpException('Type de note invalide (NOTE, LABO ou RADIO).');
        }
        if ($type === DossierEvenement::TYPE_NOTE
            && !in_array($personnel->getTypePersonnel(), [
                PersonnelSante::TYPE_INFIRMIER,
                PersonnelSante::TYPE_AIDE_SOIGNANT,
                PersonnelSante::TYPE_SAGE_FEMME,
            ], true)) {
            throw new AccessDeniedHttpException('Les notes cliniques sont réservées aux infirmiers, aides-soignants et sages-femmes.');
        }
        if ($type === DossierEvenement::TYPE_LABO && $personnel->getTypePersonnel() !== PersonnelSante::TYPE_TECHNICIEN_LABO) {
            throw new AccessDeniedHttpException('Les résultats de laboratoire sont réservés au technicien de laboratoire.');
        }
        if ($type === DossierEvenement::TYPE_RADIO && $personnel->getTypePersonnel() !== PersonnelSante::TYPE_MANIPULATEUR_RADIO) {
            throw new AccessDeniedHttpException('Les résultats d\'imagerie sont réservés au manipulateur en radiologie.');
        }

        $titre = trim((string) ($data['titre'] ?? ''));
        $contenu = trim((string) ($data['contenu'] ?? ''));
        if ($titre === '' && $contenu === '') {
            throw new BadRequestHttpException('Le titre ou le contenu de la note est obligatoire.');
        }

        $evenement = (new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($dossier->getCentre())
            ->setType($type)
            ->setTitre($titre !== '' ? mb_substr($titre, 0, 200) : $this->noteTitleFor($type))
            ->setDetails(['contenu' => mb_substr($contenu, 0, 10000)])
            ->setAuteur($personnel);

        $this->em->persist($evenement);
        $this->em->flush();

        $this->publishDossier($personnel, $dossier, $type, $evenement->getId());

        return new JsonResponse(['evenement' => self::serializeEvent($evenement)], Response::HTTP_CREATED);
    }

    /** Nature de documents officiels émis au dossier. */
    private const DOCUMENT_KINDS = [
        'ARRET_TRAVAIL' => 'Arrêt de travail',
        'CERTIFICAT_MEDICAL' => 'Certificat médical',
        'ATTESTATION' => 'Attestation de passage',
        'COMPTE_RENDU' => 'Compte rendu',
        'ORDONNANCE_INTERNE' => 'Ordonnance interne',
        'AUTRE' => 'Document médical',
    ];

    /**
     * POST /api/personnel/dossiers/{id}/documents
     *
     * Émission d'un document officiel signé + cacheté : la signature du
     * personnel (data-URI) est obligatoire, son empreinte SHA-256 est
     * horodatée dans l'événement, et le cachet de l'établissement est
     * apposé et conservé tel quel (même si le cachet change plus tard).
     */
    #[Route('/api/personnel/dossiers/{id}/documents', name: 'api_personnel_dossier_document_create', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function addDocumentActe(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('dossier_document_create');

        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_CERTIFIES, 'L\'émission de documents officiels est réservée aux infirmiers et aux sages-femmes.');
        $dossier = $this->resolveOwnDossier($id);
        $data = $request->toArray();

        $kind = strtoupper(trim((string) ($data['kind'] ?? 'AUTRE')));
        if (!array_key_exists($kind, self::DOCUMENT_KINDS)) {
            throw new BadRequestHttpException('Type de document invalide.');
        }
        $titre = trim((string) ($data['titre'] ?? ''));
        $contenu = trim((string) ($data['contenu'] ?? ''));
        if ($titre === '' && $contenu === '') {
            throw new BadRequestHttpException('Le titre ou le contenu du document est obligatoire.');
        }
        $signature = trim((string) ($data['signatureImage'] ?? ''));
        if ($signature === '' || !str_starts_with($signature, 'data:image/')) {
            throw new BadRequestHttpException('La signature manuscrite (image) est obligatoire pour émettre un document officiel.');
        }
        if (strlen($signature) > 1_572_864) {
            throw new BadRequestHttpException('La signature dépasse la taille maximale de 1,5 Mo.');
        }

        $centre = $dossier->getCentre();
        $maintenant = new \DateTimeImmutable();
        $reference = 'DOC-'.strtoupper(bin2hex(random_bytes(4)));
        $empreinte = hash('sha256', implode('|', [
            $signature,
            (string) $dossier->getId(),
            $reference,
            (string) $personnel->getId(),
            $maintenant->format('c'),
        ]));

        $evenement = (new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($centre)
            ->setType(DossierEvenement::TYPE_DOCUMENT)
            ->setTitre(self::DOCUMENT_KINDS[$kind].' - '.($titre !== '' ? $titre : $reference))
            ->setDetails([
                'kind' => $kind,
                'reference' => $reference,
                'contenu' => mb_substr($contenu, 0, 10000),
                'signatureHash' => $empreinte,
            ])
            ->setAuteur($personnel)
            ->setSignatureHash($empreinte)
            ->setCachetUrl($centre?->getCachetUrl());

        $this->em->persist($evenement);
        $this->em->flush();

        $this->publishDossier($personnel, $dossier, DossierEvenement::TYPE_DOCUMENT, $evenement->getId());

        return new JsonResponse([
            'evenement' => self::serializeEvent($evenement),
            'reference' => $reference,
            'signatureHash' => $empreinte,
            'cachetUrl' => $centre?->getCachetUrl(),
        ], Response::HTTP_CREATED);
    }

    /**
     * GET /api/personnel/dossiers/{id}/documents
     *
     * Documents officiels du dossier (signés + cachetés), du plus récent au
     * plus ancien.
     */
    #[Route('/api/personnel/dossiers/{id}/documents', name: 'api_personnel_dossier_documents', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function listDocumentActes(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_DOSSIER_LECTURE, 'Documents du dossier réservés aux rôles du circuit patient.');
        $dossier = $this->resolveOwnDossier($id);

        $rows = $this->em->getRepository(DossierEvenement::class)->createQueryBuilder('e')
            ->where('e.dossier = :dossier AND e.type = :type')
            ->setParameter('dossier', $dossier)
            ->setParameter('type', DossierEvenement::TYPE_DOCUMENT)
            ->orderBy('e.createdAt', 'DESC')
            ->setMaxResults(100)
            ->getQuery()
            ->getResult();

        return new JsonResponse(['documents' => array_map(static fn (DossierEvenement $e): array => self::serializeEvent($e), $rows)]);
    }

    /**
     * GET /api/personnel/documents
     *
     * Fil des documents officiels de l'établissement (tous dossiers), pour le
     * poste d'archivage et de contrôle.
     */
    #[Route('/api/personnel/documents', name: 'api_personnel_documents_list', methods: ['GET'])]
    public function listAllDocuments(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_DOSSIER_LECTURE, 'Le fil des documents est réservé aux rôles du circuit patient.');
        $centre = $personnel->getEtablissement();

        $rows = $this->em->getRepository(DossierEvenement::class)->createQueryBuilder('e')
            ->leftJoin('e.patient', 'p')
            ->addSelect('p')
            ->where('e.centre = :centre AND e.type = :type')
            ->setParameter('centre', $centre)
            ->setParameter('type', DossierEvenement::TYPE_DOCUMENT)
            ->orderBy('e.createdAt', 'DESC')
            ->setMaxResults(100)
            ->getQuery()
            ->getResult();

        return new JsonResponse(['documents' => array_map(static function (DossierEvenement $e): array {
            $event = self::serializeEvent($e);
            $event['patient'] = $e->getPatient() ? trim(($e->getPatient()->getPrenom() ?? '').' '.($e->getPatient()->getNom() ?? '')) : null;

            return $event;
        }, $rows)]);
    }

    /**
     * GET /api/personnel/dossiers/{id}/document/{eventId}/pdf
     *
     * PDF officiel du document (papier à en-tête, cachet, signature),
     * généré à la demande, jamais stocké. Une seule source de vérité :
     * l'événement signé du dossier.
     */
    #[Route('/api/personnel/dossiers/{id}/document/{eventId}/pdf', name: 'api_personnel_dossier_document_pdf', methods: ['GET'], requirements: ['id' => '\d+', 'eventId' => '\d+'])]
    public function documentPdf(int $id, int $eventId): StreamedResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, self::GROUP_DOSSIER_LECTURE, 'Le téléchargement est réservé aux rôles du circuit patient.');
        $dossier = $this->resolveOwnDossier($id);

        $evenement = $this->em->getRepository(DossierEvenement::class)->find($eventId);
        if (!$evenement instanceof DossierEvenement
            || $evenement->getDossier()?->getId() !== $dossier->getId()
            || $evenement->getType() !== DossierEvenement::TYPE_DOCUMENT) {
            throw new NotFoundHttpException('Document introuvable dans ce dossier.');
        }

        $centre = $dossier->getCentre();
        $details = $evenement->getDetails() ?? [];
        // La signature d'origine n'est pas conservée en clair (seule
        // l'empreinte l'est) : le PDF porte l'empreinte et l'identité du
        // signataire - c'est elle qui fait foi en cas de contestation.
        $auteur = $evenement->getAuteur();

        $pdf = $this->pdfGenerator->generateActePdf([
            'titre' => $evenement->getTitre(),
            'kind' => (string) ($details['kind'] ?? 'AUTRE'),
            'reference' => (string) ($details['reference'] ?? ''),
            'contenu' => (string) ($details['contenu'] ?? ''),
            'date' => $evenement->getCreatedAt()->format('d/m/Y'),
            'patientPrenom' => $dossier->getPatient()?->getPrenom() ?? '',
            'patientNom' => $dossier->getPatient()?->getNom() ?? '',
            'signatairePrenom' => $auteur?->getPrenom() ?? '',
            'signataireNom' => $auteur?->getNom() ?? '',
            'signataireFonction' => $auteur instanceof PersonnelSante ? ($auteur->getFonction() ?? $auteur->getTypePersonnel()) : '',
            'signatureHash' => $evenement->getSignatureHash(),
            'etablissementNom' => $centre?->getNom() ?? '',
            'etablissementId' => $centre?->getId(),
            'etablissementType' => $centre?->getType(),
            'etablissementVille' => $centre?->getVille() ?? '',
            'etablissementRegion' => $centre?->getRegion(),
            'etablissementAdresse' => $centre?->getAdresse(),
            'etablissementQuartier' => $centre?->getQuartier(),
            'etablissementTelephone' => $centre?->getTelephone() ?? '',
            'etablissementEmail' => $centre?->getEmail(),
            'etablissementSiteWeb' => $centre?->getSiteWeb(),
            'etablissementRccm' => $centre?->getRccm(),
            'etablissementNiu' => $centre?->getNiu(),
            'etablissementAgrement' => $centre?->getAgrement(),
            'etablissementStatut' => $centre?->getStatut() === 'prive' ? 'Établissement privé' : 'Établissement public',
            'dirigeantNom' => $centre?->getDirigeantNom(),
            'dirigeantGrade' => $centre?->getDirigeantGrade(),
            'cachetDataUri' => $evenement->getCachetUrl() ?? $centre?->getCachetUrl(),
            'logoDataUri' => $centre?->getLogoUrl(),
        ]);

        return new StreamedResponse(function () use ($pdf): void {
            echo $pdf;
        }, Response::HTTP_OK, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="document-'.$evenement->getId().'.pdf"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    // Helpers

    private function receptionDashboard(CentreDeSante $centre, \DateTimeImmutable $today): array
    {
        $dossiers = $this->dossiers->searchByCentre($centre, null, 1000);
        $todayCount = count(array_filter(
            $dossiers,
            static fn (array $row): bool => $row['dossier']->getCreatedAt() >= $today
        ));

        return [
            'dossiersOuverts' => count($dossiers),
            'admissionsJour' => $todayCount,
        ];
    }

    private function careDashboard(CentreDeSante $centre, \DateTimeImmutable $today): array
    {
        $soins = $this->em->getRepository(\App\Entity\SoinAdministre::class)->createQueryBuilder('s')
            ->join('s.dossier', 'd')
            ->where('d.centre = :centre')
            ->setParameter('centre', $centre)
            ->getQuery()
            ->getResult();

        $statuts = ['PLANIFIE' => 0, 'EN_COURS' => 0, 'REALISE' => 0, 'ANNULE' => 0];
        $todayCount = 0;
        foreach ($soins as $soin) {
            $statuts[$soin->getStatut()] = ($statuts[$soin->getStatut()] ?? 0) + 1;
            if ($soin->getRealisedAt()?->format('Y-m-d') === $today->format('Y-m-d')) {
                ++$todayCount;
            }
        }

        return ['soins' => $statuts, 'realisesJour' => $todayCount];
    }

    private function nursingDashboard(CentreDeSante $centre, \DateTimeImmutable $today): array
    {
        $repo = $this->em->getRepository(\App\Entity\ActeNursing::class);
        $tomorrow = $today->modify('+1 day');
        $weekStart = $today->modify('-6 days');

        $actesJour = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.createdAt >= :today AND a.createdAt < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $tomorrow)
            ->getQuery()
            ->getSingleScalarResult();

        $patientsVusJour = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(DISTINCT a.dossier)')
            ->andWhere('a.centre = :centre AND a.createdAt >= :today AND a.createdAt < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $tomorrow)
            ->getQuery()
            ->getSingleScalarResult();

        $transmissionsJour = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.type = :type AND a.createdAt >= :today AND a.createdAt < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('type', \App\Entity\ActeNursing::TYPE_TRANSMISSION)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $tomorrow)
            ->getQuery()
            ->getSingleScalarResult();

        $actesSemaine = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.createdAt >= :weekStart')
            ->setParameter('centre', $centre)
            ->setParameter('weekStart', $weekStart)
            ->getQuery()
            ->getSingleScalarResult();

        return [
            'actesJour' => $actesJour,
            'patientsVusJour' => $patientsVusJour,
            'transmissionsJour' => $transmissionsJour,
            'actesSemaine' => $actesSemaine,
        ];
    }

    private function materniteDashboard(CentreDeSante $centre, \DateTimeImmutable $today): array
    {
        $repo = $this->em->getRepository(\App\Entity\Grossesse::class);

        $suivies = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut')
            ->setParameter('centre', $centre)
            ->setParameter('statut', \App\Entity\Grossesse::STATUT_SUIVI)
            ->getQuery()
            ->getSingleScalarResult();

        $imminentes = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut AND g.dpa <= :limit')
            ->setParameter('centre', $centre)
            ->setParameter('statut', \App\Entity\Grossesse::STATUT_SUIVI)
            ->setParameter('limit', $today->modify('+14 days'))
            ->getQuery()
            ->getSingleScalarResult();

        $risqueEleve = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut AND g.risque = :risque')
            ->setParameter('centre', $centre)
            ->setParameter('statut', \App\Entity\Grossesse::STATUT_SUIVI)
            ->setParameter('risque', \App\Entity\Grossesse::RISQUE_ELEVE)
            ->getQuery()
            ->getSingleScalarResult();

        $cpnJour = (int) $this->em->getRepository(\App\Entity\ConsultationPrenatale::class)->createQueryBuilder('c')
            ->select('COUNT(c.id)')
            ->andWhere('c.centre = :centre AND c.date >= :today AND c.date < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $today->modify('+1 day'))
            ->getQuery()
            ->getSingleScalarResult();

        $mois = new \DateTimeImmutable('first day of this month');
        $postnatalesMois = (int) $this->em->getRepository(\App\Entity\VisitePostnatale::class)->createQueryBuilder('v')
            ->select('COUNT(v.id)')
            ->andWhere('v.centre = :centre AND v.date >= :mois')
            ->setParameter('centre', $centre)
            ->setParameter('mois', $mois)
            ->getQuery()
            ->getSingleScalarResult();

        $apgarBas = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut AND g.dateAccouchement >= :mois AND g.apgarCinq IS NOT NULL AND g.apgarCinq < 7')
            ->setParameter('centre', $centre)
            ->setParameter('statut', \App\Entity\Grossesse::STATUT_ACCOUCHEE)
            ->setParameter('mois', $mois)
            ->getQuery()
            ->getSingleScalarResult();

        return [
            'suivies' => $suivies,
            'imminentes' => $imminentes,
            'risqueEleve' => $risqueEleve,
            'cpnJour' => $cpnJour,
            'postnatalesMois' => $postnatalesMois,
            'apgarBas' => $apgarBas,
        ];
    }

    private function imagerieDashboard(CentreDeSante $centre, \DateTimeImmutable $today): array
    {
        $repo = $this->em->getRepository(\App\Entity\ExamenImagerie::class);

        $rows = $repo->createQueryBuilder('e')
            ->select('e.statut', 'COUNT(e.id) AS total')
            ->andWhere('e.centre = :centre')
            ->setParameter('centre', $centre)
            ->groupBy('e.statut')
            ->getQuery()
            ->getArrayResult();

        $examens = array_fill_keys(\App\Entity\ExamenImagerie::STATUTS, 0);
        foreach ($rows as $row) {
            $examens[(string) $row['statut']] = (int) $row['total'];
        }

        $tomorrow = $today->modify('+1 day');
        $programmesJour = (int) $repo->createQueryBuilder('e')
            ->select('COUNT(e.id)')
            ->andWhere('e.centre = :centre AND e.scheduledAt >= :today AND e.scheduledAt < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $tomorrow)
            ->getQuery()
            ->getSingleScalarResult();

        $publiesJour = (int) $repo->createQueryBuilder('e')
            ->select('COUNT(e.id)')
            ->andWhere('e.centre = :centre AND e.publieAt >= :today')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->getQuery()
            ->getSingleScalarResult();

        $urgents = (int) $repo->createQueryBuilder('e')
            ->select('COUNT(e.id)')
            ->andWhere('e.centre = :centre')
            ->andWhere('e.statut NOT IN (:fermes)')
            ->andWhere('e.priorite IN (:priorites)')
            ->setParameter('centre', $centre)
            ->setParameter('fermes', [\App\Entity\ExamenImagerie::STATUT_PUBLIE, \App\Entity\ExamenImagerie::STATUT_ANNULE])
            ->setParameter('priorites', [\App\Entity\ExamenImagerie::PRIORITE_URGENTE, \App\Entity\ExamenImagerie::PRIORITE_STAT])
            ->getQuery()
            ->getSingleScalarResult();

        return [
            'examens' => $examens,
            'programmesJour' => $programmesJour,
            'publiesJour' => $publiesJour,
            'urgents' => $urgents,
            'aValider' => $examens[\App\Entity\ExamenImagerie::STATUT_A_VALIDER],
        ];
    }

    private function archivesDashboard(CentreDeSante $centre, \DateTimeImmutable $today): array
    {
        $repo = $this->em->getRepository(\App\Entity\ArchiveDossier::class);

        $enAttente = (int) $this->em->getRepository(DossierMedical::class)->createQueryBuilder('d')
            ->select('COUNT(d.id)')
            ->leftJoin(\App\Entity\ArchiveDossier::class, 'a', 'WITH', 'a.dossier = d')
            ->andWhere('d.centre = :centre AND d.statut = :statut AND a.id IS NULL')
            ->setParameter('centre', $centre)
            ->setParameter('statut', DossierMedical::STATUT_CLOS)
            ->getQuery()
            ->getSingleScalarResult();

        $enCours = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.statut = :statut')
            ->setParameter('centre', $centre)
            ->setParameter('statut', \App\Entity\ArchiveDossier::STATUT_EN_COURS)
            ->getQuery()
            ->getSingleScalarResult();

        $sortis = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.statut = :statut')
            ->setParameter('centre', $centre)
            ->setParameter('statut', \App\Entity\ArchiveDossier::STATUT_SORTI)
            ->getQuery()
            ->getSingleScalarResult();

        $mois = new \DateTimeImmutable('first day of this month');
        $consultationsMois = (int) $this->em->getRepository(\App\Entity\ArchiveConsultation::class)->createQueryBuilder('c')
            ->select('COUNT(c.id)')
            ->andWhere('c.centre = :centre AND c.sortieAt >= :mois')
            ->setParameter('centre', $centre)
            ->setParameter('mois', $mois)
            ->getQuery()
            ->getSingleScalarResult();

        $retards = (int) $this->em->getRepository(\App\Entity\ArchiveConsultation::class)->createQueryBuilder('c')
            ->select('COUNT(c.id)')
            ->andWhere('c.centre = :centre AND c.retourAt IS NULL AND c.sortieAt < :limite')
            ->setParameter('centre', $centre)
            ->setParameter('limite', (new \DateTimeImmutable())->modify('-15 days'))
            ->getQuery()
            ->getSingleScalarResult();

        $archivesCeMois = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.archivedAt >= :mois')
            ->setParameter('centre', $centre)
            ->setParameter('mois', $mois)
            ->getQuery()
            ->getSingleScalarResult();

        return [
            'enAttente' => $enAttente,
            'enCours' => $enCours,
            'sortis' => $sortis,
            'consultationsMois' => $consultationsMois,
            'archivesCeMois' => $archivesCeMois,
            'retards' => $retards,
        ];
    }

    private function pharmacyDashboard(CentreDeSante $centre, \DateTimeImmutable $today): array
    {
        $ordonnances = $this->em->getRepository(\App\Entity\OrdonnancePharmacie::class)->createQueryBuilder('o')
            ->where('o.centre = :centre')
            ->setParameter('centre', $centre)
            ->getQuery()
            ->getResult();

        $statuts = array_fill_keys(\App\Entity\OrdonnancePharmacie::STATUTS, 0);
        foreach ($ordonnances as $o) {
            $statuts[$o->getStatut()] = ($statuts[$o->getStatut()] ?? 0) + 1;
        }

        return ['ordonnances' => $statuts];
    }

    private function notifyManagersOfCentre(CentreDeSante $centre, string $title, string $body, string $link): void
    {
        $managers = $this->equipe->createQueryBuilder('e')
            ->join('e.user', 'u')
            ->addSelect('u')
            ->where('e.etablissement = :centre')
            ->setParameter('centre', $centre)
            ->andWhere('e.statut = :statut')
            ->setParameter('statut', 'ACTIF')
            ->andWhere('e.role IN (:roles)')
            ->setParameter('roles', ['DIRECTEUR', 'GESTIONNAIRE'])
            ->setMaxResults(20)
            ->getQuery()
            ->getResult();

        foreach ($managers as $membership) {
            $manager = $membership->getUser();
            if ($manager instanceof User) {
                $this->notifications->create($manager, 'PERSONNEL', $title, $body, $link);
                try {
                    $this->emailVerificationService->sendManagerNotificationEmail($manager, $title, $body, $link, 'Examiner la demande', $centre);
                } catch (\Throwable) {
                    // L'email ne bloque pas la notification.
                }
            }
        }
        $this->em->flush();
    }

    /**
     * Résultat de réclamation sur un dossier de l'établissement courant.
     */
    private function resolveOwnDossier(int $id): DossierMedical
    {
        $personnel = $this->requireActivePersonnel();
        $centre = $personnel->getEtablissement();

        $dossier = $this->dossiers->find($id);
        if (!$dossier instanceof DossierMedical || $dossier->getCentre()?->getId() !== $centre->getId()) {
            throw new NotFoundHttpException('Dossier introuvable dans votre établissement.');
        }

        return $dossier;
    }

    private function noteTitleFor(string $type): string
    {
        return match ($type) {
            DossierEvenement::TYPE_LABO => 'Résultat d\'analyse',
            DossierEvenement::TYPE_RADIO => 'Compte rendu d\'imagerie',
            default => 'Note clinique',
        };
    }

    /** @return array<string, mixed> */
    private static function serializeEvent(DossierEvenement $e): array
    {
        return [
            'id' => $e->getId(),
            'type' => $e->getType(),
            'titre' => $e->getTitre(),
            'details' => $e->getDetails(),
            'dossierId' => $e->getDossier()?->getId(),
            'dossierNumero' => $e->getDossier()?->getNumero(),
            'auteur' => $e->getAuteur() ? trim(($e->getAuteur()->getNom() ?? '').' '.($e->getAuteur()->getPrenom() ?? '')) : null,
            'signatureHash' => $e->getSignatureHash(),
            'cachetUrl' => $e->getCachetUrl(),
            'createdAt' => $e->getCreatedAt()->format('c'),
        ];
    }

    /**
     * Publie l'événement temps réel de mise à jour du dossier vers l'équipe
     * active de l'établissement et le patient concerné. Le frontend
     * revalide ses caches SWR à la réception (voir useWebSocket).
     */
    private function publishDossier(PersonnelSante $personnel, DossierMedical $dossier, string $type, int $evenementId): void
    {
        $centre = $dossier->getCentre();
        if (!$centre) {
            return;
        }

        $recipients = [];
        foreach ($this->equipe->findActiveByCentre($centre->getId()) as $membre) {
            $memberUser = $membre->getUser();
            if ($memberUser instanceof User) {
                $recipients[(string) $memberUser->getId()] = $memberUser;
            }
        }
        $patient = $dossier->getPatient();
        if ($patient instanceof User) {
            $recipients[(string) $patient->getId()] = $patient;
        }
        $targets = array_keys($recipients);
        if ($targets === []) {
            return;
        }

        // Notification persistée + Web Push : l'événement WebSocket seul ne
        // concerne que les onglets ouverts et ne sort jamais sur l'appareil.
        $labels = [
            \App\Entity\DossierEvenement::TYPE_ACCUEIL => 'Accueil du patient',
            \App\Entity\DossierEvenement::TYPE_SIGNE_VITAUX => 'Constantes vitales enregistrées',
            \App\Entity\DossierEvenement::TYPE_CONSULTATION => 'Consultation ajoutée',
            \App\Entity\DossierEvenement::TYPE_SOIN => 'Soin ajouté',
            \App\Entity\DossierEvenement::TYPE_ORDONNANCE => 'Ordonnance émise',
            \App\Entity\DossierEvenement::TYPE_PHARMACIE => 'Pharmacie mise à jour',
            \App\Entity\DossierEvenement::TYPE_NOTE => 'Note clinique ajoutée',
            \App\Entity\DossierEvenement::TYPE_DOCUMENT => 'Document officiel émis',
            \App\Entity\DossierEvenement::TYPE_LABO => 'Résultat de laboratoire',
            \App\Entity\DossierEvenement::TYPE_RADIO => 'Compte rendu d’imagerie',
            \App\Entity\DossierEvenement::TYPE_MATERNITE => 'Suivi de maternité mis à jour',
            \App\Entity\DossierEvenement::TYPE_NURSING => 'Feuille de nursing mise à jour',
            \App\Entity\DossierEvenement::TYPE_VACCINATION => 'Vaccination enregistrée',
        ];
        $actionLabel = $labels[$type] ?? 'Dossier mis à jour';
        $patientName = $patient ? trim(($patient->getPrenom() ?? '') . ' ' . ($patient->getNom() ?? '')) : '';
        foreach ($recipients as $recipient) {
            $isPatient = $recipient instanceof \App\Entity\Patient;
            $href = $isPatient
                ? '/patient/dossier'
                : '/personnel/dossiers?dossier=' . $dossier->getId();
            $bodyText = $actionLabel . ' · dossier ' . $dossier->getNumero()
                . ($patientName !== '' ? ' · ' . $patientName : '');
            $this->notifications->create(
                $recipient,
                'dossier_mis_a_jour',
                $actionLabel,
                $bodyText,
                $href,
                ['tag' => 'dossier-' . $dossier->getId() . '-' . $type, 'requireInteraction' => false, 'url' => $href],
            );
        }

        $this->messageBus->dispatch(new WebSocketNotification('dossier_mis_a_jour', [
            'etablissementId' => $centre->getId(),
            'dossierId' => $dossier->getId(),
            'numero' => $dossier->getNumero(),
            'type' => $type,
            'evenementId' => $evenementId,
            'auteur' => trim(($personnel->getNom() ?? '').' '.($personnel->getPrenom() ?? '')),
            'at' => (new \DateTimeImmutable())->format('c'),
        ], $targets));
    }

    /**
     * Tableau de bord des techniciens (laboratoire, radiologie) : volumes
     * de résultats du jour et dossiers ouverts.
     */
    private function specialisedDashboard(CentreDeSante $centre, \DateTimeImmutable $today): array
    {
        $countEvents = function (string $type) use ($centre, $today): int {
            return (int) $this->em->createQueryBuilder()
                ->select('COUNT(e.id)')
                ->from(DossierEvenement::class, 'e')
                ->where('e.centre = :centre AND e.type = :type AND e.createdAt >= :today')
                ->setParameter('centre', $centre)
                ->setParameter('type', $type)
                ->setParameter('today', $today)
                ->getQuery()
                ->getSingleScalarResult();
        };

        $dossiersOuverts = (int) $this->em->createQueryBuilder()
            ->select('COUNT(d.id)')
            ->from(DossierMedical::class, 'd')
            ->where('d.centre = :centre AND d.statut = :statut')
            ->setParameter('centre', $centre)
            ->setParameter('statut', DossierMedical::STATUT_OUVERT)
            ->getQuery()
            ->getSingleScalarResult();

        return [
            'resultatsJour' => $countEvents(DossierEvenement::TYPE_LABO) + $countEvents(DossierEvenement::TYPE_RADIO),
            'documentsJour' => $countEvents(DossierEvenement::TYPE_DOCUMENT),
            'dossiersOuverts' => $dossiersOuverts,
        ];
    }

    /** @return array<string, mixed> */
    private static function serializeDocument(DocumentValidation $d): array
    {
        return [
            'id' => $d->getId(),
            'typeDocument' => $d->getTypeDocument(),
            'titre' => $d->getTitre(),
            'statut' => $d->getStatut(),
            'motif' => $d->getMotif(),
            'createdAt' => $d->getCreatedAt()->format('c'),
            'validatedAt' => $d->getValidatedAt()?->format('c'),
        ];
    }

    /** @return array<string, mixed> */
    private static function serializeDossier(DossierMedical $d, ?Patient $patient, ?array $maternite = null): array
    {
        return [
            'id' => $d->getId(),
            'numero' => $d->getNumero(),
            'statut' => $d->getStatut(),
            'createdAt' => $d->getCreatedAt()->format('c'),
            'closedAt' => $d->getClosedAt()?->format('c'),
            // Suivi du patient : combien de visites, quand.
            'nombreVisites' => $d->getNombreVisites(),
            'derniereVisiteAt' => $d->getDerniereVisiteAt()?->format('c'),
            // Non-répudiation : la clôture porte l'empreinte de la signature
            // et le cachet apposé.
            'clotureSignatureHash' => $d->getClotureSignatureHash(),
            'clotureCachet' => $d->getClotureCachet(),
            // Signalement maternité pour la réception (enceinte / mère de bébé).
            'maternite' => $maternite ?? ($patient ? self::materniteDefault($patient) : null),
            'patient' => $patient ? [
                'id' => (string) $patient->getId(),
                'nom' => $patient->getNom(),
                'prenom' => $patient->getPrenom(),
                'telephone' => $patient->getTelephone(),
                'email' => $patient->getEmail(),
            ] : null,
        ];
    }

    private static function toIntOrNull(mixed $value): ?int
    {
        if ($value === null || $value === '') {
            return null;
        }

        return is_numeric($value) ? (int) $value : null;
    }

    private static function toFloatOrNull(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }

        return is_numeric($value) ? (float) $value : null;
    }
}
