<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\ExamenLaboratoire;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Repository\DossierMedicalRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Service\LaboratoryDocumentStorage;
use App\Service\ClinicalMailerService;
use App\Service\NotificationService;
use App\Service\SchemaSelfHeal;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Circuit du laboratoire d'établissement.
 *
 * Le technicien de laboratoire voit les demandes arriver depuis les dossiers
 * patients, enregistre le prélèvement, dépose le bulletin scanné, corrige les
 * valeurs reconnues par OCR, signe puis publie le résultat. La publication
 * écrit un événement LABO dans le dossier, notifie le patient et rafraîchit
 * en temps réel les écrans de l'équipe et du patient.
 *
 * Toutes les routes sont protégées par le double verrou du circuit personnel :
 * compte validé et adhésion active à l'établissement.
 */
class LaboratoireController extends AbstractController
{
    use PersonnelAccessTrait;

    private const SIGNATURE_MAX_BYTES = 1_572_864;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly DossierMedicalRepository $dossiers,
        private readonly NotificationService $notifications,
        private readonly MessageBusInterface $messageBus,
        private readonly LaboratoryDocumentStorage $documentStorage,
        private readonly ClinicalMailerService $clinicalMailer,
        private readonly SchemaSelfHeal $schemaSelfHeal,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    /**
     * GET /api/personnel/laboratoire/examens?statut=&q=&priorite=&dossierId=
     */
    #[Route('/api/personnel/laboratoire/examens', name: 'api_personnel_labo_examens', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireLaboAccess($personnel);

        $qb = $this->em->getRepository(ExamenLaboratoire::class)->createQueryBuilder('e')
            ->join('e.patient', 'p')
            ->addSelect('p')
            ->join('e.dossier', 'd')
            ->addSelect('d')
            ->andWhere('e.centre = :centre')
            ->setParameter('centre', $personnel->getEtablissement())
            ->orderBy('e.createdAt', 'DESC')
            ->setMaxResults(150);

        $statut = strtoupper(trim((string) $request->query->get('statut', '')));
        if ($statut !== '' && in_array($statut, ExamenLaboratoire::STATUTS, true)) {
            $qb->andWhere('e.statut = :statut')->setParameter('statut', $statut);
        }

        $priorite = strtoupper(trim((string) $request->query->get('priorite', '')));
        if (in_array($priorite, ExamenLaboratoire::PRIORITES, true)) {
            $qb->andWhere('e.priorite = :priorite')->setParameter('priorite', $priorite);
        }

