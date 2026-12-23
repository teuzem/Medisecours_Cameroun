<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Conversation;
use App\Entity\Message;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\State\MessageProcessor;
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
        private readonly MessageProcessor $messageProcessor,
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

        if ($conversation->getType() === Conversation::TYPE_DIFFUSION) {
            // Une liste de diffusion se livre dans la discussion DIRECTE de
            // chaque destinataire : sans cela, un envoi planifié restait
            // coincé dans la liste du créateur.
            try { $this->messageProcessor->deliverBroadcast($message); } catch (\Throwable $e) {
                error_log('MediSecours diffusion planifiée: ' . $e->getMessage());
            }
        } else {
            foreach ($conversation->getParticipants() as $participant) {
                if ($participant instanceof User && (string) $participant->getId() !== (string) $sender->getId()) {
                    try { $this->alerts->messageReceived($message, $participant); } catch (\Throwable) {}
                }
            }
        }

        $this->em->flush();

        // Récurrence : programme l'occurrence suivante (même série) tant que
        // la date de fin ou le nombre d'occurrences ne sont pas atteints.
        try { $this->scheduleNextOccurrence($message, $now); } catch (\Throwable $e) {
            error_log('MediSecours récurrence: ' . $e->getMessage());
        }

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

    /**
     * Programme l'occurrence suivante d'une diffusion récurrente (même
     * série) tant que la date de fin ou le nombre d'occurrences ne sont pas
     * atteints. Le payload JSON porte { freq, seriesId, done, count?, until? }
     * sans aucune migration de schéma.
     */
    private function scheduleNextOccurrence(Message $message, \DateTimeImmutable $sentAt): void
    {
        $payload = $message->getPayload() ?? [];
        $rec = $payload['recurrence'] ?? null;
        if (!\is_array($rec)) return;
        $freq = strtoupper((string) ($rec['freq'] ?? ''));
        if (!\in_array($freq, ['DAILY', 'WEEKLY', 'MONTHLY'], true)) return;

        $done = (int) ($rec['done'] ?? 0) + 1;
        $count = isset($rec['count']) && (int) $rec['count'] > 0 ? (int) $rec['count'] : null;
        $until = !empty($rec['until']) ? new \DateTimeImmutable((string) $rec['until']) : null;
        $base = $message->getPlanifiePour() ?? $sentAt;
        $next = $this->nextOccurrence($base, $freq);
        // Rattrapage : jamais dans le passé (serveur arrêté plusieurs jours).
        $guard = 0;
        while ($next <= $sentAt && $guard < 400) { $next = $this->nextOccurrence($next, $freq); $done++; $guard++; }
        if ($count !== null && $done >= $count) return;
        if ($until !== null && $next > $until) return;

        $seriesId = (string) ($rec['seriesId'] ?? '');
        if ($seriesId === '') {
            $seriesId = bin2hex(random_bytes(8));
            $payload['recurrence'] = ['seriesId' => $seriesId] + $rec;
        }
        $nextPayload = $payload;
        $nextPayload['recurrence'] = array_merge($rec, ['freq' => $freq, 'seriesId' => $seriesId, 'done' => $done]);
        if ($count !== null) $nextPayload['recurrence']['count'] = $count;
        if ($until !== null) $nextPayload['recurrence']['until'] = $until->format(\DATE_ATOM);

        $clone = (new Message())
            ->setConversation($message->getConversation())
            ->setExpediteur($message->getExpediteur())
            ->setContenu($message->getContenu())
            ->setTypeMessage($message->getTypeMessage())
            ->setStatut(Message::STATUT_PLANIFIE)
            ->setMedia($message->getMedia())
            ->setPayload($nextPayload)
            ->setDureeVoix($message->getDureeVoix())
            ->setPlanifiePour($next);
        $this->em->persist($clone);
        $this->em->flush();
    }

    private function nextOccurrence(\DateTimeImmutable $base, string $freq): \DateTimeImmutable
    {
        return match ($freq) {
            'DAILY' => $base->modify('+1 day'),
            'WEEKLY' => $base->modify('+1 week'),
            'MONTHLY' => $this->addOneMonthClamped($base),
            default => $base,
        };
    }

    /** Un mois de plus, jour borné au dernier jour du mois (31 janv. → 28/29 févr.). */
    private function addOneMonthClamped(\DateTimeImmutable $base): \DateTimeImmutable
    {
        $day = (int) $base->format('j');
        $firstOfNext = $base->modify('first day of next month');
        $daysInMonth = (int) $firstOfNext->format('t');

        return $firstOfNext
            ->setDate((int) $firstOfNext->format('Y'), (int) $firstOfNext->format('n'), min($day, $daysInMonth))
            ->setTime((int) $base->format('G'), (int) $base->format('i'), 0);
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
