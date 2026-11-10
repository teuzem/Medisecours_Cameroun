<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\MediaObject;
use App\Entity\Message;
use App\Entity\ExamenLaboratoire;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\ResponseHeaderBag;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

final class MediaDownloadController extends AbstractController
{
    #[Route('/api/media_objects/{id}/download', name: 'api_media_download', methods: ['GET'])]
    public function __invoke(MediaObject $media, EntityManagerInterface $entityManager): Response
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
            return $this->binaryResponse($data, $media);
        }

        $path = dirname(__DIR__, 3) . '/var/uploads/media/' . $fileName;
        if (!is_file($path)) {
            throw new NotFoundHttpException('Fichier introuvable.');
        }

        return new BinaryFileResponse($path);
    }

    private function binaryResponse(string $data, MediaObject $media): Response
    {
        $response = new Response($data);
        $response->headers->set('Content-Type', $media->getMimeType() ?? 'application/octet-stream');
        $response->headers->set('Content-Length', (string) strlen($data));
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('Content-Security-Policy', "default-src 'none'; sandbox");
        $response->headers->set(
            'Cache-Control',
            $media->isPublic() ? 'public, max-age=86400, immutable' : 'private, no-store'
        );
        $disposition = $media->getMimeType() === 'application/pdf'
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
        if ($media->getUploadedBy() === $user) {
            return true;
        }
        if ($media->isLaboratoryDocument()) {
            return $this->canReadLaboratoryDocument($media, $entityManager, $user);
        }

        $message = $entityManager->getRepository(Message::class)->findOneBy(['media' => $media]);

        return $message !== null && $message->getConversation()?->getParticipants()->contains($user);
    }

    /**
     * Un bulletin de laboratoire suit la vie de son examen : l'équipe de
     * l'établissement peut le consulter, et le patient seulement une fois le
     * résultat publié à son dossier.
     */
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