        $dossierId = filter_var($request->query->get('dossierId'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($dossierId !== false && $dossierId !== null) {
            $qb->andWhere('d.id = :dossierId')->setParameter('dossierId', $dossierId);
        }

        $q = trim((string) $request->query->get('q', ''));
        if ($q !== '') {
            $qb->andWhere('(LOWER(p.nom) LIKE :q OR LOWER(p.prenom) LIKE :q OR LOWER(e.numero) LIKE :q OR LOWER(e.libelle) LIKE :q OR LOWER(d.numero) LIKE :q)')
                ->setParameter('q', '%'.mb_strtolower(mb_substr($q, 0, 80)).'%');
        }

        $examens = $qb->getQuery()->getResult();

        return new JsonResponse([
            'examens' => array_map(static fn (ExamenLaboratoire $examen): array => self::serialize($examen), $examens),
        ]);
    }

    /**
     * GET /api/personnel/laboratoire/tableau
     */
    #[Route('/api/personnel/laboratoire/tableau', name: 'api_personnel_labo_tableau', methods: ['GET'])]
    public function tableau(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireLaboAccess($personnel);

        $centre = $personnel->getEtablissement();
        $rows = $this->em->getRepository(ExamenLaboratoire::class)->createQueryBuilder('e')
            ->select('e.statut', 'COUNT(e.id) AS total')
            ->andWhere('e.centre = :centre')
            ->setParameter('centre', $centre)
            ->groupBy('e.statut')
            ->getQuery()
            ->getArrayResult();

        $parStatut = array_fill_keys(ExamenLaboratoire::STATUTS, 0);
        foreach ($rows as $row) {
            $parStatut[(string) $row['statut']] = (int) $row['total'];
        }

        $today = new \DateTimeImmutable('today');
        $publiesJour = (int) $this->em->getRepository(ExamenLaboratoire::class)->createQueryBuilder('e')
            ->select('COUNT(e.id)')
            ->andWhere('e.centre = :centre AND e.publieAt >= :today')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->getQuery()
            ->getSingleScalarResult();

        return new JsonResponse([
            'parStatut' => $parStatut,
            'publiesJour' => $publiesJour,
            'enAttente' => $parStatut[ExamenLaboratoire::STATUT_DEMANDE] + $parStatut[ExamenLaboratoire::STATUT_PRELEVE],
            'enAnalyse' => $parStatut[ExamenLaboratoire::STATUT_EN_ANALYSE],
            'aValider' => $parStatut[ExamenLaboratoire::STATUT_A_VALIDER],
            'urgents' => (int) $this->em->getRepository(ExamenLaboratoire::class)->createQueryBuilder('e')
                ->select('COUNT(e.id)')
                ->andWhere('e.centre = :centre')
                ->andWhere('e.statut NOT IN (:fermes)')
                ->andWhere('e.priorite IN (:priorites)')
                ->setParameter('centre', $centre)
                ->setParameter('fermes', [ExamenLaboratoire::STATUT_PUBLIE, ExamenLaboratoire::STATUT_ANNULE])
                ->setParameter('priorites', [ExamenLaboratoire::PRIORITE_URGENTE, ExamenLaboratoire::PRIORITE_STAT])
                ->getQuery()
                ->getSingleScalarResult(),
        ]);
    }

    /**
     * GET /api/personnel/laboratoire/etablissement/tableau?centre=
     *
     * Vue de pilotage pour la direction : la charge du laboratoire et les
     * derniers mouvements du circuit, sans donner aux gestionnaires les
     * droits de saisie réservés aux techniciens.
     */
    #[Route('/api/personnel/laboratoire/etablissement/tableau', name: 'api_personnel_labo_etablissement_tableau', methods: ['GET'])]
    public function tableauEtablissement(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        $repo = $this->em->getRepository(ExamenLaboratoire::class);
        $rows = $repo->createQueryBuilder('e')
            ->select('e.statut', 'COUNT(e.id) AS total')
            ->andWhere('e.centre = :centre')
            ->setParameter('centre', $centre)
            ->groupBy('e.statut')
            ->getQuery()
            ->getArrayResult();

        $parStatut = array_fill_keys(ExamenLaboratoire::STATUTS, 0);
        foreach ($rows as $row) {
            $parStatut[(string) $row['statut']] = (int) $row['total'];
        }

        $recent = $repo->createQueryBuilder('e')
            ->join('e.patient', 'p')
            ->addSelect('p')
            ->join('e.dossier', 'd')
            ->addSelect('d')
            ->andWhere('e.centre = :centre')
            ->setParameter('centre', $centre)
            ->orderBy('e.createdAt', 'DESC')
            ->setMaxResults(8)
            ->getQuery()
            ->getResult();

        $publiesJour = (int) $repo->createQueryBuilder('e')
            ->select('COUNT(e.id)')
            ->andWhere('e.centre = :centre AND e.publieAt >= :today')
            ->setParameter('centre', $centre)
            ->setParameter('today', new \DateTimeImmutable('today'))
            ->getQuery()
            ->getSingleScalarResult();

        $urgents = (int) $repo->createQueryBuilder('e')
            ->select('COUNT(e.id)')
            ->andWhere('e.centre = :centre')
            ->andWhere('e.statut NOT IN (:fermes)')
            ->andWhere('e.priorite IN (:priorites)')
            ->setParameter('centre', $centre)
            ->setParameter('fermes', [ExamenLaboratoire::STATUT_PUBLIE, ExamenLaboratoire::STATUT_ANNULE])
            ->setParameter('priorites', [ExamenLaboratoire::PRIORITE_URGENTE, ExamenLaboratoire::PRIORITE_STAT])
            ->getQuery()
            ->getSingleScalarResult();

        $valides = $repo->createQueryBuilder('e')
            ->andWhere('e.centre = :centre')
            ->andWhere('e.valideAt IS NOT NULL')
            ->andWhere('e.resultatAt IS NOT NULL')
            ->andWhere('e.valideAt >= :depuis')
            ->setParameter('centre', $centre)
            ->setParameter('depuis', new \DateTimeImmutable('-30 days'))
            ->orderBy('e.valideAt', 'DESC')
            ->setMaxResults(100)
            ->getQuery()
            ->getResult();

        $delais = [];
        foreach ($valides as $examen) {
            $debut = $examen->getResultatAt();
            $fin = $examen->getValideAt();
            if ($debut instanceof \DateTimeImmutable && $fin instanceof \DateTimeImmutable) {
                $secondes = $fin->getTimestamp() - $debut->getTimestamp();
                if ($secondes >= 0) {
                    $delais[] = $secondes;
                }
            }
        }

        $membres = $this->equipe->findActiveByCentre((int) $centre->getId());
        $techniciens = 0;
        foreach ($membres as $membre) {
            $membreUser = $membre->getUser();
            if ($membreUser instanceof PersonnelSante
                && $membreUser->getTypePersonnel() === PersonnelSante::TYPE_TECHNICIEN_LABO) {
                $techniciens++;
            }
        }

        return new JsonResponse([
            'parStatut' => $parStatut,
            'total' => array_sum($parStatut),
            'enAttente' => $parStatut[ExamenLaboratoire::STATUT_DEMANDE] + $parStatut[ExamenLaboratoire::STATUT_PRELEVE],
            'enAnalyse' => $parStatut[ExamenLaboratoire::STATUT_EN_ANALYSE],
            'aValider' => $parStatut[ExamenLaboratoire::STATUT_A_VALIDER],
            'publiesJour' => $publiesJour,
            'urgents' => $urgents,
            'delaiMoyenValidationMin' => $delais !== [] ? (int) round(array_sum($delais) / count($delais) / 60) : null,
            'techniciens' => $techniciens,
            'equipeActive' => count($membres),
            'recent' => array_map(static fn (ExamenLaboratoire $examen): array => self::serializeResume($examen), $recent),
        ]);
    }

    /**
     * GET /api/personnel/laboratoire/examens/{id}
     */
    #[Route('/api/personnel/laboratoire/examens/{id}', name: 'api_personnel_labo_examen', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function show(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireLaboAccess($personnel);

        return new JsonResponse(['examen' => self::serialize($this->resolveOwnExamen($id, $personnel))]);
    }

