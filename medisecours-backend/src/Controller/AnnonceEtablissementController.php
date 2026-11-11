<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\AnnonceEtablissement;
use App\Entity\CentreDeSante;
use App\Entity\MediaObject;
use App\Entity\User;
use App\Repository\AnnonceEtablissementRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Service\WebSocketNotifier;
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
 * Annonces des établissements de santé.
 *
 * Lecture publique : les annonces actives enrichissent le fil d'activité des
 * professionnels rattachés à la structure. Écriture réservée aux rôles de
 * gestion actifs de l'établissement (DIRECTEUR / GESTIONNAIRE) et aux
 * administrateurs de la plateforme.
 */
final class AnnonceEtablissementController extends AbstractController
{
    private const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
    private const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly AnnonceEtablissementRepository $annonces,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly WebSocketNotifier $webSocket,
    ) {
    }

    #[Route(
        '/api/etablissements/{id}/annonces',
        name: 'api_etablissement_annonces_liste',
        methods: ['GET'],
        requirements: ['id' => '\d+']
    )]
    public function liste(int $id, Request $request): JsonResponse
    {
        $centre = $this->findCentre($id);
        $viewer = $this->getUser();
        $viewer = $viewer instanceof User ? $viewer : null;
        $peutGerer = $this->peutGerer($centre, $viewer);
        $limit = min(30, max(1, (int) $request->query->get('limit', '6')));
        $inclureExpirees = $peutGerer && $request->query->getBoolean('inclureExpirees');

        $items = $inclureExpirees
            ? $this->annonces->findForCentre((int) $centre->getId(), $limit)
            : $this->annonces->findActiveForCentre((int) $centre->getId(), $limit);

        $response = new JsonResponse([
            'items' => array_map(
                fn (AnnonceEtablissement $annonce): array => $this->serialize($annonce, $peutGerer),
                $items
            ),
            'peutGerer' => $peutGerer,
        ]);
        $response->headers->set('Cache-Control', 'no-store, must-revalidate');

        return $response;
    }

    #[Route(
        '/api/etablissements/{id}/annonces',
        name: 'api_etablissement_annonces_create',
        methods: ['POST'],
        requirements: ['id' => '\d+']
    )]
    public function create(int $id, Request $request): JsonResponse
    {
        $centre = $this->findCentre($id);
        $auteur = $this->requireGestionnaire($centre);

        $data = $this->readPayload($request);
        $titre = $this->readTitre($data['titre'] ?? null);
        $contenu = $this->readContenu($data['contenu'] ?? null);
        $categorie = $this->readCategorie($data['categorie'] ?? null);
        $lien = $this->readLien($data['lien'] ?? null);
        $expireAt = $this->readExpireAt($data['expireAt'] ?? null);
        $media = $this->readImage($request, $auteur);

        $annonce = (new AnnonceEtablissement())
            ->setEtablissement($centre)
            ->setAuteur($auteur)
            ->setTitre($titre)
            ->setContenu($contenu)
            ->setCategorie($categorie)
            ->setLien($lien)
            ->setExpireAt($expireAt)
            ->setImageMedia($media);

        $connection = $this->em->getConnection();
        $connection->beginTransaction();
        try {
            if ($media !== null) {
                $this->em->persist($media);
            }
            $this->em->persist($annonce);
            $this->em->flush();
            $connection->commit();
        } catch (\Throwable) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            throw new BadRequestHttpException("Impossible de publier cette annonce pour le moment.");
        }

        $this->broadcast($annonce, 'created');

        return new JsonResponse(
            $this->serialize($annonce, true),
            Response::HTTP_CREATED
        );
    }

    #[Route('/api/annonces/{id}', name: 'api_annonce_update', methods: ['PATCH', 'POST'], requirements: ['id' => '\d+'])]
    public function update(int $id, Request $request): JsonResponse
    {
        $annonce = $this->findAnnonce($id);
        $viewer = $this->requireGestionnaire($annonce->getEtablissement());
        $data = $this->readPayload($request);

        if (array_key_exists('titre', $data)) {
            $annonce->setTitre($this->readTitre($data['titre']));
        }
        if (array_key_exists('contenu', $data)) {
            $annonce->setContenu($this->readContenu($data['contenu']));
        }
        if (array_key_exists('categorie', $data)) {
            $annonce->setCategorie($this->readCategorie($data['categorie']));
        }
        if (array_key_exists('lien', $data)) {
            $annonce->setLien($this->readLien($data['lien']));
        }
        if (array_key_exists('expireAt', $data)) {
            $annonce->setExpireAt($this->readExpireAt($data['expireAt']));
        }

        $media = $this->readImage($request, $viewer);
        $supprimerImage = array_key_exists('supprimerImage', $data)
            ? filter_var($data['supprimerImage'], FILTER_VALIDATE_BOOLEAN)
            : $request->request->getBoolean('supprimerImage');
        if ($media !== null) {
            $ancien = $annonce->getImageMedia();
            $annonce->setImageMedia($media);
            $this->em->persist($media);
            if ($ancien !== null) {
                $this->em->remove($ancien);
            }
        } elseif ($supprimerImage) {
            $ancien = $annonce->getImageMedia();
            $annonce->setImageMedia(null);
            if ($ancien !== null) {
                $this->em->remove($ancien);
            }
        }

        $annonce->touch();
        $this->em->flush();
        $this->broadcast($annonce, 'updated');

        return new JsonResponse($this->serialize($annonce, true));
    }

    #[Route('/api/annonces/{id}', name: 'api_annonce_delete', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function delete(int $id): JsonResponse
    {
        $annonce = $this->findAnnonce($id);
        $this->requireGestionnaire($annonce->getEtablissement());
        $centreId = (int) $annonce->getEtablissement()?->getId();

        $this->em->wrapInTransaction(function () use ($annonce): void {
            $media = $annonce->getImageMedia();
            if ($media !== null) {
                $annonce->setImageMedia(null);
                $this->em->remove($media);
            }
            $this->em->remove($annonce);
        });

        $this->webSocket->broadcast([
            'event' => 'etablissement_annonce',
            'payload' => ['centreId' => $centreId, 'annonceId' => $id, 'action' => 'deleted'],
        ]);

        return new JsonResponse(['supprimee' => true]);
    }

    private function findCentre(int $id): CentreDeSante
    {
        $centre = $this->em->getRepository(CentreDeSante::class)->find($id);
        if (!$centre instanceof CentreDeSante) {
            throw new NotFoundHttpException('Établissement introuvable.');
        }

        return $centre;
    }

    private function findAnnonce(int $id): AnnonceEtablissement
    {
        $annonce = $this->annonces->find($id);
        if (!$annonce instanceof AnnonceEtablissement || $annonce->getEtablissement() === null) {
            throw new NotFoundHttpException('Annonce introuvable.');
        }

        return $annonce;
    }

    private function requireGestionnaire(?CentreDeSante $centre): User
    {
        $user = $this->getUser();
        if (!$user instanceof User || $user->isBanni() || !$user->isActif()) {
            throw new AccessDeniedHttpException('Un compte actif est nécessaire pour gérer les annonces.');
        }
        if ($this->peutGerer($centre, $user)) {
            return $user;
        }

        throw new AccessDeniedHttpException("Seul un responsable de l'établissement peut gérer ses annonces.");
    }

    private function peutGerer(?CentreDeSante $centre, ?User $user): bool
    {
        if (!$centre || !$user instanceof User) {
            return false;
        }
        if (in_array('ROLE_ADMIN', $user->getRoles(), true)) {
            return true;
        }

        return $this->equipe->canManage($user, $centre);
    }

    /**
     * @return array<string, mixed>
     */
    private function readPayload(Request $request): array
    {
        $contentType = strtolower((string) $request->headers->get('Content-Type', ''));
        if (str_contains($contentType, 'application/json')) {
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

        return $request->request->all();
    }

    private function readTitre(mixed $titre): string
    {
        $titre = is_string($titre) ? trim($titre) : '';
        $longueur = mb_strlen($titre);
        if ($longueur < 3 || $longueur > AnnonceEtablissement::MAX_TITRE) {
            throw new BadRequestHttpException('Le titre doit contenir entre 3 et 160 caractères.');
        }

        return $titre;
    }

    private function readContenu(mixed $contenu): string
    {
        $contenu = is_string($contenu) ? trim($contenu) : '';
        $longueur = mb_strlen($contenu);
        if ($longueur < 3 || $longueur > AnnonceEtablissement::MAX_CONTENU) {
            throw new BadRequestHttpException('Le message doit contenir entre 3 et 2000 caractères.');
        }

        return $contenu;
    }

    private function readCategorie(mixed $categorie): string
    {
        if ($categorie === null || $categorie === '') {
            return AnnonceEtablissement::CATEGORIE_INFORMATION;
        }
        if (!is_string($categorie) || !in_array($categorie, AnnonceEtablissement::CATEGORIES, true)) {
            throw new BadRequestHttpException("Catégorie d'annonce inconnue.");
        }

        return $categorie;
    }

    private function readLien(mixed $lien): ?string
    {
        if ($lien === null || $lien === '') {
            return null;
        }
        if (!is_string($lien)) {
            throw new BadRequestHttpException('Le lien doit être une adresse web.');
        }
        $lien = trim($lien);
        if ($lien === '') {
            return null;
        }
        if (mb_strlen($lien) > 500) {
            throw new BadRequestHttpException('Le lien est limité à 500 caractères.');
        }
        $parts = parse_url($lien);
        if (!is_array($parts)
            || !in_array(strtolower((string) ($parts['scheme'] ?? '')), ['http', 'https'], true)
            || ($parts['host'] ?? '') === ''
        ) {
            throw new BadRequestHttpException('Le lien doit commencer par http:// ou https://.');
        }

        return $lien;
    }

    private function readExpireAt(mixed $value): ?\DateTimeImmutable
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (!is_string($value)) {
            throw new BadRequestHttpException("Date de fin d'affichage invalide.");
        }
        try {
            $date = new \DateTimeImmutable($value);
        } catch (\Exception) {
            throw new BadRequestHttpException("Date de fin d'affichage invalide.");
        }
        if ($date <= new \DateTimeImmutable()) {
            throw new BadRequestHttpException("La date de fin d'affichage doit être dans le futur.");
        }

        return $date;
    }

    private function readImage(Request $request, User $auteur): ?MediaObject
    {
        $image = $request->files->get('image');
        if ($image === null) {
            return null;
        }
        if (!$image instanceof UploadedFile || !$image->isValid()) {
            throw new BadRequestHttpException("L'image téléversée est invalide.");
        }
        $mimeType = strtolower((string) ($image->getMimeType() ?: $image->getClientMimeType()));
        if (!in_array($mimeType, self::ALLOWED_IMAGE_MIME_TYPES, true)) {
            throw new BadRequestHttpException('Format refusé. Utilisez une image JPEG, PNG ou WebP.');
        }
        if (($image->getSize() ?? 0) > self::MAX_IMAGE_BYTES) {
            throw new BadRequestHttpException("L'image ne doit pas dépasser 3 Mo.");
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

    private function broadcast(AnnonceEtablissement $annonce, string $action): void
    {
        $this->webSocket->broadcast([
            'event' => 'etablissement_annonce',
            'payload' => [
                'centreId' => (int) $annonce->getEtablissement()?->getId(),
                'annonceId' => (int) $annonce->getId(),
                'action' => $action,
            ],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serialize(AnnonceEtablissement $annonce, bool $peutGerer): array
    {
        $auteur = $annonce->getAuteur();
        $centre = $annonce->getEtablissement();

        return [
            'id' => $annonce->getId(),
            'titre' => $annonce->getTitre(),
            'contenu' => $annonce->getContenu(),
            'categorie' => $annonce->getCategorie(),
            'lien' => $annonce->getLien(),
            'imageUrl' => $annonce->getImageMedia()?->getContentUrl(),
            'createdAt' => $annonce->getCreatedAt()->format('c'),
            'updatedAt' => $annonce->getUpdatedAt()->format('c'),
            'expireAt' => $annonce->getExpireAt()?->format('c'),
            'expiree' => $annonce->isExpired(),
            'auteur' => $auteur === null ? null : [
                'id' => (string) $auteur->getId(),
                'nom' => $auteur->getNom(),
                'prenom' => $auteur->getPrenom(),
                'photoProfil' => $auteur->getPhotoProfil(),
            ],
            'etablissement' => $centre === null ? null : [
                'id' => $centre->getId(),
                'nom' => $centre->getNom(),
                'ville' => $centre->getVille(),
                'region' => $centre->getRegion(),
                'logoUrl' => $centre->getLogoUrl(),
            ],
            'peutModifier' => $peutGerer,
        ];
    }
}
