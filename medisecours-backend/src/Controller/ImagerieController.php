<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\ExamenImagerie;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Repository\DossierMedicalRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Service\ImagingDocumentStorage;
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
 * Circuit d'imagerie d'établissement (radiologie, échographie, scanner, IRM).
 *
 * Le manipulateur voit les demandes arriver depuis les dossiers patients,
 * programme le créneau (la convocation est notifiée au patient), réalise
 * le cliché, rédige le compte rendu (saisi ou déposé en PDF/image), signe
 * puis publie au dossier. La publication écrit un événement RADIO dans le
 * dossier, notifie le patient et rafraîchit en temps réel les écrans de
 * l'équipe et du patient.
 *
 * Toutes les routes sont protégées par le double verrou du circuit
 * personnel : compte validé et adhésion active à l'établissement.
 */
class ImagerieController extends AbstractController
{
    use PersonnelAccessTrait;

    private const SIGNATURE_MAX_BYTES = 1_572_864;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly DossierMedicalRepository $dossiers,
        private readonly NotificationService $notifications,
        private readonly MessageBusInterface $messageBus,
        private readonly ImagingDocumentStorage $documentStorage,
        private readonly ClinicalMailerService $clinicalMailer,
        private readonly SchemaSelfHeal $schemaSelfHeal,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    /**
     * GET /api/personnel/imagerie/examens?statut=&modalite=&q=&dossierId=
     */
    #[Route('/api/personnel/imagerie/examens', name: 'api_personnel_imagerie_examens', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireImagerieAccess($personnel);

        $qb = $this->em->getRepository(ExamenImagerie::class)->createQueryBuilder('e')
            ->join('e.patient', 'p')
            ->addSelect('p')
            ->join('e.dossier', 'd')
            ->addSelect('d')
            ->andWhere('e.centre = :centre')
            ->setParameter('centre', $personnel->getEtablissement())
            ->orderBy('e.createdAt', 'DESC')
            ->setMaxResults(150);

        $statut = strtoupper(trim((string) $request->query->get('statut', '')));
        if ($statut !== '' && in_array($statut, ExamenImagerie::STATUTS, true)) {
            $qb->andWhere('e.statut = :statut')->setParameter('statut', $statut);
        }

        $modalite = strtoupper(trim((string) $request->query->get('modalite', '')));
        if ($modalite !== '' && in_array($modalite, ExamenImagerie::MODALITES, true)) {
            $qb->andWhere('e.modalite = :modalite')->setParameter('modalite', $modalite);
        }

        $priorite = strtoupper(trim((string) $request->query->get('priorite', '')));
        if (in_array($priorite, ExamenImagerie::PRIORITES, true)) {
            $qb->andWhere('e.priorite = :priorite')->setParameter('priorite', $priorite);
        }

