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
use App\Service\MessagingNotificationService;
use App\Service\MessagingSettingsService;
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
        private readonly MessagingNotificationService $alerts,
        private readonly MessagingSettingsService $messagingSettings,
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

            // Blocage : en conversation directe, un contact bloqué (dans un
            // sens ou dans l'autre) ne peut plus ni envoyer ni recevoir.
            if ($conversation->getParticipants()->count() === 2) {
                foreach ($conversation->getParticipants() as $other) {
                    if ($other instanceof User
                        && (string) $other->getId() !== (string) $user->getId()
                        && $this->messagingSettings->eitherBlocked($user, $other)) {
                        throw new AccessDeniedHttpException('Ce contact est bloqué.');
                    }
                }
            }

            $media = $data->getMedia();
            // Une galerie (payload.gallery non vide) vaut média : un album
            // sans légende est un message valide, comme sur WhatsApp.
            $payloadEarly = $data->getPayload() ?? [];
            $hasGallery = isset($payloadEarly['gallery']) && \is_array($payloadEarly['gallery']) && $payloadEarly['gallery'] !== [];
            if (trim((string) $data->getContenu()) === '' && $media === null && !$hasGallery) {
                throw new BadRequestHttpException('Un message doit contenir du texte ou un média.');
            }

            if ($media !== null && ($media->getUploadedBy() === null || (string) $media->getUploadedBy()->getId() !== (string) $user->getId()) && !$this->security->isGranted('ROLE_ADMIN')) {
                throw new AccessDeniedHttpException('Vous ne pouvez pas joindre un média téléversé par un autre utilisateur.');
            }

            $parent = $data->getMessageParent();
            if ($parent !== null && $parent->getConversation() !== $conversation) {
                throw new BadRequestHttpException('Le message cité doit appartenir à la même conversation.');
            }

            // Vue unique : uniquement un média seul (image, vidéo ou vocal),
            // jamais un document ni une galerie de plusieurs éléments.
            $payload = $data->getPayload() ?? [];
            if (!empty($payload['viewOnce'])) {
                if (!\in_array($data->getTypeMessage(), [Message::TYPE_IMAGE, Message::TYPE_VIDEO, Message::TYPE_VOIX], true)) {
                    throw new BadRequestHttpException('La vue unique ne concerne que les images, vidéos et messages vocaux.');
                }
                if (isset($payload['gallery']) && \is_array($payload['gallery']) && \count($payload['gallery']) > 1) {
                    throw new BadRequestHttpException('La vue unique ne permet qu’un seul média à la fois.');
                }
                if ($media !== null && isset($payload['gallery'])) {
                    throw new BadRequestHttpException('La vue unique ne permet qu’un seul média à la fois.');
                }
            }

            $data->setConversation($conversation);
            $plannedFor = $data->getPlanifiePour();
            $isScheduled = $plannedFor !== null && $plannedFor > new \DateTimeImmutable();
            if (!$isScheduled && $plannedFor !== null) {
                $data->setPlanifiePour(null);
            }
            $data->setStatut($isScheduled ? Message::STATUT_PLANIFIE : Message::STATUT_ENVOYE);

            if (!$isScheduled) {
                $conversation->setUpdatedAt(new \DateTimeImmutable());
            }
        }

        $result = $this->persistProcessor->process($data, $operation, $uriVariables, $context);

        if ($result instanceof Message) {
            if ($result->getStatut() === Message::STATUT_PLANIFIE) {
                return $result;
            }
            $conv = $result->getConversation();
            $conv?->setDernierMessage($result);

            // Une discussion supprimée pour un destinataire réapparaît à un
            // nouveau message (comportement WhatsApp).
            if ($conv !== null) {
                try {
                    $this->em->createQueryBuilder()
                        ->update(ConversationParticipant::class, 'r')
                        ->set('r.hiddenAt', ':hidden')
                        ->where('r.conversation = :conv')
                        ->andWhere('r.user != :me')
                        ->setParameter('hidden', null)
                        ->setParameter('conv', $conv)
                        ->setParameter('me', $result->getExpediteur())
                        ->getQuery()
                        ->execute();
                } catch (\Throwable) {
                    // Best-effort : ne jamais empêcher l'envoi.
                }
            }

            // Un nouveau message peut sortir la discussion des archivées
            // lorsque l'utilisateur a choisi cette option dans ses réglages.
            if ($conv?->getArchiveAt() !== null) {
                foreach ($conv->getParticipants() as $participant) {
                    if ($participant instanceof User && (string) $participant->getId() === (string) $result->getExpediteur()?->getId()) {
                        continue;
                    }
                    if ($this->messagingSettings->restoreArchivedOnNewMessage($participant)) {
                        $conv->setArchiveAt(null);
                        $this->em->flush();
                        break;
                    }
                }
            }

            // Liste de diffusion : le message est livré individuellement dans
            // la discussion directe de chaque destinataire, qui peut alors
            // répondre en privé à l'expéditeur, comme sur WhatsApp.
            if ($conv?->getType() === Conversation::TYPE_DIFFUSION) {
                $this->fanOutBroadcast($result);
            } else {
                foreach ($conv?->getParticipants() ?? [] as $participant) {
                    if ($participant instanceof User && (string) $participant->getId() !== (string) $result->getExpediteur()?->getId()) {
                        $this->alerts->messageReceived($result, $participant);
                    }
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
                foreach ($targets as $target) {
                    $this->alerts->mention($result, $target);
                }
            }

            $this->em->flush();
            $this->notifyWebSocket($result);
        }

        return $result;
    }

    /** Point d'entrée public : les envois planifiés réutilisent la diffusion. */
    public function deliverBroadcast(Message $original): void
    {
        $this->fanOutBroadcast($original);
    }

    /** Recopie un message de liste de diffusion dans chaque discussion directe. */
    private function fanOutBroadcast(Message $original): void
    {
        $conv = $original->getConversation();
        $sender = $original->getExpediteur();
        if ($conv === null || !$sender instanceof User) return;

        foreach ($conv->getParticipants() as $recipient) {
            if (!$recipient instanceof User || (string) $recipient->getId() === (string) $sender->getId() || !$recipient->isActif()) {
                continue;
            }
            try {
                $direct = $this->findOrCreateDirect($sender, $recipient);
                $payload = $original->getPayload() ?? [];
                $payload['broadcastListId'] = $conv->getId();
                $payload['broadcastTitre'] = $conv->getTitre();
                $copy = (new Message())
                    ->setConversation($direct)
                    ->setExpediteur($sender)
                    ->setContenu($original->getContenu())
                    ->setTypeMessage($original->getTypeMessage())
                    ->setStatut(Message::STATUT_ENVOYE)
                    ->setMedia($original->getMedia())
                    ->setPayload($payload)
                    ->setDureeVoix($original->getDureeVoix());
                $this->em->persist($copy);
                $direct->setDernierMessage($copy)->setUpdatedAt(new \DateTimeImmutable());
                $row = $this->authorization->findParticipantRow($direct, $recipient);
                if ($row !== null && $row->getHiddenAt() !== null) {
                    $row->setHiddenAt(null);
                }
                $this->em->flush();
                $this->alerts->messageReceived($copy, $recipient);
                $this->notifyWebSocket($copy);
            } catch (\Throwable $e) {
                // Un destinataire en échec ne bloque pas les autres envois.
                error_log('MediSecours diffusion fanout: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
                continue;
            }
        }
    }

    private function findOrCreateDirect(User $a, User $b): Conversation
    {
        $pairKey = ConversationRepository::pairKey($a, $b);
        $existing = $this->conversations->findOneBy(['pairKey' => $pairKey])
            ?? $this->conversations->findExactParticipants($a, $b);
        if ($existing instanceof Conversation) {
            if ($existing->getPairKey() === null) {
                $existing->setPairKey($pairKey);
            }
            return $existing;
        }

        $conversation = (new Conversation())
            ->setType(Conversation::TYPE_DIRECT_SOINS)
            ->setTitre(trim(($b->getPrenom() ?? '') . ' ' . ($b->getNom() ?? '')))
            ->setPairKey($pairKey)
            ->setContexteKey('direct|' . $pairKey)
            ->setContexteKeyLabel('Discussion')
            ->setShareToken(bin2hex(random_bytes(16)));
        foreach ([$a, $b] as $member) {
            $conversation->addParticipant($member);
            $conversation->addParticipantRow($this->createParticipantRow($conversation, $member));
        }
        $this->em->persist($conversation);
        $this->em->flush();

        return $conversation;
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
                    'expediteur' => trim((string) ($message->getMessageParent()->getExpediteur()?->getPrenom() ?? '') . ' ' . (string) ($message->getMessageParent()->getExpediteur()?->getNom() ?? '')) ?: null,
                    'expediteurId' => $message->getMessageParent()->getExpediteur() ? (string) $message->getMessageParent()->getExpediteur()->getId() : null,
                    'expediteurPhotoProfil' => $message->getMessageParent()->getExpediteur()?->getPhotoProfil(),
                    'telephone' => $message->getMessageParent()->getExpediteur()?->getTelephone(),
                    // Cible précise d’album (réponse depuis la visionneuse) :
                    // portée par le payload du message enfant.
                    'replyTarget' => ($message->getPayload() ?? [])['replyTarget'] ?? null,
                ] : null,
                'createdAt' => $message->getCreatedAt()?->format('c'),
                'expediteur' => [
                    'id' => $message->getExpediteur()?->getId(),
                    'nom' => $message->getExpediteur()?->getNom(),
                    'prenom' => $message->getExpediteur()?->getPrenom(),
                    'photoProfil' => $message->getExpediteur()?->getPhotoProfil(),
                    'telephone' => $message->getExpediteur()?->getTelephone(),
                ],
                'conversation' => '/api/conversations/' . $conv->getId(),
                'conversationId' => (string) $conv->getId(),
                'media' => $message->getMedia() ? [
                    '@id' => '/api/media_objects/' . $message->getMedia()->getId(),
                    'contentUrl' => !empty(($message->getPayload() ?? [])['viewOnce']) ? null : '/api/media_objects/' . $message->getMedia()->getId() . '/download',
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
