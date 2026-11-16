<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\ArchiveConsultation;
use App\Entity\ArchiveDossier;
use App\Entity\CentreDeSante;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Repository\EtablissementEquipeRepository;
use App\Service\ArchiveDocumentStorage;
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
 * Circuit des archives d'établissement (archiviste médicale).
 *
 * Le dossier clôturé (signature apposée à la clôture) est réceptionné par
 * l'archiviste qui lui attribue une cote, vérifie la complétude, puis il
 * est rangé en rayonnage avec son emplacement (rayon / étage / boîte). La
 * sortie du fonds est tracée dans un journal obligatoire (motif), puis la
 * restitution clôture l'emprunt. La date d'échéance de conservation est
 * calculée à la réception (clôture + 20 ans) et pilote l'éligibilité à
 * l'élimination ; l'élimination exige une échéance atteinte et un motif.
 *
 * Toutes les routes sont protégées par le double verrou du circuit
 * personnel : compte validé et adhésion active.
 */
class ArchiveController extends AbstractController
{
    use PersonnelAccessTrait;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly MessageBusInterface $messageBus,
        private readonly SchemaSelfHeal $schemaSelfHeal,
        private readonly ArchiveDocumentStorage $documentStorage,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    /**
     * GET /api/personnel/archives/tableau
     */
    #[Route('/api/personnel/archives/tableau', name: 'api_personnel_archives_tableau', methods: ['GET'])]
    public function tableau(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $centre = $personnel->getEtablissement();
        $repo = $this->em->getRepository(ArchiveDossier::class);

        $enAttente = $this->countDossiersClosNonArchives($centre);

        $rows = $repo->createQueryBuilder('a')
            ->select('a.statut', 'COUNT(a.id) AS total')
            ->andWhere('a.centre = :centre')
            ->setParameter('centre', $centre)
            ->groupBy('a.statut')
            ->getQuery()
            ->getArrayResult();

        $parStatut = array_fill_keys(ArchiveDossier::STATUTS, 0);
        foreach ($rows as $row) {
            $parStatut[(string) $row['statut']] = (int) $row['total'];
        }

        $mois = new \DateTimeImmutable('first day of this month');
        $archivesCeMois = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.archivedAt >= :mois')
            ->setParameter('centre', $centre)
            ->setParameter('mois', $mois)
            ->getQuery()
            ->getSingleScalarResult();

        $consultationsMois = (int) $this->em->getRepository(ArchiveConsultation::class)->createQueryBuilder('c')
            ->select('COUNT(c.id)')
            ->andWhere('c.centre = :centre AND c.sortieAt >= :mois')
            ->setParameter('centre', $centre)
            ->setParameter('mois', $mois)
            ->getQuery()
            ->getSingleScalarResult();

        $today = new \DateTimeImmutable('today');
        $conservationEligibles = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.statut = :statut AND a.conservationJusquA <= :today')
            ->setParameter('centre', $centre)
            ->setParameter('statut', ArchiveDossier::STATUT_ARCHIVE)
            ->setParameter('today', $today)
            ->getQuery()
            ->getSingleScalarResult();

        // Emprunts non restitués depuis plus de 15 jours : relance nécessaire.
        $retards = (int) $this->em->getRepository(ArchiveConsultation::class)->createQueryBuilder('c')
            ->select('COUNT(c.id)')
            ->andWhere('c.centre = :centre AND c.retourAt IS NULL AND c.sortieAt < :limite')
            ->setParameter('centre', $centre)
            ->setParameter('limite', (new \DateTimeImmutable())->modify('-15 days'))
            ->getQuery()
            ->getSingleScalarResult();

        return new JsonResponse([
            'enAttente' => $enAttente,
            'enCours' => $parStatut[ArchiveDossier::STATUT_EN_COURS],
            'fonds' => $parStatut[ArchiveDossier::STATUT_ARCHIVE] + $parStatut[ArchiveDossier::STATUT_SORTI],
            'sortis' => $parStatut[ArchiveDossier::STATUT_SORTI],
            'elimines' => $parStatut[ArchiveDossier::STATUT_ELIMINE],
            'archivesCeMois' => $archivesCeMois,
            'consultationsMois' => $consultationsMois,
            'conservationEligibles' => $conservationEligibles,
            'retards' => $retards,
        ]);
    }

