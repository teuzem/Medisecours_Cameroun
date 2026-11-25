<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\Consultation;
use App\Entity\Conversation;
use App\Entity\Medecin;
use App\Entity\Message;
use App\Entity\Patient;
use App\Entity\User;
use App\Entity\ConversationParticipant;
use App\Message\WebSocketNotification;
use App\Repository\ConversationRepository;
use App\Service\MessagingAuthorizationChecker;
use App\Service\NotificationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Messenger\MessageBusInterface;

class MessageProcessor implements ProcessorInterface
{
    public function __construct(
        #[Autowire(service: 'api_platform.doctrine.orm.state.persist_processor')]
        private readonly ProcessorInterface $persistProcessor,
        private readonly Security $security,
        private readonly EntityManagerInterface $em,
        private readonly MessageBusInterface $messageBus,
        private readonly NotificationService $notificationService,
        private readonly ConversationRepository $conversations,
        private readonly MessagingAuthorizationChecker $authorization,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): mixed
    {
        if ($data instanceof Message) {
            $user = $this->security->getUser();

            if (!$user instanceof User) {
                throw new AccessDeniedHttpException('Authentification requise.');
            }
            if (!$user->isActif()) {
                throw new AccessDeniedHttpException('Votre compte ne peut pas envoyer de messages.');
            }

            // Idempotie : un uuid déjà reçu renvoie le message existant au lieu
            // d'en créer un doublon (réconciliation optimiste après reconnexion).
            $uuid = $data->getUuid();
            if ($uuid !== null && $uuid !== '') {
                $existing = $this->em->getRepository(Message::class)->findOneBy(['uuid' => $uuid]);
                if ($existing instanceof Message) {
                    return $existing;
                }
                if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $uuid)) {
                    throw new BadRequestHttpException('Format d’identifiant de message invalide.');
                }
            }

            $data->setExpediteur($user);

            $conversation = $data->getConversation();

            if ($data->getConsultation() instanceof Consultation) {
                $conversation = $this->prepareFromConsultation($data, $data->getConsultation(), $user);
            }

            if (!$conversation instanceof Conversation) {
                throw new BadRequestHttpException('La conversation est obligatoire.');
            }

            if (!$conversation->getParticipants()->contains($user)) {
                throw new AccessDeniedHttpException('Vous ne participez pas à cette conversation.');
            }

            // La conversation doit rester dans un état actif et l'utilisateur
            // doit avoir le droit d'y écrire. Pour les conversations historiques
            // sans ConversationParticipant, le contrôle retombe sur la règle
            // patient + médecin qui les a créées.
            if ($conversation->getParticipantRows()->count() > 0) {
                $decision = $this->authorization->canWrite($conversation, $user);
                if (!$decision['ok']) {
                    throw new AccessDeniedHttpException($decision['motif']);
                }
            } else {
                $participants = $conversation->getParticipants()->toArray();
                $patients = array_values(array_filter($participants, static fn (User $p): bool => $p instanceof Patient));
                if (count($patients) > 1) {
                    throw new AccessDeniedHttpException('La messagerie entre patients est interdite.');
                }
                if (count($participants) !== 2) {
                    throw new BadRequestHttpException('Format de conversation non pris en charge.');
                }
            }

            $media = $data->getMedia();
            if (trim((string) $data->getContenu()) === '' && $media === null) {
                throw new BadRequestHttpException('Un message doit contenir du texte ou un média.');
            }

            if ($media !== null && $media->getUploadedBy() !== $user && !$this->security->isGranted('ROLE_ADMIN')) {
                throw new AccessDeniedHttpException('Vous ne pouvez pas joindre un média téléversé par un autre utilisateur.');
            }

            $parent = $data->getMessageParent();
            if ($parent !== null && $parent->getConversation() !== $conversation) {
                throw new BadRequestHttpException('Le message cité doit appartenir à la même conversation.');
            }

            $data->setConversation($conversation);
            $data->setStatut(Message::STATUT_ENVOYE);

