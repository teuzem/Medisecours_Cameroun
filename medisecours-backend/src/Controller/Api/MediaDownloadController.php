<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\MediaObject;
use App\Entity\Message;
use App\Entity\ExamenLaboratoire;
use App\Entity\ExamenImagerie;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\ResponseHeaderBag;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

final class MediaDownloadController extends AbstractController
{
    #[Route('/api/media_objects/{id}/download', name: 'api_media_download', methods: ['GET'])]
    public function __invoke(MediaObject $media, EntityManagerInterface $entityManager, Request $request): Response
    {
        $user = $this->getUser();
        if (!$media->isPublic() && !$this->canReadPrivateMedia($media, $entityManager, $user instanceof User ? $user : null)) {
            throw $this->createAccessDeniedException('Vous ne pouvez pas accéder à ce fichier.');
        }

        $fileName = $media->getFilePath();
        if (!$fileName || basename($fileName) !== $fileName) {
            throw new NotFoundHttpException('Fichier introuvable.');
        }

        $data = $media->getData();
        if ($data !== null && $data !== '') {
            return $this->binaryResponse($data, $media, $request);
        }

        $path = dirname(__DIR__, 3) . '/var/uploads/media/' . $fileName;
        if (!is_file($path)) {
            throw new NotFoundHttpException('Fichier introuvable.');
        }
        $contents = file_get_contents($path);
        if ($contents === false) {
            throw new NotFoundHttpException('Fichier introuvable.');
        }

        return $this->binaryResponse($contents, $media, $request);
    }

    private function binaryResponse(string $data, MediaObject $media, ?Request $request = null): Response
    {
        $mimeType = $media->getMimeType() ?? 'application/octet-stream';
        $size = strlen($data);
        $isVideo = str_starts_with($mimeType, 'video/');

        if ($isVideo && $request !== null) {
            $range = $this->parseRange($request->headers->get('Range'), $size);
            if ($range === false) {
                $response = new Response('', Response::HTTP_RANGE_NOT_SATISFIABLE);
                $response->headers->set('Content-Range', 'bytes */'.$size);
                $response->headers->set('Accept-Ranges', 'bytes');

                return $response;
            }
            if ($range !== null) {
                [$start, $end] = $range;
                $partial = new Response(substr($data, $start, $end - $start + 1), Response::HTTP_PARTIAL_CONTENT);
                $partial->headers->set('Content-Type', $mimeType);
                $partial->headers->set('Content-Range', sprintf('bytes %d-%d/%d', $start, $end, $size));
                $partial->headers->set('Content-Length', (string) ($end - $start + 1));
                $partial->headers->set('Accept-Ranges', 'bytes');
                $partial->headers->set('X-Content-Type-Options', 'nosniff');
                $partial->headers->set('Cache-Control', $media->isPublic() ? 'public, max-age=86400, immutable' : 'private, no-store');

                return $partial;
            }
        }

        $response = new Response($data);
        $response->headers->set('Content-Type', $mimeType);
        $response->headers->set('Content-Length', (string) $size);
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        if ($isVideo) {
            $response->headers->set('Accept-Ranges', 'bytes');
        }
        $response->headers->set('Content-Security-Policy', "default-src 'none'; sandbox");
        $response->headers->set(
            'Cache-Control',
            $media->isPublic() ? 'public, max-age=86400, immutable' : 'private, no-store'
        );
        $disposition = $mimeType === 'application/pdf'
            ? ResponseHeaderBag::DISPOSITION_ATTACHMENT
            : ResponseHeaderBag::DISPOSITION_INLINE;
        $originalName = $media->getOriginalName() ?? 'document';
        $fallback = preg_replace('/[^A-Za-z0-9._-]+/', '_', $originalName);
        $fallback = trim($fallback, '_');
        if ($fallback === '') {
            $fallback = 'document';
        }
        $response->headers->set('Content-Disposition', $response->headers->makeDisposition($disposition, $originalName, $fallback));

        return $response;
    }

    /**
     * @return array{0: int, 1: int}|false|null false when the range is unsatisfiable
     */
    private function parseRange(?string $header, int $size): array|false|null
    {
        if ($header === null || !preg_match('/^bytes=(\d*)-(\d*)$/', trim($header), $matches)) {
            return null;
        }
        $start = $matches[1] === '' ? null : (int) $matches[1];
        $end = $matches[2] === '' ? null : (int) $matches[2];

        if ($start === null) {
            $length = $end ?? 0;
            if ($length <= 0) {
                return false;
            }
            $start = max(0, $size - $length);
            $end = $size - 1;
        } else {
            if ($start >= $size) {
                return false;
            }
            $end = $end === null ? $size - 1 : min($end, $size - 1);
        }
        if ($end < $start) {
            return false;
        }

        return [$start, $end];
    }

