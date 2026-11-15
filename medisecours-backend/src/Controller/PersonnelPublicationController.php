<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\Admin;
use App\Entity\CentreDeSante;
use App\Entity\EtablissementManager;
use App\Entity\MediaObject;
use App\Entity\Medecin;
use App\Entity\PersonnelPublication;
use App\Entity\PersonnelPublicationCommentaire;
use App\Entity\PersonnelPublicationCommentaireJaime;
use App\Entity\PersonnelPublicationEnregistrement;
use App\Entity\PersonnelPublicationJaime;
use App\Entity\PersonnelPublicationPartage;
use App\Entity\PersonnelPublicationSondageVote;
use App\Entity\PersonnelSante;
use App\Entity\PersonnelSuivi;
use App\Entity\User;
use App\Repository\EtablissementEquipeRepository;
use App\Repository\PersonnelPublicationCommentaireJaimeRepository;
use App\Repository\PersonnelPublicationCommentaireRepository;
use App\Repository\PersonnelPublicationEnregistrementRepository;
use App\Repository\PersonnelPublicationJaimeRepository;
use App\Repository\PersonnelPublicationPartageRepository;
use App\Repository\PersonnelPublicationRepository;
use App\Repository\PersonnelPublicationSondageVoteRepository;
use App\Repository\PersonnelSuiviRepository;
use App\Service\NotificationService;
use App\Service\WebSocketNotifier;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Fil d'activité des profils publics de personnels de santé.
 *
 * Lecture 100 % publique (le profil est partageable et indexable). Écriture
 * réservée au propriétaire du profil pour les publications. Les patients et
 * tous les utilisateurs connectés peuvent aimer et commenter, ce qui crée
 * l'engagement recherché sans exposer la moindre donnée privée.
 */
final class PersonnelPublicationController extends AbstractController
{
    private const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
    private const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
    private const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
    private const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
    private const ALLOWED_VIDEO_MIME_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
    private const ALLOWED_DOCUMENT_MIME_TYPES = [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ];
    private const FORMATS_EVENEMENT = ['presentiel', 'en_ligne', 'hybride'];

