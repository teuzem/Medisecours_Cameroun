<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\Admin;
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
    private const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
    private const ALLOWED_VIDEO_MIME_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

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
        private readonly NotificationService $notifications,
        private readonly WebSocketNotifier $webSocket,
    ) {
    }

    #[Route(
        '/api/personnels-publics/{id}/publications',
        name: 'api_personnel_publications_liste',
        methods: ['GET'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function liste(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findPersonnel($id);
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
        ]);
        $response->headers->set('Cache-Control', 'no-store, must-revalidate');

        return $response;
    }

    #[Route(
        '/api/personnels-publics/{id}/publications/{publicationId}',
        name: 'api_personnel_publication_detail',
        methods: ['GET'],
        requirements: ['id' => '[0-9a-fA-F-]{36}', 'publicationId' => '\d+']
    )]
    public function detail(string $id, int $publicationId): JsonResponse
    {
        $this->findPersonnel($id);
        $publication = $this->findPublication($publicationId);
        if ((string) $publication->getPersonnel()?->getId() !== $id) {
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
        '/api/personnels-publics/{id}/publications',
        name: 'api_personnel_publications_create',
        methods: ['POST'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function create(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findPersonnel($id);
        $auteur = $this->assertPeutPublier($personnel);

        $data = $this->decodeJson($request);
        $contenu = $this->readContenu($data);
        $this->assertContenu($contenu);
        $type = $this->readType($data);
        if ($type === PersonnelPublication::TYPE_VIDEO) {
            throw new BadRequestHttpException('Sélectionnez une vidéo à publier.');
        }
        if ($type === PersonnelPublication::TYPE_SONDAGE) {
            throw new BadRequestHttpException('Un sondage doit proposer au moins deux réponses.');
        }

        $publication = (new PersonnelPublication())
            ->setPersonnel($personnel)
            ->setAuteur($auteur)
            ->setContenu($contenu)
            ->setType($type);

        $this->em->persist($publication);
        $this->em->flush();
        $this->broadcastActivity($publication, 'created');

        return new JsonResponse(
            $this->serializePublication($publication, $auteur),
            Response::HTTP_CREATED
        );
    }

    #[Route(
        '/api/personnels-publics/{id}/publications/image',
        name: 'api_personnel_publications_create_image',
        methods: ['POST'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function createWithImage(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findPersonnel($id);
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

        $publication = (new PersonnelPublication())
            ->setPersonnel($personnel)
            ->setAuteur($auteur)
            ->setContenu($contenu)
            ->setType($this->readTypePourMedia($request))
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
        '/api/personnels-publics/{id}/publications/video',
        name: 'api_personnel_publications_create_video',
        methods: ['POST'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function createWithVideo(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findPersonnel($id);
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
            ->setPersonnel($personnel)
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
        '/api/personnels-publics/{id}/publications/sondage',
        name: 'api_personnel_publications_create_sondage',
        methods: ['POST'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function createSondage(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findPersonnel($id);
        $auteur = $this->assertPeutPublier($personnel);

        $data = $this->decodeJson($request);
        $contenu = $this->readContenu($data);
        $this->assertContenu($contenu);
        $options = $this->readSondageOptions($data);

        $publication = (new PersonnelPublication())
            ->setPersonnel($personnel)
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
            $publication->getImageMedia() !== null || $publication->getVideoMedia() !== null || $publication->hasSondage()
        );

        $publication->setContenu($contenu);
        if (array_key_exists('type', $data)) {
            $prochainType = $this->readType($data);
            if ($prochainType === PersonnelPublication::TYPE_VIDEO && $publication->getVideoMedia() === null) {
                throw new BadRequestHttpException('Choisissez une vidéo pour ce type de publication.');
            }
            if ($prochainType === PersonnelPublication::TYPE_SONDAGE && !$publication->hasSondage()) {
                throw new BadRequestHttpException('Un sondage doit proposer au moins deux réponses.');
            }
            $publication->setType($prochainType);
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

        $personnelId = (string) $publication->getPersonnel()?->getId();
        $this->em->wrapInTransaction(function () use ($publication): void {
            $image = $publication->getImageMedia();
            $video = $publication->getVideoMedia();
            $publication->setImageMedia(null);
            $publication->setVideoMedia(null);
            $this->em->remove($publication);
            if ($image !== null) {
                $this->em->remove($image);
            }
            if ($video !== null) {
                $this->em->remove($video);
            }
        });
        $this->broadcastToProfile($personnelId, $id, 'deleted');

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
                '/personnel/'.(string) $publication->getPersonnel()?->getId().'#publication-'.$publication->getId(),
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
        name: 'api_personnel_suivi',
        methods: ['GET', 'POST', 'DELETE'],
        requirements: ['id' => '[0-9a-fA-F-]{36}']
    )]
    public function suivi(string $id, Request $request): JsonResponse
    {
        $personnel = $this->findPersonnel($id);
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

    private function findPersonnel(string $id): PersonnelSante
    {
        $personnel = $this->em->getRepository(PersonnelSante::class)->find($id);
        if (!$personnel || $personnel->isBanni() || !$personnel->estValide() || !$personnel->isActif()) {
            throw new NotFoundHttpException('Personnel introuvable.');
        }

        return $personnel;
    }

    private function findPublication(int $id): PersonnelPublication
    {
        $publication = $this->publications->find($id);
        $personnel = $publication?->getPersonnel();
        if (!$publication || !$personnel || $personnel->isBanni() || !$personnel->isActif() || !$personnel->estValide()) {
            throw new NotFoundHttpException('Publication introuvable.');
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

    private function assertPeutPublier(PersonnelSante $personnel): User
    {
        $user = $this->requireUser();
        if ($user instanceof PersonnelSante && (string) $user->getId() === (string) $personnel->getId()) {
            return $user;
        }

        throw new AccessDeniedHttpException('Seul le propriétaire de ce profil peut publier une actualité.');
    }

    private function assertAuteur(PersonnelPublication $publication, User $viewer): void
    {
        if ((string) $publication->getAuteur()?->getId() !== (string) $viewer->getId()) {
            throw new AccessDeniedHttpException('Vous ne pouvez pas modifier cette publication.');
        }
    }

    private function assertAuteurOuAdmin(PersonnelPublication $publication, User $viewer): void
    {
        $admin = in_array('ROLE_ADMIN', $viewer->getRoles(), true);
        if (!$admin && (string) $publication->getAuteur()?->getId() !== (string) $viewer->getId()) {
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
        if ($type === PersonnelPublication::TYPE_VIDEO || $type === PersonnelPublication::TYPE_SONDAGE) {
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
        $this->broadcastToProfile(
            (string) $publication->getPersonnel()?->getId(),
            (int) $publication->getId(),
            $action
        );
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
            '/personnel/'.(string) $publication->getPersonnel()?->getId().'#publication-'.$publication->getId(),
        );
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
        $admin = $viewer !== null && in_array('ROLE_ADMIN', $viewer->getRoles(), true);
        $estAuteur = $viewer !== null && (string) $auteur?->getId() === (string) $viewer->getId();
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
            'sondage' => $publication->hasSondage()
                ? $this->serializeSondage($publication, $sondageCounts, $monVote)
                : null,
            'createdAt' => $publication->getCreatedAt()->format('c'),
            'updatedAt' => $publication->getUpdatedAt()->format('c'),
            'auteur' => $this->serializeAuteur($auteur),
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
            'peutModifier' => $estAuteur,
            'peutSupprimer' => $estAuteur || $admin,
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