    private function canReadPrivateMedia(MediaObject $media, EntityManagerInterface $entityManager, ?User $user): bool
    {
        if (!$user) {
            return false;
        }
        if ($this->isGranted('ROLE_ADMIN')) {
            return true;
        }
        if ($media->isIdentityVerificationMedia()) {
            return false;
        }
        $viewOnceMessage = $entityManager->getRepository(Message::class)->findOneBy(['media' => $media]);
        $viewOncePayload = $viewOnceMessage?->getPayload() ?? [];
        if ($viewOnceMessage !== null && !empty($viewOncePayload['viewOnce'])) {
            return false;
        }
        if ($media->getUploadedBy() === $user) {
            return true;
        }
        if ($media->isLaboratoryDocument()) {
            return $this->canReadLaboratoryDocument($media, $entityManager, $user);
        }
        if ($media->isImagingDocument()) {
            return $this->canReadImagingDocument($media, $entityManager, $user);
        }
        if ($media->isArchiveDocument()) {
            return $this->canReadArchiveDocument($media, $user);
        }

        $message = $entityManager->getRepository(Message::class)->findOneBy(['media' => $media]);
        if ($message === null) return false;

        // Vue unique : une fois ouvert, le fichier ne transite plus jamais
        // par le téléchargement classique, même pour l'expéditeur.
        $payload = $message->getPayload() ?? [];
        if (!empty($payload['viewOnce']) && ($message->getVuUniqueAt() !== null || !empty($payload['viewOnceOpenedAt']) || !empty($payload['viewOnceOpened']))) {
            return false;
        }

        return $message->getConversation()?->getParticipants()->contains($user) ?? false;
    }

    /**
     * Un bulletin de laboratoire suit la vie de son examen : l'équipe de
     * l'établissement peut le consulter, et le patient seulement une fois le
     * résultat publié à son dossier.
     */
    /**
     * Le scan d'archive est un document interne : seuls les membres de
     * l'établissement peuvent le consulter. Le patient n'y a jamais accès.
     */
    private function canReadArchiveDocument(MediaObject $media, User $user): bool
    {
        if (!$user instanceof PersonnelSante) {
            return false;
        }

        $mediaCentreId = $media->getCentre()?->getId();
        $userCentreId = $user->getEtablissement()?->getId();

        return $mediaCentreId !== null && $mediaCentreId === $userCentreId;
    }

    /**
     * Le compte rendu ou le cliché de référence suit la vie de son examen
     * d'imagerie : l'équipe de l'établissement peut le consulter, et le
     * patient seulement une fois publié à son dossier.
     */
    private function canReadImagingDocument(
        MediaObject $media,
        EntityManagerInterface $entityManager,
        User $user
    ): bool {
        $documentUrl = '/api/media_objects/'.$media->getId().'/download';
        $examen = $entityManager->getRepository(ExamenImagerie::class)
            ->findOneBy(['documentUrl' => $documentUrl]);

        if (!$examen instanceof ExamenImagerie) {
            return false;
        }

        if ($user instanceof Patient) {
            return $examen->getPatient() === $user
                && $examen->getStatut() === ExamenImagerie::STATUT_PUBLIE;
        }

        if ($user instanceof PersonnelSante) {
            $centreId = $examen->getCentre()?->getId();
            $userCentreId = $user->getEtablissement()?->getId();

            return $centreId !== null && $centreId === $userCentreId;
        }

        return false;
    }

    private function canReadLaboratoryDocument(
        MediaObject $media,
        EntityManagerInterface $entityManager,
        User $user
    ): bool {
        $documentUrl = '/api/media_objects/'.$media->getId().'/download';
        $examen = $entityManager->getRepository(ExamenLaboratoire::class)
            ->findOneBy(['documentUrl' => $documentUrl]);

        if (!$examen instanceof ExamenLaboratoire) {
            return false;
        }

        if ($user instanceof Patient) {
            return $examen->getPatient() === $user
                && $examen->getStatut() === ExamenLaboratoire::STATUT_PUBLIE;
        }

        if ($user instanceof PersonnelSante) {
            $centreId = $examen->getCentre()?->getId();
            $userCentreId = $user->getEtablissement()?->getId();

            return $centreId !== null && $centreId === $userCentreId;
        }

        return false;
    }
}
