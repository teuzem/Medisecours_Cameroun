<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Message;
use App\Entity\MessageDeletion;
use App\Entity\User;
use App\Service\MessagingAuthorizationChecker;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Annuaire des médias partagés dans toutes les conversations de l'utilisateur.
 * Alimente les onglets Médias / Docs / Liens de la messagerie.
 */
#[Route('/api/messaging')]
class MediaLibraryController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessagingAuthorizationChecker $authorization,
        #[Autowire('%kernel.project_dir%')]
        private readonly string $projectDir,
    ) {
    }

    #[Route('/media-library', name: 'api_messaging_media_library', methods: ['GET'])]
    #[IsGranted('ROLE_USER')]
    public function library(): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        $rows = $this->em->createQueryBuilder()
            ->select('m', 'c', 'u', 'media')
            ->from(Message::class, 'm')
            ->leftJoin('m.conversation', 'c')
            ->leftJoin('m.expediteur', 'u')
            ->leftJoin('m.media', 'media')
            ->leftJoin('c.participants', 'p')
            ->leftJoin('c.participantRows', 'pr')
            ->leftJoin(MessageDeletion::class, 'd', \Doctrine\ORM\Query\Expr\Join::WITH, 'd.message = m AND d.user = :user')
            ->where('m.supprimePourTousAt IS NULL')
            ->andWhere('d.id IS NULL')
            ->andWhere('p = :user OR pr.user = :user')
            ->andWhere('m.typeMessage IN (:types) OR m.media IS NOT NULL OR m.contenu LIKE :link')
            ->setParameter('user', $user)
            ->setParameter('types', [Message::TYPE_IMAGE, Message::TYPE_VIDEO, Message::TYPE_FICHIER])
            ->setParameter('link', '%http%')
            ->orderBy('m.createdAt', 'DESC')
            ->setMaxResults(600)
            ->getQuery()
            ->getResult();

        $medias = [];
        $documents = [];
        $links = [];

        foreach ($rows as $message) {
            if (!$message instanceof Message) {
                continue;
            }
            $conversation = $message->getConversation();
            if ($conversation === null) {
                continue;
            }
            if (!$conversation->getParticipants()->contains($user)
                && $this->authorization->findParticipantRow($conversation, $user) === null) {
                continue;
            }
            // Messages éphémères expirés : hors bibliothèque, comme WhatsApp.
            if ($conversation->getEphemeralSeconds() !== null && $conversation->getEphemeralSeconds() > 0) {
                $createdAt = $message->getCreatedAt();
                $cutoff = new \DateTimeImmutable('-' . $conversation->getEphemeralSeconds() . ' seconds');
                $since = $conversation->getEphemeralSince();
                if ($createdAt === null || $createdAt < $cutoff || ($since !== null && $createdAt < $since)) {
                    continue;
                }
            }

            $expediteur = $message->getExpediteur();
            $sender = [
                'id' => $expediteur?->getId(),
                'nom' => $expediteur?->getNom(),
                'prenom' => $expediteur?->getPrenom(),
                'photoProfil' => $expediteur?->getPhotoProfil(),
            ];
            $base = [
                'id' => $message->getId(),
                'conversationId' => $conversation->getId(),
                'conversationTitre' => $conversation->getTitre(),
                'createdAt' => $message->getCreatedAt()?->format(\DATE_ATOM),
                'expediteur' => $sender,
                'caption' => $message->getContenu(),
            ];
            $type = $message->getTypeMessage();
            $media = $message->getMedia();

            // Blocs de plusieurs images envoyés en un seul message.
            $gallery = $message->getPayload()['gallery'] ?? null;
            if (\is_array($gallery)) {
                foreach ($gallery as $index => $image) {
                    if (!\is_array($image) || empty($image['url'])) {
                        continue;
                    }
                    // array_merge (et non l’opérateur +) : la clé unique de la
                    // vignette doit ÉCRASER l’id du message hérité de $base.
                    // Avec « + », l’id du message gagnait et React recevait
                    // plusieurs enfants avec la même clé.
                    $medias[] = array_merge($base, [
                        'id' => $message->getId() . '_' . $index,
                        'messageId' => $message->getId(),
                        'albumIndex' => $index,
                        'type' => Message::TYPE_IMAGE,
                        'url' => (string) $image['url'],
                        'name' => $image['name'] ?? null,
                        'mimeType' => $image['mimeType'] ?? null,
                        'size' => $image['size'] ?? null,
                        'caption' => $message->getContenu(),
                        'edits' => $image['edit'] ?? null,
                    ]);
                }
            }

            $payload = $message->getPayload() ?? [];
            $isViewOnce = !empty($payload['viewOnce']);
            if (\in_array($type, [Message::TYPE_IMAGE, Message::TYPE_VIDEO], true) && $media !== null) {
                $medias[] = $base + [
                    'type' => $type,
                    'url' => $isViewOnce ? null : $media->getContentUrl(),
                    'thumbnailUrl' => $isViewOnce ? null : $media->getThumbnailUrl(),
                    'viewOnce' => $isViewOnce,
                    'viewOnceOpened' => $isViewOnce && ($message->getVuUniqueAt() !== null || !empty($payload['viewOnceOpenedAt']) || !empty($payload['viewOnceOpened'])),
                    'name' => $media->getOriginalName(),
                    'mimeType' => $media->getMimeType(),
                    'size' => $media->getSize(),
                ];
            } elseif ($type === Message::TYPE_FICHIER && $media !== null) {
                $documents[] = $base + [
                    'name' => $media->getOriginalName(),
                    'mimeType' => $media->getMimeType(),
                    'size' => $media->getSize(),
                    'url' => $media->getContentUrl(),
                    'pages' => $media->getMimeType() === 'application/pdf' ? $this->pdfPageCount($media->getFilePath()) : null,
                ];
            } elseif (\in_array($type, [Message::TYPE_TEXTE, Message::TYPE_INTERACTIF], true)
                && \is_string($message->getContenu())
                && \str_contains($message->getContenu(), 'http')) {
                $links[] = $base + [
                    'url' => $this->firstUrl($message->getContenu()),
                    'message' => $message->getContenu(),
                ];
            }
        }

        return new JsonResponse([
            'medias' => $medias,
            'documents' => $documents,
            'links' => $links,
            'counts' => [
                'medias' => \count($medias),
                'documents' => \count($documents),
                'links' => \count($links),
            ],
        ]);
    }

    /** Nombre approximatif de pages d'un PDF stocké. */
    private function pdfPageCount(?string $filePath): ?int
    {
        if (!$filePath) {
            return null;
        }
        $path = $this->projectDir . '/var/uploads/media/' . $filePath;
        $content = @file_get_contents($path);
        if ($content === false) {
            return null;
        }
        $count = preg_match_all('/\/Type\s*\/Page\b/', $content);
        return $count > 0 ? $count : null;
    }

    /** Première URL absolue trouvée dans un contenu de message. */
    private function firstUrl(string $content): string
    {
        if (\preg_match('#https?://[^\s<>"\']+#i', $content, $matches) === 1) {
            return \rtrim($matches[0], '.,;:)');
        }
        return $content;
    }
}
