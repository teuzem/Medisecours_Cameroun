<?php

namespace App\Controller\Api;

use App\Entity\Call;
use App\Entity\Conversation;
use App\Entity\ConversationParticipant;
use App\Entity\Message;
use App\Entity\MessageDeletion;
use App\Entity\Notification;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Repository\MessageRepository;
use App\Repository\NotificationRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;
use Symfony\Component\Messenger\MessageBusInterface;

#[Route('/api')]
class UnreadMessagesController extends AbstractController
{
    #[Route('/messages/unread-count', name: 'api_messages_unread_count', methods: ['GET'], priority: 10)]
    #[IsGranted('ROLE_USER')]
    public function getUnreadCount(EntityManagerInterface $em): JsonResponse
    {
        $user = $this->getUser();
        if (!$user) {
            return new JsonResponse(['unreadCount' => 0]);
        }

        return new JsonResponse(['unreadCount' => $this->countUnreadMessages($em, $user)]);
    }

    /**
     * Compteurs unifiés du header et de la messagerie, avec le même filtrage
     * partout : messages supprimés pour soi/pour tous et conversations archivées
     * exclus.
     */
    #[Route('/messaging/counters', name: 'api_messaging_counters', methods: ['GET'])]
    #[IsGranted('ROLE_USER')]
    public function counters(EntityManagerInterface $em): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse([
                'unreadMessages' => 0, 'unreadNotifications' => 0, 'conversations' => 0,
                'filters' => ['toutes' => 0, 'nonlues' => 0, 'favoris' => 0, 'groupes' => 0, 'appelsManques' => 0],
            ]);
        }

        $unreadMessages = $this->countUnreadMessages($em, $user);
        $unreadNotifications = (int) $em->createQueryBuilder()
            ->select('COUNT(n.id)')->from(Notification::class, 'n')
            ->where('n.recipient = :user')->andWhere('n.readAt IS NULL')
            ->setParameter('user', $user)->getQuery()->getSingleScalarResult();

        $conversations = (int) $em->createQueryBuilder()
            ->select('COUNT(c.id)')->from(Conversation::class, 'c')
            ->join('c.participants', 'p')->where('p = :user')->andWhere('c.archiveAt IS NULL')
            ->setParameter('user', $user)->getQuery()->getSingleScalarResult();

        $unreadConversations = (int) $em->createQueryBuilder()
            ->select('COUNT(DISTINCT c.id)')->from(Message::class, 'm')
            ->join('m.conversation', 'c')->join('c.participants', 'p')
            ->leftJoin(MessageDeletion::class, 'd', \Doctrine\ORM\Query\Expr\Join::WITH, 'd.message = m AND d.user = :user')
            ->where('p = :user')->andWhere('m.expediteur != :user')
            ->andWhere('m.statut != :lu')->andWhere('m.supprimePourTousAt IS NULL')
            ->andWhere('c.archiveAt IS NULL')->andWhere('d.id IS NULL')
            ->setParameter('user', $user)->setParameter('lu', Message::STATUT_LU)
            ->getQuery()->getSingleScalarResult();

        $favorites = (int) $em->createQueryBuilder()
            ->select('COUNT(r.id)')->from(ConversationParticipant::class, 'r')
            ->where('r.user = :user')->andWhere('r.estEpingle = true')
            ->setParameter('user', $user)->getQuery()->getSingleScalarResult();

        $groups = (int) $em->createQueryBuilder()
            ->select('COUNT(c.id)')->from(Conversation::class, 'c')
            ->join('c.participants', 'p')->where('p = :user')
            ->andWhere('c.type IN (:types)')->andWhere('c.archiveAt IS NULL')
            ->setParameter('user', $user)
            ->setParameter('types', [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE])
            ->getQuery()->getSingleScalarResult();

        $missedCalls = (int) $em->createQueryBuilder()
            ->select('COUNT(a.id)')->from(Call::class, 'a')
            ->where('a.callee = :user')->andWhere('a.startedAt IS NULL')
            ->andWhere('a.statut IN (:statuses)')
            ->setParameter('user', $user)
            ->setParameter('statuses', [Call::STATUT_SONNERIE, Call::STATUT_REFUSE])
            ->getQuery()->getSingleScalarResult();

        return new JsonResponse([
            'unreadMessages' => $unreadMessages,
            'unreadNotifications' => $unreadNotifications,
            'conversations' => $conversations,
            'filters' => [
                'toutes' => $conversations,
                'nonlues' => $unreadConversations,
                'favoris' => $favorites,
                'groupes' => $groups,
                'appelsManques' => $missedCalls,
            ],
        ]);
    }

    private function countUnreadMessages(EntityManagerInterface $em, User $user): int
    {
        return (int) $em->createQueryBuilder()
            ->select('COUNT(m.id)')->from(Message::class, 'm')
            ->join('m.conversation', 'c')->join('c.participants', 'p')
            ->leftJoin(MessageDeletion::class, 'd', \Doctrine\ORM\Query\Expr\Join::WITH, 'd.message = m AND d.user = :user')
            ->where('p = :user')->andWhere('m.expediteur != :user')
            ->andWhere('m.statut != :lu')->andWhere('m.supprimePourTousAt IS NULL')
            ->andWhere('c.archiveAt IS NULL')->andWhere('d.id IS NULL')
            ->setParameter('user', $user)->setParameter('lu', Message::STATUT_LU)
            ->getQuery()->getSingleScalarResult();
    }

    #[Route('/messages/mark-all-read', name: 'api_messages_mark_all_read', methods: ['PATCH'], priority: 20)]
    #[IsGranted('ROLE_USER')]
    public function markAllRead(
        MessageRepository $messages,
        EntityManagerInterface $em,
        MessageBusInterface $messageBus,
    ): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Utilisateur non authentifié.'], JsonResponse::HTTP_UNAUTHORIZED);
        }

        $unreadMessages = $messages->findUnreadReceivedBy($user);
        foreach ($unreadMessages as $message) {
            $message->setStatut(Message::STATUT_LU);
        }

        if ($unreadMessages !== []) {
            $em->flush();
            $this->publishReadReceipts($unreadMessages, $user, $messageBus);
        }

        return new JsonResponse([
            'markedCount' => count($unreadMessages),
            'unreadCount' => 0,
        ]);
    }

    #[Route('/conversations/{id}/read', name: 'api_conversation_mark_read', methods: ['PATCH'], priority: 20)]
    #[IsGranted('ROLE_USER')]
    public function markConversationRead(
        Conversation $conversation,
        MessageRepository $messages,
        NotificationRepository $notifications,
        EntityManagerInterface $em,
        MessageBusInterface $messageBus,
    ): JsonResponse {
        $user = $this->getUser();
        if (!$user instanceof User || !$conversation->getParticipants()->contains($user)) {
            throw $this->createAccessDeniedException('Vous ne participez pas à cette conversation.');
        }

        $unreadMessages = $messages->findUnreadReceivedByInConversation($user, $conversation);
        foreach ($unreadMessages as $message) {
            $message->setStatut(Message::STATUT_LU);
        }

        $unreadNotifications = $notifications->findUnreadMessageNotificationsForConversation(
            $user,
            $conversation,
        );
        $readAt = new \DateTimeImmutable();
        foreach ($unreadNotifications as $notification) {
            $notification->setReadAt($readAt);
        }

        if ($unreadMessages !== [] || $unreadNotifications !== []) {
            $em->flush();
        }
        if ($unreadMessages !== []) {
            $this->publishReadReceipts($unreadMessages, $user, $messageBus);
        }

        return new JsonResponse([
            'conversationId' => (string) $conversation->getId(),
            'markedCount' => count($unreadMessages),
            'notificationMarkedCount' => count($unreadNotifications),
        ]);
    }

    #[Route('/messages/{id}/read', name: 'api_message_mark_read', methods: ['PATCH'], priority: 20)]
    #[IsGranted('ROLE_USER')]
    public function markMessageRead(
        Message $message,
        EntityManagerInterface $em,
        MessageBusInterface $messageBus,
    ): JsonResponse {
        $user = $this->getUser();
        $conversation = $message->getConversation();
        if (
            !$user instanceof User
            || !$conversation?->getParticipants()->contains($user)
            || $message->getExpediteur() === $user
        ) {
            throw $this->createAccessDeniedException('Vous ne pouvez pas marquer ce message comme lu.');
        }

        if ($message->getStatut() !== Message::STATUT_LU) {
            $message->setStatut(Message::STATUT_LU);
            $em->flush();
            $this->publishReadReceipts([$message], $user, $messageBus);
        }

        return new JsonResponse([
            'messageId' => $message->getId(),
            'statut' => Message::STATUT_LU,
        ]);
    }

    /**
     * @param Message[] $messages
     */
    private function publishReadReceipts(array $messages, User $reader, MessageBusInterface $messageBus): void
    {
        foreach ($messages as $message) {
            $conversation = $message->getConversation();
            $sender = $message->getExpediteur();
            if (!$conversation instanceof Conversation || !$sender instanceof User) {
                continue;
            }

            $messageBus->dispatch(new WebSocketNotification(
                event: 'message_read',
                payload: [
                    'id' => $message->getId(),
                    'messageId' => $message->getId(),
                    'conversation' => '/api/conversations/' . $conversation->getId(),
                    'conversationId' => (string) $conversation->getId(),
                    'readerId' => (string) $reader->getId(),
                    'statut' => Message::STATUT_LU,
                ],
                targetUserIds: [(string) $sender->getId()],
            ));
        }
    }
}