    /**
     * GET /api/personnel/archives/en-attente?q=
     *
     * Dossiers clôturés pas encore versés aux archives (les plus anciens
     * d'abord), avec le compte d'événements du dossier.
     */
    #[Route('/api/personnel/archives/en-attente', name: 'api_personnel_archives_en_attente', methods: ['GET'])]
    public function enAttente(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $centre = $personnel->getEtablissement();
        $qb = $this->em->getRepository(DossierMedical::class)->createQueryBuilder('d')
            ->join('d.patient', 'p')
            ->addSelect('p')
            ->leftJoin(ArchiveDossier::class, 'a', 'WITH', 'a.dossier = d')
            ->andWhere('d.centre = :centre AND d.statut = :statut AND a.id IS NULL')
            ->setParameter('centre', $centre)
            ->setParameter('statut', DossierMedical::STATUT_CLOS)
            ->orderBy('d.closedAt', 'ASC')
            ->setMaxResults(100);

        $q = trim((string) $request->query->get('q', ''));
        if ($q !== '') {
            $qb->andWhere('(LOWER(p.nom) LIKE :q OR LOWER(p.prenom) LIKE :q OR LOWER(d.numero) LIKE :q)')
                ->setParameter('q', '%'.mb_strtolower(mb_substr($q, 0, 80)).'%');
        }

        $dossiers = $qb->getQuery()->getResult();

        return new JsonResponse([
            'dossiers' => array_map(static fn (DossierMedical $dossier): array => self::serializeDossier($dossier), $dossiers),
        ]);
    }

    /**
     * GET /api/personnel/archives?statut=&q=
     */
    #[Route('/api/personnel/archives', name: 'api_personnel_archives_list', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $qb = $this->em->getRepository(ArchiveDossier::class)->createQueryBuilder('a')
            ->join('a.patient', 'p')
            ->addSelect('p')
            ->join('a.dossier', 'd')
            ->addSelect('d')
            ->andWhere('a.centre = :centre')
            ->setParameter('centre', $personnel->getEtablissement())
            ->orderBy('a.createdAt', 'DESC')
            ->setMaxResults(150);

        $statut = strtoupper(trim((string) $request->query->get('statut', '')));
        if ($statut !== '' && in_array($statut, ArchiveDossier::STATUTS, true)) {
            $qb->andWhere('a.statut = :statut')->setParameter('statut', $statut);
        }

        $q = trim((string) $request->query->get('q', ''));
        if ($q !== '') {
            $qb->andWhere('(LOWER(p.nom) LIKE :q OR LOWER(p.prenom) LIKE :q OR LOWER(a.cote) LIKE :q OR LOWER(d.numero) LIKE :q)')
                ->setParameter('q', '%'.mb_strtolower(mb_substr($q, 0, 80)).'%');
        }

        $archives = $qb->getQuery()->getResult();