        $dossierId = filter_var($request->query->get('dossierId'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($dossierId !== false && $dossierId !== null) {
            $qb->andWhere('d.id = :dossierId')->setParameter('dossierId', $dossierId);
        }

        $q = trim((string) $request->query->get('q', ''));
        if ($q !== '') {
            $qb->andWhere('(LOWER(p.nom) LIKE :q OR LOWER(p.prenom) LIKE :q OR LOWER(e.numero) LIKE :q OR LOWER(e.libelle) LIKE :q OR LOWER(e.region) LIKE :q OR LOWER(d.numero) LIKE :q)')
                ->setParameter('q', '%'.mb_strtolower(mb_substr($q, 0, 80)).'%');
        }

        $examens = $qb->getQuery()->getResult();

        return new JsonResponse([
            'examens' => array_map(static fn (ExamenImagerie $examen): array => self::serialize($examen), $examens),
        ]);
    }

    /**
     * GET /api/personnel/imagerie/tableau
     */
    #[Route('/api/personnel/imagerie/tableau', name: 'api_personnel_imagerie_tableau', methods: ['GET'])]
    public function tableau(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireImagerieAccess($personnel);

        $centre = $personnel->getEtablissement();
        $repo = $this->em->getRepository(ExamenImagerie::class);

        $rows = $repo->createQueryBuilder('e')
            ->select('e.statut', 'COUNT(e.id) AS total')
            ->andWhere('e.centre = :centre')
            ->setParameter('centre', $centre)
            ->groupBy('e.statut')
            ->getQuery()
            ->getArrayResult();

        $parStatut = array_fill_keys(ExamenImagerie::STATUTS, 0);
        foreach ($rows as $row) {
            $parStatut[(string) $row['statut']] = (int) $row['total'];
        }

        $today = new \DateTimeImmutable('today');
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
            ->setParameter('fermes', [ExamenImagerie::STATUT_PUBLIE, ExamenImagerie::STATUT_ANNULE])
            ->setParameter('priorites', [ExamenImagerie::PRIORITE_URGENTE, ExamenImagerie::PRIORITE_STAT])
            ->getQuery()
            ->getSingleScalarResult();

        return new JsonResponse([
            'parStatut' => $parStatut,
            'enAttente' => $parStatut[ExamenImagerie::STATUT_DEMANDE],
            'programmes' => $parStatut[ExamenImagerie::STATUT_PROGRAMME],
            'enCours' => $parStatut[ExamenImagerie::STATUT_REALISE],
            'aValider' => $parStatut[ExamenImagerie::STATUT_A_VALIDER],
            'programmesJour' => $programmesJour,
            'publiesJour' => $publiesJour,
            'urgents' => $urgents,
        ]);
    }

    /**
     * GET /api/personnel/imagerie/examens/{id}
     */
    #[Route('/api/personnel/imagerie/examens/{id}', name: 'api_personnel_imagerie_examen', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function show(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireImagerieAccess($personnel);

        return new JsonResponse(['examen' => self::serialize($this->resolveOwnExamen($id, $personnel))]);
    }

