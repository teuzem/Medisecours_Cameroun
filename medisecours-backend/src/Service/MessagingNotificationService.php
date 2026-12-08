<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Call;
use App\Entity\Conversation;
use App\Entity\Message;
use App\Entity\User;
use App\Message\WebSocketNotification;
use Symfony\Component\Messenger\MessageBusInterface;

/**
 * Toutes les notifications de messagerie (base + Web Push) passent par ici.
 *
 * Le titre poussé reste celui de la plateforme, comme sur une messagerie
 * moderne : le nom de l'expéditeur et l'aperçu forment le corps, l'url ouvre
 * directement la bonne conversation.
 */
final class MessagingNotificationService
{
    /** Types dont la diffusion dépend du réglage « notifications de messages ». */
    private const MESSAGE_TYPES = [
        'message_received', 'message_mention', 'message_reaction', 'message_pin',
        'message_edited', 'message_deleted', 'message_read', 'group_created',
        'group_member_added', 'poll_voted',
    ];

    /** Types dont l'aperçu dépend du réglage « aperçus des messages ». */
    private const PREVIEW_TYPES = [
        'message_received', 'message_mention', 'message_reaction', 'message_pin',
        'message_edited', 'message_deleted', 'poll_voted',
    ];

    public function __construct(
        private readonly NotificationService $notifications,
        private readonly MessagingSettingsService $settings,
        private readonly MessageBusInterface $bus,
    ) {
    }

    public function messageReceived(Message $message, User $recipient): void
    {
        $sender = $message->getExpediteur();
        $name = $sender ? trim($sender->getPrenom() . ' ' . $sender->getNom()) : '';
        $this->send(
            $recipient,
            'message_received',
            $name !== '' ? 'Message de ' . $name : 'Nouveau message',
            $this->preview($message),
            $this->link($recipient, $message->getConversation()),
            ['tag' => 'message-' . $message->getId(), 'requireInteraction' => false],
            $message->getConversation(),
        );
    }

    public function mention(Message $message, User $recipient): void
    {
        $sender = $message->getExpediteur();
        $name = $sender ? trim($sender->getPrenom() . ' ' . $sender->getNom()) : '';
        $this->send(
            $recipient,
            'message_mention',
            $name !== '' ? $name . ' vous a mentionné' : 'Vous avez été mentionné',
            $this->preview($message),
            $this->link($recipient, $message->getConversation()),
            ['tag' => 'mention-' . $message->getId(), 'requireInteraction' => true],
            $message->getConversation(),
        );
    }

    public function reaction(Message $message, User $sender, string $emoji, User $recipient): void
    {
        $this->send($recipient, 'message_reaction', $sender->getPrenom() . ' a réagi ' . $emoji,
            $this->preview($message), $this->link($recipient, $message->getConversation()),
            ['tag' => 'reaction-' . $message->getId()], $message->getConversation());
    }

    public function pin(Message $message, User $sender, string $duree, User $recipient): void
    {
        $label = $duree === '24h' ? '24 heures' : ($duree === 'always' ? 'toujours' : '7 jours');
        $this->send($recipient, 'message_pinned', $sender->getPrenom() . ' a épinglé un message (' . $label . ')',
            $this->preview($message), $this->link($recipient, $message->getConversation()),
            ['tag' => 'pin-' . $message->getId(), 'requireInteraction' => false], $message->getConversation());
    }

    public function edited(Message $message, User $editor, User $recipient): void
    {
        $this->send($recipient, 'message_edited', $editor->getPrenom() . ' a modifié un message',
            $this->preview($message), $this->link($recipient, $message->getConversation()),
            ['tag' => 'edit-' . $message->getId()], $message->getConversation());
    }

    public function deleted(Message $message, User $deleter, User $recipient, bool $forAll): void
    {
        $this->send($recipient, 'message_deleted',
            $deleter->getPrenom() . ($forAll ? ' a supprimé un message' : ' a retiré un message'),
            $this->preview($message), $this->link($recipient, $message->getConversation()),
            ['tag' => 'delete-' . $message->getId()], $message->getConversation());
    }

    public function read(Message $message, User $reader): void
    {
        $sender = $message->getExpediteur();
        if (!$sender instanceof User || (string) $sender->getId() === (string) $reader->getId()) {
            return;
        }
        $this->send($sender, 'message_read', $reader->getPrenom() . ' a lu votre message',
            $this->preview($message), $this->link($sender, $message->getConversation()),
            ['tag' => 'read-' . $message->getId()], $message->getConversation());
    }

    public function callInitiated(Call $call, User $callee): void
    {
        $caller = $call->getCaller();
        $this->send($callee, 'call_incoming',
            ($caller ? $caller->getPrenom() . ' ' . $caller->getNom() : 'Un membre') . ' vous appelle',
            $call->getKind() === 'VIDEO' ? 'Appel vidéo entrant' : 'Appel audio entrant',
            $this->link($callee, $call->getConversation()),
            ['tag' => 'call-' . $call->getId(), 'requireInteraction' => true]);
    }

