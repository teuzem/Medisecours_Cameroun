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
 * Bulles système des discussions, comme sur WhatsApp : création de groupe,
 * arrivées et départs de membres, promotions, changements de réglages ou de
 * numéro de téléphone. Chaque bulle est persistée puis diffusée en temps
 * réel sur le WebSocket à tous les participants de la discussion.
 */
final class SystemMessageService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessageBusInterface $bus,
    ) {
    }

    public static function displayName(?User $user): string
    {
        if ($user === null) return '';
        return trim((string) $user->getPrenom() . ' ' . (string) $user->getNom());
    }

    /**
     * Ajoute une bulle système à une discussion et la diffuse en temps réel.
     * $payload porte le type d'événement (« kind ») et les données d'affichage.
     */
    public function append(Conversation $conversation, ?User $author, string $contenu, array $payload = []): Message
    {
        $message = (new Message())
            ->setConversation($conversation)
            ->setExpediteur($author)
            ->setContenu($contenu)
            ->setStatut(Message::STATUT_ENVOYE)
            ->setTypeMessage(Message::TYPE_SYSTEME)
            ->setPayload($payload);
        $this->em->persist($message);
        $conversation->setDernierMessage($message)
            ->setUpdatedAt(new \DateTimeImmutable());
        $this->em->flush();

        $targetIds = [];
        foreach ($conversation->getParticipants() as $participant) {
            if ($participant instanceof User && (string) $participant->getId() !== (string) ($author?->getId() ?? '')) {
                $targetIds[] = (string) $participant->getId();
            }
        }
        if ($targetIds !== []) {
            try {
                $this->bus->dispatch(new WebSocketNotification(
                    event: 'new_message',
                    payload: [
                        'id' => $message->getId(),
                        'uuid' => $message->getUuid(),
                        'contenu' => $message->getContenu(),
                        'typeMessage' => $message->getTypeMessage(),
                        'statut' => $message->getStatut(),
                        'payload' => $message->getPayload(),
                        'createdAt' => $message->getCreatedAt()?->format('c'),
                        'expediteur' => $author ? [
                            'id' => (string) $author->getId(),
                            'nom' => $author->getNom(),
                            'prenom' => $author->getPrenom(),
                            'photoProfil' => $author->getPhotoProfil(),
                            'telephone' => $author->getTelephone(),
                        ] : null,
                        'conversation' => '/api/conversations/' . $conversation->getId(),
                        'conversationId' => (string) $conversation->getId(),
                        'media' => null,
                        'dureeVoix' => null,
                    ],
                    targetUserIds: $targetIds,
                ));
            } catch (\Throwable) {
                // Le temps réel ne doit jamais faire échouer l'action.
            }
        }

        return $message;
    }

    /**
     * Annonce un changement de numéro aux groupes et discussions directes
     * de l'utilisateur : « +237 … a changé de numéro de téléphone. »
     */
    public function notifyPhoneChanged(User $user, string $newPhone): void
    {
        $conversations = $this->em->createQueryBuilder()
            ->select('c')
            ->from(Conversation::class, 'c')
            ->innerJoin('c.participants', 'p')
            ->where('p = :user')
            ->setParameter('user', $user)
            ->getQuery()
            ->getResult();

        $phoneLabel = trim($newPhone);
        foreach ($conversations as $conversation) {
            if (!$conversation instanceof Conversation) continue;
            if (!in_array($conversation->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE, Conversation::TYPE_DIRECT_SOINS], true)) {
                continue;
            }
            try {
                $this->append($conversation, $user, $phoneLabel . ' a changé de numéro de téléphone.', [
                    'kind' => 'phone_changed',
                    'userId' => (string) $user->getId(),
                    'userName' => self::displayName($user),
                    'phone' => $phoneLabel,
                ]);
            } catch (\Throwable) {
                continue;
            }
        }
    }
}
