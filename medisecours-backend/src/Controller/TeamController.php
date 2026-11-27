<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\MediaObject;
use App\Entity\TeamMember;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;

final class TeamController extends AbstractController
{
    private const NETWORKS = [
        'linkedin', 'x', 'facebook', 'instagram', 'youtube', 'tiktok', 'threads',
        'github', 'gitlab', 'stackoverflow', 'medium', 'substack', 'telegram',
        'whatsapp', 'pinterest', 'dribbble', 'behance', 'website',
    ];
    private const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

    #[Route('/api/public/team-members', name: 'api_public_team_members', methods: ['GET'])]
    public function publicList(EntityManagerInterface $em): JsonResponse
    {
        $members = $em->getRepository(TeamMember::class)->findBy(['active' => true], ['displayOrder' => 'ASC', 'id' => 'ASC']);

        return $this->json(['items' => array_map([$this, 'serialize'], $members)]);
    }

    #[Route('/api/admin/team-members', name: 'api_admin_team_list', methods: ['GET'])]
    public function adminList(EntityManagerInterface $em): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $members = $em->getRepository(TeamMember::class)->findBy([], ['displayOrder' => 'ASC', 'id' => 'ASC']);

        return $this->json(['items' => array_map([$this, 'serialize'], $members)]);
    }

    #[Route('/api/admin/team-members', name: 'api_admin_team_create', methods: ['POST'])]
    public function create(Request $request, EntityManagerInterface $em): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $data = json_decode($request->getContent(), true);
        if (!is_array($data)) {
            return $this->json(['error' => 'Requête invalide.'], Response::HTTP_BAD_REQUEST);
        }
        $member = new TeamMember();
        $error = $this->apply($member, $data);
        if ($error !== null) {
            return $this->json(['error' => $error], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $em->persist($member);
        $em->flush();

        return $this->json(['item' => $this->serialize($member)], Response::HTTP_CREATED);
    }

    #[Route('/api/admin/team-members/{id<\d+>}', name: 'api_admin_team_update', methods: ['PATCH', 'PUT'])]
    public function update(int $id, Request $request, EntityManagerInterface $em): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $member = $em->getRepository(TeamMember::class)->find($id);
        if (!$member instanceof TeamMember) {
            return $this->json(['error' => 'Membre introuvable.'], Response::HTTP_NOT_FOUND);
        }
        $data = json_decode($request->getContent(), true);
        if (!is_array($data)) {
            return $this->json(['error' => 'Requête invalide.'], Response::HTTP_BAD_REQUEST);
        }
        $error = $this->apply($member, $data);
        if ($error !== null) {
            return $this->json(['error' => $error], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $member->touch();
        $em->flush();

        return $this->json(['item' => $this->serialize($member)]);
    }

    #[Route('/api/admin/team-members/{id<\d+>}', name: 'api_admin_team_delete', methods: ['DELETE'])]
    public function delete(int $id, EntityManagerInterface $em): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $member = $em->getRepository(TeamMember::class)->find($id);
        if (!$member instanceof TeamMember) {
            return $this->json(['error' => 'Membre introuvable.'], Response::HTTP_NOT_FOUND);
        }
        $em->remove($member);
        $em->flush();

        return $this->json(['ok' => true]);
    }

    #[Route('/api/admin/team-members/{id<\d+>}/photo', name: 'api_admin_team_photo', methods: ['POST'])]
    public function photo(int $id, Request $request, EntityManagerInterface $em): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $member = $em->getRepository(TeamMember::class)->find($id);
        if (!$member instanceof TeamMember) {
            return $this->json(['error' => 'Membre introuvable.'], Response::HTTP_NOT_FOUND);
        }
        $file = $request->files->get('file');
        if (!$file instanceof UploadedFile || !$file->isValid()) {
            return $this->json(['error' => 'Fichier invalide.'], Response::HTTP_BAD_REQUEST);
        }
        if ($file->getSize() > self::MAX_PHOTO_BYTES || !in_array($file->getMimeType(), ['image/jpeg', 'image/png', 'image/webp'], true)) {
            return $this->json(['error' => 'Image JPEG, PNG ou WebP de 5 Mo maximum.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $contents = @file_get_contents($file->getPathname());
        if ($contents === false || $contents === '') {
            return $this->json(['error' => 'Image illisible.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $extension = match ($file->getMimeType()) {
            'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp',
            default => 'bin',
        };
        $admin = $this->getUser();
        $media = (new MediaObject())
            ->setFilePath(bin2hex(random_bytes(20)) . '.' . $extension)
            ->setOriginalName(basename($file->getClientOriginalName()))
            ->setMimeType((string) $file->getMimeType())
            ->setSize(strlen($contents))
            ->setData($contents)
            ->setUploadedBy($admin instanceof User ? $admin : null)
            ->setIsPublic(true);
        $em->persist($media);
        $em->flush();
        $url = $media->getContentUrl();
        if ($url === null) {
            return $this->json(['error' => 'Image enregistrée mais introuvable.'], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
        $member->setPhoto($url)->touch();
        $em->flush();

        return $this->json(['item' => $this->serialize($member)]);
    }

    /** @param array<string, mixed> $data */
    private function apply(TeamMember $member, array $data): ?string
    {
        $name = trim((string) ($data['fullName'] ?? ''));
        $role = trim((string) ($data['role'] ?? ''));
        if (mb_strlen($name) < 2 || mb_strlen($name) > 140) {
            return 'Le nom doit contenir entre 2 et 140 caractères.';
        }
        if (mb_strlen($role) < 2 || mb_strlen($role) > 160) {
            return 'La fonction doit contenir entre 2 et 160 caractères.';
        }
        $links = [];
        if (isset($data['socialLinks']) && is_array($data['socialLinks'])) {
            foreach ($data['socialLinks'] as $network => $url) {
                $network = strtolower(trim((string) $network));
                $url = trim((string) $url);
                if ($url === '') {
                    continue;
                }
                if (!in_array($network, self::NETWORKS, true) || filter_var($url, FILTER_VALIDATE_URL) === false || !str_starts_with($url, 'https://')) {
                    return 'Lien social invalide : réseau inconnu ou URL non sécurisée.';
                }
                $links[$network] = $url;
            }
        }
        $photo = isset($data['photo']) ? trim((string) $data['photo']) : $member->getPhoto();
        if ($photo !== null && $photo !== '' && filter_var($photo, FILTER_VALIDATE_URL) === false && !str_starts_with($photo, '/api/') && !str_starts_with($photo, '/images/')) {
            return 'URL de photo invalide.';
        }

        $member
            ->setFullName($name)
            ->setRole($role)
            ->setBio(trim((string) ($data['bio'] ?? '')) ?: null)
            ->setPhoto($photo !== '' ? $photo : null)
            ->setPhotoPosition(in_array((string) ($data['photoPosition'] ?? 'center'), ['center', 'top', 'bottom'], true) ? (string) $data['photoPosition'] : 'center')
            ->setSocialLinks($links)
            ->setDisplayOrder(max(0, min(999, (int) ($data['displayOrder'] ?? 0))))
            ->setIsFounder((bool) ($data['isFounder'] ?? false))
            ->setActive((bool) ($data['active'] ?? true));

        return null;
    }

    private function serialize(TeamMember $member): array
    {
        return [
            'id' => $member->getId(),
            'fullName' => $member->getFullName(),
            'role' => $member->getRole(),
            'bio' => $member->getBio(),
            'photo' => $member->getPhoto(),
            'photoPosition' => $member->getPhotoPosition(),
            'socialLinks' => $member->getSocialLinks(),
            'displayOrder' => $member->getDisplayOrder(),
            'isFounder' => $member->isFounder(),
            'active' => $member->isActive(),
        ];
    }
}
