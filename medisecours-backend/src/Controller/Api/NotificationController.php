<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Notification;
use App\Entity\User;
use App\Repository\NotificationRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[Route('/api/notifications')]
#[IsGranted('ROLE_USER')]
final class NotificationController extends AbstractController
{
    #[Route('', name: 'api_notifications_delete_all', methods: ['DELETE'], priority: 20)]
    public function deleteAll(NotificationRepository $notifications): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['deletedCount' => 0], JsonResponse::HTTP_UNAUTHORIZED);
        }

        return new JsonResponse([
            'deletedCount' => $notifications->deleteAllFor($user),
            'unreadCount' => 0,
        ]);
    }

    #[Route('/unread-count', name: 'api_notifications_unread_count', methods: ['GET'], priority: 20)]
    public function unreadCount(NotificationRepository $notifications): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['unreadCount' => 0], JsonResponse::HTTP_UNAUTHORIZED);
        }

        return new JsonResponse([
            'unreadCount' => $notifications->countUnreadFor($user),
        ]);
    }

    #[Route('/mark-all-read', name: 'api_notifications_mark_all_read', methods: ['PATCH'], priority: 20)]
    public function markAllRead(
        NotificationRepository $notifications,
        EntityManagerInterface $entityManager,
    ): JsonResponse {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['unreadCount' => 0], JsonResponse::HTTP_UNAUTHORIZED);
        }

        $unreadNotifications = $notifications->findUnreadFor($user);
        $readAt = new \DateTimeImmutable();
        foreach ($unreadNotifications as $notification) {
            $notification->setReadAt($readAt);
        }

        if ($unreadNotifications !== []) {
            $entityManager->flush();
        }

        return new JsonResponse([
            'markedCount' => count($unreadNotifications),
            'unreadCount' => 0,
        ]);
    }

    /**
     * Marque une notification comme lue de façon idempotente (ne peut pas la
     * repasser en non lue). Utilisé à l'ouverture d'un email ou d'une action.
     */
    #[Route('/{id}/read', name: 'api_notifications_mark_read', methods: ['POST'], requirements: ['id' => '\d+'], priority: 20)]
    public function markRead(
        int $id,
        NotificationRepository $notifications,
        EntityManagerInterface $entityManager,
    ): JsonResponse {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Authentification requise.'], JsonResponse::HTTP_UNAUTHORIZED);
        }
        $notification = $notifications->find($id);
        if (!$notification instanceof Notification || $notification->getRecipient()?->getId() !== $user->getId()) {
            return new JsonResponse(['error' => 'Notification introuvable.'], JsonResponse::HTTP_NOT_FOUND);
        }

        $alreadyRead = $notification->getReadAt() !== null;
        if (!$alreadyRead) {
            $notification->setReadAt(new \DateTimeImmutable());
            $entityManager->flush();
        }

        return new JsonResponse([
            'readAt' => $notification->getReadAt()?->format(\DateTimeInterface::ATOM),
            'marked' => !$alreadyRead,
            'unreadCount' => $notifications->countUnreadFor($user),
        ]);
    }

    /**
     * Calcule un lien réel vers la boîte mail de l'utilisateur. Les webmails
     * grand public sont ouverts sur une recherche par Message-ID (ou à défaut
     * par objet) ; pour les autres fournisseurs, on ouvre le client mail local.
     */
    #[Route('/{id}/mailbox-link', name: 'api_notifications_mailbox_link', methods: ['GET'], requirements: ['id' => '\d+'], priority: 20)]
    public function mailboxLink(int $id, NotificationRepository $notifications): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Authentification requise.'], JsonResponse::HTTP_UNAUTHORIZED);
        }
        $notification = $notifications->find($id);
        if (!$notification instanceof Notification || $notification->getRecipient()?->getId() !== $user->getId()) {
            return new JsonResponse(['error' => 'Notification introuvable.'], JsonResponse::HTTP_NOT_FOUND);
        }

        $subject = preg_replace('~^MediSecours\+\s*:\s*~', '', $notification->getTitle()) ?? $notification->getTitle();
        $messageId = $notification->getMessageId();
        $exactQuery = $messageId !== null && $messageId !== '' ? 'rfc822msgid:' . $messageId : $subject;
        $domain = strtolower((string) substr((string) strrchr((string) $user->getEmail(), '@'), 1));

        $webmail = match (true) {
            str_contains($domain, 'gmail') || str_contains($domain, 'googlemail') => [
                'provider' => 'Gmail',
                'url' => 'https://mail.google.com/mail/u/0/#search/' . rawurlencode($exactQuery),
            ],
            str_contains($domain, 'outlook') || str_contains($domain, 'hotmail') || str_contains($domain, 'live.') || str_contains($domain, 'office365') => [
                'provider' => 'Outlook',
                'url' => 'https://outlook.live.com/mail/0/search/' . rawurlencode($subject),
            ],
            str_contains($domain, 'yahoo') => [
                'provider' => 'Yahoo Mail',
                'url' => 'https://mail.yahoo.com/d/search/keyword=' . rawurlencode($subject),
            ],
            str_contains($domain, 'orange') || str_contains($domain, 'wanadoo') => [
                'provider' => 'Orange',
                'url' => 'https://messagerie.orange.fr/mail/search?searchQuery=' . rawurlencode($subject),
            ],
            str_contains($domain, 'free.') || str_contains($domain, 'laposte') => null,
            default => null,
        };

        if ($webmail !== null) {
            return new JsonResponse([
                'method' => 'webmail',
                'provider' => $webmail['provider'],
                'url' => $webmail['url'],
                'subject' => $subject,
                'messageId' => $messageId,
            ]);
        }

        return new JsonResponse([
            'method' => 'mailto',
            'provider' => 'Client mail local',
            'url' => 'mailto:' . rawurlencode((string) $user->getEmail()) . '?subject=' . rawurlencode($subject),
            'subject' => $subject,
            'messageId' => $messageId,
        ]);
    }

}
