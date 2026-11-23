<?php

namespace App\Controller;

use App\Entity\MediaObject;
use App\Entity\Story;
use App\Entity\User;
use App\Repository\StoryRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Témoignages MediSecours+.
 *
 * Lecture publique (carrousel de la page d'accueil, page /stories), écriture
 * réservée aux utilisateurs non administrateurs. La photo de profil de
 * l'auteur est toujours prise depuis le compte connecté, jamais envoyée par
 * le client.
 */
#[Route('/api/stories', name: 'api_stories_')]
class StoryController extends AbstractController
{
    private const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
    private const ALLOWED_IMAGE_MIME = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

    public function __construct(
        private readonly StoryRepository $repository,
        private readonly EntityManagerInterface $em,
    ) {
    }

    #[Route('', name: 'list', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $limit = max(1, min(100, $request->query->getInt('limit', 20)));
        $q = trim((string) $request->query->get('q', ''));
        $role = trim((string) $request->query->get('role', ''));
        $sort = (string) $request->query->get('sort', 'recent');

        // Les filtres simples sont appliqués côté repository ; les filtres
        // textuels et par type d'auteur sont appliqués ici pour rester
        // compatibles avec le schéma de données actuel.
        $limitFetch = ($q !== '' || $role !== '') ? 1000 : $limit;
        $stmts = $this->repository->findRecentPublished($limitFetch);

        if ($role !== '') {
            $stmts = array_values(array_filter($stmts, static function (Story $s) use ($role): bool {
                $type = strtolower((new \ReflectionClass($s->getAuteur()))->getShortName());
                return $type === $role
                    || ($role === 'personnel' && in_array($type, ['personnelsante', 'personnel'], true))
                    || ($role === 'etablissement' && in_array($type, ['etablissementmanager', 'etablissement'], true));
            }));
        }
        if ($q !== '') {
            $needle = function_exists('mb_strtolower') ? mb_strtolower($q) : strtolower($q);
            $stmts = array_values(array_filter($stmts, static function (Story $s) use ($needle): bool {
                $auteur = $s->getAuteur();
                $haystack = $s->getTitre() . ' ' . ($s->getResume() ?? '') . ' '
                    . ($auteur?->getNom() ?? '') . ' ' . ($auteur?->getPrenom() ?? '');
                $lower = function_exists('mb_strtolower') ? mb_strtolower($haystack) : strtolower($haystack);
                return str_contains($lower, $needle);
            }));
        }

        if ($sort === 'popular') {
            usort($stmts, static fn(Story $a, Story $b): int => $b->getVues() <=> $a->getVues());
        } elseif ($sort === 'oldest') {
            $stmts = array_reverse($stmts);
        } elseif ($sort === 'title') {
            usort($stmts, static fn(Story $a, Story $b): int => strcasecmp($a->getTitre(), $b->getTitre()));
        }

        $total = count($stmts);
        $items = array_map(fn(Story $s) => $this->serialize($s), array_slice($stmts, 0, $limit));

        $response = $this->json(['items' => $items, 'total' => $total]);
        $response->headers->set('Cache-Control', 'public, max-age=30');
        return $response;
    }

    #[Route('/mine', name: 'mine', methods: ['GET'])]
    #[IsGranted('ROLE_USER')]
    public function mine(): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User || !$this->canWrite($user)) {
            return $this->json(['error' => 'Accès refusé'], Response::HTTP_FORBIDDEN);
        }
        $items = array_map(
            fn(Story $s) => $this->serialize($s, true),
            $this->repository->findByAuthor($user->getId()->toRfc4122())
        );
        return $this->json(['items' => $items]);
    }

    #[Route('/{slug}', name: 'show', methods: ['GET'])]
    public function show(string $slug): JsonResponse
    {
        $story = $this->repository->findOnePublishedBySlug($slug);
        if (!$story) {
            return $this->json(['error' => 'Story introuvable'], Response::HTTP_NOT_FOUND);
        }
        $story->incrementerVues();
        $this->em->flush();

        $response = $this->json(['item' => $this->serialize($story, true)]);
        $response->headers->set('Cache-Control', 'public, max-age=30');
        return $response;
    }

    #[Route('', name: 'create', methods: ['POST'])]
    #[IsGranted('ROLE_USER')]
    public function create(Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User || !$this->canWrite($user)) {
            return $this->json(['error' => 'Les administrateurs ne publient pas de témoignage'], Response::HTTP_FORBIDDEN);
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data)) {
            return $this->json(['error' => 'Données invalides'], Response::HTTP_BAD_REQUEST);
        }
        $titre = trim((string) ($data['titre'] ?? ''));
        $contenu = $data['contenu'] ?? null;
        if (mb_strlen($titre) < 4 || mb_strlen($titre) > 180) {
            return $this->json(['error' => 'Le titre doit contenir entre 4 et 180 caractères'], Response::HTTP_BAD_REQUEST);
        }
        if (!is_array($contenu) || !isset($contenu['type'])) {
            return $this->json(['error' => 'Le contenu de la story est vide'], Response::HTTP_BAD_REQUEST);
        }

        $story = new Story();
        $story->setAuteur($user)
            ->setTitre($titre)
            ->setResume(isset($data['resume']) ? (string) $data['resume'] : null)
            ->setContenu($contenu)
            ->setSlug($this->makeSlug($titre));

        if (!empty($data['couverture']) && is_string($data['couverture']) && str_starts_with($data['couverture'], '/api/media_objects/')) {
            $id = (int) basename(parse_url($data['couverture'], PHP_URL_PATH) ?? '');
            $media = $id > 0 ? $this->em->getRepository(MediaObject::class)->find($id) : null;
            if ($media && $media->getUploadedBy()?->getId()->equals($user->getId())) {
                $story->setCouverture($media);
            }
        }

        $statut = (string) ($data['statut'] ?? Story::STATUT_BROUILLON);
        if ($statut === Story::STATUT_PUBLIE) {
            $story->publish();
        }

        $this->em->persist($story);
        $this->em->flush();

        return $this->json(['item' => $this->serialize($story, true)], Response::HTTP_CREATED);
    }

    #[Route('/{id}/cover', name: 'cover', methods: ['POST'])]
    #[IsGranted('ROLE_USER')]
    public function cover(int $id, Request $request): JsonResponse
    {
        $story = $this->repository->find($id);
        if (!$story) {
            return $this->json(['error' => 'Story introuvable'], Response::HTTP_NOT_FOUND);
        }
        if (!$this->isOwner($story)) {
            return $this->json(['error' => 'Accès refusé'], Response::HTTP_FORBIDDEN);
        }

        $file = $request->files->get('image');
        if (!$file || !$file->isValid()) {
            return $this->json(['error' => 'Image manquante'], Response::HTTP_BAD_REQUEST);
        }
        if ($file->getSize() > self::MAX_IMAGE_BYTES) {
            return $this->json(['error' => 'Image trop volumineuse (3 Mo maximum)'], Response::HTTP_BAD_REQUEST);
        }
        $mime = (string) $file->getMimeType();
        if (!isset(self::ALLOWED_IMAGE_MIME[$mime])) {
            return $this->json(['error' => 'Format accepté : JPEG, PNG ou WebP'], Response::HTTP_BAD_REQUEST);
        }
        $size = @getimagesize($file->getPathname());
        if ($size === false) {
            return $this->json(['error' => 'Image illisible'], Response::HTTP_BAD_REQUEST);
        }
        // Couverture plein écran : on n'accepte que les images paysages,
        // sans redimensionnement destructif côté serveur.
        if (($size[0] / max(1, $size[1])) < (4 / 3)) {
            return $this->json(['error' => 'Choisissez une image au format paysage'], Response::HTTP_BAD_REQUEST);
        }

        $binary = file_get_contents($file->getPathname());
        if ($binary === false) {
            return $this->json(['error' => 'Lecture de l’image impossible'], Response::HTTP_BAD_REQUEST);
        }

        /** @var User $user */
        $user = $this->getUser();
        $media = new MediaObject();
        $media->setFilePath(bin2hex(random_bytes(20)) . '.' . self::ALLOWED_IMAGE_MIME[$mime])
            ->setOriginalName($file->getClientOriginalName())
            ->setMimeType($mime)
            ->setSize($file->getSize())
            ->setData(base64_encode($binary))
            ->setIsPublic(true)
            ->setPurpose(MediaObject::PURPOSE_GENERAL)
            ->setUploadedBy($user);

        $story->setCouverture($media)->touch();
        $this->em->persist($media);
        $this->em->flush();

        return $this->json(['couverture' => $media->getContentUrl()]);
    }

    #[Route('/{id}', name: 'update', methods: ['PATCH', 'PUT'])]
    #[IsGranted('ROLE_USER')]
    public function update(int $id, Request $request): JsonResponse
    {
        $story = $this->repository->find($id);
        if (!$story) {
            return $this->json(['error' => 'Story introuvable'], Response::HTTP_NOT_FOUND);
        }
        if (!$this->isOwner($story)) {
            return $this->json(['error' => 'Accès refusé'], Response::HTTP_FORBIDDEN);
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data)) {
            return $this->json(['error' => 'Données invalides'], Response::HTTP_BAD_REQUEST);
        }
        if (isset($data['titre'])) {
            $titre = trim((string) $data['titre']);
            if (mb_strlen($titre) < 4 || mb_strlen($titre) > 180) {
                return $this->json(['error' => 'Titre invalide'], Response::HTTP_BAD_REQUEST);
            }
            $story->setTitre($titre);
        }
        if (array_key_exists('resume', $data)) {
            $story->setResume($data['resume'] !== null ? (string) $data['resume'] : null);
        }
        if (isset($data['contenu']) && is_array($data['contenu'])) {
            $story->setContenu($data['contenu']);
        }
        if (isset($data['statut'])) {
            if ($data['statut'] === Story::STATUT_PUBLIE) {
                $story->publish();
            } elseif ($data['statut'] === Story::STATUT_BROUILLON) {
                $story->unpublish();
            }
        }
        $story->touch();
        $this->em->flush();

        return $this->json(['item' => $this->serialize($story, true)]);
    }

    #[Route('/{id}', name: 'delete', methods: ['DELETE'])]
    #[IsGranted('ROLE_USER')]
    public function delete(int $id): JsonResponse
    {
        $story = $this->repository->find($id);
        if (!$story) {
            return $this->json(['error' => 'Story introuvable'], Response::HTTP_NOT_FOUND);
        }
        if (!$this->isOwner($story)) {
            return $this->json(['error' => 'Accès refusé'], Response::HTTP_FORBIDDEN);
        }
        $this->em->remove($story);
        $this->em->flush();
        return $this->json(['ok' => true]);
    }

    private function isOwner(Story $story): bool
    {
        $user = $this->getUser();
        return $user instanceof User
            && $this->canWrite($user)
            && $story->getAuteur()?->getId()->equals($user->getId());
    }

    private function canWrite(User $user): bool
    {
        $roles = $user->getRoles();
        return !in_array('ROLE_ADMIN', $roles, true) && !in_array('ROLE_SUPER_ADMIN', $roles, true);
    }

    private function makeSlug(string $titre): string
    {
        $ascii = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $titre) ?: $titre;
        $slug = strtolower((string) preg_replace('/[^a-z0-9]+/', '-', $ascii));
        $slug = trim($slug, '-');
        if ($slug === '') {
            $slug = 'temoignage';
        }
        return mb_substr($slug, 0, 160) . '-' . substr(bin2hex(random_bytes(3)), 0, 6);
    }

    /** Extrait lisible à partir du document Tiptap (ou d'un tableau de blocs). */
    private function extrait(Story $story): string
    {
        if ($story->getResume()) {
            return $story->getResume();
        }
        $contenu = $story->getContenu();
        $textes = [];
        $collect = function ($node) use (&$collect, &$textes): void {
            if (!is_array($node)) {
                return;
            }
            if (isset($node['text']) && is_string($node['text'])) {
                $textes[] = $node['text'];
            }
            foreach (['content', 'blocs'] as $key) {
                if (isset($node[$key]) && is_array($node[$key])) {
                    foreach ($node[$key] as $child) {
                        $collect($child);
                    }
                }
            }
        };
        $collect($contenu ?? []);
        return mb_substr(trim(implode(' ', $textes)), 0, 320);
    }

    private function serialize(Story $story, bool $detail = false): array
    {
        $auteur = $story->getAuteur();
        $roleLabel = 'Membre de la plateforme';
        $typeAuteur = 'membre';
        $fonction = null;
        if ($auteur instanceof User) {
            $typeAuteur = strtolower((new \ReflectionClass($auteur))->getShortName());
            $type = $typeAuteur;
            $roleLabel = match ($type) {
                'patient' => 'Patient',
                'medecin' => 'Médecin',
                'personnelsante', 'personnel' => 'Personnel de santé',
                'etablissementmanager', 'etablissement' => 'Établissement',
                default => 'Membre de la plateforme',
            };
            if (method_exists($auteur, 'getSpecialite') && $auteur->getSpecialite()) {
                $fonction = $auteur->getSpecialite();
            } elseif (method_exists($auteur, 'getTypePersonnel') && $auteur->getTypePersonnel()) {
                $fonction = str_replace('_', ' ', $auteur->getTypePersonnel());
            } elseif (method_exists($auteur, 'getEtablissementNom') && $auteur->getEtablissementNom()) {
                $fonction = $auteur->getEtablissementNom();
            }
        }

        return [
            'id' => $story->getId(),
            'titre' => $story->getTitre(),
            'slug' => $story->getSlug(),
            'resume' => $story->getResume(),
            'extrait' => $this->extrait($story),
            'contenu' => $detail ? $story->getContenu() : null,
            'couverture' => $story->getCouverture()?->getContentUrl(),
            'auteur' => [
                'id' => $auteur?->getId()?->toRfc4122(),
                'nom' => $auteur?->getNom(),
                'prenom' => $auteur?->getPrenom(),
                'photoProfil' => $auteur?->getPhotoProfil(),
                'type' => $typeAuteur,
                'roleLabel' => $roleLabel,
                'fonction' => $fonction,
            ],
            'statut' => $story->getStatut(),
            'vues' => $story->getVues(),
            'createdAt' => $story->getCreatedAt()->format(DATE_ATOM),
            'publishedAt' => $story->getPublishedAt()?->format(DATE_ATOM),
        ];
    }
}