        return new JsonResponse([
            'archives' => array_map(fn (ArchiveDossier $a): array => $this->serialize($a), $archives),
        ]);
    }

    /**
     * GET /api/personnel/archives/consultations
     *
     * Journal des sorties du fonds (50 dernières).
     */
    #[Route('/api/personnel/archives/consultations', name: 'api_personnel_archives_consultations', methods: ['GET'])]
    public function consultations(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $consultations = $this->em->getRepository(ArchiveConsultation::class)->createQueryBuilder('c')
            ->join('c.archive', 'a')
            ->addSelect('a')
            ->join('a.patient', 'p')
            ->addSelect('p')
            ->andWhere('c.centre = :centre')
            ->setParameter('centre', $personnel->getEtablissement())
            ->orderBy('c.sortieAt', 'DESC')
            ->setMaxResults(50)
            ->getQuery()
            ->getResult();

        return new JsonResponse([
            'consultations' => array_map(static fn (ArchiveConsultation $c): array => self::serializeConsultation($c), $consultations),
        ]);
    }

    /**
     * GET /api/personnel/archives/conservation-eligibles
     *
     * Archives dont l'échéance de conservation (clôture + 20 ans) est
     * atteinte : candidates à l'élimination sur décision.
     */
    #[Route('/api/personnel/archives/conservation-eligibles', name: 'api_personnel_archives_conservation_eligibles', methods: ['GET'])]
    public function conservationEligibles(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $today = new \DateTimeImmutable('today');
        $archives = $this->em->getRepository(ArchiveDossier::class)->createQueryBuilder('a')
            ->join('a.patient', 'p')
            ->addSelect('p')
            ->join('a.dossier', 'd')
            ->addSelect('d')
            ->andWhere('a.centre = :centre AND a.statut = :statut AND a.conservationJusquA <= :today')
            ->setParameter('centre', $personnel->getEtablissement())
            ->setParameter('statut', ArchiveDossier::STATUT_ARCHIVE)
            ->setParameter('today', $today)
            ->orderBy('a.conservationJusquA', 'ASC')
            ->setMaxResults(100)
            ->getQuery()
            ->getResult();

        return new JsonResponse([
            'eligibles' => array_map(fn (ArchiveDossier $a): array => $this->serialize($a), $archives),
        ]);
    }

    /**
     * GET /api/personnel/archives/{id}
     */
    #[Route('/api/personnel/archives/{id}', name: 'api_personnel_archives_show', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function show(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $archive = $this->resolveOwnArchive($id, $personnel);
        $journal = $this->em->getRepository(ArchiveConsultation::class)->createQueryBuilder('c')
            ->andWhere('c.archive = :archive')
            ->setParameter('archive', $archive)
            ->orderBy('c.sortieAt', 'DESC')
            ->setMaxResults(50)
            ->getQuery()
            ->getResult();

        return new JsonResponse([
            'archive' => $this->serialize($archive),
            'journal' => array_map(static fn (ArchiveConsultation $c): array => self::serializeConsultation($c), $journal),
        ]);
    }

    /**
     * POST /api/personnel/archives/archiver
     *
     * body: { dossierId, nombrePieces?, completudeVerifiee?, motif? }
     *
     * Réceptionne un dossier clôturé : cote attribuée, pièce journalisée.
     * Le rangement (emplacement) se fait en second temps via /ranger.
     */
    #[Route('/api/personnel/archives/archiver', name: 'api_personnel_archives_archiver', methods: ['POST'])]
    public function archiver(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $this->schemaSelfHeal->ensureWriteSchema('archives_archiver');

        $data = $request->toArray();
        $dossier = $this->resolveOwnDossier((int) ($data['dossierId'] ?? 0), $personnel);
        if ($dossier->getStatut() !== DossierMedical::STATUT_CLOS) {
            throw new BadRequestHttpException('Seul un dossier clôturé peut être versé aux archives.');
        }

        $existante = $this->em->getRepository(ArchiveDossier::class)->findOneBy(['dossier' => $dossier]);
        if ($existante instanceof ArchiveDossier) {
            return new JsonResponse(
                ['error' => 'Ce dossier est déjà archivé (cote '.$existante->getCote().').', 'archive' => $this->serialize($existante)],
                Response::HTTP_CONFLICT,
            );
        }

        $nombrePieces = self::toInt($data['nombrePieces'] ?? null);
        if ($nombrePieces !== null && ($nombrePieces < 1 || $nombrePieces > 100000)) {
            throw new BadRequestHttpException('Le nombre de pièces est incohérent.');
        }

        $reference = $dossier->getClosedAt() ?? $dossier->getCreatedAt();
        $archive = (new ArchiveDossier())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setReceptionnePar($personnel)
            ->setNombrePieces($nombrePieces)
            ->setCompletudeVerifiee($this->toBool($data['completudeVerifiee'] ?? false))
            ->setMotif(isset($data['motif']) ? mb_substr(trim((string) $data['motif']), 0, 2000) : null)
            ->setConservationJusquA($reference->modify('+20 years'));

        $this->em->persist($archive);
        $this->em->flush();

        $this->writeDossierEvent(
            $dossier,
            $personnel,
            'Dossier versé aux archives (cote '.$archive->getCote().')',
            ['cote' => $archive->getCote(), 'phase' => 'ARCHIVAGE', 'conservationJusquA' => $archive->getConservationJusquA()->format('Y-m-d')],
        );
        $this->em->flush();

        $this->publishDossier($personnel, $archive, 'ARCHIVAGE');

        return new JsonResponse(['archive' => $this->serialize($archive)], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/archives/{id}/ranger
     *
     * body: { rayon, etage?, boite? }
     *
     * Le dossier est rangé en rayonnage : emplacement définitif enregistré.
     */
    #[Route('/api/personnel/archives/{id}/ranger', name: 'api_personnel_archives_ranger', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function ranger(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $archive = $this->resolveOwnArchive($id, $personnel);
        if ($archive->getStatut() !== ArchiveDossier::STATUT_EN_COURS) {
            throw new BadRequestHttpException('Seul un dossier réceptionné en cours peut être rangé.');
        }

        $data = $request->toArray();
        $rayon = trim((string) ($data['rayon'] ?? ''));
        if ($rayon === '') {
            throw new BadRequestHttpException('Le rayon est obligatoire.');
        }

        $archive
            ->setStatut(ArchiveDossier::STATUT_ARCHIVE)
            ->setRayon(mb_substr($rayon, 0, 60))
            ->setEtage(isset($data['etage']) ? mb_substr(trim((string) $data['etage']), 0, 30) : null)
            ->setBoite(isset($data['boite']) ? mb_substr(trim((string) $data['boite']), 0, 40) : null)
            ->setArchivedAt(new \DateTimeImmutable());
        $this->em->flush();

        $this->publishDossier($personnel, $archive, 'RANGEMENT');

        return new JsonResponse(['archive' => $this->serialize($archive)]);
    }

    /**
     * POST /api/personnel/archives/{id}/consulter
     *
     * body: { motif }
     *
     * Sortie du fonds tracée : crée une entrée de journal et passe le
     * dossier en SORTI. Un document SORTI ne peut pas ressortir.
     */
    #[Route('/api/personnel/archives/{id}/consulter', name: 'api_personnel_archives_consulter', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function consulter(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $archive = $this->resolveOwnArchive($id, $personnel);
        if ($archive->getStatut() !== ArchiveDossier::STATUT_ARCHIVE) {
            throw new BadRequestHttpException('Seul un dossier rangé au fonds peut être sorti en consultation.');
        }

        $data = $request->toArray();
        $motif = trim((string) ($data['motif'] ?? ''));
        if (mb_strlen($motif) < 5) {
            throw new BadRequestHttpException('Le motif de consultation est obligatoire (5 caractères minimum).');
        }

        $consultation = (new ArchiveConsultation())
            ->setArchive($archive)
            ->setCentre($personnel->getEtablissement())
            ->setConsultePar($personnel)
            ->setMotif(mb_substr($motif, 0, 2000));

        $archive->setStatut(ArchiveDossier::STATUT_SORTI);

        $this->em->persist($consultation);
        $this->em->flush();

        return new JsonResponse([
            'archive' => $this->serialize($archive),
            'consultation' => self::serializeConsultation($consultation),
        ], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/archives/{id}/restituer
     *
     * Clôture l'emprunt ouvert et remet le dossier au fonds.
     */
    #[Route('/api/personnel/archives/{id}/restituer', name: 'api_personnel_archives_restituer', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function restituer(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $archive = $this->resolveOwnArchive($id, $personnel);
        if ($archive->getStatut() !== ArchiveDossier::STATUT_SORTI) {
            throw new BadRequestHttpException('Ce dossier n\'est pas sorti du fonds.');
        }

        $consultation = $this->em->getRepository(ArchiveConsultation::class)->createQueryBuilder('c')
            ->andWhere('c.archive = :archive AND c.retourAt IS NULL')
            ->setParameter('archive', $archive)
            ->orderBy('c.sortieAt', 'DESC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();

        if (!$consultation instanceof ArchiveConsultation) {
            throw new BadRequestHttpException('Aucun emprunt ouvert pour ce dossier.');
        }

        $consultation->setRetourAt(new \DateTimeImmutable());
        $archive->setStatut(ArchiveDossier::STATUT_ARCHIVE);
        $this->em->flush();

        return new JsonResponse([
            'archive' => $this->serialize($archive),
            'consultation' => self::serializeConsultation($consultation),
        ]);
    }

    /**
     * POST /api/personnel/archives/documents (multipart: file)
     *
     * Conserve le scan du dossier numérisé avant sa traçabilité. Le
     * document reste privé : seuls les membres de l'établissement peuvent
     * le consulter (jamais le patient, les archives sont internes).
     */
    #[Route('/api/personnel/archives/documents', name: 'api_personnel_archives_document_upload', methods: ['POST'])]
    public function uploadDocument(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $file = $request->files->get('file');
        if (!$file instanceof UploadedFile) {
            throw new BadRequestHttpException('Aucun document transmis.');
        }

        $media = $this->documentStorage->createArchiveDocument($file, $personnel, $personnel->getEtablissement());
        $this->em->persist($media);
        $this->em->flush();

        return new JsonResponse([
            'id' => $media->getId(),
            'documentUrl' => $media->getContentUrl(),
            'originalName' => $media->getOriginalName(),
        ], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/archives/{id}/numeriser
     *
     * body: { pages?, commentaire?, documentUrl? }
     *
     * Trace la numérisation du dossier dans le dossier médical. Le scan
     * déposé via /archives/documents est rattaché au journal du dossier.
     */
    #[Route('/api/personnel/archives/{id}/numeriser', name: 'api_personnel_archives_numeriser', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function numeriser(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $archive = $this->resolveOwnArchive($id, $personnel);

        $data = $request->toArray();
        $pages = self::toInt($data['pages'] ?? null);
        if ($pages !== null && ($pages < 1 || $pages > 100000)) {
            throw new BadRequestHttpException('Le nombre de pages est incohérent.');
        }

        $documentUrl = trim((string) ($data['documentUrl'] ?? ''));
        if ($documentUrl !== '' && !str_starts_with($documentUrl, '/api/media_objects/')) {
            throw new BadRequestHttpException('Le document source doit être un média de la plateforme.');
        }

        $dossier = $archive->getDossier();
        if (!$dossier instanceof DossierMedical) {
            throw new BadRequestHttpException('Le dossier médical est introuvable.');
        }

        $details = [
            'cote' => $archive->getCote(),
            'pages' => $pages,
            'commentaire' => isset($data['commentaire']) ? mb_substr(trim((string) $data['commentaire']), 0, 2000) : null,
            'phase' => 'NUMERISATION',
        ];
        if ($documentUrl !== '') {
            $details['documentUrl'] = $documentUrl;
        }

        $this->writeDossierEvent(
            $dossier,
            $personnel,
            'Dossier numérisé (archive '.$archive->getCote().')',
            $details,
        );
        $this->em->flush();

        $this->publishDossier($personnel, $archive, 'NUMERISATION');

        return new JsonResponse(['archive' => $this->serialize($archive)]);
    }

    /**
     * POST /api/personnel/archives/{id}/eliminer
     *
     * body: { motif }
     *
     * Élimination d'un dossier dont l'échéance de conservation est atteinte.
     * Aucune donnée n'est supprimée : le statut et le motif sont journalisés.
     */
    #[Route('/api/personnel/archives/{id}/eliminer', name: 'api_personnel_archives_eliminer', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function eliminer(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireArchiveAccess($personnel);

        $archive = $this->resolveOwnArchive($id, $personnel);
        if ($archive->getStatut() !== ArchiveDossier::STATUT_ARCHIVE) {
            throw new BadRequestHttpException('Seul un dossier rangé au fonds peut être éliminé.');
        }
        if ($archive->getConservationJusquA() > new \DateTimeImmutable('today')) {
            throw new BadRequestHttpException(
                'Échéance de conservation non atteinte ('.$archive->getConservationJusquA()->format('d/m/Y').').'
            );
        }

        $data = $request->toArray();
        $motif = trim((string) ($data['motif'] ?? ''));
        if (mb_strlen($motif) < 10) {
            throw new BadRequestHttpException('Le motif d\'élimination est obligatoire (10 caractères minimum).');
        }

        $archive
            ->setStatut(ArchiveDossier::STATUT_ELIMINE)
            ->setEliminatedAt(new \DateTimeImmutable())
            ->setEliminationMotif(mb_substr($motif, 0, 2000))
            ->setEliminatedBy($personnel);

        $dossier = $archive->getDossier();
        if ($dossier instanceof DossierMedical) {
            $this->writeDossierEvent(
                $dossier,
                $personnel,
                'Archive éliminée (cote '.$archive->getCote().')',
                ['cote' => $archive->getCote(), 'motif' => mb_substr($motif, 0, 2000), 'phase' => 'ELIMINATION'],
            );
        }
        $this->em->flush();

        $this->publishDossier($personnel, $archive, 'ELIMINATION');

        return new JsonResponse(['archive' => $this->serialize($archive)]);
    }

    private function requireArchiveAccess(PersonnelSante $personnel): void
    {
        if ($personnel->getTypePersonnel() === PersonnelSante::TYPE_ARCHIVISTE) {
            return;
        }

        throw new AccessDeniedHttpException('Le circuit des archives est réservé à l\'archiviste.');
    }

    private function resolveOwnArchive(int $id, PersonnelSante $personnel): ArchiveDossier
    {
        $archive = $this->em->getRepository(ArchiveDossier::class)->find($id);
        if (!$archive instanceof ArchiveDossier
            || $archive->getCentre()?->getId() !== $personnel->getEtablissement()?->getId()) {
            throw new NotFoundHttpException('Archive introuvable dans votre établissement.');
        }

        return $archive;
    }

    private function resolveOwnDossier(int $id, PersonnelSante $personnel): DossierMedical
    {
        $dossier = $this->em->getRepository(DossierMedical::class)->find($id);
        if (!$dossier instanceof DossierMedical
            || $dossier->getCentre()?->getId() !== $personnel->getEtablissement()?->getId()) {
            throw new NotFoundHttpException('Dossier introuvable dans votre établissement.');
        }

        return $dossier;
    }

    private function countDossiersClosNonArchives(CentreDeSante $centre): int
    {
        return (int) $this->em->getRepository(DossierMedical::class)->createQueryBuilder('d')
            ->select('COUNT(d.id)')
            ->leftJoin(ArchiveDossier::class, 'a', 'WITH', 'a.dossier = d')
            ->andWhere('d.centre = :centre AND d.statut = :statut AND a.id IS NULL')
            ->setParameter('centre', $centre)
            ->setParameter('statut', DossierMedical::STATUT_CLOS)
            ->getQuery()
            ->getSingleScalarResult();
    }

    /** @param array<string, mixed> $details */
    private function writeDossierEvent(DossierMedical $dossier, PersonnelSante $personnel, string $titre, array $details): void
    {
        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($dossier->getCentre())
            ->setType(DossierEvenement::TYPE_DOCUMENT)
            ->setTitre($titre)
            ->setDetails($details)
            ->setAuteur($personnel));
    }

    /**
     * Diffuse la mise à jour du dossier vers l'équipe (le patient n'est pas
     * notifié des opérations d'archives, qui sont internes).
     */
    private function publishDossier(PersonnelSante $personnel, ArchiveDossier $archive, string $phase): void
    {
        $dossier = $archive->getDossier();
        $centre = $archive->getCentre();
        if (!$dossier instanceof DossierMedical || !$centre instanceof CentreDeSante) {
            return;
        }

        $targets = [];
        foreach ($this->equipe->findActiveByCentre((int) $centre->getId()) as $membre) {
            if ($membre->getUser()) {
                $targets[] = (string) $membre->getUser()->getId();
            }
        }
        $targets = array_values(array_unique($targets));
        if ($targets === []) {
            return;
        }

        $this->messageBus->dispatch(new WebSocketNotification('dossier_mis_a_jour', [
            'etablissementId' => $centre->getId(),
            'dossierId' => $dossier->getId(),
            'numero' => $dossier->getNumero(),
            'type' => DossierEvenement::TYPE_DOCUMENT,
            'archiveId' => $archive->getId(),
            'phase' => $phase,
            'auteur' => trim(($personnel->getNom() ?? '').' '.($personnel->getPrenom() ?? '')),
            'at' => (new \DateTimeImmutable())->format('c'),
        ], $targets));
    }

    /** @return array<string, mixed> */
    private function serialize(ArchiveDossier $archive): array
    {
        $patient = $archive->getPatient();
        $dossier = $archive->getDossier();
        $receptionnePar = $archive->getReceptionnePar();
        $eliminatedBy = $archive->getEliminatedBy();
        $today = new \DateTimeImmutable('today');

        return [
            'id' => $archive->getId(),
            'cote' => $archive->getCote(),
            'statut' => $archive->getStatut(),
            'nombrePieces' => $archive->getNombrePieces(),
            'completudeVerifiee' => $archive->isCompletudeVerifiee(),
            'rayon' => $archive->getRayon(),
            'etage' => $archive->getEtage(),
            'boite' => $archive->getBoite(),
            'motif' => $archive->getMotif(),
            'conservationJusquA' => $archive->getConservationJusquA()->format('Y-m-d'),
            'conservationEchue' => $archive->getConservationJusquA() <= $today,
            'archivedAt' => $archive->getArchivedAt()?->format('c'),
            'eliminatedAt' => $archive->getEliminatedAt()?->format('c'),
            'eliminationMotif' => $archive->getEliminationMotif(),
            'eliminatedBy' => $eliminatedBy ? trim(($eliminatedBy->getNom() ?? '').' '.($eliminatedBy->getPrenom() ?? '')) : null,
            'createdAt' => $archive->getCreatedAt()->format('c'),
            'updatedAt' => $archive->getUpdatedAt()->format('c'),
            'receptionnePar' => $receptionnePar ? trim(($receptionnePar->getNom() ?? '').' '.($receptionnePar->getPrenom() ?? '')) : null,
            'patient' => $patient ? [
                'id' => (string) $patient->getId(),
                'nom' => $patient->getNom(),
                'prenom' => $patient->getPrenom(),
                'telephone' => $patient->getTelephone(),
            ] : null,
            'dossier' => $dossier ? ['id' => $dossier->getId(), 'numero' => $dossier->getNumero(), 'closedAt' => $dossier->getClosedAt()?->format('c')] : null,
        ];
    }

    /** @return array<string, mixed> */
    private static function serializeConsultation(ArchiveConsultation $c): array
    {
        $archive = $c->getArchive();
        $consultePar = $c->getConsultePar();

        // Restitution en attente : sortie sans retour depuis plus de 15 jours.
        $enRetard = $c->getRetourAt() === null
            && $c->getSortieAt() < (new \DateTimeImmutable())->modify('-15 days');

        return [
            'id' => $c->getId(),
            'archiveId' => $archive?->getId(),
            'cote' => $archive?->getCote(),
            'patient' => $archive?->getPatient() ? [
                'nom' => $archive->getPatient()->getNom(),
                'prenom' => $archive->getPatient()->getPrenom(),
            ] : null,
            'dossierNumero' => $archive?->getDossier()?->getNumero(),
            'consultePar' => $consultePar ? trim(($consultePar->getNom() ?? '').' '.($consultePar->getPrenom() ?? '')) : null,
            'motif' => $c->getMotif(),
            'sortieAt' => $c->getSortieAt()->format('c'),
            'retourAt' => $c->getRetourAt()?->format('c'),
            'retard' => $enRetard,
            'createdAt' => $c->getCreatedAt()->format('c'),
        ];
    }

    /** @return array<string, mixed> */
    private static function serializeDossier(DossierMedical $d): array
    {
        $patient = $d->getPatient();

        return [
            'id' => $d->getId(),
            'numero' => $d->getNumero(),
            'statut' => $d->getStatut(),
            'nombreVisites' => $d->getNombreVisites(),
            'createdAt' => $d->getCreatedAt()->format('c'),
            'closedAt' => $d->getClosedAt()?->format('c'),
            'patient' => $patient ? [
                'id' => (string) $patient->getId(),
                'nom' => $patient->getNom(),
                'prenom' => $patient->getPrenom(),
                'telephone' => $patient->getTelephone(),
            ] : null,
        ];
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

    private static function toInt(mixed $value): ?int
    {
        if ($value === null || $value === '') {
            return null;
        }

        return is_numeric($value) ? (int) $value : null;
    }
}
