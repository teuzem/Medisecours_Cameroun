<?php

declare(strict_types=1);

namespace App\MessageHandler;

use App\Message\WebSocketNotification;
use App\Entity\Message;
use App\Service\WebSocketNotifier;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Messenger\Attribute\AsMessageHandler;

#[AsMessageHandler]
final class WebSocketNotificationHandler
{
    public function __construct(
        private readonly WebSocketNotifier $wsNotifier,
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    public function __invoke(WebSocketNotification $message): void
    {
        if ($message->isBroadcast()) {
            $this->wsNotifier->broadcast([
                'event' => $message->getEvent(),
                'payload' => $message->getPayload(),
            ]);
        } else {
            $sent = $this->wsNotifier->notifyConversation(
                (string) ($message->getPayload()['conversationId'] ?? ''),
                $message->getEvent(),
                $message->getPayload(),
                $message->getTargetUserIds(),
            );

            // Le statut « livré » exige une confirmation du client destinataire
            // (POST /api/messages/{id}/delivered). La seule tentative WebSocket
            // ci-dessus ne suffit pas : un destinataire hors ligne doit rester
            // à une seule barre chez l’expéditeur.
        }
    }
}
