<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Conversation;
use App\Entity\Message;
use App\Entity\User;
use App\Message\WebSocketNotification;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Messenger\MessageBusInterface;

/**
 * Libération des messages planifiés à la date et à l'heure choisies.
 *
 * Idempotent : un message déjà libéré (statut différent de PLANIFIE) n'est
 * jamais renvoyé. À planifier toutes les minutes (cron / scheduler) :
 *   php bin/console app:messages:send-scheduled
 */
final class ScheduledMessageService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessageBusInterface $bus,
        private readonly MessagingNotificationService $alerts,
    ) {
    }

    /** Libère tous les messages planifiés échus. Retourne le nombre envoyé. */
    public function sendDue(?\DateTimeImmutable $now = null): int
    {
        $now ??= new \DateTimeImmutable();
        $due = $this->em->getRepository(Message::class)->createQueryBuilder('m')
            ->where('m.statut = :statut')
            ->andWhere('m.planifiePour IS NOT NULL')
            ->andWhere('m.planifiePour <= :now')
            ->orderBy('m.planifiePour', 'ASC')
            ->addOrderBy('m.id', 'ASC')
            ->setParameter('statut', Message::STATUT_PLANIFIE)
            ->setParameter('now', $now)
            ->setMaxResults(500)
            ->getQuery()
            ->getResult();

        $sent = 0;
        foreach ($due as $message) {
            if (!$message instanceof Message) continue;
            try {
                $this->release($message, $now);
                $sent++;
            } catch (\Throwable $e) {
                error_log('MediSecours message planifié: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
            }
        }

        return $sent;
    }

    private function release(Message $message, \DateTimeImmutable $now): void
    {
        $conversation = $message->getConversation();
        $sender = $message->getExpediteur();
        if (!$conversation instanceof Conversation || !$sender instanceof User) {
            $message->setStatut(Message::STATUT_ENVOYE)->setPlanifiePour(null);
            $this->em->flush();
            return;
        }

        $message->setStatut(Message::STATUT_ENVOYE);
        $message->setCreatedAt($now);
        $conversation->setDernierMessage($message)->setUpdatedAt($now);

        foreach ($conversation->getParticipants() as $participant) {
            if ($participant instanceof User && (string) $participant->getId() !== (string) $sender->getId()) {
                try { $this->alerts->messageReceived($message, $participant); } catch (\Throwable) {}
            }
        }

        $this->em->flush();

        $targets = [];
        foreach ($conversation->getParticipants() as $participant) {
            if ($participant instanceof User && (string) $participant->getId() !== (string) $sender->getId()) {
                $targets[] = (string) $participant->getId();
            }
        }
        if ($targets !== []) {
            try {
                $this->bus->dispatch(new WebSocketNotification(
                    event: 'new_message',
                    payload: $this->payload($message, $conversation, $sender),
                    targetUserIds: $targets,
                ));
            } catch (\Throwable) {
            }
        }
        try {
            $this->bus->dispatch(new WebSocketNotification(
                event: 'message_sent',
                payload: [
                    'id' => $message->getId(),
                    'uuid' => $message->getUuid(),
                    'messageId' => $message->getId(),
                    'conversationId' => (string) $conversation->getId(),
                    'statut' => Message::STATUT_ENVOYE,
                    'createdAt' => $message->getCreatedAt()?->format('c'),
                    'scheduled' => true,
                ],
                targetUserIds: [(string) $sender->getId()],
            ));
        } catch (\Throwable) {
        }
    }

    /** @return array<string, mixed> */
    private function payload(Message $message, Conversation $conversation, User $sender): array
    {
        $payload = $message->getPayload() ?? [];
        $payload['scheduled'] = true;
        $payload['scheduledFor'] = $message->getPlanifiePour()?->format(\DATE_ATOM);

        return [
            'id' => $message->getId(),
            'uuid' => $message->getUuid(),
            'contenu' => $message->getContenu(),
            'typeMessage' => $message->getTypeMessage(),
            'statut' => $message->getStatut(),
            'payload' => $payload,
            'createdAt' => $message->getCreatedAt()?->format('c'),
            'expediteur' => [
                'id' => (string) $sender->getId(),
                'nom' => $sender->getNom(),
                'prenom' => $sender->getPrenom(),
                'photoProfil' => $sender->getPhotoProfil(),
                'telephone' => $sender->getTelephone(),
            ],
            'conversation' => '/api/conversations/' . $conversation->getId(),
            'conversationId' => (string) $conversation->getId(),
            'media' => $message->getMedia() ? [
                '@id' => '/api/media_objects/' . $message->getMedia()->getId(),
                'contentUrl' => !empty($payload['viewOnce']) ? null : '/api/media_objects/' . $message->getMedia()->getId() . '/download',
                'originalName' => $message->getMedia()->getOriginalName(),
                'mimeType' => $message->getMedia()->getMimeType(),
                'size' => $message->getMedia()->getSize(),
            ] : null,
            'dureeVoix' => $message->getDureeVoix(),
        ];
    }
}