    public function callMissed(Call $call, User $recipient): void
    {
        $this->send($recipient, 'call_missed', 'Appel manqué',
            $call->getKind() === 'VIDEO' ? 'Appel vidéo sans réponse' : 'Appel audio sans réponse',
            $this->link($recipient, $call->getConversation()),
            ['tag' => 'call-' . $call->getId(), 'requireInteraction' => true]);
    }

    public function callEnded(Call $call, User $recipient): void
    {
        $this->send($recipient, 'call_ended', 'Appel terminé',
            $call->getDureeSecondes() ? 'Durée : ' . $call->getDureeSecondes() . ' s' : 'Appel terminé',
            $this->link($recipient, $call->getConversation()),
            ['tag' => 'call-end-' . $call->getId()]);
    }

    public function groupCreated(Conversation $conversation, User $creator, User $recipient): void
    {
        $this->send($recipient, 'group_created', $creator->getPrenom() . ' vous a ajouté à un groupe',
            $conversation->getTitre() ?? 'Nouveau groupe',
            $this->link($recipient, $conversation), ['tag' => 'group-' . $conversation->getId()], $conversation);
    }

    public function memberAdded(Conversation $conversation, User $adder, User $recipient): void
    {
        $this->send($recipient, 'group_member_added', $adder->getPrenom() . ' vous a ajouté au groupe',
            $conversation->getTitre() ?? 'Groupe',
            $this->link($recipient, $conversation), ['tag' => 'group-' . $conversation->getId()], $conversation);
    }

    public function pollVoted(Message $message, User $voter, User $recipient): void
    {
        $this->send($recipient, 'poll_voted', $voter->getPrenom() . ' a voté à votre sondage',
            $this->preview($message), $this->link($recipient, $message->getConversation()),
            ['tag' => 'poll-' . $message->getId()], $message->getConversation());
    }

    private function send(User $user, string $type, string $title, string $body, string $link, array $options, ?Conversation $conversation = null): void
    {
        if (in_array($type, self::MESSAGE_TYPES, true) && !$this->settings->notificationsEnabled($user)) {
            return;
        }
        // Mode silencieux de la discussion : aucune notification pour cette
        // conversation (les appels entrants restent signalés, comme WhatsApp).
        if ($conversation !== null && !str_starts_with($type, 'call_')) {
            foreach ($conversation->getParticipantRows() as $row) {
                if ($row->getUser() instanceof User
                    && (string) $row->getUser()->getId() === (string) $user->getId()
                    && $row->isEstMuet()) {
                    return;
                }
            }
        }
        if (in_array($type, self::PREVIEW_TYPES, true) && !$this->settings->previewsEnabled($user)) {
            $body = 'Nouveau message';
        }
        // Best-effort : une notification en échec (table, push…) ne doit
        // jamais faire échouer l'action principale (appel, groupe, message).
        try {
            $this->notifications->create($user, $type, $title, $body, $link, $options);
        } catch (\Throwable) {
        }
        // Temps réel : l'utilisateur connecté reçoit la notification et voit
        // sa liste de discussions se rafraîchir immédiatement (création de
        // groupe, membre ajouté, vote, mention…), comme sur WhatsApp.
        try {
            // Les messages et mentions arrivent déjà en temps réel via
            // l'événement new_message : ne pas les doubler ici.
            if (!in_array($type, ['message_received', 'message_mention'], true)) {
                $this->bus->dispatch(new WebSocketNotification(
                    event: 'notification',
                    payload: [
                        'type' => $type,
                        'title' => $title,
                        'body' => $body,
                        'link' => $link,
                        'conversationId' => $conversation?->getId() !== null ? (string) $conversation->getId() : null,
                    ],
                    targetUserIds: [(string) $user->getId()],
                ));
            }
            if ($conversation !== null && $conversation->getId() !== null) {
                $this->bus->dispatch(new WebSocketNotification(
                    event: 'conversation.updated',
                    payload: ['conversationId' => (string) $conversation->getId()],
                    targetUserIds: [(string) $user->getId()],
                ));
            }
        } catch (\Throwable) {
        }
    }

    private function preview(Message $message): string
    {
        $contenu = trim((string) $message->getContenu());
        if ($contenu !== '') {
            return mb_strlen($contenu) > 180 ? mb_substr($contenu, 0, 179) . '…' : $contenu;
        }

        return match ($message->getTypeMessage()) {
            Message::TYPE_IMAGE => 'Photo',
            Message::TYPE_VIDEO => 'Vidéo',
            Message::TYPE_VOIX => 'Message vocal',
            Message::TYPE_FICHIER => 'Document',
            Message::TYPE_LOCALISATION => 'Position',
            Message::TYPE_CONTACT => 'Contact',
            default => 'Nouveau message',
        };
    }

    private function link(User $user, ?Conversation $conversation): string
    {
        $roles = $user->getRoles();
        $base = match (true) {
            in_array('ROLE_ADMIN', $roles, true) => '/messages',
            in_array('ROLE_MEDECIN', $roles, true) => '/medecin/messages',
            in_array('ROLE_PERSONNEL', $roles, true) => '/personnel/chat',
            in_array('ROLE_ETABLISSEMENT', $roles, true) => '/messages',
            default => '/patient/messages',
        };

        return $conversation ? $base . '?conversation=' . $conversation->getId() : $base;
    }
}
