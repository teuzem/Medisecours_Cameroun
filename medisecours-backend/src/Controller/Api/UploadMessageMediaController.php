<?php

namespace App\Controller\Api;

use App\Entity\MediaObject;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

#[Route('/api/messages')]
class UploadMessageMediaController extends AbstractController
{
    #[Route('/media/upload', name: 'api_message_media_upload', methods: ['POST'])]
    #[IsGranted('ROLE_USER')]
    public function upload(
        Request $request,
        EntityManagerInterface $em,
        #[Autowire(service: 'limiter.media_upload')] RateLimiterFactory $mediaLimiter
    ): JsonResponse
    {
        $user = $this->getUser();
        $limit = $mediaLimiter->create((string) $user?->getUserIdentifier())->consume(1);
        if (!$limit->isAccepted()) {
            return $this->json([
                'error' => 'Trop de fichiers envoyés. Réessayez dans quelques instants.',
            ], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $file = $request->files->get('file');

        if (!$file instanceof UploadedFile) {
            return $this->json(['error' => 'Aucun fichier fourni.'], Response::HTTP_BAD_REQUEST);
        }

        $mime = (string) $file->getMimeType();
        $size = (int) $file->getSize();
        $isImage = str_starts_with($mime, 'image/');
        $isVideo = str_starts_with($mime, 'video/');

        // Limites par famille : 2 Mo pour les images, 50 Mo pour les vidéos,
        // 25 Mo pour les documents et l'audio.
        $maxSize = $isImage ? 2 * 1024 * 1024 : ($isVideo ? 50 * 1024 * 1024 : 25 * 1024 * 1024);
        if ($size > $maxSize) {
            $label = $isImage ? '2 Mo' : ($isVideo ? '50 Mo' : '25 Mo');
            return $this->json(['error' => "Fichier trop volumineux (maximum $label)."], Response::HTTP_BAD_REQUEST);
        }

        // Tous les formats de documents sont acceptés, sauf les types
        // exécutables ou scripts qui pourraient être servis au navigateur.
        $blocked = [
            'application/x-php', 'application/x-httpd-php', 'application/x-sh',
            'application/x-bat', 'application/x-msdownload', 'application/x-executable',
            'application/javascript', 'text/javascript', 'text/html', 'image/svg+xml',
        ];
        $allowedFamily = str_starts_with($mime, 'image/')
            || str_starts_with($mime, 'video/')
            || str_starts_with($mime, 'audio/')
            || str_starts_with($mime, 'text/')
            || str_starts_with($mime, 'application/');
        $blockedExtensions = [
            'php', 'php3', 'php4', 'php5', 'php7', 'phtml', 'phar', 'exe', 'sh', 'bat',
            'cmd', 'js', 'mjs', 'html', 'htm', 'svg', 'jsp', 'asp', 'aspx', 'py', 'rb', 'pl',
        ];
        $extension = strtolower((string) $file->getClientOriginalExtension());
        if (!$allowedFamily || in_array($mime, $blocked, true) || in_array($extension, $blockedExtensions, true)) {
            return $this->json(['error' => 'Type de fichier non autorisé.'], Response::HTTP_BAD_REQUEST);
        }

        if (str_starts_with((string) $mime, 'image/')) {
            $imageInfo = @getimagesize($file->getPathname());
            if ($imageInfo === false || ($imageInfo[0] * $imageInfo[1]) > 40_000_000) {
                return $this->json([
                    'error' => 'Image invalide ou dimensions excessives.',
                ], Response::HTTP_BAD_REQUEST);
            }
        }

        $dailyBytes = (int) $em->getRepository(MediaObject::class)->createQueryBuilder('media')
            ->select('COALESCE(SUM(media.size), 0)')
            ->where('media.uploadedBy = :user')
            ->andWhere('media.createdAt >= :start')
            ->setParameter('user', $user)
            ->setParameter('start', new \DateTimeImmutable('today'))
            ->getQuery()
            ->getSingleScalarResult();
        if ($dailyBytes + (int) $file->getSize() > 100 * 1024 * 1024) {
            return $this->json([
                'error' => 'Quota quotidien de médias atteint (100 Mo).',
            ], Response::HTTP_TOO_MANY_REQUESTS);
        }

        // Calculé avant le déplacement du fichier par Vich Uploader.
        $pages = $mime === 'application/pdf' ? $this->pdfPageCount($file->getPathname()) : null;

        $media = new MediaObject();
        $media->setFile($file);
        $media->setUploadedBy($user);
        $media->setIsPublic(false);

        $em->persist($media);
        $em->flush();

        return $this->json([
            '@id' => '/api/media_objects/' . $media->getId(),
            'id' => $media->getId(),
            'contentUrl' => '/api/media_objects/' . $media->getId() . '/download',
            'originalName' => $media->getOriginalName(),
            'mimeType' => $media->getMimeType(),
            'size' => $media->getSize(),
            'pages' => $pages,
        ]);
    }

    /** Nombre approximatif de pages d'un PDF (compte des objets /Type /Page). */
    private function pdfPageCount(string $path): ?int
    {
        $content = @file_get_contents($path);
        if ($content === false) {
            return null;
        }
        $count = preg_match_all('/\/Type\s*\/Page\b/', $content);
        return $count > 0 ? $count : null;
    }
}