    /** @var array<string, bool> */
    private array $gestionCache = [];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly PersonnelPublicationRepository $publications,
        private readonly PersonnelPublicationCommentaireRepository $commentaires,
        private readonly PersonnelPublicationCommentaireJaimeRepository $commentaireJaimes,
        private readonly PersonnelPublicationJaimeRepository $jaimes,
        private readonly PersonnelPublicationPartageRepository $partages,
        private readonly PersonnelPublicationEnregistrementRepository $enregistrements,
        private readonly PersonnelPublicationSondageVoteRepository $votesSondage,
        private readonly PersonnelSuiviRepository $suivis,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly NotificationService $notifications,
        private readonly WebSocketNotifier $webSocket,
    ) {
    }

    #[Route(
        '/api/{profileType<personnels-publics|medecins-publics>}/{id}/publications',
        name: 'api_personnel_publications_liste',
        methods: ['GET'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function liste(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findProfessionnel($id);
        $page = max(1, (int) $request->query->get('page', '1'));
        $limit = min(20, max(1, (int) $request->query->get('limit', '10')));
        $viewer = $this->getUser();
        $viewer = $viewer instanceof User ? $viewer : null;

        $items = $this->publications->findPageForPersonnel($personnel, $page, $limit);
        $ids = array_values(array_filter(array_map(
            static fn (PersonnelPublication $publication): ?int => $publication->getId(),
            $items
        )));

        $reactions = $this->jaimes->reactionCountsForPublications($ids);
        $myReactions = $viewer !== null ? $this->jaimes->reactionsForUser($ids, $viewer) : [];
        $shareCounts = $this->partages->countsForPublications($ids);
        $shared = $viewer !== null ? $this->partages->sharedPublicationIdsForUser($ids, $viewer) : [];
        $saved = $viewer !== null ? $this->enregistrements->savedPublicationIdsForUser($ids, $viewer) : [];
        $sondageCounts = $this->votesSondage->countsForPublications($ids);
        $mesVotes = $viewer !== null ? $this->votesSondage->votesForUser($ids, $viewer) : [];

        $payload = array_map(
            fn (PersonnelPublication $publication): array => $this->serializePublication(
                $publication,
                $viewer,
                $reactions[$publication->getId()] ?? [],
                $myReactions[$publication->getId()] ?? null,
                $shareCounts[$publication->getId()] ?? 0,
                isset($shared[$publication->getId()]),
                isset($saved[$publication->getId()]),
                $sondageCounts[$publication->getId()] ?? [],
                $mesVotes[$publication->getId()] ?? null,
            ),
            $items
        );

        $response = new JsonResponse([
            'items' => $payload,
            'total' => $this->publications->countForPersonnel($personnel),
            'page' => $page,
            'limit' => $limit,
            'peutPublier' => $viewer !== null && $viewer->isActif() && !$viewer->isBanni() && (string) $viewer->getId() === (string) $personnel->getId(),
            'peutPublierAuNom' => false,
        ]);
        $response->headers->set('Cache-Control', 'no-store, must-revalidate');

        return $response;
    }

    #[Route(
        '/api/{profileType<personnels-publics|medecins-publics>}/{id}/publications/{publicationId}',
        name: 'api_personnel_publication_detail',
        methods: ['GET'],
        requirements: ['id' => '[0-9a-fA-F-]{36}', 'publicationId' => '\d+']
    )]
    public function detail(string $id, int $publicationId): JsonResponse
    {
        $this->findProfessionnel($id);
        $publication = $this->findPublication($publicationId);
        if ((string) ($publication->getPersonnel() ?? $publication->getAuteur())?->getId() !== $id || ($publication->getPersonnel() === null && $publication->isAuNomEtablissement())) {
            throw new NotFoundHttpException('Publication introuvable.');
        }
        $viewer = $this->getUser();
        $viewer = $viewer instanceof User ? $viewer : null;
        $publicationValueId = (int) $publication->getId();
        $response = new JsonResponse($this->serializePublication(
            $publication,
            $viewer,
            $this->jaimes->reactionCountsForPublications([$publicationValueId])[$publicationValueId] ?? [],
            $viewer !== null ? ($this->jaimes->reactionsForUser([$publicationValueId], $viewer)[$publicationValueId] ?? null) : null,
            $this->partages->countForPublication($publication),
            $viewer !== null && $this->partages->findOneByPublicationAndUser($publication, $viewer) !== null,
            $viewer !== null && $this->enregistrements->findOneByPublicationAndUser($publication, $viewer) !== null,
            $this->votesSondage->countsForPublications([$publicationValueId])[$publicationValueId] ?? [],
            $viewer !== null ? ($this->votesSondage->votesForUser([$publicationValueId], $viewer)[$publicationValueId] ?? null) : null,
        ));
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }

    #[Route(
        '/api/etablissements/{id}/publications',
        name: 'api_etablissement_publications_liste',
        methods: ['GET'],
        requirements: ['id' => '\d+']
    )]
    public function listeEtablissement(int $id, Request $request): JsonResponse
    {
        $centre = $this->findCentre($id);
        $page = max(1, (int) $request->query->get('page', '1'));
        $limit = min(20, max(1, (int) $request->query->get('limit', '10')));
        $viewer = $this->getUser();
        $viewer = $viewer instanceof User ? $viewer : null;

        $items = $this->publications->findPageForEtablissement($centre, $page, $limit);

        $response = new JsonResponse([
            'items' => $this->serializePage($items, $viewer),
            'total' => $this->publications->countForEtablissement($centre),
            'page' => $page,
            'limit' => $limit,
            'etablissement' => $this->serializeCentre($centre),
            'peutPublier' => $this->peutPublierDansEtablissement($centre, $viewer),
            'peutPublierAuNom' => $this->peutGererCentre($centre, $viewer),
        ]);
        $response->headers->set('Cache-Control', 'no-store, must-revalidate');

        return $response;
    }

    #[Route(
        '/api/etablissements/{id}/publications/{publicationId}',
        name: 'api_etablissement_publication_detail',
        methods: ['GET'],
        requirements: ['id' => '\d+', 'publicationId' => '\d+']
    )]
    public function detailEtablissement(int $id, int $publicationId): JsonResponse
    {
        $this->findCentre($id);
        $publication = $this->findPublication($publicationId);
        if ((int) $publication->getEtablissement()?->getId() !== $id) {
            throw new NotFoundHttpException('Publication introuvable.');
        }
        $viewer = $this->getUser();
        $viewer = $viewer instanceof User ? $viewer : null;
        $publicationValueId = (int) $publication->getId();
        $response = new JsonResponse($this->serializePublication(
            $publication,
            $viewer,
            $this->jaimes->reactionCountsForPublications([$publicationValueId])[$publicationValueId] ?? [],
            $viewer !== null ? ($this->jaimes->reactionsForUser([$publicationValueId], $viewer)[$publicationValueId] ?? null) : null,
            $this->partages->countForPublication($publication),
            $viewer !== null && $this->partages->findOneByPublicationAndUser($publication, $viewer) !== null,
            $viewer !== null && $this->enregistrements->findOneByPublicationAndUser($publication, $viewer) !== null,
            $this->votesSondage->countsForPublications([$publicationValueId])[$publicationValueId] ?? [],
            $viewer !== null ? ($this->votesSondage->votesForUser([$publicationValueId], $viewer)[$publicationValueId] ?? null) : null,
        ));
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }

    #[Route(
        '/api/{profileType<personnels-publics|medecins-publics>}/{id}/publications',
        name: 'api_personnel_publications_create',
        methods: ['POST'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function create(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findProfessionnel($id);
        $auteur = $this->assertPeutPublier($personnel);

        $data = $this->decodeJson($request);
        $contenu = $this->readContenu($data);
        $this->assertContenu($contenu);
        $type = $this->readType($data);
        $this->assertTypeAutorisePourPersonnel($type);
        if ($type === PersonnelPublication::TYPE_VIDEO) {
            throw new BadRequestHttpException('Sélectionnez une vidéo à publier.');
        }
        if ($type === PersonnelPublication::TYPE_SONDAGE) {
            throw new BadRequestHttpException('Un sondage doit proposer au moins deux réponses.');
        }
        if ($type === PersonnelPublication::TYPE_DOCUMENT) {
            throw new BadRequestHttpException('Sélectionnez un document à publier.');
        }
        $metadata = $this->readMetadata($type, $data['metadata'] ?? null);

        $publication = (new PersonnelPublication())
            ->setPersonnel($personnel instanceof PersonnelSante ? $personnel : null)
            ->setAuteur($auteur)
            ->setContenu($contenu)
            ->setType($type)
            ->setMetadata($metadata);

        $this->em->persist($publication);
        $this->em->flush();
        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/{profileType<personnels-publics|medecins-publics>}/{id}/publications/image',
        name: 'api_personnel_publications_create_image',
        methods: ['POST'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function createWithImage(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findProfessionnel($id);
        $auteur = $this->assertPeutPublier($personnel);

        $contenu = trim((string) $request->request->get('contenu', ''));
        $image = $request->files->get('image');
        if (!$image instanceof UploadedFile) {
            throw new BadRequestHttpException('Sélectionnez une image à publier.');
        }
        if (!$image->isValid()) {
            throw new BadRequestHttpException("L'image téléversée est invalide.");
        }
        $mimeType = strtolower((string) ($image->getMimeType() ?: $image->getClientMimeType()));
        if (!in_array($mimeType, self::ALLOWED_IMAGE_MIME_TYPES, true)) {
            throw new BadRequestHttpException('Format refusé. Utilisez une image JPEG, PNG ou WebP.');
        }
        if (($image->getSize() ?? 0) > self::MAX_IMAGE_BYTES) {
            throw new BadRequestHttpException('La photo ne doit pas dépasser 3 Mo.');
        }
        $this->assertContenu($contenu, true);

        $binary = file_get_contents($image->getPathname());
        if ($binary === false || $binary === '') {
            throw new BadRequestHttpException("L'image est vide ou illisible.");
        }
        $extension = match ($mimeType) {
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => 'jpg',
        };
        $media = (new MediaObject())
            ->setFilePath(bin2hex(random_bytes(20)).'.'.$extension)
            ->setOriginalName($image->getClientOriginalName())
            ->setMimeType($mimeType)
            ->setSize(strlen($binary))
            ->setData($binary)
            ->setIsPublic(true)
            ->setPurpose(MediaObject::PURPOSE_GENERAL)
            ->setUploadedBy($auteur);

        $type = $this->readTypePourMedia($request);
        $this->assertTypeAutorisePourPersonnel($type);
        $publication = (new PersonnelPublication())
            ->setPersonnel($personnel instanceof PersonnelSante ? $personnel : null)
            ->setAuteur($auteur)
            ->setContenu($contenu)
            ->setType($type)
            ->setMetadata($this->readMetadataFromMultipart($request, $type))
            ->setImageMedia($media);

        $connection = $this->em->getConnection();
        $connection->beginTransaction();
        try {
            $this->em->persist($media);
            $this->em->persist($publication);
            $this->em->flush();
            $connection->commit();
        } catch (\Throwable) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            throw new BadRequestHttpException("Impossible de publier cette photo pour le moment.");
        }

        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/{profileType<personnels-publics|medecins-publics>}/{id}/publications/video',
        name: 'api_personnel_publications_create_video',
        methods: ['POST'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function createWithVideo(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findProfessionnel($id);
        $auteur = $this->assertPeutPublier($personnel);

        $contenu = trim((string) $request->request->get('contenu', ''));
        $video = $request->files->get('video');
        if (!$video instanceof UploadedFile) {
            throw new BadRequestHttpException('Sélectionnez une vidéo à publier.');
        }
        if (!$video->isValid()) {
            throw new BadRequestHttpException('La vidéo téléversée est invalide.');
        }
        $mimeType = strtolower((string) ($video->getMimeType() ?: $video->getClientMimeType()));
        if (!in_array($mimeType, self::ALLOWED_VIDEO_MIME_TYPES, true)) {
            throw new BadRequestHttpException('Format refusé. Utilisez une vidéo MP4, WebM ou MOV.');
        }
        if (($video->getSize() ?? 0) > self::MAX_VIDEO_BYTES) {
            throw new BadRequestHttpException('La vidéo ne doit pas dépasser 25 Mo.');
        }
        $this->assertContenu($contenu, true);

        $binary = file_get_contents($video->getPathname());
        if ($binary === false || $binary === '') {
            throw new BadRequestHttpException('La vidéo est vide ou illisible.');
        }
        $extension = match ($mimeType) {
            'video/webm' => 'webm',
            'video/quicktime' => 'mov',
            default => 'mp4',
        };
        $media = (new MediaObject())
            ->setFilePath(bin2hex(random_bytes(20)).'.'.$extension)
            ->setOriginalName($video->getClientOriginalName())
            ->setMimeType($mimeType)
            ->setSize(strlen($binary))
            ->setData($binary)
            ->setIsPublic(true)
            ->setPurpose(MediaObject::PURPOSE_GENERAL)
            ->setUploadedBy($auteur);

        $publication = (new PersonnelPublication())
            ->setPersonnel($personnel instanceof PersonnelSante ? $personnel : null)
            ->setAuteur($auteur)
            ->setContenu($contenu)
            ->setType(PersonnelPublication::TYPE_VIDEO)
            ->setVideoMedia($media);

        $connection = $this->em->getConnection();
        $connection->beginTransaction();
        try {
            $this->em->persist($media);
            $this->em->persist($publication);
            $this->em->flush();
            $connection->commit();
        } catch (\Throwable) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            throw new BadRequestHttpException('Impossible de publier cette vidéo pour le moment.');
        }

        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/{profileType<personnels-publics|medecins-publics>}/{id}/publications/document',
        name: 'api_personnel_publications_create_document',
        methods: ['POST'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function createWithDocument(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findProfessionnel($id);
        $auteur = $this->assertPeutPublier($personnel);

        $contenu = trim((string) $request->request->get('contenu', ''));
        $this->assertContenu($contenu, true);
        $document = $request->files->get('document');
        if (!$document instanceof UploadedFile) {
            throw new BadRequestHttpException('Sélectionnez un document à publier.');
        }
        $media = $this->buildDocumentMedia($document, $auteur);

        $publication = (new PersonnelPublication())
            ->setPersonnel($personnel instanceof PersonnelSante ? $personnel : null)
            ->setAuteur($auteur)
            ->setContenu($contenu)
            ->setType(PersonnelPublication::TYPE_DOCUMENT)
            ->setMetadata($this->readDocumentMetadata($request, $document))
            ->setDocumentMedia($media);

        $connection = $this->em->getConnection();
        $connection->beginTransaction();
        try {
            $this->em->persist($media);
            $this->em->persist($publication);
            $this->em->flush();
            $connection->commit();
        } catch (\Throwable) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            throw new BadRequestHttpException('Impossible de publier ce document pour le moment.');
        }

        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/{profileType<personnels-publics|medecins-publics>}/{id}/publications/sondage',
        name: 'api_personnel_publications_create_sondage',
        methods: ['POST'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function createSondage(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findProfessionnel($id);
        $auteur = $this->assertPeutPublier($personnel);

        $data = $this->decodeJson($request);
        $contenu = $this->readContenu($data);
        $this->assertContenu($contenu);
        $options = $this->readSondageOptions($data);

        $publication = (new PersonnelPublication())
            ->setPersonnel($personnel instanceof PersonnelSante ? $personnel : null)
            ->setAuteur($auteur)
            ->setContenu($contenu)
            ->setType(PersonnelPublication::TYPE_SONDAGE)
            ->setSondageOptions($options);

        $this->em->persist($publication);
        $this->em->flush();
        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/etablissements/{id}/publications',
        name: 'api_etablissement_publications_create',
        methods: ['POST'],
        requirements: ['id' => '\d+']
    )]
    public function createEtablissement(int $id, Request $request): JsonResponse
    {
        $centre = $this->findCentre($id);
        $data = $this->decodeJson($request);
        [$auteur, $auNom] = $this->resolvePublicationEtablissement(
            $centre,
            $this->readAuNomEtablissement($data['auNomEtablissement'] ?? null)
        );

        $contenu = $this->readContenu($data);
        $this->assertContenu($contenu);
        $type = $this->readType($data);
        if (in_array($type, [PersonnelPublication::TYPE_VIDEO, PersonnelPublication::TYPE_SONDAGE, PersonnelPublication::TYPE_DOCUMENT], true)) {
            throw new BadRequestHttpException('Ce format nécessite sa propre zone de publication.');
        }

        $publication = $this->newEtablissementPublication($centre, $auteur, $auNom, $contenu, $type)
            ->setMetadata($this->readMetadata($type, $data['metadata'] ?? null));

        $this->em->persist($publication);
        $this->em->flush();
        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/etablissements/{id}/publications/image',
        name: 'api_etablissement_publications_create_image',
        methods: ['POST'],
        requirements: ['id' => '\d+']
    )]
    public function createEtablissementImage(int $id, Request $request): JsonResponse
    {
        $centre = $this->findCentre($id);
        [$auteur, $auNom] = $this->resolvePublicationEtablissement(
            $centre,
            $this->readAuNomEtablissement($request->request->get('auNomEtablissement'))
        );

        $contenu = trim((string) $request->request->get('contenu', ''));
        $image = $request->files->get('image');
        if (!$image instanceof UploadedFile) {
            throw new BadRequestHttpException('Sélectionnez une image à publier.');
        }
        $this->assertContenu($contenu, true);
        $media = $this->buildImageMedia($image, $auteur);
        $type = $this->readTypePourMedia($request);

        $publication = $this->newEtablissementPublication($centre, $auteur, $auNom, $contenu, $type)
            ->setMetadata($this->readMetadataFromMultipart($request, $type))
            ->setImageMedia($media);

        $connection = $this->em->getConnection();
        $connection->beginTransaction();
        try {
            $this->em->persist($media);
            $this->em->persist($publication);
            $this->em->flush();
            $connection->commit();
        } catch (\Throwable) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            throw new BadRequestHttpException('Impossible de publier cette photo pour le moment.');
        }

        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/etablissements/{id}/publications/video',
        name: 'api_etablissement_publications_create_video',
        methods: ['POST'],
        requirements: ['id' => '\d+']
    )]
    public function createEtablissementVideo(int $id, Request $request): JsonResponse
    {
        $centre = $this->findCentre($id);
        [$auteur, $auNom] = $this->resolvePublicationEtablissement(
            $centre,
            $this->readAuNomEtablissement($request->request->get('auNomEtablissement'))
        );

        $contenu = trim((string) $request->request->get('contenu', ''));
        $video = $request->files->get('video');
        if (!$video instanceof UploadedFile) {
            throw new BadRequestHttpException('Sélectionnez une vidéo à publier.');
        }
        $this->assertContenu($contenu, true);
        $media = $this->buildVideoMedia($video, $auteur);

        $publication = $this->newEtablissementPublication(
            $centre,
            $auteur,
            $auNom,
            $contenu,
            PersonnelPublication::TYPE_VIDEO
        )->setVideoMedia($media);

        $connection = $this->em->getConnection();
        $connection->beginTransaction();
        try {
            $this->em->persist($media);
            $this->em->persist($publication);
            $this->em->flush();
            $connection->commit();
        } catch (\Throwable) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            throw new BadRequestHttpException('Impossible de publier cette vidéo pour le moment.');
        }

        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/etablissements/{id}/publications/document',
        name: 'api_etablissement_publications_create_document',
        methods: ['POST'],
        requirements: ['id' => '\d+']
    )]
    public function createEtablissementDocument(int $id, Request $request): JsonResponse
    {
        $centre = $this->findCentre($id);
        [$auteur, $auNom] = $this->resolvePublicationEtablissement(
            $centre,
            $this->readAuNomEtablissement($request->request->get('auNomEtablissement'))
        );

        $contenu = trim((string) $request->request->get('contenu', ''));
        $this->assertContenu($contenu, true);
        $document = $request->files->get('document');
        if (!$document instanceof UploadedFile) {
            throw new BadRequestHttpException('Sélectionnez un document à publier.');
        }
        $media = $this->buildDocumentMedia($document, $auteur);

        $publication = $this->newEtablissementPublication(
            $centre,
            $auteur,
            $auNom,
            $contenu,
            PersonnelPublication::TYPE_DOCUMENT
        )
            ->setMetadata($this->readDocumentMetadata($request, $document))
            ->setDocumentMedia($media);

        $connection = $this->em->getConnection();
        $connection->beginTransaction();
        try {
            $this->em->persist($media);
            $this->em->persist($publication);
            $this->em->flush();
            $connection->commit();
        } catch (\Throwable) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            throw new BadRequestHttpException('Impossible de publier ce document pour le moment.');
        }

        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/etablissements/{id}/publications/sondage',
        name: 'api_etablissement_publications_create_sondage',
        methods: ['POST'],
        requirements: ['id' => '\d+']
    )]
    public function createEtablissementSondage(int $id, Request $request): JsonResponse
    {
        $centre = $this->findCentre($id);
        $data = $this->decodeJson($request);
        [$auteur, $auNom] = $this->resolvePublicationEtablissement(
            $centre,
            $this->readAuNomEtablissement($data['auNomEtablissement'] ?? null)
        );

        $contenu = $this->readContenu($data);
        $this->assertContenu($contenu);
        $options = $this->readSondageOptions($data);

        $publication = $this->newEtablissementPublication(
            $centre,
            $auteur,
            $auNom,
            $contenu,
            PersonnelPublication::TYPE_SONDAGE
        )->setSondageOptions($options);

        $this->em->persist($publication);
        $this->em->flush();
        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/publications/{id}/sondage/vote',
        name: 'api_publication_sondage_vote',
        methods: ['POST', 'DELETE'],
        requirements: ['id' => '\d+']
    )]
    public function voterSondage(int $id, Request $request): JsonResponse
    {
        $publication = $this->findPublication($id);
        if (!$publication->hasSondage()) {
            throw new BadRequestHttpException("Cette publication n'est pas un sondage.");
        }
        $viewer = $this->requireUser();
        $options = $publication->getSondageOptions();
        $existant = $this->votesSondage->findOneByPublicationAndUser($publication, $viewer);

        if ($request->isMethod('DELETE')) {
            if ($existant !== null) {
                $this->em->remove($existant);
                $this->em->flush();
                $this->broadcastActivity($publication, 'sondage');
            }
        } else {
            $data = $this->decodeJson($request);
            $option = filter_var($data['option'] ?? null, FILTER_VALIDATE_INT);
            if ($option === false || $option === null || !array_key_exists($option, $options)) {
                throw new BadRequestHttpException('Réponse du sondage invalide.');
            }

            if ($existant === null) {
                $this->em->persist(new PersonnelPublicationSondageVote($publication, $viewer, $option));
            } elseif ($existant->getOptionIndex() !== $option) {
                $existant->setOptionIndex($option);
            }
            $this->em->flush();
            $this->broadcastActivity($publication, 'sondage');
        }

        $publicationValueId = (int) $publication->getId();
        $counts = $this->votesSondage->countsForPublications([$publicationValueId])[$publicationValueId] ?? [];
        $mine = $this->votesSondage->votesForUser([$publicationValueId], $viewer)[$publicationValueId] ?? null;

        $response = new JsonResponse([
            'sondage' => $this->serializeSondage($publication, $counts, $mine),
        ]);
        $response->headers->set('Cache-Control', 'no-store, must-revalidate');

        return $response;
    }

    #[Route('/api/publications/{id}', name: 'api_publication_update', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function update(int $id, Request $request): JsonResponse
    {
        $publication = $this->findPublication($id);
        $viewer = $this->requireUser();
        $this->assertAuteur($publication, $viewer);

        $data = $this->decodeJson($request);
        $contenu = $this->readContenu($data);
        $this->assertContenu(
            $contenu,
            $publication->getImageMedia() !== null
                || $publication->getVideoMedia() !== null
                || $publication->getDocumentMedia() !== null
                || $publication->hasSondage()
        );

        $typePrecedent = $publication->getType();
        $publication->setContenu($contenu);
        if (array_key_exists('type', $data)) {
            $prochainType = $this->readType($data);
            if ($prochainType === PersonnelPublication::TYPE_VIDEO && $publication->getVideoMedia() === null) {
                throw new BadRequestHttpException('Choisissez une vidéo pour ce type de publication.');
            }
            if ($prochainType === PersonnelPublication::TYPE_SONDAGE && !$publication->hasSondage()) {
                throw new BadRequestHttpException('Un sondage doit proposer au moins deux réponses.');
            }
            if ($prochainType === PersonnelPublication::TYPE_DOCUMENT && $publication->getDocumentMedia() === null) {
                throw new BadRequestHttpException('Choisissez un document pour ce type de publication.');
            }
            if (!$publication->isAuNomEtablissement()) {
                $this->assertTypeAutorisePourPersonnel($prochainType);
            }
            $publication->setType($prochainType);
        }
        if ($publication->getType() !== $typePrecedent) {
            $publication->setMetadata($publication->getType() === PersonnelPublication::TYPE_DOCUMENT
                ? null
                : $this->readMetadata($publication->getType(), $data['metadata'] ?? null));
        } elseif (array_key_exists('metadata', $data) && $publication->getType() !== PersonnelPublication::TYPE_DOCUMENT) {
            $publication->setMetadata($this->readMetadata($publication->getType(), $data['metadata']));
        }
        $publication->touch();
        $this->em->flush();
        $this->broadcastActivity($publication, 'updated');

        $publicationValueId = (int) $publication->getId();

        return new JsonResponse($this->serializePublication(
            $publication,
            $viewer,
            $this->jaimes->reactionCountsForPublications([$publicationValueId])[$publicationValueId] ?? [],
            $this->jaimes->reactionsForUser([$publicationValueId], $viewer)[$publicationValueId] ?? null,
            $this->partages->countForPublication($publication),
            $this->partages->findOneByPublicationAndUser($publication, $viewer) !== null,
            $this->enregistrements->findOneByPublicationAndUser($publication, $viewer) !== null,
            $this->votesSondage->countsForPublications([$publicationValueId])[$publicationValueId] ?? [],
            $this->votesSondage->votesForUser([$publicationValueId], $viewer)[$publicationValueId] ?? null,
        ));
    }

    #[Route('/api/publications/{id}', name: 'api_publication_delete', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function delete(int $id): JsonResponse
    {
        $publication = $this->findPublication($id);
        $viewer = $this->requireUser();
        $this->assertAuteurOuAdmin($publication, $viewer);

        $this->em->wrapInTransaction(function () use ($publication): void {
            $image = $publication->getImageMedia();
            $video = $publication->getVideoMedia();
            $document = $publication->getDocumentMedia();
            $publication->setImageMedia(null);
            $publication->setVideoMedia(null);
            $publication->setDocumentMedia(null);
            $this->em->remove($publication);
            if ($image !== null) {
                $this->em->remove($image);
            }
            if ($video !== null) {
                $this->em->remove($video);
            }
            if ($document !== null) {
                $this->em->remove($document);
            }
        });
        $this->broadcastActivity($publication, 'deleted');

        return new JsonResponse(['supprime' => true]);
    }

    #[Route(
        '/api/publications/{id}/jaime',
        name: 'api_publication_jaime',
        methods: ['POST', 'DELETE'],
        requirements: ['id' => '\d+']
    )]
    public function jaime(int $id, Request $request): JsonResponse
    {
        $publication = $this->findPublication($id);
        $viewer = $this->requireUser();
        $souhaite = !$request->isMethod('DELETE');
        $reaction = PersonnelPublicationJaime::REACTION_LIKE;

        if (!$request->isMethod('DELETE')) {
            $payload = $this->decodeJson($request);
            if (array_key_exists('aime', $payload)) {
                if (!is_bool($payload['aime'])) {
                    throw new BadRequestHttpException('La réaction doit être un booléen.');
                }
                $souhaite = $payload['aime'];
            }
            if (array_key_exists('reaction', $payload)) {
                $reaction = $this->normalizeReaction($payload['reaction']);
            }
        }

        $result = $this->em->wrapInTransaction(function () use ($publication, $viewer, $souhaite, $reaction): array {
            $this->em->lock($publication, LockMode::PESSIMISTIC_WRITE);
            $existant = $this->jaimes->findOneByPublicationAndUser($publication, $viewer);

            if ($souhaite) {
                if ($existant === null) {
                    $this->em->persist(new PersonnelPublicationJaime($publication, $viewer, $reaction));
                    $this->notifierAuteur($publication, $viewer, 'publication_jaime', 'Votre publication a été aimée', 'a réagi à votre publication.');

                    return ['changed' => true];
                }
                if ($existant->getReaction() !== $reaction) {
                    $existant->setReaction($reaction);

                    return ['changed' => true];
                }

                return ['changed' => false];
            }

            if ($existant !== null) {
                $this->em->remove($existant);

                return ['changed' => true];
            }

            return ['changed' => false];
        });

        if ($result['changed']) {
            $this->broadcastActivity($publication, 'reaction');
        }

        $publicationValueId = (int) $publication->getId();
        $counts = $this->jaimes->reactionCountsForPublications([$publicationValueId])[$publicationValueId] ?? [];
        $mine = $this->jaimes->reactionsForUser([$publicationValueId], $viewer)[$publicationValueId] ?? null;

        $response = new JsonResponse([
            'aime' => $mine !== null,
            'reaction' => $mine,
            'nbJaime' => array_sum($counts),
            'reactions' => $counts,
        ]);
        $response->headers->set('Cache-Control', 'no-store, must-revalidate');

        return $response;
    }

    #[Route(
        '/api/publications/{id}/partager',
        name: 'api_publication_partager',
        methods: ['POST', 'DELETE'],
        requirements: ['id' => '\d+']
    )]
    public function partager(int $id, Request $request): JsonResponse
    {
        $publication = $this->findPublication($id);
        $viewer = $this->requireUser();

        if ($request->isMethod('DELETE')) {
            $existant = $this->partages->findOneByPublicationAndUser($publication, $viewer);
            if ($existant !== null) {
                $this->em->remove($existant);
                $this->em->flush();
                $this->broadcastActivity($publication, 'share');
            }
        } else {
            $data = $this->decodeJson($request);
            $commentaire = isset($data['commentaire']) && is_string($data['commentaire']) ? trim($data['commentaire']) : '';
            if (mb_strlen($commentaire) > PersonnelPublicationPartage::MAX_COMMENTAIRE) {
                throw new BadRequestHttpException('Le mot du partage ne peut pas dépasser 1000 caractères.');
            }

            $existant = $this->partages->findOneByPublicationAndUser($publication, $viewer);
            if ($existant === null) {
                $existant = (new PersonnelPublicationPartage($publication, $viewer))->setCommentaire($commentaire);
                $this->em->persist($existant);
                $this->notifierAuteur($publication, $viewer, 'publication_partage', 'Votre publication a été partagée', 'a partagé votre publication.');
            } else {
                $existant->setCommentaire($commentaire);
            }
            $this->em->flush();
            $this->broadcastActivity($publication, 'share');
        }

        $response = new JsonResponse([
            'partage' => !$request->isMethod('DELETE'),
            'nbPartages' => $this->partages->countForPublication($publication),
        ]);
        $response->headers->set('Cache-Control', 'no-store, must-revalidate');

        return $response;
    }

    #[Route(
        '/api/publications/{id}/enregistrer',
        name: 'api_publication_enregistrer',
        methods: ['POST', 'DELETE'],
        requirements: ['id' => '\d+']
    )]
    public function enregistrer(int $id, Request $request): JsonResponse
    {
        $publication = $this->findPublication($id);
        $viewer = $this->requireUser();
        $existant = $this->enregistrements->findOneByPublicationAndUser($publication, $viewer);

        if ($request->isMethod('DELETE')) {
            if ($existant !== null) {
                $this->em->remove($existant);
                $this->em->flush();
            }

            return new JsonResponse(['enregistre' => false]);
        }

        if ($existant === null) {
            $this->em->persist(new PersonnelPublicationEnregistrement($publication, $viewer));
            $this->em->flush();
        }

        return new JsonResponse(['enregistre' => true]);
    }

    #[Route(
        '/api/publications/{id}/commentaires',
        name: 'api_publication_commentaires_liste',
        methods: ['GET'],
        requirements: ['id' => '\d+']
    )]
    public function commentaires(int $id, Request $request): JsonResponse
    {
        $publication = $this->findPublication($id);
        $page = max(1, (int) $request->query->get('page', '1'));
        $limit = min(100, max(1, (int) $request->query->get('limit', '50')));
        $viewer = $this->getUser();
        $viewer = $viewer instanceof User ? $viewer : null;

        $items = $this->commentaires->findPageForPublication($publication, $page, $limit);
        $ids = array_values(array_filter(array_map(
            static fn (PersonnelPublicationCommentaire $commentaire): ?int => $commentaire->getId(),
            $items
        )));
        $counts = $this->commentaireJaimes->countsForCommentaires($ids);
        $reactions = $viewer !== null ? $this->commentaireJaimes->reactionsForUser($ids, $viewer) : [];

        $payload = array_map(
            fn (PersonnelPublicationCommentaire $commentaire): array => $this->serializeCommentaire(
                $commentaire,
                $viewer,
                $publication,
                $counts[(int) $commentaire->getId()] ?? 0,
                $reactions[(int) $commentaire->getId()] ?? null,
            ),
            $items
        );

        $response = new JsonResponse([
            'items' => $payload,
            'total' => $this->commentaires->countForPublication($publication),
            'page' => $page,
            'limit' => $limit,
        ]);
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }

    #[Route(
        '/api/publications/{id}/commentaires',
        name: 'api_publication_commentaire_create',
        methods: ['POST'],
        requirements: ['id' => '\d+']
    )]
    public function commenter(int $id, Request $request): JsonResponse
    {
        $publication = $this->findPublication($id);
        $viewer = $this->requireUser();
        $data = $this->decodeJson($request);
        $contenu = $this->readContenu($data);

        if ($contenu === '') {
            throw new BadRequestHttpException('Le commentaire est vide.');
        }
        if (mb_strlen($contenu) > PersonnelPublicationCommentaire::MAX_CONTENU) {
            throw new BadRequestHttpException('Le commentaire ne peut pas dépasser 1000 caractères.');
        }

        $parent = null;
        if (isset($data['parentId'])) {
            if (!is_int($data['parentId']) && !ctype_digit((string) $data['parentId'])) {
                throw new BadRequestHttpException('Commentaire parent invalide.');
            }
            $parent = $this->commentaires->find((int) $data['parentId']);
            if (!$parent instanceof PersonnelPublicationCommentaire
                || (string) $parent->getPublication()?->getId() !== (string) $publication->getId()) {
                throw new BadRequestHttpException('Commentaire parent introuvable.');
            }
            // Un seul niveau de réponses : une réponse à une réponse est
            // rattachée à son commentaire racine pour garder un fil lisible.
            if ($parent->getParent() !== null) {
                $parent = $parent->getParent();
            }
        }

        $commentaire = (new PersonnelPublicationCommentaire())
            ->setPublication($publication)
            ->setAuteur($viewer)
            ->setContenu($contenu)
            ->setParent($parent);
        $this->em->persist($commentaire);

        $auteurCible = $parent?->getAuteur() ?? $publication->getAuteur();
        if ($auteurCible !== null && (string) $auteurCible->getId() !== (string) $viewer->getId()) {
            $this->notifications->create(
                $auteurCible,
                $parent !== null ? 'publication_reponse' : 'publication_commentaire',
                $parent !== null ? 'Nouvelle réponse à votre commentaire' : 'Nouveau commentaire sur votre publication',
                $this->nomComplet($viewer).($parent !== null ? ' a répondu à votre commentaire.' : ' a commenté votre publication.'),
                $this->publicationHref($publication),
            );
        }
        $this->em->flush();
        $this->broadcastActivity($publication, 'comment');

        return new JsonResponse(
            $this->serializeCommentaire($commentaire, $viewer, $publication),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/publication-commentaires/{id}/jaime',
        name: 'api_publication_commentaire_jaime',
        methods: ['POST', 'DELETE'],
        requirements: ['id' => '\d+']
    )]
    public function jaimeCommentaire(int $id, Request $request): JsonResponse
    {
        $commentaire = $this->commentaires->find($id);
        if (!$commentaire) {
            throw new NotFoundHttpException('Commentaire introuvable.');
        }
        $publication = $commentaire->getPublication();
        if (!$publication) {
            throw new NotFoundHttpException('Commentaire introuvable.');
        }
        $viewer = $this->requireUser();
        $souhaite = !$request->isMethod('DELETE');
        $reaction = PersonnelPublicationJaime::REACTION_LIKE;
        if (!$request->isMethod('DELETE')) {
            $payload = $this->decodeJson($request);
            if (array_key_exists('reaction', $payload)) {
                $reaction = $this->normalizeReaction($payload['reaction']);
            }
        }

        $this->em->wrapInTransaction(function () use ($commentaire, $viewer, $souhaite, $reaction): void {
            $existant = $this->commentaireJaimes->findOneByCommentaireAndUser($commentaire, $viewer);
            if ($souhaite && $existant === null) {
                $this->em->persist(new PersonnelPublicationCommentaireJaime($commentaire, $viewer, $reaction));
            } elseif ($souhaite && $existant !== null) {
                $existant->setReaction($reaction);
            } elseif (!$souhaite && $existant !== null) {
                $this->em->remove($existant);
            }
        });

        $mine = $this->commentaireJaimes->findOneByCommentaireAndUser($commentaire, $viewer);
        $this->broadcastActivity($publication, 'comment_reaction');

        return new JsonResponse([
            'aime' => $mine !== null,
            'reaction' => $mine?->getReaction(),
            'nbJaime' => $this->commentaireJaimes->countForCommentaire($commentaire),
        ]);
    }

    #[Route(
        '/api/publication-commentaires/{id}',
        name: 'api_publication_commentaire_delete',
        methods: ['DELETE'],
        requirements: ['id' => '\d+']
    )]
    public function supprimerCommentaire(int $id): JsonResponse
    {
        $commentaire = $this->commentaires->find($id);
        if (!$commentaire) {
            throw new NotFoundHttpException('Commentaire introuvable.');
        }
        $publication = $commentaire->getPublication();
        $viewer = $this->requireUser();
        $admin = in_array('ROLE_ADMIN', $viewer->getRoles(), true);
        $estAuteur = (string) $commentaire->getAuteur()?->getId() === (string) $viewer->getId();
        $estProprietaire = $publication !== null
            && (string) $publication->getAuteur()?->getId() === (string) $viewer->getId();

        if (!$admin && !$estAuteur && !$estProprietaire) {
            throw new AccessDeniedHttpException('Vous ne pouvez pas supprimer ce commentaire.');
        }

        $this->em->remove($commentaire);
        $this->em->flush();
        if ($publication !== null) {
            $this->broadcastActivity($publication, 'comment_deleted');
        }

        return new JsonResponse(['supprime' => true]);
    }

    #[Route(
        '/api/personnels-publics/{id}/suivi',
        name: 'api_personnel_public_suivi',
        methods: ['GET', 'POST', 'DELETE'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function suivi(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findProfessionnel($id);
        if (!$personnel instanceof PersonnelSante) {
            throw new NotFoundHttpException('Personnel introuvable.');
        }
        $viewer = $this->getUser();
        $viewer = $viewer instanceof User ? $viewer : null;

        if ($request->isMethod('GET')) {
            return new JsonResponse([
                'abonnes' => $this->suivis->countForPersonnel($personnel),
                'suis' => $viewer !== null && $this->suivis->findOneByPersonnelAndUser($personnel, $viewer) !== null,
            ]);
        }

        $viewer = $this->requireUser();
        if ($viewer instanceof PersonnelSante && (string) $viewer->getId() === (string) $personnel->getId()) {
            throw new BadRequestHttpException('Vous ne pouvez pas suivre votre propre profil.');
        }

        $existant = $this->suivis->findOneByPersonnelAndUser($personnel, $viewer);
        if ($request->isMethod('DELETE')) {
            if ($existant !== null) {
                $this->em->remove($existant);
                $this->em->flush();
                $this->broadcastToProfile((string) $personnel->getId(), 0, 'follow');
            }
        } elseif ($existant === null) {
            $this->em->persist(new PersonnelSuivi($personnel, $viewer));
            $this->notifications->create(
                $personnel,
                'personnel_suivi',
                'Nouvel abonné à votre profil',
                $this->nomComplet($viewer).' suit désormais votre activité.',
                '/personnel/'.(string) $personnel->getId(),
            );
            $this->em->flush();
            $this->broadcastToProfile((string) $personnel->getId(), 0, 'follow');
        }

        $response = new JsonResponse([
            'abonnes' => $this->suivis->countForPersonnel($personnel),
            'suis' => !$request->isMethod('DELETE'),
        ]);
        $response->headers->set('Cache-Control', 'no-store, must-revalidate');

        return $response;
    }

    private function findProfessionnel(string $id): PersonnelSante|Medecin
    {
        $personnel = $this->em->getRepository(User::class)->find($id);
        $valide = $personnel instanceof PersonnelSante ? $personnel->estValide()
            : ($personnel instanceof Medecin && $personnel->isEstValide());
        if (!$valide || $personnel->isBanni() || !$personnel->isActif()) {
            throw new NotFoundHttpException('Professionnel introuvable.');
        }

        return $personnel;
    }

    private function findCentre(int $id): CentreDeSante
    {
        $centre = $this->em->getRepository(CentreDeSante::class)->find($id);
        if (!$centre instanceof CentreDeSante) {
            throw new NotFoundHttpException('Établissement introuvable.');
        }

        return $centre;
    }

    private function findPublication(int $id): PersonnelPublication
    {
        $publication = $this->publications->find($id);
        if (!$publication instanceof PersonnelPublication) {
            throw new NotFoundHttpException('Publication introuvable.');
        }

        $personnel = $publication->getPersonnel();
        if ($personnel !== null) {
            if ($personnel->isBanni() || !$personnel->isActif() || !$personnel->estValide()) {
                throw new NotFoundHttpException('Publication introuvable.');
            }

            return $publication;
        }

        if ($publication->getEtablissement() === null) {
            $auteur = $publication->getAuteur();
            if (!$auteur instanceof Medecin || !$auteur->isEstValide() || !$auteur->isActif() || $auteur->isBanni()) {
                throw new NotFoundHttpException('Publication introuvable.');
            }
        }

        return $publication;
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User || $user->isBanni() || !$user->isActif()) {
            throw new AccessDeniedHttpException('Un compte actif est nécessaire pour participer.');
        }

        return $user;
    }

    private function assertPeutPublier(PersonnelSante|Medecin $personnel): User
    {
        $user = $this->requireUser();
        if ((string) $user->getId() === (string) $personnel->getId()) {
            return $user;
        }

        throw new AccessDeniedHttpException('Seul le propriétaire de ce profil peut publier une actualité.');
    }

    /**
     * Détermine l'auteur et l'identité de signature d'un post d'établissement.
     *
     * Un responsable peut publier au nom de la structure ; un membre actif de
     * l'équipe ou un soignant rattaché publie en son propre nom sur le fil.
     *
     * @return array{0: User, 1: bool}
     */
    private function resolvePublicationEtablissement(CentreDeSante $centre, ?bool $auNomDemande): array
    {
        $auteur = $this->requireUser();
        $gestionnaire = $this->peutGererCentre($centre, $auteur);
        $auNom = $auNomDemande ?? $gestionnaire;

        if ($auNom && !$gestionnaire) {
            throw new AccessDeniedHttpException("Seuls les responsables de l'établissement peuvent publier en son nom.");
        }
        if (!$auNom && !$this->peutPublierDansEtablissement($centre, $auteur)) {
            throw new AccessDeniedHttpException("Seuls les membres actifs de l'établissement peuvent publier sur son fil.");
        }

        return [$auteur, $auNom];
    }

    private function newEtablissementPublication(
        CentreDeSante $centre,
        User $auteur,
        bool $auNomEtablissement,
        string $contenu,
        string $type,
    ): PersonnelPublication {
        if (!$auNomEtablissement) {
            $this->assertTypeAutorisePourPersonnel($type);
        }

        return (new PersonnelPublication())
            ->setEtablissement($centre)
            ->setPersonnel($auteur instanceof PersonnelSante ? $auteur : null)
            ->setAuNomEtablissement($auNomEtablissement)
            ->setAuteur($auteur)
            ->setContenu($contenu)
            ->setType($type);
    }

    private function peutGererCentre(CentreDeSante $centre, ?User $user): bool
    {
        if (!$user instanceof User || $user->isBanni() || !$user->isActif()) {
            return false;
        }
        $key = (string) $centre->getId().'|'.(string) $user->getId();
        if (array_key_exists($key, $this->gestionCache)) {
            return $this->gestionCache[$key];
        }

        return $this->gestionCache[$key] = in_array('ROLE_ADMIN', $user->getRoles(), true)
            || $this->equipe->canManage($user, $centre);
    }

    private function peutPublierDansEtablissement(CentreDeSante $centre, ?User $user): bool
    {
        if (!$user instanceof User || $user->isBanni() || !$user->isActif()) {
            return false;
        }
        if (in_array('ROLE_ADMIN', $user->getRoles(), true)) {
            return true;
        }
        if ($user instanceof PersonnelSante && (int) $user->getEtablissement()?->getId() === (int) $centre->getId()) {
            return true;
        }

        return $this->equipe->findActiveMember($user, $centre) !== null;
    }

    private function readAuNomEtablissement(mixed $value): ?bool
    {
        if ($value === null || $value === '') {
            return null;
        }

        return filter_var($value, FILTER_VALIDATE_BOOLEAN);
    }

    private function estAuteurOuGestionnaire(PersonnelPublication $publication, User $viewer): bool
    {
        if ((string) $publication->getAuteur()?->getId() === (string) $viewer->getId()) {
            return true;
        }

        $centre = $publication->getEtablissement();

        return $centre !== null && $this->peutGererCentre($centre, $viewer);
    }

    private function assertAuteur(PersonnelPublication $publication, User $viewer): void
    {
        if (!$this->estAuteurOuGestionnaire($publication, $viewer)) {
            throw new AccessDeniedHttpException('Vous ne pouvez pas modifier cette publication.');
        }
    }

    private function assertAuteurOuAdmin(PersonnelPublication $publication, User $viewer): void
    {
        $admin = in_array('ROLE_ADMIN', $viewer->getRoles(), true);
        if (!$admin && !$this->estAuteurOuGestionnaire($publication, $viewer)) {
            throw new AccessDeniedHttpException('Vous ne pouvez pas supprimer cette publication.');
        }
    }

    private function assertContenu(string $contenu, bool $autoriserVide = false): void
    {
        if ($contenu === '' && $autoriserVide) {
            return;
        }
        $longueur = mb_strlen($contenu);
        if ($longueur < 3 || $longueur > PersonnelPublication::MAX_CONTENU) {
            throw new BadRequestHttpException('Le texte doit contenir entre 3 et 3000 caractères.');
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function decodeJson(Request $request): array
    {
        $content = $request->getContent();
        if ($content === '' || $content === false) {
            return [];
        }
        $payload = json_decode($content, true);
        if (!is_array($payload)) {
            throw new BadRequestHttpException('Corps de requête invalide.');
        }

        return $payload;
    }

    private function readContenu(array $data): string
    {
        if (!is_string($data['contenu'] ?? null)) {
            throw new BadRequestHttpException('Le contenu doit être un texte.');
        }

        return trim($data['contenu']);
    }

    private function readType(array $data): string
    {
        if (!array_key_exists('type', $data)) {
            return PersonnelPublication::TYPE_ACTUALITE;
        }

        return $this->readTypeFromValue($data['type']);
    }

    /** Un envoi multipart reste une publication illustrée classique. */
    private function readTypePourMedia(Request $request): string
    {
        $type = $this->readTypeFromValue((string) $request->request->get('type', PersonnelPublication::TYPE_ACTUALITE));
        if (in_array($type, [PersonnelPublication::TYPE_VIDEO, PersonnelPublication::TYPE_SONDAGE, PersonnelPublication::TYPE_DOCUMENT], true)) {
            throw new BadRequestHttpException('Ce format nécessite sa propre zone de publication.');
        }

        return $type;
    }

    /**
     * @return list<string>
     */
    private function readSondageOptions(array $data): array
    {
        $raw = $data['options'] ?? null;
        if (!is_array($raw)) {
            throw new BadRequestHttpException('Ajoutez entre 2 et 6 réponses au sondage.');
        }

        $options = [];
        foreach ($raw as $option) {
            if (!is_string($option)) {
                continue;
            }
            $option = trim($option);
            if ($option === '') {
                continue;
            }
            if (mb_strlen($option) > PersonnelPublication::MAX_OPTION_LENGTH) {
                throw new BadRequestHttpException('Chaque réponse est limitée à 120 caractères.');
            }
            if (!in_array($option, $options, true)) {
                $options[] = $option;
            }
        }

        $count = count($options);
        if ($count < PersonnelPublication::MIN_OPTIONS_SONDAGE || $count > PersonnelPublication::MAX_OPTIONS_SONDAGE) {
            throw new BadRequestHttpException('Ajoutez entre 2 et 6 réponses au sondage.');
        }

        return $options;
    }

    private function buildImageMedia(UploadedFile $image, User $auteur): MediaObject
    {
        if (!$image->isValid()) {
            throw new BadRequestHttpException("L'image téléversée est invalide.");
        }
        $mimeType = strtolower((string) ($image->getMimeType() ?: $image->getClientMimeType()));
        if (!in_array($mimeType, self::ALLOWED_IMAGE_MIME_TYPES, true)) {
            throw new BadRequestHttpException('Format refusé. Utilisez une image JPEG, PNG ou WebP.');
        }
        if (($image->getSize() ?? 0) > self::MAX_IMAGE_BYTES) {
            throw new BadRequestHttpException('La photo ne doit pas dépasser 3 Mo.');
        }
        $binary = file_get_contents($image->getPathname());
        if ($binary === false || $binary === '') {
            throw new BadRequestHttpException("L'image est vide ou illisible.");
        }
        $extension = match ($mimeType) {
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => 'jpg',
        };

        return (new MediaObject())
            ->setFilePath(bin2hex(random_bytes(20)).'.'.$extension)
            ->setOriginalName($image->getClientOriginalName())
            ->setMimeType($mimeType)
            ->setSize(strlen($binary))
            ->setData($binary)
            ->setIsPublic(true)
            ->setPurpose(MediaObject::PURPOSE_GENERAL)
            ->setUploadedBy($auteur);
    }

    private function buildVideoMedia(UploadedFile $video, User $auteur): MediaObject
    {
        if (!$video->isValid()) {
            throw new BadRequestHttpException('La vidéo téléversée est invalide.');
        }
        $mimeType = strtolower((string) ($video->getMimeType() ?: $video->getClientMimeType()));
        if (!in_array($mimeType, self::ALLOWED_VIDEO_MIME_TYPES, true)) {
            throw new BadRequestHttpException('Format refusé. Utilisez une vidéo MP4, WebM ou MOV.');
        }
        if (($video->getSize() ?? 0) > self::MAX_VIDEO_BYTES) {
            throw new BadRequestHttpException('La vidéo ne doit pas dépasser 25 Mo.');
        }
        $binary = file_get_contents($video->getPathname());
        if ($binary === false || $binary === '') {
            throw new BadRequestHttpException('La vidéo est vide ou illisible.');
        }
        $extension = match ($mimeType) {
            'video/webm' => 'webm',
            'video/quicktime' => 'mov',
            default => 'mp4',
        };

        return (new MediaObject())
            ->setFilePath(bin2hex(random_bytes(20)).'.'.$extension)
            ->setOriginalName($video->getClientOriginalName())
            ->setMimeType($mimeType)
            ->setSize(strlen($binary))
            ->setData($binary)
            ->setIsPublic(true)
            ->setPurpose(MediaObject::PURPOSE_GENERAL)
            ->setUploadedBy($auteur);
    }

    private function buildDocumentMedia(UploadedFile $document, User $auteur): MediaObject
    {
        if (!$document->isValid()) {
            throw new BadRequestHttpException('Le document téléversé est invalide.');
        }
        $mimeType = strtolower((string) ($document->getMimeType() ?: $document->getClientMimeType()));
        if (!in_array($mimeType, self::ALLOWED_DOCUMENT_MIME_TYPES, true)) {
            throw new BadRequestHttpException('Format refusé. Utilisez un PDF, un document Word ou PowerPoint.');
        }
        if (($document->getSize() ?? 0) > self::MAX_DOCUMENT_BYTES) {
            throw new BadRequestHttpException('Le document ne doit pas dépasser 15 Mo.');
        }
        $binary = file_get_contents($document->getPathname());
        if ($binary === false || $binary === '') {
            throw new BadRequestHttpException('Le document est vide ou illisible.');
        }
        $extension = match ($mimeType) {
            'application/pdf' => 'pdf',
            'application/msword' => 'doc',
            'application/vnd.ms-powerpoint' => 'ppt',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation' => 'pptx',
            default => 'docx',
        };

        return (new MediaObject())
            ->setFilePath(bin2hex(random_bytes(20)).'.'.$extension)
            ->setOriginalName($document->getClientOriginalName())
            ->setMimeType($mimeType)
            ->setSize(strlen($binary))
            ->setData($binary)
            ->setIsPublic(true)
            ->setPurpose(MediaObject::PURPOSE_GENERAL)
            ->setUploadedBy($auteur);
    }

    private function readDocumentMetadata(Request $request, UploadedFile $document): array
    {
        $titre = trim((string) $request->request->get('titre', ''));
        if ($titre === '') {
            $titre = $document->getClientOriginalName();
        }
        if (mb_strlen($titre) > 160) {
            throw new BadRequestHttpException('Le titre du document est limité à 160 caractères.');
        }

        return ['titre' => $titre];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function readMetadataFromMultipart(Request $request, string $type): ?array
    {
        $raw = $request->request->get('metadata');
        if ($raw === null || $raw === '') {
            return $this->readMetadata($type, null);
        }
        if (!is_string($raw)) {
            throw new BadRequestHttpException('Les informations de la publication sont invalides.');
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            throw new BadRequestHttpException('Les informations de la publication sont invalides.');
        }

        return $this->readMetadata($type, $decoded);
    }

    /**
     * @return array<string, mixed>|null
     */
    private function readMetadata(string $type, mixed $raw): ?array
    {
        if (!in_array($type, [
            PersonnelPublication::TYPE_EVENEMENT,
            PersonnelPublication::TYPE_DISPONIBILITE,
            PersonnelPublication::TYPE_FORMATION,
            PersonnelPublication::TYPE_OFFRE_EMPLOI,
            PersonnelPublication::TYPE_ARTICLE,
            PersonnelPublication::TYPE_CELEBRATION,
        ], true)) {
            return null;
        }
        if ($raw === null) {
            if ($type === PersonnelPublication::TYPE_ARTICLE) {
                return null;
            }

            throw new BadRequestHttpException('Complétez les informations de ce format de publication.');
        }
        if (!is_array($raw)) {
            throw new BadRequestHttpException('Les informations de la publication sont invalides.');
        }

        return match ($type) {
            PersonnelPublication::TYPE_EVENEMENT => $this->readEvenementMetadata($raw),
            PersonnelPublication::TYPE_DISPONIBILITE => $this->readDisponibiliteMetadata($raw),
            PersonnelPublication::TYPE_FORMATION => $this->readFormationMetadata($raw),
            PersonnelPublication::TYPE_OFFRE_EMPLOI => $this->readOffreEmploiMetadata($raw),
            PersonnelPublication::TYPE_ARTICLE => $this->readArticleMetadata($raw),
            PersonnelPublication::TYPE_CELEBRATION => $this->readCelebrationMetadata($raw),
            default => null,
        };
    }

    /**
     * @param array<string, mixed> $raw
     *
     * @return array<string, mixed>
     */
    private function readFormationMetadata(array $raw): array
    {
        $organisme = $this->requireMetaTexte($raw['organisme'] ?? null, 160, "L'organisme de formation");
        $debut = $this->readMetaDate($raw['dateDebut'] ?? null, 'La date de début', false);
        $fin = $this->readMetaDate($raw['dateFin'] ?? null, 'La date de fin', false);
        if ($debut !== null && $fin !== null && $fin < $debut) {
            throw new BadRequestHttpException('La date de fin doit suivre la date de début.');
        }
        $format = strtolower(trim((string) ($raw['format'] ?? 'presentiel')));
        if (!in_array($format, self::FORMATS_EVENEMENT, true)) {
            $format = 'presentiel';
        }

        return [
            'organisme' => $organisme,
            'dateDebut' => $debut?->format('c'),
            'dateFin' => $fin?->format('c'),
            'format' => $format,
            'lieu' => $this->readMetaTexte($raw['lieu'] ?? null, 160, 'Le lieu'),
            'lien' => $this->readMetaLien($raw['lien'] ?? null),
        ];
    }

    /**
     * @param array<string, mixed> $raw
     *
     * @return array<string, mixed>
     */
    private function readEvenementMetadata(array $raw): array
    {
        $date = $this->readMetaDate($raw['dateEvenement'] ?? null, "La date de l'événement", true);
        if ($date === null) {
            throw new BadRequestHttpException("La date de l'événement est obligatoire.");
        }
        $format = strtolower(trim((string) ($raw['format'] ?? 'presentiel')));
        if (!in_array($format, self::FORMATS_EVENEMENT, true)) {
            $format = 'presentiel';
        }

        return [
            'dateEvenement' => $date->format('c'),
            'format' => $format,
            'lieu' => $this->readMetaTexte($raw['lieu'] ?? null, 160, "Le lieu de l'événement"),
            'lien' => $this->readMetaLien($raw['lien'] ?? null),
        ];
    }

    /**
     * Créneaux hebdomadaires de disponibilité.
     *
     * @param array<string, mixed> $raw
     *
     * @return array<string, mixed>
     */
    private function readDisponibiliteMetadata(array $raw): array
    {
        $jours = $raw['jours'] ?? null;
        if (!is_array($jours) || $jours === []) {
            throw new BadRequestHttpException('Choisissez au moins un jour de disponibilité.');
        }

        $propres = [];
        foreach ($jours as $jour) {
            if (is_string($jour) && ctype_digit($jour)) {
                $jour = (int) $jour;
            }
            if (!is_int($jour) || $jour < 0 || $jour > 6) {
                throw new BadRequestHttpException('Les jours de disponibilité sont invalides.');
            }
            if (!in_array($jour, $propres, true)) {
                $propres[] = $jour;
            }
        }
        sort($propres);

        $heureDebut = $this->readHeure($raw['heureDebut'] ?? null, "L'heure de début");
        $heureFin = $this->readHeure($raw['heureFin'] ?? null, "L'heure de fin");
        if (strcmp($heureDebut, $heureFin) >= 0) {
            throw new BadRequestHttpException("L'heure de fin doit suivre l'heure de début.");
        }

        $mode = strtolower(trim((string) ($raw['mode'] ?? 'presentiel')));
        if (!in_array($mode, self::FORMATS_EVENEMENT, true)) {
            $mode = 'presentiel';
        }

        $dateDebut = $this->readMetaDate($raw['dateDebut'] ?? null, 'La date de début', false);
        $dateFin = $this->readMetaDate($raw['dateFin'] ?? null, 'La date de fin', false);
        if ($dateDebut !== null && $dateFin !== null && $dateFin < $dateDebut) {
            throw new BadRequestHttpException('La date de fin doit suivre la date de début.');
        }

        return [
            'jours' => $propres,
            'heureDebut' => $heureDebut,
            'heureFin' => $heureFin,
            'mode' => $mode,
            'lieu' => $this->readMetaTexte($raw['lieu'] ?? null, 160, 'Le lieu de la disponibilité'),
            'dateDebut' => $dateDebut?->format('c'),
            'dateFin' => $dateFin?->format('c'),
        ];
    }

    private function readHeure(mixed $value, string $label): string
    {
        if (!is_string($value) || !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', trim($value))) {
            throw new BadRequestHttpException($label.' est invalide.');
        }

        return trim($value);
    }

    /**
     * @param array<string, mixed> $raw
     *
     * @return array<string, mixed>
     */
    private function readOffreEmploiMetadata(array $raw): array
    {
        return [
            'poste' => $this->requireMetaTexte($raw['poste'] ?? null, 120, 'L’intitulé du poste'),
            'contrat' => $this->readMetaTexte($raw['contrat'] ?? null, 40, 'Le type de contrat'),
            'lieu' => $this->readMetaTexte($raw['lieu'] ?? null, 160, 'Le lieu du poste'),
            'salaire' => $this->readMetaTexte($raw['salaire'] ?? null, 80, 'La rémunération'),
            'dateLimite' => $this->readMetaDate($raw['dateLimite'] ?? null, 'La date limite de candidature', true)?->format('c'),
            'lienCandidature' => $this->readMetaLien($raw['lienCandidature'] ?? null),
            'email' => $this->readMetaEmail($raw['email'] ?? null),
        ];
    }

    /**
     * @param array<string, mixed> $raw
     *
     * @return array<string, mixed>
     */
    private function readArticleMetadata(array $raw): array
    {
        return [
            'titre' => $this->readMetaTexte($raw['titre'] ?? null, 160, "Le titre de l'article"),
            'sousTitre' => $this->readMetaTexte($raw['sousTitre'] ?? null, 220, "Le sous-titre de l'article"),
            'tempsLecture' => $this->readMetaEntier($raw['tempsLecture'] ?? null, 1, 90, 'Le temps de lecture'),
            'blocs' => $this->readArticleBlocs($raw['blocs'] ?? null),
        ];
    }

    /**
     * Corps structuré d'un article : aucun HTML n'est accepté, chaque bloc est
     * validé puis réémis avec ses seules clés connues.
     *
     * @return list<array<string, mixed>>
     */
    private function readArticleBlocs(mixed $value): array
    {
        if ($value === null) {
            return [];
        }
        if (!is_array($value) || !array_is_list($value)) {
            throw new BadRequestHttpException("Le corps de l'article est invalide.");
        }
        if (count($value) > 60) {
            throw new BadRequestHttpException("Le corps de l'article est limité à 60 blocs.");
        }

        $blocs = [];
        $caracteres = 0;
        foreach ($value as $bloc) {
            if (!is_array($bloc) || !is_string($bloc['type'] ?? null)) {
                throw new BadRequestHttpException("Un bloc de l'article est invalide.");
            }
            switch ($bloc['type']) {
                case 'paragraphe':
                    $texte = $this->requireMetaTexte($bloc['texte'] ?? null, 5000, 'Un paragraphe');
                    $blocs[] = ['type' => 'paragraphe', 'texte' => $texte];
                    $caracteres += mb_strlen($texte);
                    break;
                case 'titre':
                    $niveau = (int) ($bloc['niveau'] ?? 2);
                    if (!in_array($niveau, [2, 3], true)) {
                        throw new BadRequestHttpException("Le niveau d'un sous-titre est invalide.");
                    }
                    $texte = $this->requireMetaTexte($bloc['texte'] ?? null, 200, 'Un sous-titre');
                    $blocs[] = ['type' => 'titre', 'niveau' => $niveau, 'texte' => $texte];
                    $caracteres += mb_strlen($texte);
                    break;
                case 'liste':
                    $items = $this->readArticleListe($bloc['items'] ?? null);
                    $blocs[] = [
                        'type' => 'liste',
                        'ordonnee' => (bool) ($bloc['ordonnee'] ?? false),
                        'items' => $items,
                    ];
                    $caracteres += array_sum(array_map('mb_strlen', $items));
                    break;
                case 'citation':
                    $texte = $this->requireMetaTexte($bloc['texte'] ?? null, 1000, 'Une citation');
                    $blocs[] = [
                        'type' => 'citation',
                        'texte' => $texte,
                        'auteur' => $this->readMetaTexte($bloc['auteur'] ?? null, 120, "L'auteur de la citation"),
                    ];
                    $caracteres += mb_strlen($texte);
                    break;
                case 'code':
                    $code = $this->readArticleCode($bloc['code'] ?? null);
                    $langage = strtolower((string) ($bloc['langage'] ?? ''));
                    if ($langage !== '' && !preg_match('/^[a-z0-9+#.-]{1,30}$/', $langage)) {
                        $langage = '';
                    }
                    $blocs[] = [
                        'type' => 'code',
                        'langage' => $langage !== '' ? $langage : null,
                        'code' => $code,
                    ];
                    $caracteres += mb_strlen($code);
                    break;
                case 'tableau':
                    $tableau = $this->readArticleTableau($bloc);
                    $blocs[] = $tableau;
                    $caracteres += array_sum(array_map('mb_strlen', $tableau['entetes']))
                        + array_sum(array_map(static fn (array $ligne): int => array_sum(array_map('mb_strlen', $ligne)), $tableau['lignes']));
                    break;
                case 'formule':
                    $latex = $this->requireMetaTexte($bloc['latex'] ?? null, 1000, 'La formule');
                    $blocs[] = [
                        'type' => 'formule',
                        'latex' => $latex,
                        'legende' => $this->readMetaTexte($bloc['legende'] ?? null, 160, 'La légende de la formule'),
                    ];
                    $caracteres += mb_strlen($latex);
                    break;
                case 'graphique':
                    $blocs[] = $this->readArticleGraphique($bloc);
                    break;
                default:
                    throw new BadRequestHttpException("Ce type de bloc n'est pas pris en charge.");
            }
        }
        if ($caracteres > 60000) {
            throw new BadRequestHttpException("Le corps de l'article est trop long.");
        }

        return $blocs;
    }

    /**
     * @return list<string>
     */
    private function readArticleListe(mixed $value): array
    {
        if (!is_array($value) || !array_is_list($value) || count($value) < 1 || count($value) > 20) {
            throw new BadRequestHttpException('Une liste doit contenir entre 1 et 20 éléments.');
        }
        $items = [];
        foreach ($value as $item) {
            $items[] = $this->requireMetaTexte($item, 500, "Un élément de liste");
        }

        return $items;
    }

    private function readArticleCode(mixed $value): string
    {
        if (!is_string($value) || trim($value) === '') {
            throw new BadRequestHttpException("L'extrait de code est obligatoire.");
        }
        if (mb_strlen($value) > 8000) {
            throw new BadRequestHttpException("L'extrait de code est limité à 8000 caractères.");
        }

        return str_replace(["\r\n", "\r"], "\n", $value);
    }

    /**
     * @param array<string, mixed> $bloc
     *
     * @return array<string, mixed>
     */
    private function readArticleTableau(array $bloc): array
    {
        $entetes = $bloc['entetes'] ?? null;
        if (!is_array($entetes) || !array_is_list($entetes) || count($entetes) < 1 || count($entetes) > 8) {
            throw new BadRequestHttpException('Un tableau doit contenir entre 1 et 8 colonnes.');
        }
        $columns = [];
        foreach ($entetes as $entete) {
            $columns[] = $this->requireMetaTexte($entete, 120, "Un en-tête de tableau");
        }
        $lignes = $bloc['lignes'] ?? null;
        if (!is_array($lignes) || !array_is_list($lignes) || count($lignes) > 40) {
            throw new BadRequestHttpException('Un tableau est limité à 40 lignes.');
        }
        $rows = [];
        foreach ($lignes as $ligne) {
            if (!is_array($ligne) || !array_is_list($ligne) || count($ligne) !== count($columns)) {
                throw new BadRequestHttpException('Chaque ligne du tableau doit avoir le même nombre de cellules.');
            }
            $cells = [];
            foreach ($ligne as $cellule) {
                $cells[] = $this->readMetaTexte($cellule, 300, 'Une cellule de tableau') ?? '';
            }
            $rows[] = $cells;
        }

        return [
            'type' => 'tableau',
            'entetes' => $columns,
            'lignes' => $rows,
            'legende' => $this->readMetaTexte($bloc['legende'] ?? null, 160, 'La légende du tableau'),
        ];
    }

    /**
     * @param array<string, mixed> $bloc
     *
     * @return array<string, mixed>
     */
    private function readArticleGraphique(array $bloc): array
    {
        $donnees = $bloc['donnees'] ?? null;
        if (!is_array($donnees) || !array_is_list($donnees) || count($donnees) < 2 || count($donnees) > 12) {
            throw new BadRequestHttpException('Un graphique doit contenir entre 2 et 12 valeurs.');
        }
        $series = [];
        foreach ($donnees as $point) {
            if (!is_array($point)) {
                throw new BadRequestHttpException('Une valeur du graphique est invalide.');
            }
            $label = $this->requireMetaTexte($point['label'] ?? null, 60, "Un libellé du graphique");
            $valeur = $point['valeur'] ?? null;
            if (!is_int($valeur) && !is_float($valeur)) {
                throw new BadRequestHttpException('Une valeur du graphique est invalide.');
            }
            if (!is_finite((float) $valeur) || abs((float) $valeur) > 1000000000) {
                throw new BadRequestHttpException('Une valeur du graphique est hors limites.');
            }
            $series[] = ['label' => $label, 'valeur' => $valeur + 0];
        }

        return [
            'type' => 'graphique',
            'titre' => $this->readMetaTexte($bloc['titre'] ?? null, 160, 'Le titre du graphique'),
            'donnees' => $series,
        ];
    }

    /**
     * @param array<string, mixed> $raw
     *
     * @return array<string, mixed>
     */
    private function readCelebrationMetadata(array $raw): array
    {
        return [
            'occasion' => $this->requireMetaTexte($raw['occasion'] ?? null, 120, 'L’occasion'),
            'dateEvenement' => $this->readMetaDate($raw['dateEvenement'] ?? null, 'La date', false)?->format('c'),
        ];
    }

    private function readMetaTexte(mixed $value, int $max, string $label): ?string
    {
        if ($value === null) {
            return null;
        }
        if (!is_string($value)) {
            throw new BadRequestHttpException($label.' est invalide.');
        }
        $value = trim($value);
        if ($value === '') {
            return null;
        }
        if (mb_strlen($value) > $max) {
            throw new BadRequestHttpException($label.' est limité à '.$max.' caractères.');
        }

        return $value;
    }

    private function requireMetaTexte(mixed $value, int $max, string $label): string
    {
        $texte = $this->readMetaTexte($value, $max, $label);
        if ($texte === null) {
            throw new BadRequestHttpException($label.' est obligatoire.');
        }

        return $texte;
    }

    private function readMetaDate(mixed $value, string $label, bool $futur): ?\DateTimeImmutable
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (!is_string($value)) {
            throw new BadRequestHttpException($label.' est invalide.');
        }
        try {
            $date = new \DateTimeImmutable($value);
        } catch (\Exception) {
            throw new BadRequestHttpException($label.' est invalide.');
        }
        if ($futur && $date <= new \DateTimeImmutable()) {
            throw new BadRequestHttpException($label.' doit être dans le futur.');
        }

        return $date;
    }

    private function readMetaLien(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (!is_string($value)) {
            throw new BadRequestHttpException('Le lien est invalide.');
        }
        $value = trim($value);
        if ($value === '') {
            return null;
        }
        if (mb_strlen($value) > 500) {
            throw new BadRequestHttpException('Le lien est limité à 500 caractères.');
        }
        $parts = parse_url($value);
        if (!is_array($parts)
            || !in_array(strtolower((string) ($parts['scheme'] ?? '')), ['http', 'https'], true)
            || ($parts['host'] ?? '') === ''
        ) {
            throw new BadRequestHttpException('Le lien doit commencer par http:// ou https://.');
        }

        return $value;
    }

    private function readMetaEmail(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (!is_string($value) || filter_var(trim($value), FILTER_VALIDATE_EMAIL) === false) {
            throw new BadRequestHttpException('L’adresse e-mail est invalide.');
        }

        return trim($value);
    }

    private function readMetaEntier(mixed $value, int $min, int $max, string $label): ?int
    {
        if ($value === null || $value === '') {
            return null;
        }
        $entier = filter_var($value, FILTER_VALIDATE_INT);
        if ($entier === false || $entier < $min || $entier > $max) {
            throw new BadRequestHttpException($label.' doit être compris entre '.$min.' et '.$max.'.');
        }

        return $entier;
    }

    private function readTypeFromValue(mixed $type): string
    {
        if ($type === null || $type === '') {
            return PersonnelPublication::TYPE_ACTUALITE;
        }
        if (!is_string($type) || !in_array($type, PersonnelPublication::TYPES, true)) {
            throw new BadRequestHttpException('Type de publication inconnu.');
        }

        return $type;
    }

    /**
     * Le recrutement appartient à l'établissement, jamais au professionnel seul.
     * Sans ce garde-fou, un appel direct à l'API contournerait l'interface.
     */
    private function assertTypeAutorisePourPersonnel(string $type): void
    {
        if ($type === PersonnelPublication::TYPE_OFFRE_EMPLOI) {
            throw new BadRequestHttpException(
                "Les offres d'emploi sont réservées aux établissements de santé."
            );
        }
    }

    private function normalizeReaction(mixed $reaction): string
    {
        if ($reaction === null) {
            return PersonnelPublicationJaime::REACTION_LIKE;
        }
        if (!is_string($reaction) || !in_array($reaction, PersonnelPublicationJaime::REACTIONS, true)) {
            throw new BadRequestHttpException('Réaction invalide.');
        }

        return $reaction;
    }

    private function broadcastActivity(PersonnelPublication $publication, string $action): void
    {
        $centre = $publication->getEtablissement();
        if ($centre !== null) {
            $this->webSocket->broadcast([
                'event' => 'etablissement_publication',
                'payload' => [
                    'centreId' => (int) $centre->getId(),
                    'publicationId' => (int) $publication->getId(),
                    'action' => $action,
                ],
            ]);
        }

        $professionnel = $publication->getPersonnel();
        if ($professionnel === null && !$publication->isAuNomEtablissement() && $publication->getAuteur() instanceof Medecin) {
            $professionnel = $publication->getAuteur();
        }
        $personnelId = (string) $professionnel?->getId();
        if ($personnelId !== '') {
            $this->broadcastToProfile($personnelId, (int) $publication->getId(), $action);
        }
    }

    private function publicationHref(PersonnelPublication $publication): string
    {
        $centre = $publication->getEtablissement();
        if ($centre !== null) {
            return '/etablissements/'.(string) $centre->getId().'#publication-'.$publication->getId();
        }

        $auteur = $publication->getPersonnel() ?? $publication->getAuteur();
        return ($auteur instanceof Medecin ? '/medecins/' : '/personnel/').(string) $auteur?->getId().'#publication-'.$publication->getId();
    }

    private function broadcastToProfile(string $personnelId, int $publicationId, string $action): void
    {
        $this->webSocket->broadcast([
            'event' => 'personnel_activite',
            'payload' => [
                'personnelId' => $personnelId,
                'publicationId' => $publicationId,
                'action' => $action,
            ],
        ]);
    }

    private function notifierAuteur(
        PersonnelPublication $publication,
        User $viewer,
        string $type,
        string $titre,
        string $suffixe,
    ): void {
        $auteur = $publication->getAuteur();
        if ($auteur === null || (string) $auteur->getId() === (string) $viewer->getId()) {
            return;
        }

        $this->notifications->create(
            $auteur,
            $type,
            $titre,
            $this->nomComplet($viewer).' '.$suffixe,
            $this->publicationHref($publication),
        );
    }

    /**
     * @param PersonnelPublication[] $items
     *
     * @return list<array<string, mixed>>
     */
    private function serializePage(array $items, ?User $viewer): array
    {
        $ids = array_values(array_filter(array_map(
            static fn (PersonnelPublication $publication): ?int => $publication->getId(),
            $items
        )));

        $reactions = $this->jaimes->reactionCountsForPublications($ids);
        $myReactions = $viewer !== null ? $this->jaimes->reactionsForUser($ids, $viewer) : [];
        $shareCounts = $this->partages->countsForPublications($ids);
        $shared = $viewer !== null ? $this->partages->sharedPublicationIdsForUser($ids, $viewer) : [];
        $saved = $viewer !== null ? $this->enregistrements->savedPublicationIdsForUser($ids, $viewer) : [];
        $sondageCounts = $this->votesSondage->countsForPublications($ids);
        $mesVotes = $viewer !== null ? $this->votesSondage->votesForUser($ids, $viewer) : [];

        return array_map(
            fn (PersonnelPublication $publication): array => $this->serializePublication(
                $publication,
                $viewer,
                $reactions[$publication->getId()] ?? [],
                $myReactions[$publication->getId()] ?? null,
                $shareCounts[$publication->getId()] ?? 0,
                isset($shared[$publication->getId()]),
                isset($saved[$publication->getId()]),
                $sondageCounts[$publication->getId()] ?? [],
                $mesVotes[$publication->getId()] ?? null,
            ),
            $items
        );
    }

    /**
     * @return array<string, mixed>|null
     */
    private function serializeCentre(?CentreDeSante $centre): ?array
    {
        if ($centre === null) {
            return null;
        }

        return [
            'id' => (int) $centre->getId(),
            'nom' => $centre->getNom(),
            'ville' => $centre->getVille(),
            'region' => $centre->getRegion(),
            'type' => $centre->getType(),
            'logoUrl' => $centre->getLogoUrl(),
        ];
    }

    /**
     * Identité affichée pour un post publié au nom de la structure.
     *
     * @return array<string, mixed>
     */
    private function serializeCentreAuteur(CentreDeSante $centre): array
    {
        return [
            'id' => (string) $centre->getId(),
            'nom' => $centre->getNom(),
            'prenom' => '',
            'photoProfil' => $centre->getLogoUrl(),
            'type' => 'centre',
            'typePersonnel' => null,
            'fonction' => null,
            'etablissement' => $centre->getVille(),
        ];
    }

    /**
     * @param array<string, int> $reactions
     *
     * @return array<string, mixed>
     */
    private function serializePublication(
        PersonnelPublication $publication,
        ?User $viewer = null,
        array $reactions = [],
        ?string $maReaction = null,
        int $nbPartages = 0,
        bool $aPartage = false,
        bool $enregistre = false,
        array $sondageCounts = [],
        ?int $monVote = null,
    ): array {
        $auteur = $publication->getAuteur();
        $centre = $publication->getEtablissement();
        $admin = $viewer !== null && in_array('ROLE_ADMIN', $viewer->getRoles(), true);
        $estAuteur = $viewer !== null && (string) $auteur?->getId() === (string) $viewer->getId();
        $gestionnaire = $viewer !== null && $centre !== null && $this->peutGererCentre($centre, $viewer);
        $commentaires = $this->commentaires->findLatestForPublication($publication, 3);
        $commentaireIds = array_values(array_filter(array_map(
            static fn (PersonnelPublicationCommentaire $commentaire): ?int => $commentaire->getId(),
            $commentaires
        )));
        $commentaireCounts = $this->commentaireJaimes->countsForCommentaires($commentaireIds);
        $commentaireReactions = $viewer !== null
            ? $this->commentaireJaimes->reactionsForUser($commentaireIds, $viewer)
            : [];

        return [
            'id' => $publication->getId(),
            'contenu' => $publication->getContenu(),
            'type' => $publication->getType(),
            'imageUrl' => $publication->getImageMedia()?->getContentUrl(),
            'videoUrl' => $publication->getVideoMedia()?->getContentUrl(),
            'documentUrl' => $publication->getDocumentMedia()?->getContentUrl(),
            'documentNom' => $publication->getDocumentMedia()?->getOriginalName(),
            'documentTaille' => $publication->getDocumentMedia()?->getSize(),
            'metadata' => $publication->getMetadata(),
            'sondage' => $publication->hasSondage()
                ? $this->serializeSondage($publication, $sondageCounts, $monVote)
                : null,
            'createdAt' => $publication->getCreatedAt()->format('c'),
            'updatedAt' => $publication->getUpdatedAt()->format('c'),
            'auteur' => $publication->isAuNomEtablissement() && $centre !== null
                ? $this->serializeCentreAuteur($centre)
                : $this->serializeAuteur($auteur),
            'etablissement' => $this->serializeCentre($centre),
            'etablissementId' => $centre?->getId(),
            'auNomEtablissement' => $publication->isAuNomEtablissement(),
            'nbJaime' => array_sum($reactions),
            'aime' => $maReaction !== null,
            'reaction' => $maReaction,
            'reactions' => $reactions,
            'nbPartages' => $nbPartages,
            'aPartage' => $aPartage,
            'enregistre' => $enregistre,
            'nbCommentaires' => $this->commentaires->countForPublication($publication),
            'commentaires' => array_map(
                fn (PersonnelPublicationCommentaire $commentaire): array => $this->serializeCommentaire(
                    $commentaire,
                    $viewer,
                    $publication,
                    $commentaireCounts[(int) $commentaire->getId()] ?? 0,
                    $commentaireReactions[(int) $commentaire->getId()] ?? null,
                ),
                $commentaires
            ),
            'peutModifier' => $estAuteur || $gestionnaire,
            'peutSupprimer' => $estAuteur || $gestionnaire || $admin,
        ];
    }

    /**
     * @param array<int, int> $counts
     *
     * @return array<string, mixed>
     */
    private function serializeSondage(PersonnelPublication $publication, array $counts, ?int $monVote): array
    {
        $options = $publication->getSondageOptions();
        $total = array_sum($counts);
        $payload = [];
        foreach ($options as $index => $label) {
            $votes = (int) ($counts[$index] ?? 0);
            $payload[] = [
                'index' => $index,
                'label' => $label,
                'votes' => $votes,
                'pourcentage' => $total > 0 ? (int) round($votes * 100 / $total) : 0,
            ];
        }

        return [
            'options' => $payload,
            'totalVotes' => $total,
            'monOption' => $monVote,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeCommentaire(
        PersonnelPublicationCommentaire $commentaire,
        ?User $viewer = null,
        ?PersonnelPublication $publication = null,
        int $nbJaime = 0,
        ?string $maReaction = null,
    ): array {
        $auteur = $commentaire->getAuteur();
        $publication ??= $commentaire->getPublication();
        $admin = $viewer !== null && in_array('ROLE_ADMIN', $viewer->getRoles(), true);
        $estAuteur = $viewer !== null && (string) $auteur?->getId() === (string) $viewer->getId();
        $estProprietaire = $viewer !== null && $publication !== null
            && (string) $publication->getAuteur()?->getId() === (string) $viewer->getId();

        return [
            'id' => $commentaire->getId(),
            'publicationId' => $publication?->getId(),
            'parentId' => $commentaire->getParent()?->getId(),
            'contenu' => $commentaire->getContenu(),
            'createdAt' => $commentaire->getCreatedAt()->format('c'),
            'auteur' => $this->serializeAuteur($auteur),
            'nbJaime' => $nbJaime,
            'aime' => $maReaction !== null,
            'reaction' => $maReaction,
            'peutSupprimer' => $estAuteur || $estProprietaire || $admin,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function serializeAuteur(?User $auteur): ?array
    {
        if ($auteur === null) {
            return null;
        }

        $etablissement = $auteur instanceof PersonnelSante ? $auteur->getEtablissement()?->getNom() : null;

        return [
            'id' => (string) $auteur->getId(),
            'nom' => $auteur->getNom(),
            'prenom' => $auteur->getPrenom(),
            'photoProfil' => $auteur->getPhotoProfil(),
            'type' => $this->typeUtilisateur($auteur),
            'typePersonnel' => $auteur instanceof PersonnelSante ? $auteur->getTypePersonnel() : null,
            'fonction' => $auteur instanceof PersonnelSante
                ? $auteur->getFonction()
                : ($auteur instanceof Medecin ? $auteur->getSpecialite() : null),
            'etablissement' => $etablissement,
        ];
    }

    private function typeUtilisateur(User $user): string
    {
        return $user instanceof EtablissementManager
            ? 'etablissement'
            : ($user instanceof Medecin
                ? 'medecin'
                : ($user instanceof Admin
                    ? 'admin'
                    : ($user instanceof PersonnelSante ? 'personnel' : 'patient')));
    }

    private function nomComplet(User $user): string
    {
        return trim(($user->getPrenom() ?? '').' '.($user->getNom() ?? '')) ?: 'Un utilisateur';
    }
}
