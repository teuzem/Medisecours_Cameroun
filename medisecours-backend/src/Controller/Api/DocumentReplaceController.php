<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Message;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Service\MessagingAuthorizationChecker;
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
 * Remplacement du fichier d’un message document après annotation dans la
 * visionneuse : seul l’expéditeur du message peut remplacer son document.
 * Le message conserve son id, son contenu et sa place dans la conversation.
 */
class DocumentReplaceController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessagingAuthorizationChecker $authorization,
        private readonly MessageBusInterface $bus,
    ) {
    }

    #[Route('/api/messages/{id}/document/replace', name: 'api_messaging_document_replace', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function replace(int $id, Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        $message = $this->em->getRepository(Message::class)->find($id);
        if (!$message instanceof Message) {
            throw new NotFoundHttpException('Message introuvable.');
        }
        $conversation = $message->getConversation();
        if ($conversation === null
            || (!$conversation->getParticipants()->contains($user) && $this->authorization->findParticipantRow($conversation, $user) === null)) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cette conversation.');
        }
        if ((string) ($message->getExpediteur()?->getId() ?? '') !== (string) $user->getId()) {
            throw new AccessDeniedHttpException('Seul l’expéditeur peut modifier ce document.');
        }

        $media = $message->getMedia();
        if ($media === null) {
            throw new BadRequestHttpException('Ce message ne contient pas de document.');
        }
        $payload = $message->getPayload() ?? [];
        if (!empty($payload['viewOnce'])) {
            throw new BadRequestHttpException('Ce document ne peut pas être modifié.');
        }

        $file = $request->files->get('file');
        if (!$file instanceof UploadedFile) {
            throw new BadRequestHttpException('Aucun fichier fourni.');
        }
        if ($file->getError() !== \UPLOAD_ERR_OK) {
            throw new BadRequestHttpException('Fichier illisible ou envoi interrompu : veuillez réessayer.');
        }

        $mime = (string) ($file->getMimeType() ?: $file->getClientMimeType() ?: '');
        $size = (int) $file->getSize();
        if ($size <= 0 || $size > 25 * 1024 * 1024) {
            throw new BadRequestHttpException('Fichier trop volumineux (maximum 25 Mo).');
        }
        $blocked = [
            'application/x-php', 'application/x-httpd-php', 'application/x-sh',
            'application/x-bat', 'application/x-msdownload', 'application/x-executable',
            'application/javascript', 'text/javascript', 'text/html', 'image/svg+xml',
        ];
        $blockedExtensions = [
            'php', 'php3', 'php4', 'php5', 'php7', 'phtml', 'phar', 'exe', 'sh', 'bat',
            'cmd', 'js', 'mjs', 'html', 'htm', 'svg', 'jsp', 'asp', 'aspx', 'py', 'rb', 'pl',
        ];
        $extension = strtolower((string) $file->getClientOriginalExtension());
        $allowedFamily = str_starts_with($mime, 'image/')
            || str_starts_with($mime, 'application/')
            || str_starts_with($mime, 'text/');
        if (!$allowedFamily || in_array($mime, $blocked, true) || in_array($extension, $blockedExtensions, true)) {
            throw new BadRequestHttpException('Type de fichier non autorisé.');
        }

        $contents = file_get_contents($file->getPathname());
        if ($contents === false || $contents === '') {
            throw new BadRequestHttpException('Fichier illisible : veuillez réessayer.');
        }

        $originalName = trim((string) $file->getClientOriginalName());
        if ($originalName !== '') {
            $media->setOriginalName(mb_substr($originalName, 0, 255));
        }
        $media->setMimeType($mime !== '' ? $mime : $media->getMimeType());
        $media->setSize($size);
        $media->setUpdatedAt(new \DateTimeImmutable());
        // Le contenu est servi depuis la base (voir MediaDownloadController) :
        // on stocke les octets bruts, setData() se charge de l’encodage.
        $media->setData($contents);

        // Copie disque sur le même chemin de stockage : le téléchargement
        // classique reste cohérent si la base ne contient pas encore les octets.
        $storedName = $media->getFilePath();
        if ($storedName !== null && $storedName !== '' && basename($storedName) === $storedName) {
            $directory = dirname(__DIR__, 3) . '/var/uploads/media';
            if (!is_dir($directory)) {
                @mkdir($directory, 0775, true);
            }
            @file_put_contents($directory . '/' . $storedName, $contents);
        }

        $pages = $mime === 'application/pdf' ? $this->pdfPageCount($contents) : null;
        $now = new \DateTimeImmutable();
        unset($payload['previewUrl']);
        $payload['size'] = $size;
        $payload['mimeType'] = $mime;
        if ($pages !== null) {
            $payload['pages'] = $pages;
        } else {
            unset($payload['pages']);
        }
        $payload['documentReplacedAt'] = $now->format(\DATE_ATOM);
        $message->setPayload($payload);
        $message->setEstModifie(true);
        $message->setModifieAt($now);
        $this->em->flush();

        $targets = array_values(array_map(
            static fn (User $participant): string => (string) $participant->getId(),
            array_filter($conversation->getParticipants()->toArray(), static fn (User $participant): bool => (string) $participant->getId() !== (string) $user->getId()),
        ));
        if ($targets !== []) {
            $this->bus->dispatch(new WebSocketNotification(
                event: 'message.document_replaced',
                payload: [
                    'id' => $message->getId(),
                    'messageId' => $message->getId(),
                    'uuid' => $message->getUuid(),
                    'conversationId' => (string) $conversation->getId(),
                    'mimeType' => $mime,
                    'size' => $size,
                    'pages' => $pages,
                    'modifieAt' => $now->format('c'),
                ],
                targetUserIds: $targets,
            ));
        }

        return new JsonResponse([
            'ok' => true,
            'id' => $message->getId(),
            'messageId' => $message->getId(),
            'media' => [
                '@id' => '/api/media/' . $media->getId(),
                'contentUrl' => $media->getContentUrl(),
                'originalName' => $media->getOriginalName(),
                'mimeType' => $media->getMimeType(),
                'size' => $media->getSize(),
                'pages' => $pages,
            ],
            'mimeType' => $mime,
            'size' => $size,
            'pages' => $pages,
            'modifieAt' => $now->format('c'),
        ], Response::HTTP_OK);
    }

    /** Nombre approximatif de pages d’un PDF (compte des objets /Type /Page). */
    private function pdfPageCount(string $contents): ?int
    {
        $count = preg_match_all('/\/Type\s*\/Page\b/', $contents);
        return $count > 0 ? (int) $count : null;
    }
}