            $conversation->setUpdatedAt(new \DateTimeImmutable());
        }

        $result = $this->persistProcessor->process($data, $operation, $uriVariables, $context);

        if ($result instanceof Message) {
            $conv = $result->getConversation();
            $conv?->setDernierMessage($result);
            foreach ($conv?->getParticipants() ?? [] as $participant) {
                if ($participant !== $result->getExpediteur()) {
                    $messageLink = $participant instanceof Medecin
                        ? '/medecin/messages?conversation=' . $conv?->getId()
                        : '/patient/messages?conversation=' . $conv?->getId();
                    $senderName = trim(sprintf(
                        '%s %s',
                        (string) $result->getExpediteur()?->getPrenom(),
                        (string) $result->getExpediteur()?->getNom(),
                    ));
                    $this->notificationService->create(
                        $participant,
                        'message_received',
                        $senderName !== '' ? 'Message de ' . $senderName : 'Nouveau message',
                        $this->messagePreview($result),
                        $messageLink,
                    );
                }
            }

            // Mentions : notification prioritaire pour chaque membre tagué.
            $payload = $result->getPayload() ?? [];
            $mentionIds = $payload['mentions'] ?? [];
            $mentionAll = !empty($payload['mentionAll']);
            $targets = [];
            if (\is_array($mentionIds)) {
                foreach ($mentionIds as $mentionId) {
                    $target = $this->em->getRepository(User::class)->find((string) $mentionId);
                    if ($target instanceof User && $target !== $result->getExpediteur() && !isset($targets[(string) $target->getId()])) {
                        $targets[(string) $target->getId()] = $target;
                    }
                }
            }
            if ($mentionAll && $conv !== null) {
                foreach ($conv->getParticipants() as $participant) {
                    if ($participant !== $result->getExpediteur() && !isset($targets[(string) $participant->getId()])) {
                        $targets[(string) $participant->getId()] = $participant;
                    }
                }
            }
            if ($targets !== [] && $conv !== null) {
                $senderName = trim(sprintf(
                    '%s %s',
                    (string) $result->getExpediteur()?->getPrenom(),
                    (string) $result->getExpediteur()?->getNom(),
                ));
                foreach ($targets as $target) {
                    $this->notificationService->create(
                        $target,
                        'message_mention',
                        $senderName !== '' ? $senderName . ' vous a mentionné' : 'Vous avez été mentionné',
                        $this->messagePreview($result),
                        ($target instanceof Medecin ? '/medecin/messages?conversation=' : '/patient/messages?conversation=') . $conv->getId(),
                        ['tag' => 'mention-' . $result->getId()],
                    );
                }
            }

            $this->em->flush();
            $this->notifyWebSocket($result);
        }

        return $result;
    }

    private function messagePreview(Message $message): string
    {
        $content = preg_replace('/\s+/u', ' ', trim((string) $message->getContenu())) ?? '';
        if ($content !== '') {
            return mb_strlen($content) > 180
                ? mb_substr($content, 0, 177) . '...'
                : $content;
        }

        return match ($message->getTypeMessage()) {
            Message::TYPE_VOIX => 'Vous avez reçu un message vocal.',
            Message::TYPE_IMAGE => 'Vous avez reçu une image.',
            Message::TYPE_VIDEO => 'Vous avez reçu une vidéo.',
            Message::TYPE_FICHIER => 'Vous avez reçu un fichier.',
            default => 'Vous avez reçu un nouveau message.',
        };
    }

    private function notifyWebSocket(Message $message): void
    {
        $conv = $message->getConversation();
        if (!$conv) return;

        $targetUserIds = array_values(array_map(
            static fn (User $participant): string => (string) $participant->getId(),
            array_filter(
                $conv->getParticipants()->toArray(),
                static fn (User $participant): bool => $participant !== $message->getExpediteur(),
            ),
        ));

        $this->messageBus->dispatch(new WebSocketNotification(
            event: 'new_message',
            payload: [
                'id' => $message->getId(),
                'uuid' => $message->getUuid(),
                'contenu' => $message->getContenu(),
                'typeMessage' => $message->getTypeMessage(),
                'statut' => $message->getStatut(),
                'payload' => $message->getPayload(),
                'messageParent' => $message->getMessageParent() ? [
                    'id' => $message->getMessageParent()->getId(),
                    'contenu' => $message->getMessageParent()->getContenu(),
                    'expediteur' => $message->getMessageParent()->getExpediteur()?->getPrenom(),
                ] : null,
                'createdAt' => $message->getCreatedAt()?->format('c'),
                'expediteur' => [
                    'id' => $message->getExpediteur()?->getId(),
                    'nom' => $message->getExpediteur()?->getNom(),
                    'prenom' => $message->getExpediteur()?->getPrenom(),
                ],
                'conversation' => '/api/conversations/' . $conv->getId(),
                'conversationId' => (string) $conv->getId(),
                'media' => $message->getMedia() ? [
                    '@id' => '/api/media_objects/' . $message->getMedia()->getId(),
                    'contentUrl' => '/api/media_objects/' . $message->getMedia()->getId() . '/download',
                    'originalName' => $message->getMedia()->getOriginalName(),
                    'mimeType' => $message->getMedia()->getMimeType(),
                    'size' => $message->getMedia()->getSize(),
                ] : null,
                'dureeVoix' => $message->getDureeVoix(),
            ],
            targetUserIds: $targetUserIds,
        ));
    }

    private function prepareFromConsultation(Message $message, Consultation $consultation, User $user): ?Conversation
    {
        $patient = $consultation->getPatient();
        $medecin = $consultation->getMedecin();

        if (!$patient instanceof Patient || !$medecin instanceof Medecin) {
            throw new BadRequestHttpException('La consultation doit avoir un patient et un médecin.');
        }

        if ($user !== $patient && $user !== $medecin) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cette consultation.');
        }

        return $this->findOrCreateConversation($patient, $medecin);
    }

    private function findOrCreateConversation(Patient $patient, Medecin $doctor): Conversation
    {
        $pairKey = ConversationRepository::pairKey($patient, $doctor);
        $this->conversations->acquirePairLock($pairKey);

        try {
            $existing = $this->conversations->findOneBy(['pairKey' => $pairKey])
                ?? $this->conversations->findExactParticipants($patient, $doctor);

            if ($existing instanceof Conversation) {
                if ($existing->getPairKey() === null) {
                    $existing->setPairKey($pairKey);
                    $this->em->flush();
                }

                return $existing;
            }

            $conversation = new Conversation();
            $conversation
                ->setType(Conversation::TYPE_DIRECT_SOINS)
                ->addParticipant($patient)
                ->addParticipant($doctor)
                ->setPairKey($pairKey)
                ->setContexteKey('direct|' . $pairKey);
            $this->createParticipantRow($conversation, $patient);
            $this->createParticipantRow($conversation, $doctor);
            $this->em->persist($conversation);
            $this->em->flush();

            return $conversation;
        } finally {
            $this->conversations->releasePairLock($pairKey);
        }
    }

    private function createParticipantRow(Conversation $conversation, User $user): ConversationParticipant
    {
        $row = (new ConversationParticipant())
            ->setConversation($conversation)
            ->setUser($user)
            ->setRole(ConversationParticipant::ROLE_MEMBRE);
        $conversation->addParticipantRow($row);
        $this->em->persist($row);

        return $row;
    }
}
