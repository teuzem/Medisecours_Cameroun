<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\AuditLog;
use App\Entity\Conversation;
use App\Entity\Message;
use App\Entity\MessageDeletion;
use App\Entity\MessageEditHistory;
use App\Entity\MessageReceipt;
use App\Entity\Reaction;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Repository\MessageRepository;
use App\Repository\NotificationRepository;
use App\Service\MessagingAuthorizationChecker;
use App\Service\MessagingNotificationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Interactions WhatsApp-like sur les messages : accusés de lecture, réactions,
 * édition, suppression, indicateur de frappe et signalisation de modération.
 */
class MessagingInteractionController extends AbstractController
{
    private const EDIT_WINDOW_MINUTES = 15;
    private const DELETE_ALL_WINDOW_HOURS = 24;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessageRepository $messages,
        private readonly MessagingAuthorizationChecker $authorization,
        private readonly MessageBusInterface $bus,
        private readonly NotificationRepository $notificationRepository,
        private readonly MessagingNotificationService $alerts,
    ) {
    }

    /**
     * Marque comme lu jusqu'à un message donné, pour l'utilisateur courant.
     * Sémantique WhatsApp : marquer le dernier message comme lu.
     */
    #[Route('/api/conversations/{id}/read', name: 'api_messaging_conversation_read', methods: ['PATCH'], requirements: ['id' => '\d+'], priority: 30)]
    public function markRead(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $conversation = $this->em->getRepository(Conversation::class)->find($id);
        if (!$conversation instanceof Conversation) {
            throw new NotFoundHttpException('Conversation introuvable.');
        }
        $row = $this->authorization->findParticipantRow($conversation, $user);
        if ($row === null && !$conversation->getParticipants()->contains($user)) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cette conversation.');
        }

        $data = $request->toArray();
        $lastReadId = isset($data['lastReadMessageId']) ? (int) $data['lastReadMessageId'] : null;

        $qb = $this->em->createQueryBuilder()
            ->update(Message::class, 'm')
            ->set('m.statut', ':lu')
            ->where('m.conversation = :conv')
            ->andWhere('m.expediteur != :user')
            ->andWhere('m.statut != :planifie')
            ->setParameter('lu', Message::STATUT_LU)
            ->setParameter('planifie', Message::STATUT_PLANIFIE)
            ->setParameter('conv', $conversation)
            ->setParameter('user', $user);
        if ($lastReadId !== null) {
            $qb->andWhere('m.id <= :lastId')->setParameter('lastId', $lastReadId);
        }
        $marked = (int) $qb->getQuery()->execute();

        $now = new \DateTimeImmutable();
        if ($row !== null) {
            $row->setLastReadAt($now);
            if ($lastReadId !== null) {
                $last = $this->em->getRepository(Message::class)->find($lastReadId);
                if ($last instanceof Message) {
                    $row->setLastReadMessage($last);
                }
            }
        }

        // Reçus de lecture par destinataire.
        $unread = $this->em->getRepository(MessageReceipt::class)->createQueryBuilder('r')
            ->where('r.user = :user')
            ->andWhere('r.statut = :livre')
            ->setParameter('user', $user)
            ->setParameter('livre', MessageReceipt::STATUT_LIVRE)
            ->getQuery()
            ->getResult();
        foreach ($unread as $receipt) {
            if ($receipt instanceof MessageReceipt && $receipt->getMessage()?->getConversation() === $conversation) {
                $receipt->setStatut(MessageReceipt::STATUT_LU)->setDate($now);
            }
        }

        // Les notifications « message reçu » de cette conversation deviennent
        // obsolètes : on les marque lues pour que les compteurs restent justes.
        $notificationMarkedCount = 0;
        foreach ($this->notificationRepository->findUnreadMessageNotificationsForConversation($user, $conversation) as $notification) {
            $notification->setReadAt($now);
            $notificationMarkedCount++;
        }

        $this->em->flush();

        // Accusé de lecture vers l'expéditeur du dernier message lu.
        if ($lastReadId !== null) {
            $last = $this->em->getRepository(Message::class)->find($lastReadId);
            if ($last instanceof Message && $last->getExpediteur() !== null) {
                $this->alerts->read($last, $user);
                $this->bus->dispatch(new WebSocketNotification(
                    event: 'message_read',
                    payload: [
                        'conversationId' => (string) $conversation->getId(),
                        'messageId' => $last->getId(),
                        'uuid' => $last->getUuid(),
                        'userId' => (string) $user->getId(),
                        'statut' => Message::STATUT_LU,
                    ],
                    targetUserIds: [(string) $last->getExpediteur()->getId()],
                ));
            }
        }

        return new JsonResponse([
            'conversationId' => $id,
            'markedCount' => $marked,
            'notificationMarkedCount' => $notificationMarkedCount,
            'lastReadAt' => $now->format('c'),
        ]);
    }

    /**
     * Accusé de livraison confirmé par le client destinataire.
     * C’est ce signal qui fait passer le message de « envoyé » (une barre)
     * à « livré » (deux barres) chez l’expéditeur.
     */
    #[Route('/api/messages/{id}/delivered', name: 'api_messaging_message_delivered', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function markDelivered(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id, $user);

        $sender = $message->getExpediteur();
        if ($sender !== null && (string) $sender->getId() === (string) $user->getId()) {
            return new JsonResponse(['ok' => true, 'statut' => $message->getStatut()]);
        }

        $now = new \DateTimeImmutable();
        $existing = $this->em->getRepository(MessageReceipt::class)->findOneBy([
            'message' => $message,
            'user' => $user,
            'statut' => MessageReceipt::STATUT_LIVRE,
        ]);
        if (!$existing instanceof MessageReceipt) {
            $receipt = (new MessageReceipt())
                ->setMessage($message)
                ->setUser($user)
                ->setStatut(MessageReceipt::STATUT_LIVRE)
                ->setDate($now);
            $this->em->persist($receipt);
        }

        if ($message->getStatut() === Message::STATUT_ENVOYE) {
            $message->setStatut(Message::STATUT_LIVRE);
        }
        $this->em->flush();

        if ($sender !== null) {
            $this->bus->dispatch(new WebSocketNotification(
                event: 'message_delivered',
                payload: [
                    'id' => $message->getId(),
                    'messageId' => $message->getId(),
                    'uuid' => $message->getUuid(),
                    'conversationId' => (string) ($message->getConversation()?->getId() ?? ''),
                    'userId' => (string) $user->getId(),
                    'statut' => Message::STATUT_LIVRE,
                ],
                targetUserIds: [(string) $sender->getId()],
            ));
        }

        return new JsonResponse(['ok' => true, 'statut' => $message->getStatut()]);
    }

    /**
     * Annule un message planifié avant son envoi.
     * Seul l'expéditeur peut annuler son propre envoi planifié.
     */
    #[Route('/api/messages/{id}/schedule/cancel', name: 'api_messaging_message_schedule_cancel', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function cancelScheduled(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id, $user);
        if ((string) ($message->getExpediteur()?->getId() ?? '') !== (string) $user->getId()) {
            throw new AccessDeniedHttpException('Seul l’expéditeur peut annuler un envoi planifié.');
        }
        if ($message->getStatut() !== Message::STATUT_PLANIFIE) {
            throw new BadRequestHttpException('Ce message n’est pas planifié.');
        }

        // ?series=1 : annule TOUTES les occurrences encore en attente de la
        // même série récurrente (diffusion programmée), pas seulement celle-ci.
        if ($request->query->getBoolean('series')) {
            $seriesId = (string) (($message->getPayload() ?? [])['recurrence']['seriesId'] ?? '');
            if ($seriesId === '') {
                throw new BadRequestHttpException('Cette diffusion n’est pas récurrente.');
            }
            $conversation = $message->getConversation();
            $pending = $conversation instanceof Conversation
                ? $this->em->getRepository(Message::class)->createQueryBuilder('m')
                    ->where('m.conversation = :conv')
                    ->andWhere('m.statut = :statut')
                    ->setParameter('conv', $conversation)
                    ->setParameter('statut', Message::STATUT_PLANIFIE)
                    ->getQuery()->getResult()
                : [];
            $cancelled = 0;
            foreach ($pending as $candidate) {
                if (!$candidate instanceof Message) continue;
                $rec = ($candidate->getPayload() ?? [])['recurrence'] ?? null;
                if (!\is_array($rec) || (string) ($rec['seriesId'] ?? '') !== $seriesId) continue;
                $this->cancelOneScheduled($candidate, $user);
                $cancelled++;
            }
            $this->em->flush();

            return new JsonResponse(['ok' => true, 'cancelled' => $cancelled]);
        }

        $this->cancelOneScheduled($message, $user);
        $this->em->flush();

        return new JsonResponse(['ok' => true, 'statut' => Message::STATUT_ENVOYE]);
    }

    /** Marque un envoi planifié comme annulé et prévient son auteur. */
    private function cancelOneScheduled(Message $message, User $user): void
    {
        $conversation = $message->getConversation();
        $message->setSupprimePourTousAt(new \DateTimeImmutable());
        $message->setStatut(Message::STATUT_ENVOYE);
        $message->setPlanifiePour(null);
        $message->setContenu('Message supprimé');
        $message->setMedia(null);
        $payload = $message->getPayload() ?? [];
        $payload['scheduledCancelled'] = true;
        $message->setPayload($payload);

        if ($conversation instanceof Conversation) {
            $this->bus->dispatch(new WebSocketNotification(
                event: 'message.deleted',
                payload: [
                    'id' => $message->getId(),
                    'messageId' => $message->getId(),
                    'uuid' => $message->getUuid(),
                    'conversationId' => (string) $conversation->getId(),
                    'mode' => 'pour_tous',
                    'supprimePourTousAt' => $message->getSupprimePourTousAt()?->format('c'),
                    'scheduledCancelled' => true,
                ],
                targetUserIds: [(string) $user->getId()],
            ));
        }
    }

    /** Ajoute ou retire une réaction à un message. */
    #[Route('/api/messages/{id}/react', name: 'api_messaging_message_react', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function react(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id, $user);
        $data = $request->toArray();
        $emoji = trim((string) ($data['emoji'] ?? ''));
        if ($emoji === '' || mb_strlen($emoji) > 8) {
            throw new BadRequestHttpException('Émoji invalide.');
        }
        if (in_array($message->getTypeMessage(), [Message::TYPE_SYSTEME, Message::TYPE_APPEL], true)) {
            throw new BadRequestHttpException('Ce type de message ne peut pas recevoir de réaction.');
        }

        $repo = $this->em->getRepository(Reaction::class);
        $existing = $repo->findOneBy(['message' => $message, 'user' => $user]);
        $action = 'ajout';
        if ($existing instanceof Reaction && $existing->getEmoji() === $emoji) {
            $this->em->remove($existing);
            $action = 'retrait';
        } elseif ($existing instanceof Reaction) {
            $existing->setEmoji($emoji);
        } else {
            $reaction = (new Reaction())->setMessage($message)->setUser($user)->setEmoji($emoji);
            $message->addReaction($reaction);
            $this->em->persist($reaction);
        }
        $this->em->flush();

        $this->broadcastToConversation($message, 'message.reaction', [
            'messageId' => $id,
            'conversationId' => (string) $message->getConversation()?->getId(),
            'userId' => (string) $user->getId(),
            'emoji' => $emoji,
            'action' => $action,
        ]);
        if ($action === 'ajout') {
            $this->notifyOthers($message, $user, fn (User $recipient) => $this->alerts->reaction($message, $user, $emoji, $recipient));
        }

        return new JsonResponse(['ok' => true, 'action' => $action, 'emoji' => $emoji]);
    }

    /** Signale un message à la modération. */
    #[Route('/api/messages/{id}/report', name: 'api_messaging_message_report', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function report(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id, $user);
        $reason = trim((string) ($request->toArray()['reason'] ?? ''));
        if ($reason === '') {
            throw new BadRequestHttpException('Motif requis.');
        }
        $payload = $message->getPayload() ?? [];
        $reports = $payload['reports'] ?? [];
        if (!\is_array($reports)) { $reports = []; }
        $reports[] = [
            'userId' => (string) $user->getId(),
            'reason' => mb_substr($reason, 0, 200),
            'at' => (new \DateTimeImmutable())->format(\DATE_ATOM),
        ];
        $payload['reports'] = $reports;
        $message->setPayload($payload);
        $this->em->flush();

        return new JsonResponse(['ok' => true]);
    }

    /** Épingle un message dans la conversation pour une durée choisie. */
    #[Route('/api/messages/{id}/pin', name: 'api_messaging_message_pin', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function pin(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id, $user);
        $duree = (string) ($request->toArray()['duree'] ?? '7j');
        if (!\in_array($duree, ['24h', '7j', 'always'], true)) {
            throw new BadRequestHttpException('Durée d’épinglage invalide.');
        }
        $now = new \DateTimeImmutable();
        $until = match ($duree) {
            '24h' => $now->modify('+24 hours'),
            '7j' => $now->modify('+7 days'),
            default => null,
        };
        $message->setPineAt($now)->setPinUntil($until);
        $this->em->flush();

        $this->broadcastToConversation($message, 'message.pinned', [
            'messageId' => $id,
            'conversationId' => (string) $message->getConversation()?->getId(),
            'duree' => $duree,
            'pineAt' => $now->format(\DATE_ATOM),
            'pinUntil' => $until?->format(\DATE_ATOM),
        ]);
        $this->notifyOthers($message, $user, fn (User $recipient) => $this->alerts->pin($message, $user, $duree, $recipient));

        return new JsonResponse([
            'epingle' => true,
            'duree' => $duree,
            'pineAt' => $now->format(\DATE_ATOM),
            'pinUntil' => $until?->format(\DATE_ATOM),
        ]);
    }

    /** Détache un message épinglé. */
    #[Route('/api/messages/{id}/pin', name: 'api_messaging_message_unpin', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function unpin(int $id): JsonResponse
    {
        $message = $this->findMessage($id, $this->requireUser());
        $message->setPineAt(null)->setPinUntil(null);
        $this->em->flush();
        $this->broadcastToConversation($message, 'message.unpinned', [
            'messageId' => $id,
            'conversationId' => (string) $message->getConversation()?->getId(),
        ]);
        return new JsonResponse(['epingle' => false]);
    }

    /** Édite un message texte dans les 15 minutes suivant l'envoi. */
    #[Route('/api/messages/{id}', name: 'api_messaging_message_edit', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function edit(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id, $user);
        if ((string) ($message->getExpediteur()?->getId() ?? '') !== (string) $user->getId()) {
            throw new AccessDeniedHttpException('Seul l’expéditeur peut modifier un message.');
        }
        if ($message->getTypeMessage() !== Message::TYPE_TEXTE) {
            throw new BadRequestHttpException('Seuls les messages texte peuvent être modifiés.');
        }
        $limit = new \DateTimeImmutable('-' . self::EDIT_WINDOW_MINUTES . ' minutes');
        if ($message->getCreatedAt() < $limit) {
            throw new BadRequestHttpException('Le délai de modification est dépassé.');
        }

        $data = $request->toArray();
        $contenu = trim((string) ($data['contenu'] ?? ''));
        if ($contenu === '' || mb_strlen($contenu) > 10000) {
            throw new BadRequestHttpException('Contenu invalide.');
        }

        $history = (new MessageEditHistory())
            ->setMessage($message)
            ->setAncienContenu((string) $message->getContenu());
        $this->em->persist($history);
        $message->setContenu($contenu)->setEstModifie(true)->setModifieAt(new \DateTimeImmutable());
        $this->em->flush();

        $this->broadcastToConversation($message, 'message.edited', [
            'id' => $id,
            'uuid' => $message->getUuid(),
            'conversationId' => (string) $message->getConversation()?->getId(),
            'contenu' => $contenu,
            'modifieAt' => $message->getModifieAt()?->format('c'),
        ]);
        $this->notifyOthers($message, $user, fn (User $recipient) => $this->alerts->edited($message, $user, $recipient));

        return new JsonResponse(['ok' => true, 'contenu' => $contenu]);
    }

    /** Supprime un message pour soi ou pour tous. */
    #[Route('/api/messages/{id}', name: 'api_messaging_message_delete', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function delete(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id, $user);
        $mode = $request->query->get('mode', 'pour_moi');

        if ($mode === 'pour_moi') {
            $existing = $this->em->getRepository(MessageDeletion::class)->findOneBy(['message' => $message, 'user' => $user]);
            if (!$existing instanceof MessageDeletion) {
                $deletion = (new MessageDeletion())->setMessage($message)->setUser($user);
                $this->em->persist($deletion);
                $this->em->flush();
            }

            return new JsonResponse(['ok' => true, 'mode' => 'pour_moi']);
        }

        if ($mode !== 'pour_tous') {
            throw new BadRequestHttpException('Mode de suppression inconnu.');
        }
        if ((string) ($message->getExpediteur()?->getId() ?? '') !== (string) $user->getId()) {
            throw new AccessDeniedHttpException('Seul l’expéditeur peut supprimer pour tous.');
        }
        if (in_array($message->getTypeMessage(), [Message::TYPE_SYSTEME, Message::TYPE_APPEL], true)) {
            throw new BadRequestHttpException('Ce message ne peut pas être supprimé pour tous.');
        }

        // Comportement WhatsApp : suppression définitive pour tout le monde
        // uniquement tant que le message n'a pas été délivré. Une fois remis
        // à un destinataire, seul le retrait local reste possible.
        $delivered = $this->em->getRepository(\App\Entity\MessageReceipt::class)->findOneBy(['message' => $message]);
        if ($delivered instanceof \App\Entity\MessageReceipt || $message->getStatut() !== Message::STATUT_ENVOYE) {
            throw new BadRequestHttpException(
                'Ce message a déjà été délivré. Vous pouvez uniquement le supprimer pour vous.'
            );
        }
        $limit = new \DateTimeImmutable('-' . self::DELETE_ALL_WINDOW_HOURS . ' hours');
        if ($message->getCreatedAt() < $limit) {
            throw new BadRequestHttpException('Le délai de suppression est dépassé.');
        }

        $now = new \DateTimeImmutable();
        $message->setSupprimePourTousAt($now)->setContenu('Message supprimé');
        $media = $message->getMedia();
        if ($media !== null) {
            $message->setMedia(null);
        }

        $audit = (new AuditLog())
            ->setActeur($user)
            ->setConversation($message->getConversation())
            ->setAction(AuditLog::ACTION_SUPPRESSION_TOTALE)
            ->setMotif('Suppression pour tous d’un message')
            ->setIp($request->getClientIp());
        $this->em->persist($audit);
        $this->em->flush();

        $this->broadcastToConversation($message, 'message.deleted', [
            'id' => $id,
            'uuid' => $message->getUuid(),
            'conversationId' => (string) $message->getConversation()?->getId(),
            'mode' => 'pour_tous',
            'supprimePourTousAt' => $now->format('c'),
        ]);
        $this->notifyOthers($message, $user, fn (User $recipient) => $this->alerts->deleted($message, $user, $recipient, true));

        return new JsonResponse(['ok' => true, 'mode' => 'pour_tous']);
    }

    /**
     * Retire UNE image d’un album (payload.gallery) sans toucher aux autres.
     * Seul l’expéditeur peut retirer une image pour tout le monde ; les
     * étoiles « par image » sont une préférence locale réindexée côté client.
     */
    #[Route('/api/messages/{id}/gallery/{index}', name: 'api_messaging_message_gallery_remove_item', methods: ['DELETE'], requirements: ['id' => '\d+', 'index' => '\d+'])]
    public function deleteGalleryItem(int $id, int $index, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id, $user);
        if ((string) ($message->getExpediteur()?->getId() ?? '') !== (string) $user->getId()) {
            throw new AccessDeniedHttpException('Seul l’expéditeur peut retirer une image de la galerie.');
        }
        $payload = $message->getPayload() ?? [];
        $gallery = $payload['gallery'] ?? null;
        if (!\is_array($gallery) || $gallery === [] || !isset($gallery[$index])) {
            throw new BadRequestHttpException('Image introuvable dans la galerie.');
        }
        array_splice($gallery, $index, 1);
        $payload['gallery'] = array_values($gallery);
        if ($gallery === []) {
            $message->setSupprimePourTousAt(new \DateTimeImmutable())->setContenu('Message supprimé');
            $message->setMedia(null);
        }
        $message->setPayload($payload)->setEstModifie(true)->setModifieAt(new \DateTimeImmutable());
        $this->em->flush();
        $this->broadcastToConversation($message, 'message.gallery_item_removed', [
            'id' => $id,
            'uuid' => $message->getUuid(),
            'conversationId' => (string) $message->getConversation()?->getId(),
            'index' => $index,
            'remaining' => \count($gallery),
        ]);
        return new JsonResponse(['ok' => true, 'remaining' => \count($gallery)]);
    }

    /** Signalement d'indicateur de frappe, relayé aux autres participants. */
    #[Route('/api/conversations/{id}/typing', name: 'api_messaging_typing', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function typing(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $conversation = $this->em->getRepository(Conversation::class)->find($id);
        if (!$conversation instanceof Conversation || !$conversation->getParticipants()->contains($user)) {
            throw new AccessDeniedHttpException('Conversation non autorisée.');
        }
        $data = $request->toArray();
        $isTyping = (bool) ($data['isTyping'] ?? false);

        $targets = array_values(array_map(
            static fn (User $p): string => (string) $p->getId(),
            array_filter($conversation->getParticipants()->toArray(), static fn (User $p): bool => (string) $p->getId() !== (string) $user->getId()),
        ));
        if ($targets !== []) {
            $this->bus->dispatch(new WebSocketNotification(
                event: 'typing',
                payload: [
                    'conversationId' => (string) $id,
                    'userId' => (string) $user->getId(),
                    'isTyping' => $isTyping,
                ],
                targetUserIds: $targets,
            ));
        }

        return new JsonResponse(['ok' => true]);
    }

    /**
     * Liste paginée des messages d'une conversation pour l'utilisateur courant.
     * Filtre les messages supprimés pour lui et ceux expirés par le minuteur
     * éphémère (l'ancien listing ApiPlatform ne filtrait ni l'un ni l'autre).
     */
    #[Route('/api/messaging/conversations/{id}/messages', name: 'api_messaging_conversation_messages', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function conversationMessages(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $conversation = $this->em->getRepository(Conversation::class)->find($id);
        if (!$conversation instanceof Conversation || !$this->authorization->isParticipant($conversation, $user)) {
            throw new AccessDeniedHttpException('Conversation introuvable.');
        }

        $page = max(1, (int) $request->query->get('page', 1));
        $limit = min(200, max(1, (int) $request->query->get('itemsPerPage', 100)));

        $qb = $this->em->createQueryBuilder()
            ->select('m')
            ->from(Message::class, 'm')
            ->leftJoin('m.expediteur', 'e')
            ->leftJoin('m.media', 'media')
            ->leftJoin('m.messageParent', 'parent')
            ->leftJoin(MessageDeletion::class, 'd', \Doctrine\ORM\Query\Expr\Join::WITH, 'd.message = m AND d.user = :user')
            ->where('m.conversation = :conv')
            ->andWhere('d.id IS NULL')
            ->andWhere('(m.statut != :planifie OR m.expediteur = :user)')
            ->andWhere('(m.supprimePourTousAt IS NULL OR m.expediteur = :user)')
            ->setParameter('conv', $conversation)
            ->setParameter('planifie', Message::STATUT_PLANIFIE)
            ->setParameter('user', $user)
            ->orderBy('m.createdAt', 'DESC')
            ->addOrderBy('m.id', 'DESC')
            ->setFirstResult(($page - 1) * $limit)
            ->setMaxResults($limit);
        // Historique non partagé avec les nouveaux membres : seuls les
        // messages postérieurs à l'arrivée du lecteur sont visibles.
        $readerRow = $this->authorization->findParticipantRow($conversation, $user);
        if (in_array($conversation->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)
            && !$conversation->isShareHistoryNewMembers()
            && $readerRow !== null
            && $readerRow->getJoinedAt() > $conversation->getCreatedAt()) {
            $qb->andWhere('m.createdAt >= :joinedAt')
                ->setParameter('joinedAt', $readerRow->getJoinedAt());
        }
        if ($conversation->getEphemeralSeconds() !== null && $conversation->getEphemeralSeconds() > 0) {
            $qb->andWhere('m.createdAt >= :since')
                ->andWhere('m.createdAt >= :cutoff')
                ->setParameter('since', $conversation->getEphemeralSince() ?? new \DateTimeImmutable('@0'))
                ->setParameter('cutoff', new \DateTimeImmutable('-' . $conversation->getEphemeralSeconds() . ' seconds'));
        }

        $countQb = clone $qb;
        $total = (int) $countQb->select('COUNT(m.id)')->resetDQLPart('orderBy')->setFirstResult(0)->setMaxResults(null)->getQuery()->getSingleScalarResult();
        $messages = $qb->getQuery()->getResult();

        $items = [];
        foreach ($messages as $message) {
            if (!$message instanceof Message) continue;
            $expediteur = $message->getExpediteur();
            $media = $message->getMedia();
            $parent = $message->getMessageParent();
            $parentExpediteur = $parent?->getExpediteur();
            $items[] = [
                'id' => $message->getId(),
                'uuid' => $message->getUuid(),
                'contenu' => $message->getContenu(),
                'statut' => $message->getStatut(),
                'typeMessage' => $message->getTypeMessage(),
                'dureeVoix' => $message->getDureeVoix(),
                'payload' => $message->getPayload(),
                'createdAt' => $message->getCreatedAt()?->format('c'),
                'modifieAt' => $message->getModifieAt()?->format('c'),
                'estModifie' => $message->isEstModifie(),
                'pineAt' => $message->getPineAt()?->format('c'),
                'pinUntil' => $message->getPinUntil()?->format('c'),
                'supprimePourTousAt' => $message->getSupprimePourTousAt()?->format('c'),
                'vuUniqueAt' => $message->getVuUniqueAt()?->format('c'),
                'planifiePour' => $message->getPlanifiePour()?->format('c'),
                'reactionSummary' => $message->getReactionSummary(),
                'expediteur' => [
                    'id' => $expediteur ? (string) $expediteur->getId() : null,
                    'nom' => $expediteur?->getNom(),
                    'prenom' => $expediteur?->getPrenom(),
                    'photoProfil' => $expediteur?->getPhotoProfil(),
                    'telephone' => $expediteur?->getTelephone(),
                ],
                'media' => $media !== null ? [
                    '@id' => $media->getId() ? '/api/media/' . $media->getId() : null,
                    'contentUrl' => $this->isViewOnce($message) ? null : $media->getContentUrl(),
                    'originalName' => $media->getOriginalName(),
                    'mimeType' => $media->getMimeType(),
                    'size' => $media->getSize(),
                    'pages' => $media->getMimeType() === 'application/pdf' ? $this->pdfPageCount($media->getFilePath()) : null,
                ] : null,
                'messageParent' => $parent !== null ? [
                    'id' => $parent->getId(),
                    'contenu' => $parent->getContenu(),
                    'expediteur' => trim((string) ($parentExpediteur?->getPrenom() ?? '') . ' ' . (string) ($parentExpediteur?->getNom() ?? '')) ?: null,
                    'expediteurId' => $parentExpediteur ? (string) $parentExpediteur->getId() : null,
                    'expediteurPhotoProfil' => $parentExpediteur?->getPhotoProfil(),
                    'telephone' => $parentExpediteur?->getTelephone(),
                    // Cible précise d’album (réponse depuis la visionneuse) :
                    // portée par le payload du message enfant.
                    'replyTarget' => ($message->getPayload() ?? [])['replyTarget'] ?? null,
                ] : null,
            ];
        }

        return new JsonResponse(['hydra:member' => $items, 'hydra:totalItems' => $total]);
    }

    private function isViewOnce(Message $message): bool
    {
        $payload = $message->getPayload() ?? [];
        return !empty($payload['viewOnce']);
    }

    private function isViewOnceOpened(Message $message): bool
    {
        $payload = $message->getPayload() ?? [];
        if (empty($payload['viewOnce'])) return false;
        return $message->getVuUniqueAt() !== null
            || !empty($payload['viewOnceOpenedAt'])
            || !empty($payload['viewOnceOpened']);
    }

    /** Nombre approximatif de pages d'un PDF (compte des objets /Type /Page). */
    private function pdfPageCount(?string $path): ?int
    {
        if ($path === null || $path === '') return null;
        $fullPath = str_contains($path, '/var/uploads/media/') || str_starts_with($path, '/')
            ? $path
            : dirname(__DIR__, 3) . '/var/uploads/media/' . $path;
        $content = @file_get_contents($fullPath);
        if ($content === false) return null;
        $count = preg_match_all('/\/Type\s*\/Page\b/', $content);
        return $count > 0 ? $count : null;
    }

    /** Recherche dans les conversations de l'utilisateur. */
    #[Route('/api/messages/search', name: 'api_messaging_search', methods: ['GET'], priority: 10)]
    public function search(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $q = trim((string) $request->query->get('q', ''));
        if (mb_strlen($q) < 2) {
            return new JsonResponse(['items' => []]);
        }
        $conversationId = $request->query->get('conversation');

        $qb = $this->em->createQueryBuilder()
            ->select('m', 'c')
            ->from(Message::class, 'm')
            ->join('m.conversation', 'c')
            ->join('c.participants', 'p')
            ->where('p = :user')
            ->andWhere('LOWER(m.contenu) LIKE :q')
            ->andWhere('m.supprimePourTousAt IS NULL')
            ->setParameter('user', $user)
            ->setParameter('q', '%' . mb_strtolower($q) . '%')
            ->orderBy('m.createdAt', 'DESC')
            ->setMaxResults(50);
        if ($conversationId) {
            $qb->andWhere('c.id = :cid')->setParameter('cid', (int) $conversationId);
        }

        $rows = $qb->getQuery()->getResult();
        $items = array_map(static function (Message $m): array {
            return [
                'id' => $m->getId(),
                'uuid' => $m->getUuid(),
                'contenu' => $m->getContenu(),
                'typeMessage' => $m->getTypeMessage(),
                'createdAt' => $m->getCreatedAt()?->format('c'),
                'conversationId' => (string) $m->getConversation()?->getId(),
                'expediteur' => [
                    'id' => (string) $m->getExpediteur()?->getId(),
                    'nom' => $m->getExpediteur()?->getNom(),
                    'prenom' => $m->getExpediteur()?->getPrenom(),
                ],
            ];
        }, $rows);

        return new JsonResponse(['items' => $items]);
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        return $user;
    }

    private function findMessage(int $id, User $user): Message
    {
        $message = $this->em->getRepository(Message::class)->find($id);
        if (!$message instanceof Message) {
            throw new NotFoundHttpException('Message introuvable.');
        }
        $conversation = $message->getConversation();
        if ($conversation === null
            || (!$conversation->getParticipants()->contains($user) && $this->authorization->findParticipantRow($conversation, $user) === null)) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cette conversation.');
        }

        return $message;
    }

    /** @param callable(User): void $notify */
    private function notifyOthers(Message $message, User $sender, callable $notify): void
    {
        $conversation = $message->getConversation();
        if ($conversation === null) {
            return;
        }
        foreach ($conversation->getParticipants() as $participant) {
            if ($participant instanceof User && (string) $participant->getId() !== (string) $sender->getId()) {
                $notify($participant);
            }
        }
    }

    private function broadcastToConversation(Message $message, string $event, array $payload): void
    {
        $conversation = $message->getConversation();
        if ($conversation === null) {
            return;
        }
        $targets = array_values(array_map(
            static fn (User $p): string => (string) $p->getId(),
            array_filter($conversation->getParticipants()->toArray(), static fn (User $p): bool => (string) $p->getId() !== (string) $message->getExpediteur()?->getId()),
        ));
        if ($targets !== []) {
            $this->bus->dispatch(new WebSocketNotification(event: $event, payload: $payload, targetUserIds: $targets));
        }
    }
}