    /**
     * POST /api/personnel/imagerie/documents (multipart: file)
     *
     * Conserve le compte rendu ou le cliché source avant publication. Le
     * document reste privé et n'est accessible qu'aux membres de
     * l'établissement et, une fois publié, au patient concerné.
     */
    #[Route('/api/personnel/imagerie/documents', name: 'api_personnel_imagerie_document_upload', methods: ['POST'])]
    public function uploadDocument(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_MANIPULATEUR_RADIO], 'Dépôt de document réservé au service d\'imagerie.');

        $file = $request->files->get('file');
        if (!$file instanceof UploadedFile) {
            throw new BadRequestHttpException('Aucun document transmis.');
        }

        $media = $this->documentStorage->createImagingDocument($file, $personnel);
        $media->setCentre($personnel->getEtablissement());
        $this->em->persist($media);
        $this->em->flush();

        return new JsonResponse([
            'id' => $media->getId(),
            'documentUrl' => $media->getContentUrl(),
            'originalName' => $media->getOriginalName(),
        ], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/imagerie/examens
     *
     * body: { dossierId, modalite, region?, libelle, priorite?, commentaire? }
     */
    #[Route('/api/personnel/imagerie/examens', name: 'api_personnel_imagerie_examen_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [
            PersonnelSante::TYPE_MANIPULATEUR_RADIO,
            PersonnelSante::TYPE_INFIRMIER,
            PersonnelSante::TYPE_SAGE_FEMME,
        ], 'Création de demande réservée aux soignants et au plateau d\'imagerie.');

        $this->schemaSelfHeal->ensureWriteSchema('imagerie_examen_create');

        $data = $request->toArray();
        $modalite = strtoupper(trim((string) ($data['modalite'] ?? 'RADIOGRAPHIE')));
        if (!in_array($modalite, ExamenImagerie::MODALITES, true)) {
            throw new BadRequestHttpException('Modalité d\'imagerie invalide.');
        }
        $region = trim((string) ($data['region'] ?? ''));
        if ($region === '') {
            throw new BadRequestHttpException('La région anatomique est obligatoire.');
        }
        $libelle = trim((string) ($data['libelle'] ?? ''));
        if ($libelle === '') {
            throw new BadRequestHttpException('Le libellé de l\'examen est obligatoire.');
        }

        $dossier = $this->resolveOwnDossier((int) ($data['dossierId'] ?? 0), $personnel);
        $priorite = strtoupper(trim((string) ($data['priorite'] ?? ExamenImagerie::PRIORITE_NORMALE)));
        if (!in_array($priorite, ExamenImagerie::PRIORITES, true)) {
            $priorite = ExamenImagerie::PRIORITE_NORMALE;
        }

        $examen = (new ExamenImagerie())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setDemandePar($personnel)
            ->setModalite($modalite)
            ->setRegion(mb_substr($region, 0, 120))
            ->setLibelle(mb_substr($libelle, 0, 255))
            ->setPriorite($priorite)
            ->setCommentaire(isset($data['commentaire']) ? mb_substr(trim((string) $data['commentaire']), 0, 5000) : null)
            ->setStatut(ExamenImagerie::STATUT_DEMANDE);

        $this->em->persist($examen);
        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setType(DossierEvenement::TYPE_RADIO)
            ->setTitre('Demande d\'imagerie : '.$libelle)
            ->setDetails([
                'numero' => $examen->getNumero(),
                'phase' => 'DEMANDE',
                'modalite' => $modalite,
                'region' => $region,
                'priorite' => $priorite,
            ])
            ->setAuteur($personnel));
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/imagerie/examens/{id}/programmer
     *
     * body: { scheduledAt, salle? }
     *
     * Le créneau est notifié au patient (convocation) et publié dans le
     * temps réel de l'équipe.
     */
    #[Route('/api/personnel/imagerie/examens/{id}/programmer', name: 'api_personnel_imagerie_programmer', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function programmer(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_MANIPULATEUR_RADIO], 'La programmation est réservée au plateau d\'imagerie.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if (!in_array($examen->getStatut(), [ExamenImagerie::STATUT_DEMANDE, ExamenImagerie::STATUT_PROGRAMME], true)) {
            throw new BadRequestHttpException('Cet examen ne peut plus être programmé (statut '.$examen->getStatut().').');
        }

        $data = $request->toArray();
        $scheduledAt = $this->parseDateTime($data['scheduledAt'] ?? null);
        if ($scheduledAt === null) {
            throw new BadRequestHttpException('La date et l\'heure du créneau sont obligatoires.');
        }

        $salle = isset($data['salle']) ? mb_substr(trim((string) $data['salle']), 0, 60) : null;

        $examen
            ->setStatut(ExamenImagerie::STATUT_PROGRAMME)
            ->setScheduledAt($scheduledAt)
            ->setSalle($salle !== '' ? $salle : null)
            ->setManipulateur($personnel);
        $this->em->flush();

        $patient = $examen->getPatient();
        if ($patient instanceof Patient) {
            $this->notifications->create(
                $patient,
                'RADIO',
                'Convocation imagerie',
                sprintf(
                    'Votre examen « %s » est programmé le %s%s.',
                    $examen->getLibelle(),
                    $scheduledAt->format('d/m/Y à H:i'),
                    $examen->getSalle() ? ' ('.$examen->getSalle().')' : ''
                ),
                '/patient/dossier',
            );
            try {
                $this->clinicalMailer->sendAppointmentScheduledEmail(
                    $patient,
                    (string) $examen->getLibelle(),
                    $scheduledAt->format('d/m/Y à H:i'),
                    $examen->getSalle(),
                    '/patient/dossier',
                    $examen->getCentre(),
                );
            } catch (\Throwable) {
                // L'email ne bloque pas la programmation.
            }
            $this->em->flush();
        }

        $this->publishDossier($personnel, $examen, 'PROGRAMME', null);

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    /**
     * POST /api/personnel/imagerie/examens/{id}/realiser
     *
     * body: { consentement, grossesseEcartee?, allergieContraste? }
     *
     * Le cliché est acquis : le consentement est traçé, la grossesse est
     * écartée avant toute exposition chez la femme en âge de procréer.
     */
    #[Route('/api/personnel/imagerie/examens/{id}/realiser', name: 'api_personnel_imagerie_realiser', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function realiser(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_MANIPULATEUR_RADIO], 'La réalisation est réservée au plateau d\'imagerie.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if (!in_array($examen->getStatut(), [ExamenImagerie::STATUT_PROGRAMME, ExamenImagerie::STATUT_DEMANDE], true)) {
            throw new BadRequestHttpException('Seul un examen programmé ou demandé peut être réalisé.');
        }

        $this->schemaSelfHeal->ensureWriteSchema('imagerie_realiser');

        $data = $request->toArray();
        $consentement = $this->toBool($data['consentement'] ?? false);
        if (!$consentement) {
            throw new BadRequestHttpException('Le consentement du patient est obligatoire avant le cliché.');
        }
        $grossesseEcartee = array_key_exists('grossesseEcartee', $data) && $data['grossesseEcartee'] !== null
            ? $this->toBool($data['grossesseEcartee'])
            : null;
        $allergie = isset($data['allergieContraste']) ? mb_substr(trim((string) $data['allergieContraste']), 0, 255) : null;

        $examen
            ->setStatut(ExamenImagerie::STATUT_REALISE)
            ->setRealizedAt(new \DateTimeImmutable())
            ->setConsentement(true)
            ->setGrossesseEcartee($grossesseEcartee)
            ->setAllergieContraste($allergie !== '' ? $allergie : null)
            ->setManipulateur($personnel);
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    /**
     * POST /api/personnel/imagerie/examens/{id}/compte-rendu
     *
     * body: { compteRendu, commentaire?, documentUrl? }
     *
     * Le compte rendu est saisi (ou déposé en document) puis passe en
     * attente de validation.
     */
    #[Route('/api/personnel/imagerie/examens/{id}/compte-rendu', name: 'api_personnel_imagerie_compte_rendu', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function compteRendu(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_MANIPULATEUR_RADIO], 'Le compte rendu est réservé au plateau d\'imagerie.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if (!in_array($examen->getStatut(), [ExamenImagerie::STATUT_REALISE, ExamenImagerie::STATUT_A_VALIDER], true)) {
            throw new BadRequestHttpException('Le cliché doit d\'abord être réalisé.');
        }

        $data = $request->toArray();
        $compteRendu = trim((string) ($data['compteRendu'] ?? ''));
        if (mb_strlen($compteRendu) < 10) {
            throw new BadRequestHttpException('Le compte rendu doit contenir au moins 10 caractères.');
        }

        $documentUrl = trim((string) ($data['documentUrl'] ?? ''));
        if ($documentUrl !== '' && !str_starts_with($documentUrl, '/api/media_objects/') && !str_starts_with($documentUrl, 'data:image/')) {
            throw new BadRequestHttpException('Le document source doit être un média de la plateforme.');
        }

        $examen
            ->setCompteRendu(mb_substr($compteRendu, 0, 20000))
            ->setCommentaire(isset($data['commentaire']) ? mb_substr(trim((string) $data['commentaire']), 0, 5000) : $examen->getCommentaire())
            ->setDocumentUrl($documentUrl !== '' ? $documentUrl : $examen->getDocumentUrl())
            ->setStatut(ExamenImagerie::STATUT_A_VALIDER)
            ->setManipulateur($personnel);
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    /**
     * POST /api/personnel/imagerie/examens/{id}/valider
     *
     * body: { signatureImage }
     *
     * La validation est signée : la signature manuscrite est obligatoire et
     * son empreinte SHA-256 scelle le compte rendu avec l'identité du
     * manipulateur.
     */
    #[Route('/api/personnel/imagerie/examens/{id}/valider', name: 'api_personnel_imagerie_valider', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function valider(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('imagerie_valider');

        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_MANIPULATEUR_RADIO], 'La validation est réservée au plateau d\'imagerie.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if ($examen->getStatut() !== ExamenImagerie::STATUT_A_VALIDER) {
            throw new BadRequestHttpException('Seul un compte rendu à valider peut être signé.');
        }
        if ($examen->getCompteRendu() === null || trim($examen->getCompteRendu()) === '') {
            throw new BadRequestHttpException('Le compte rendu est vide.');
        }

        $data = $request->toArray();
        $signature = trim((string) ($data['signatureImage'] ?? ''));
        if ($signature === '' || !str_starts_with($signature, 'data:image/')) {
            throw new BadRequestHttpException('La signature manuscrite est obligatoire pour valider le compte rendu.');
        }
        if (strlen($signature) > self::SIGNATURE_MAX_BYTES) {
            throw new BadRequestHttpException('La signature dépasse la taille maximale de 1,5 Mo.');
        }

        $now = new \DateTimeImmutable();
        $empreinte = hash('sha256', implode('|', [
            $signature,
            (string) $examen->getId(),
            $examen->getNumero(),
            (string) $examen->getCompteRendu(),
            (string) $personnel->getId(),
            $now->format('c'),
        ]));

        $examen
            ->setStatut(ExamenImagerie::STATUT_VALIDE)
            ->setValidePar($personnel)
            ->setValideAt($now)
            ->setSignatureHash($empreinte)
            ->setCachetUrl($personnel->getEtablissement()?->getCachetUrl());
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    /**
     * POST /api/personnel/imagerie/examens/{id}/publier
     *
     * Publie le compte rendu signé au dossier, notifie le patient et
     * diffuse la mise à jour temps réel à l'équipe.
     */
    #[Route('/api/personnel/imagerie/examens/{id}/publier', name: 'api_personnel_imagerie_publier', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function publier(int $id): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('imagerie_publier');

        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_MANIPULATEUR_RADIO], 'La publication est réservée au plateau d\'imagerie.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if ($examen->getStatut() !== ExamenImagerie::STATUT_VALIDE) {
            throw new BadRequestHttpException('Seul un compte rendu validé peut être publié.');
        }

        $dossier = $examen->getDossier();
        if (!$dossier instanceof DossierMedical) {
            throw new BadRequestHttpException('Le dossier patient est introuvable.');
        }

        $now = new \DateTimeImmutable();
        $examen
            ->setStatut(ExamenImagerie::STATUT_PUBLIE)
            ->setPublieAt($now);

        $details = [
            'examenId' => $examen->getId(),
            'numero' => $examen->getNumero(),
            'phase' => 'PUBLIE',
            'modalite' => $examen->getModalite(),
            'region' => $examen->getRegion(),
            'priorite' => $examen->getPriorite(),
            'compteRendu' => $examen->getCompteRendu(),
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
            ->setType(DossierEvenement::TYPE_RADIO)
            ->setTitre('Compte rendu d\'imagerie : '.$examen->getLibelle())
            ->setDetails($details)
            ->setAuteur($personnel)
            ->setSignatureHash($examen->getSignatureHash())
            ->setCachetUrl($examen->getCachetUrl());

        $this->em->persist($evenement);

        $patient = $examen->getPatient();
        if ($patient instanceof Patient) {
            $this->notifications->create(
                $patient,
                'RADIO',
                'Résultat d\'imagerie disponible',
                'Le compte rendu de votre examen '.$examen->getNumero().' est disponible dans votre dossier.',
                '/patient/dossier',
            );
            try {
                $this->clinicalMailer->sendResultsAvailableEmail($patient, (string) $examen->getLibelle(), (string) $examen->getNumero(), '/patient/dossier', $examen->getCentre());
            } catch (\Throwable) {
                // L'email ne bloque pas la publication.
            }
        }

        $this->em->flush();
        $this->publishDossier($personnel, $examen, 'PUBLIE', (int) $evenement->getId());

        return new JsonResponse(['examen' => self::serialize($examen), 'evenementId' => $evenement->getId()]);
    }

    /**
     * POST /api/personnel/imagerie/examens/{id}/annuler
     */
    #[Route('/api/personnel/imagerie/examens/{id}/annuler', name: 'api_personnel_imagerie_annuler', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function annuler(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_MANIPULATEUR_RADIO], 'L\'annulation est réservée au plateau d\'imagerie.');

        $examen = $this->resolveOwnExamen($id, $personnel);
        if (in_array($examen->getStatut(), [ExamenImagerie::STATUT_PUBLIE, ExamenImagerie::STATUT_ANNULE], true)) {
            throw new BadRequestHttpException('Cet examen ne peut plus être annulé.');
        }

        $data = $request->toArray();
        $examen
            ->setStatut(ExamenImagerie::STATUT_ANNULE)
            ->setCommentaire(isset($data['motif']) ? mb_substr(trim((string) $data['motif']), 0, 5000) : $examen->getCommentaire());
        $this->em->flush();

        return new JsonResponse(['examen' => self::serialize($examen)]);
    }

    private function requireImagerieAccess(PersonnelSante $personnel): void
    {
        if ($personnel->getTypePersonnel() === PersonnelSante::TYPE_MANIPULATEUR_RADIO) {
            return;
        }
        if (in_array($personnel->getTypePersonnel(), [
            PersonnelSante::TYPE_INFIRMIER,
            PersonnelSante::TYPE_SAGE_FEMME,
        ], true)) {
            return;
        }

        throw new AccessDeniedHttpException('Le circuit d\'imagerie est réservé au plateau technique et aux soignants.');
    }

    private function resolveOwnExamen(int $id, PersonnelSante $personnel): ExamenImagerie
    {
        $examen = $this->em->getRepository(ExamenImagerie::class)->find($id);
        if (!$examen instanceof ExamenImagerie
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

    /**
     * Diffuse la mise à jour temps réel de l'examen vers l'équipe active et
     * le patient (le frontend revalide ses caches SWR à la réception).
     */
    private function publishDossier(PersonnelSante $personnel, ExamenImagerie $examen, string $phase, ?int $evenementId): void
    {
        $dossier = $examen->getDossier();
        $centre = $examen->getCentre();
        if (!$dossier instanceof DossierMedical || !$centre instanceof CentreDeSante) {
            return;
        }

        $targets = [];
        foreach ($this->equipe->findActiveByCentre((int) $centre->getId()) as $membre) {
            if ($membre->getUser()) {
                $targets[] = (string) $membre->getUser()->getId();
            }
        }
        if ($examen->getPatient()) {
            $targets[] = (string) $examen->getPatient()->getId();
        }
        $targets = array_values(array_unique($targets));
        if ($targets === []) {
            return;
        }

        $payload = [
            'etablissementId' => $centre->getId(),
            'dossierId' => $dossier->getId(),
            'numero' => $dossier->getNumero(),
            'type' => DossierEvenement::TYPE_RADIO,
            'examenId' => $examen->getId(),
            'phase' => $phase,
            'auteur' => trim(($personnel->getNom() ?? '').' '.($personnel->getPrenom() ?? '')),
            'at' => (new \DateTimeImmutable())->format('c'),
        ];
        if ($evenementId !== null && $evenementId > 0) {
            $payload['evenementId'] = $evenementId;
        }

        $this->messageBus->dispatch(new WebSocketNotification('dossier_mis_a_jour', $payload, $targets));
    }

    private function parseDateTime(mixed $value): ?\DateTimeImmutable
    {
        if (!is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return new \DateTimeImmutable(trim($value));
        } catch (\Throwable) {
            return null;
        }
    }

    private function toBool(mixed $value): bool
    {
        if (is_bool($value)) {
            return $value;
        }
        if (is_string($value)) {
            return in_array(strtolower(trim($value)), ['1', 'true', 'oui', 'yes'], true);
        }

        return (bool) $value;
    }

    /** @return array<string, mixed> */
    private static function serialize(ExamenImagerie $examen): array
    {
        $patient = $examen->getPatient();
        $dossier = $examen->getDossier();
        $demandeur = $examen->getDemandePar();
        $manipulateur = $examen->getManipulateur();
        $valideur = $examen->getValidePar();

        return [
            'id' => $examen->getId(),
            'numero' => $examen->getNumero(),
            'modalite' => $examen->getModalite(),
            'region' => $examen->getRegion(),
            'libelle' => $examen->getLibelle(),
            'priorite' => $examen->getPriorite(),
            'statut' => $examen->getStatut(),
            'scheduledAt' => $examen->getScheduledAt()?->format('c'),
            'salle' => $examen->getSalle(),
            'consentement' => $examen->isConsentement(),
            'grossesseEcartee' => $examen->getGrossesseEcartee(),
            'allergieContraste' => $examen->getAllergieContraste(),
            'realizedAt' => $examen->getRealizedAt()?->format('c'),
            'compteRendu' => $examen->getCompteRendu(),
            'commentaire' => $examen->getCommentaire(),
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
            'dossier' => $dossier ? ['id' => $dossier->getId(), 'numero' => $dossier->getNumero()] : null,
            'demandePar' => $demandeur ? trim(($demandeur->getNom() ?? '').' '.($demandeur->getPrenom() ?? '')) : null,
            'manipulateur' => $manipulateur ? trim(($manipulateur->getNom() ?? '').' '.($manipulateur->getPrenom() ?? '')) : null,
            'validePar' => $valideur ? trim(($valideur->getNom() ?? '').' '.($valideur->getPrenom() ?? '')) : null,
        ];
    }
}