    /**
     * POST /api/personnel/laboratoire/documents (multipart: file)
     *
     * Conserve le bulletin source avant l'extraction OCR. Le document reste
     * privé et n'est accessible qu'aux membres de l'établissement et, une
     * fois publié, au patient concerné.
     */
    #[Route('/api/personnel/laboratoire/documents', name: 'api_personnel_labo_document_upload', methods: ['POST'])]
    public function uploadDocument(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_TECHNICIEN_LABO], 'Dépôt de bulletin réservé au technicien de laboratoire.');

        $file = $request->files->get('file');
        if (!$file instanceof UploadedFile) {
            throw new BadRequestHttpException('Aucun bulletin transmis.');
        }

        $media = $this->documentStorage->createLaboratoryDocument($file, $personnel);
        $this->em->persist($media);
        $this->em->flush();

        return new JsonResponse([
            'id' => $media->getId(),
            'documentUrl' => $media->getContentUrl(),
            'originalName' => $media->getOriginalName(),
        ], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/laboratoire/examens
     *
     * body: { dossierId, typeExamen, libelle, priorite?, commentaire? }
     */
    #[Route('/api/personnel/laboratoire/examens', name: 'api_personnel_labo_examen_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [
            PersonnelSante::TYPE_TECHNICIEN_LABO,
            PersonnelSante::TYPE_INFIRMIER,
            PersonnelSante::TYPE_SAGE_FEMME,
        ], 'Création de demande réservée aux soignants et au laboratoire.');

        $this->schemaSelfHeal->ensureWriteSchema('labo_examen_create');

        $data = $request->toArray();
        $typeExamen = strtoupper(trim((string) ($data['typeExamen'] ?? 'BIOCHIMIE')));
        if (!in_array($typeExamen, ExamenLaboratoire::TYPES, true)) {
            throw new BadRequestHttpException('Type d\'examen invalide.');
        }
        $libelle = trim((string) ($data['libelle'] ?? ''));
        if ($libelle === '') {
            throw new BadRequestHttpException('Le libellé de l\'examen est obligatoire.');
        }

        $dossier = $this->resolveOwnDossier((int) ($data['dossierId'] ?? 0), $personnel);
        $priorite = strtoupper(trim((string) ($data['priorite'] ?? ExamenLaboratoire::PRIORITE_NORMALE)));
        if (!in_array($priorite, ExamenLaboratoire::PRIORITES, true)) {
            $priorite = ExamenLaboratoire::PRIORITE_NORMALE;
        }

        $examen = (new ExamenLaboratoire())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setDemandePar($personnel)
            ->setTypeExamen($typeExamen)
            ->setLibelle(mb_substr($libelle, 0, 255))
            ->setPriorite($priorite)
            ->setCommentaire(isset($data['commentaire']) ? mb_substr(trim((string) $data['commentaire']), 0, 5000) : null)
            ->setStatut(ExamenLaboratoire::STATUT_DEMANDE);

        $this->em->persist($examen);
        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setType(DossierEvenement::TYPE_LABO)
            ->setTitre('Demande d\'examen : '.$libelle)
            ->setDetails([
                'numero' => $examen->getNumero(),
                'phase' => 'DEMANDE',
                'priorite' => $priorite,
            ])
            ->setAuteur($personnel));
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/laboratoire/examens/{id}/prelevement
     */
    #[Route('/api/personnel/laboratoire/examens/{id}/prelevement', name: 'api_personnel_labo_prelevement', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function prelevement(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [
            PersonnelSante::TYPE_TECHNICIEN_LABO,
            PersonnelSante::TYPE_INFIRMIER,
            PersonnelSante::TYPE_SAGE_FEMME,
        ], 'Prélèvement réservé au laboratoire et aux soignants.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if (!in_array($examen->getStatut(), [ExamenLaboratoire::STATUT_DEMANDE, ExamenLaboratoire::STATUT_PRELEVE], true)) {
            throw new BadRequestHttpException('Cet examen ne peut plus être prélevé (statut '.$examen->getStatut().').');
        }

        $examen
            ->setStatut(ExamenLaboratoire::STATUT_PRELEVE)
            ->setPrelevementAt($examen->getPrelevementAt() ?? new \DateTimeImmutable())
            ->setTechnicien($personnel);
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    /**
     * POST /api/personnel/laboratoire/examens/{id}/analyser
     *
     * Passage explicite du prélèvement à l'analyse : le tableau de bord
     * distingue ainsi l'échantillon reçu du bulletin en cours de lecture.
     */
    #[Route('/api/personnel/laboratoire/examens/{id}/analyser', name: 'api_personnel_labo_analyser', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function analyser(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_TECHNICIEN_LABO], 'Analyse réservée au technicien de laboratoire.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if (!in_array($examen->getStatut(), [ExamenLaboratoire::STATUT_PRELEVE, ExamenLaboratoire::STATUT_EN_ANALYSE], true)) {
            throw new BadRequestHttpException('Seul un échantillon prélevé peut passer en analyse.');
        }

        $examen
            ->setStatut(ExamenLaboratoire::STATUT_EN_ANALYSE)
            ->setTechnicien($personnel);
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    /**
     * POST /api/personnel/laboratoire/examens/{id}/resultats
     *
     * body: { resultats: [...], conclusion?, commentaire?, ocrTexte?,
     *         ocrConfiance?, documentUrl? }
     */
    #[Route('/api/personnel/laboratoire/examens/{id}/resultats', name: 'api_personnel_labo_resultats', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function resultats(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_TECHNICIEN_LABO], 'Saisie des résultats réservée au technicien de laboratoire.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if (in_array($examen->getStatut(), [ExamenLaboratoire::STATUT_VALIDE, ExamenLaboratoire::STATUT_PUBLIE, ExamenLaboratoire::STATUT_ANNULE], true)) {
            throw new BadRequestHttpException('Un examen validé ou publié ne peut plus être modifié.');
        }
        if (!in_array($examen->getStatut(), [ExamenLaboratoire::STATUT_EN_ANALYSE, ExamenLaboratoire::STATUT_A_VALIDER], true)) {
            throw new BadRequestHttpException('Démarrez l\'analyse avant de saisir les résultats.');
        }

        $data = $request->toArray();
        $resultats = self::normalizeResultats($data['resultats'] ?? []);
        if ($resultats === []) {
            throw new BadRequestHttpException('Ajoutez au moins une ligne de résultat.');
        }

        $documentUrl = trim((string) ($data['documentUrl'] ?? ''));
        if ($documentUrl !== '' && !str_starts_with($documentUrl, '/api/media_objects/') && !str_starts_with($documentUrl, 'data:image/')) {
            throw new BadRequestHttpException('Le document source doit être un média de la plateforme.');
        }

        $examen
            ->setResultats($resultats)
            ->setConclusion(isset($data['conclusion']) ? mb_substr(trim((string) $data['conclusion']), 0, 5000) : null)
            ->setCommentaire(isset($data['commentaire']) ? mb_substr(trim((string) $data['commentaire']), 0, 5000) : null)
            ->setOcrTexte(isset($data['ocrTexte']) ? mb_substr((string) $data['ocrTexte'], 0, 20000) : null)
            ->setOcrConfiance(isset($data['ocrConfiance']) && is_numeric($data['ocrConfiance']) ? (float) $data['ocrConfiance'] : null)
            ->setDocumentUrl($documentUrl !== '' ? $documentUrl : $examen->getDocumentUrl())
            ->setTechnicien($personnel)
            ->setResultatAt(new \DateTimeImmutable())
            ->setStatut(ExamenLaboratoire::STATUT_A_VALIDER);
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    /**
     * POST /api/personnel/laboratoire/examens/{id}/valider
     *
     * body: { signatureImage }
     *
     * La validation est signée : la signature manuscrite est obligatoire et
     * son empreinte SHA-256 scelle le bulletin avec l'identité du technicien.
     */
    #[Route('/api/personnel/laboratoire/examens/{id}/valider', name: 'api_personnel_labo_valider', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function valider(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('labo_valider');

        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_TECHNICIEN_LABO], 'Validation réservée au technicien de laboratoire.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if ($examen->getStatut() !== ExamenLaboratoire::STATUT_A_VALIDER) {
            throw new BadRequestHttpException('Seul un bulletin à valider peut être signé.');
        }
        if ($examen->getResultats() === []) {
            throw new BadRequestHttpException('Le bulletin ne contient aucun résultat.');
        }

        $data = $request->toArray();
        $signature = trim((string) ($data['signatureImage'] ?? ''));
        if ($signature === '' || !str_starts_with($signature, 'data:image/')) {
            throw new BadRequestHttpException('La signature manuscrite est obligatoire pour valider un bulletin.');
        }
        if (strlen($signature) > self::SIGNATURE_MAX_BYTES) {
            throw new BadRequestHttpException('La signature dépasse la taille maximale de 1,5 Mo.');
        }

        $now = new \DateTimeImmutable();
        $empreinte = hash('sha256', implode('|', [
            $signature,
            (string) $examen->getId(),
            $examen->getNumero(),
            json_encode($examen->getResultats(), JSON_UNESCAPED_UNICODE) ?: '',
            (string) $personnel->getId(),
            $now->format('c'),
        ]));

        $examen
            ->setStatut(ExamenLaboratoire::STATUT_VALIDE)
            ->setValidePar($personnel)
            ->setValideAt($now)
            ->setSignatureHash($empreinte)
            ->setCachetUrl($personnel->getEtablissement()?->getCachetUrl());
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    /**
     * POST /api/personnel/laboratoire/examens/{id}/publier
     *
     * Publie le bulletin validé au dossier, notifie le patient et diffuse la
     * mise à jour temps réel à l'équipe.
     */
    #[Route('/api/personnel/laboratoire/examens/{id}/publier', name: 'api_personnel_labo_publier', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function publier(int $id): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('labo_publier');

        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_TECHNICIEN_LABO], 'Publication réservée au technicien de laboratoire.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if ($examen->getStatut() !== ExamenLaboratoire::STATUT_VALIDE) {
            throw new BadRequestHttpException('Seul un bulletin validé peut être publié.');
        }

        $dossier = $examen->getDossier();
        if (!$dossier instanceof DossierMedical) {
            throw new BadRequestHttpException('Le dossier patient est introuvable.');
        }

        $now = new \DateTimeImmutable();
        $examen
            ->setStatut(ExamenLaboratoire::STATUT_PUBLIE)
            ->setPublieAt($now);

        $details = [
            'examenId' => $examen->getId(),
            'numero' => $examen->getNumero(),
            'phase' => 'PUBLIE',
            'typeExamen' => $examen->getTypeExamen(),
            'priorite' => $examen->getPriorite(),
            'resultats' => $examen->getResultats(),
            'conclusion' => $examen->getConclusion(),
            'commentaire' => $examen->getCommentaire(),
            'documentUrl' => $examen->getDocumentUrl(),
            'signatureHash' => $examen->getSignatureHash(),
            'validePar' => trim(($personnel->getNom() ?? '').' '.($personnel->getPrenom() ?? '')),
            'valideAt' => $examen->getValideAt()?->format('c'),
        ];

        $evenement = (new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($examen->getPatient())
            ->setCentre($examen->getCentre())
            ->setType(DossierEvenement::TYPE_LABO)
            ->setTitre('Résultat de laboratoire : '.$examen->getLibelle())
            ->setDetails($details)
            ->setAuteur($personnel)
            ->setSignatureHash($examen->getSignatureHash())
            ->setCachetUrl($examen->getCachetUrl());

        $this->em->persist($evenement);

        $patient = $examen->getPatient();
        if ($patient instanceof Patient) {
            try {
                $this->clinicalMailer->sendResultsAvailableEmail($patient, (string) $examen->getTypeExamen(), (string) $examen->getNumero(), '/patient/dossier', $examen->getCentre());
            } catch (\Throwable) {
                // L'email ne bloque pas la publication.
            }

            $this->notifications->create(
                $patient,
                'LABO',
                'Résultat de laboratoire disponible',
                'Votre bulletin '.$examen->getNumero().' est disponible dans votre dossier.',
                '/patient/dossier',
            );
        }

        $this->em->flush();

        $targets = [];
        foreach ($this->equipe->findActiveByCentre((int) $examen->getCentre()?->getId()) as $membre) {
            if ($membre->getUser()) {
                $targets[] = (string) $membre->getUser()->getId();
            }
        }
        if ($examen->getPatient()) {
            $targets[] = (string) $examen->getPatient()->getId();
        }
        $targets = array_values(array_unique($targets));
        if ($targets !== []) {
            $this->messageBus->dispatch(new WebSocketNotification('dossier_mis_a_jour', [
                'etablissementId' => $examen->getCentre()?->getId(),
                'dossierId' => $dossier->getId(),
                'numero' => $dossier->getNumero(),
                'type' => DossierEvenement::TYPE_LABO,
                'evenementId' => $evenement->getId(),
                'examenId' => $examen->getId(),
                'auteur' => trim(($personnel->getNom() ?? '').' '.($personnel->getPrenom() ?? '')),
                'at' => $now->format('c'),
            ], $targets));
        }

        return new JsonResponse(['examen' => self::serialize($examen), 'evenementId' => $evenement->getId()]);
    }

    /**
     * POST /api/personnel/laboratoire/examens/{id}/annuler
     */
    #[Route('/api/personnel/laboratoire/examens/{id}/annuler', name: 'api_personnel_labo_annuler', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function annuler(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_TECHNICIEN_LABO], 'Annulation réservée au technicien de laboratoire.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if (in_array($examen->getStatut(), [ExamenLaboratoire::STATUT_PUBLIE, ExamenLaboratoire::STATUT_ANNULE], true)) {
            throw new BadRequestHttpException('Ce bulletin ne peut plus être annulé.');
        }

        $data = $request->toArray();
        $examen
            ->setStatut(ExamenLaboratoire::STATUT_ANNULE)
            ->setCommentaire(isset($data['motif']) ? mb_substr(trim((string) $data['motif']), 0, 5000) : $examen->getCommentaire());
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    private function requireLaboAccess(PersonnelSante $personnel): void
    {
        if ($personnel->getTypePersonnel() === PersonnelSante::TYPE_TECHNICIEN_LABO) {
            return;
        }
        if (in_array($personnel->getTypePersonnel(), [
            PersonnelSante::TYPE_INFIRMIER,
            PersonnelSante::TYPE_SAGE_FEMME,
        ], true)) {
            return;
        }

        throw new AccessDeniedHttpException('Le circuit de laboratoire est réservé au technicien et aux soignants.');
    }

    private function resolveOwnExamen(int $id, PersonnelSante $personnel): ExamenLaboratoire
    {
        $examen = $this->em->getRepository(ExamenLaboratoire::class)->find($id);
        if (!$examen instanceof ExamenLaboratoire
            || $examen->getCentre()?->getId() !== $personnel->getEtablissement()?->getId()) {
            throw new NotFoundHttpException('Examen introuvable dans votre établissement.');
        }

        return $examen;
    }

    private function resolveOwnDossier(int $id, PersonnelSante $personnel): DossierMedical
    {
        $dossier = $this->dossiers->find($id);
        if (!$dossier instanceof DossierMedical
            || $dossier->getCentre()?->getId() !== $personnel->getEtablissement()?->getId()) {
            throw new NotFoundHttpException('Dossier introuvable dans votre établissement.');
        }

        return $dossier;
    }

    private function resolveManagedCentre(User $user, Request $request): CentreDeSante
    {
        if ($this->isAdmin($user)) {
            $centreId = $request->query->get('centre');
            if ($centreId) {
                $centre = $this->em->getRepository(CentreDeSante::class)->find((int) $centreId);
                if ($centre instanceof CentreDeSante) {
                    return $centre;
                }
            }
        }

        $centre = $this->equipe->findManagedCentre($user);
        if (!$centre instanceof CentreDeSante) {
            throw new AccessDeniedHttpException(
                'Vous devez avoir un rôle managérial (DIRECTEUR / GESTIONNAIRE) sur un établissement.'
            );
        }

        return $centre;
    }

    private function assertCanManage(User $user, CentreDeSante $centre): void
    {
        if ($this->isAdmin($user) || $this->equipe->canManage($user, $centre)) {
            return;
        }

        throw new AccessDeniedHttpException('Accès réservé aux managers de cet établissement.');
    }

    /**
     * @return array<int, array{code: string, libelle: string, valeur: string, unite: string, reference: string, interpretation: string}>
     */
    private static function normalizeResultats(mixed $raw): array
    {
        if (!is_array($raw)) {
            return [];
        }

        $lignes = [];
        foreach (array_slice($raw, 0, 200) as $row) {
            if (!is_array($row)) {
                continue;
            }
            $libelle = trim((string) ($row['libelle'] ?? ''));
            $valeur = trim((string) ($row['valeur'] ?? ''));
            if ($libelle === '' && $valeur === '') {
                continue;
            }
            $lignes[] = [
                'code' => mb_substr(trim((string) ($row['code'] ?? '')), 0, 60),
                'libelle' => mb_substr($libelle, 0, 180),
                'valeur' => mb_substr($valeur, 0, 120),
                'unite' => mb_substr(trim((string) ($row['unite'] ?? '')), 0, 40),
                'reference' => mb_substr(trim((string) ($row['reference'] ?? '')), 0, 120),
                'interpretation' => mb_substr(trim((string) ($row['interpretation'] ?? '')), 0, 20),
            ];
        }

        return $lignes;
    }

    /** @return array<string, mixed> */
    private static function serializeResume(ExamenLaboratoire $examen): array
    {
        $patient = $examen->getPatient();
        $dossier = $examen->getDossier();
        $technicien = $examen->getTechnicien();

        return [
            'id' => $examen->getId(),
            'numero' => $examen->getNumero(),
            'typeExamen' => $examen->getTypeExamen(),
            'libelle' => $examen->getLibelle(),
            'priorite' => $examen->getPriorite(),
            'statut' => $examen->getStatut(),
            'createdAt' => $examen->getCreatedAt()->format('c'),
            'resultatAt' => $examen->getResultatAt()?->format('c'),
            'valideAt' => $examen->getValideAt()?->format('c'),
            'publieAt' => $examen->getPublieAt()?->format('c'),
            'patient' => $patient ? [
                'nom' => $patient->getNom(),
                'prenom' => $patient->getPrenom(),
            ] : null,
            'dossier' => $dossier ? ['numero' => $dossier->getNumero()] : null,
            'technicien' => $technicien ? trim(($technicien->getNom() ?? '').' '.($technicien->getPrenom() ?? '')) : null,
        ];
    }

    /** @return array<string, mixed> */
    private static function serialize(ExamenLaboratoire $examen): array
    {
        $patient = $examen->getPatient();
        $dossier = $examen->getDossier();
        $demandeur = $examen->getDemandePar();
        $technicien = $examen->getTechnicien();
        $valideur = $examen->getValidePar();

        return [
            'id' => $examen->getId(),
            'numero' => $examen->getNumero(),
            'typeExamen' => $examen->getTypeExamen(),
            'libelle' => $examen->getLibelle(),
            'priorite' => $examen->getPriorite(),
            'statut' => $examen->getStatut(),
            'prelevementAt' => $examen->getPrelevementAt()?->format('c'),
            'resultatAt' => $examen->getResultatAt()?->format('c'),
            'resultats' => $examen->getResultats(),
            'conclusion' => $examen->getConclusion(),
            'commentaire' => $examen->getCommentaire(),
            'ocrTexte' => $examen->getOcrTexte(),
            'ocrConfiance' => $examen->getOcrConfiance(),
            'documentUrl' => $examen->getDocumentUrl(),
            'signatureHash' => $examen->getSignatureHash(),
            'cachetUrl' => $examen->getCachetUrl(),
            'valideAt' => $examen->getValideAt()?->format('c'),
            'publieAt' => $examen->getPublieAt()?->format('c'),
            'createdAt' => $examen->getCreatedAt()->format('c'),
            'updatedAt' => $examen->getUpdatedAt()->format('c'),
            'patient' => $patient ? [
                'id' => (string) $patient->getId(),
                'nom' => $patient->getNom(),
                'prenom' => $patient->getPrenom(),
                'telephone' => $patient->getTelephone(),
                'email' => $patient->getEmail(),
            ] : null,
            'dossier' => $dossier ? [
                'id' => $dossier->getId(),
                'numero' => $dossier->getNumero(),
            ] : null,
            'demandePar' => $demandeur ? trim(($demandeur->getNom() ?? '').' '.($demandeur->getPrenom() ?? '')) : null,
            'technicien' => $technicien ? trim(($technicien->getNom() ?? '').' '.($technicien->getPrenom() ?? '')) : null,
            'validePar' => $valideur ? trim(($valideur->getNom() ?? '').' '.($valideur->getPrenom() ?? '')) : null,
        ];
    }
}
