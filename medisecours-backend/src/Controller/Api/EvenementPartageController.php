<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Conversation;
use App\Entity\EvenementPartage;
use App\Entity\ParticipationEvenement;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Service\MessagingAuthorizationChecker;
use App\Service\NotificationService;
use App\Service\SchemaSelfHeal;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Annotation\Route;

/** Événements partagés dans la messagerie, avec lien et présence des contacts. */
class EvenementPartageController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NotificationService $notifications,
        private readonly SchemaSelfHeal $schemaSelfHeal,
        private readonly MessagingAuthorizationChecker $authorization,
        private readonly MessageBusInterface $bus,
    ) {
    }

    #[Route('/api/evenements', name: 'api_evenements_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('evenement.create');
        $user = $this->requireUser();
        $data = $request->toArray();
        $titre = trim((string) ($data['titre'] ?? ''));
        if ($titre === '' || mb_strlen($titre) > 180) {
            throw new BadRequestHttpException('Le nom de l’événement est obligatoire (180 caractères maximum).');
        }

        $conversation = null;
        if (!empty($data['conversationId'])) {
            $conversation = $this->em->getRepository(Conversation::class)->find((int) $data['conversationId']);
            if (!$conversation instanceof Conversation || !$conversation->getParticipants()->contains($user)) {
                throw new AccessDeniedHttpException('Conversation introuvable.');
            }
            $write = $this->authorization->canWrite($conversation, $user);
            if (!$write['ok']) {
                throw new AccessDeniedHttpException($write['motif']);
            }
        }

        $event = (new EvenementPartage())
            ->setOrganisateur($user)
            ->setConversation($conversation)
            ->setTitre($titre)
            ->setDescription($this->short((string) ($data['description'] ?? ''), 2000))
            ->setDateDebut($this->date($data['dateDebut'] ?? null))
            ->setDateFin($this->date($data['dateFin'] ?? null))
            ->setLieu($this->lieu($data['lieu'] ?? []))
            ->setLienAppel((bool) ($data['lienAppel'] ?? false))
            ->setLienAppelUrl($this->short((string) ($data['lienAppelUrl'] ?? ''), 500) ?: null);
        $this->em->persist($event);
        $this->em->flush();

        return new JsonResponse(['event' => $this->serialize($event, $user)], 201);
    }

    #[Route('/api/evenements/token/{token}', name: 'api_evenements_by_token', methods: ['GET'])]
    public function byToken(string $token): JsonResponse
    {
        $user = $this->requireUser();
        $event = $this->em->getRepository(EvenementPartage::class)->findOneBy(['shareToken' => $token]);
        if (!$event instanceof EvenementPartage) {
            throw new NotFoundHttpException('Événement introuvable.');
        }

        return new JsonResponse(['event' => $this->serialize($event, $user)]);
    }

    #[Route('/api/evenements/{id}/rsvp', name: 'api_evenements_rsvp', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function rsvp(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $event = $this->em->getRepository(EvenementPartage::class)->find($id);
        if (!$event instanceof EvenementPartage) {
            throw new NotFoundHttpException('Événement introuvable.');
        }
        $statut = strtoupper(trim((string) ($request->toArray()['statut'] ?? '')));
        // « AUCUN » (ou vide) = révoquer sa participation, comme WhatsApp
        // quand on retire sa réponse après être devenu indisponible.
        $revoke = $statut === '' || $statut === 'AUCUN';
        if (!$revoke && !in_array($statut, ParticipationEvenement::STATUTS, true)) {
            throw new BadRequestHttpException('Réponse invalide.');
        }
        $eventConversation = $event->getConversation();
        if ($eventConversation instanceof Conversation && !$this->authorization->isParticipant($eventConversation, $user)) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cette discussion.');
        }

        $participation = $this->em->getRepository(ParticipationEvenement::class)->findOneBy(['evenement' => $event, 'user' => $user]);
        if ($revoke) {
            if ($participation instanceof ParticipationEvenement) {
                $this->em->remove($participation);
                $this->em->flush();
            }
        } else {
            if (!$participation instanceof ParticipationEvenement) {
                $participation = (new ParticipationEvenement())->setEvenement($event)->setUser($user);
                $this->em->persist($participation);
            }
            $participation->setStatut($statut);
            $this->em->flush();
        }

        $organizer = $event->getOrganisateur();
        if (!$revoke && $organizer instanceof User && (string) $organizer->getId() !== (string) $user->getId()) {
            $name = trim((string) $user->getPrenom() . ' ' . (string) $user->getNom());
            $this->notifications->create(
                $organizer,
                'event_rsvp',
                'Réponse à votre événement',
                ($name !== '' ? $name : 'Un contact') . ' : ' . $this->label($statut),
                '/evenements?token=' . $event->getShareToken(),
                ['tag' => 'event-rsvp-' . $event->getId()],
            );
        }

        // Temps réel : les cartes d'événement des autres participants se
        // rechargent immédiatement avec les nouveaux compteurs.
        if ($eventConversation instanceof Conversation) {
            $targets = [];
            foreach ($eventConversation->getParticipants() as $participant) {
                if ($participant instanceof User && (string) $participant->getId() !== (string) $user->getId()) {
                    $targets[] = (string) $participant->getId();
                }
            }
            if ($targets !== []) {
                try {
                    $this->bus->dispatch(new WebSocketNotification(
                        event: 'event.updated',
                        payload: [
                            'eventId' => $event->getId(),
                            'conversationId' => (string) $eventConversation->getId(),
                            'shareToken' => $event->getShareToken(),
                        ],
                        targetUserIds: $targets,
                    ));
                } catch (\Throwable) {
                }
            }
        }

        return new JsonResponse(['event' => $this->serialize($event, $user)]);
    }

    /**
     * Retire la réponse d'un participant : l'organisateur peut gérer sa liste,
     * chacun peut retirer la sienne. La carte est diffusée en temps réel.
     */
    #[Route('/api/evenements/{id}/participants/{userId}', name: 'api_evenements_remove_participant', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function removeParticipant(int $id, string $userId): JsonResponse
    {
        $user = $this->requireUser();
        $event = $this->em->getRepository(EvenementPartage::class)->find($id);
        if (!$event instanceof EvenementPartage) {
            throw new NotFoundHttpException('Événement introuvable.');
        }
        $organizer = $event->getOrganisateur();
        $isOrganizer = $organizer instanceof User && (string) $organizer->getId() === (string) $user->getId();
        $isSelf = $userId === (string) $user->getId();
        if (!$isOrganizer && !$isSelf) {
            throw new AccessDeniedHttpException('Seul l’organisateur peut retirer un participant.');
        }
        $target = $this->em->getRepository(User::class)->find($userId);
        if (!$target instanceof User) {
            throw new NotFoundHttpException('Participant introuvable.');
        }
        $row = $this->em->getRepository(ParticipationEvenement::class)->findOneBy(['evenement' => $event, 'user' => $target]);
        if ($row instanceof ParticipationEvenement) {
            $this->em->remove($row);
            $this->em->flush();
        }

        $eventConversation = $event->getConversation();
        if ($eventConversation instanceof Conversation) {
            $targets = [];
            foreach ($eventConversation->getParticipants() as $participant) {
                if ($participant instanceof User && (string) $participant->getId() !== (string) $user->getId()) {
                    $targets[] = (string) $participant->getId();
                }
            }
            if ($targets !== []) {
                try {
                    $this->bus->dispatch(new WebSocketNotification(
                        event: 'event.updated',
                        payload: [
                            'eventId' => $event->getId(),
                            'conversationId' => (string) $eventConversation->getId(),
                            'shareToken' => $event->getShareToken(),
                        ],
                        targetUserIds: $targets,
                    ));
                } catch (\Throwable) {
                }
            }
        }

        return new JsonResponse(['event' => $this->serialize($event, $user)]);
    }

    #[Route('/api/evenements/{id}/rsvp', name: 'api_evenements_rsvp_results', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function responses(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $event = $this->em->getRepository(EvenementPartage::class)->find($id);
        if (!$event instanceof EvenementPartage) {
            throw new NotFoundHttpException('Événement introuvable.');
        }

        return new JsonResponse(['event' => $this->serialize($event, $user)]);
    }

    private function serialize(EvenementPartage $event, User $viewer): array
    {
        $rows = $this->em->getRepository(ParticipationEvenement::class)->findBy(['evenement' => $event]);
        $counts = [ParticipationEvenement::STATUT_OUI => 0, ParticipationEvenement::STATUT_NON => 0, ParticipationEvenement::STATUT_PEUT_ETRE => 0];
        $attendees = [];
        $mine = null;
        foreach ($rows as $row) {
            if (!$row instanceof ParticipationEvenement) continue;
            $statut = $row->getStatut();
            if (isset($counts[$statut])) $counts[$statut]++;
            $participant = $row->getUser();
            if ($participant instanceof User) {
                $attendees[] = [
                    'id' => (string) $participant->getId(),
                    'displayName' => trim((string) $participant->getPrenom() . ' ' . (string) $participant->getNom()),
                    'photoProfil' => $participant->getPhotoProfil(),
                    'statut' => $statut,
                ];
                if ((string) $participant->getId() === (string) $viewer->getId()) $mine = $statut;
            }
        }
        $organizer = $event->getOrganisateur();

        return [
            'id' => $event->getId(),
            'titre' => $event->getTitre(),
            'description' => $event->getDescription(),
            'dateDebut' => $event->getDateDebut()?->format('c'),
            'dateFin' => $event->getDateFin()?->format('c'),
            'lieu' => $event->getLieu(),
            'lienAppel' => $event->isLienAppel(),
            'lienAppelUrl' => $event->getLienAppelUrl(),
            'shareToken' => $event->getShareToken(),
            'shareUrl' => '/evenements?token=' . $event->getShareToken(),
            'conversationId' => $event->getConversation()?->getId(),
            'createdAt' => $event->getCreatedAt()->format('c'),
            'organisateur' => $organizer ? [
                'id' => (string) $organizer->getId(),
                'displayName' => trim((string) $organizer->getPrenom() . ' ' . (string) $organizer->getNom()),
                'photoProfil' => $organizer->getPhotoProfil(),
            ] : null,
            'rsvp' => ['counts' => $counts, 'attendees' => $attendees, 'mine' => $mine],
        ];
    }

    private function label(string $statut): string
    {
        return match ($statut) {
            ParticipationEvenement::STATUT_OUI => 'Présent',
            ParticipationEvenement::STATUT_NON => 'Absent',
            default => 'Peut-être',
        };
    }

    private function date(mixed $value): ?\DateTimeImmutable
    {
        if (!is_string($value) || trim($value) === '') return null;
        try { return new \DateTimeImmutable($value); }
        catch (\Throwable) { return null; }
    }

    private function lieu(mixed $value): array
    {
        if (!is_array($value)) return [];
        return [
            'name' => $this->short((string) ($value['name'] ?? ''), 180),
            'latitude' => (float) ($value['latitude'] ?? 0),
            'longitude' => (float) ($value['longitude'] ?? 0),
            'placeId' => $this->short((string) ($value['placeId'] ?? ''), 190),
            'formattedAddress' => $this->short((string) ($value['formattedAddress'] ?? ''), 250),
        ];
    }

    private function short(string $value, int $max): string
    {
        $value = trim($value);
        return mb_strlen($value) > $max ? mb_substr($value, 0, $max - 1) . '…' : $value;
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }
        return $user;
    }
}
