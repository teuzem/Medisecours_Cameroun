<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Call;
use App\Entity\CallPolicy;
use App\Entity\Conversation;
use App\Entity\Message;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Service\MessagingAuthorizationChecker;
use App\Service\MessagingNotificationService;
use App\Service\MessagingSettingsService;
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

/**
 * Signalisation des appels audio et vidéo. Le backend reste l'autorité : il
 * vérifie la relation de soin et les horaires à chaque étape. Le média circule
 * en pair à pair via WebRTC, la signalisation passe par le WebSocket existant.
 */
class CallController extends AbstractController
{
    private const RING_TIMEOUT_SECONDS = 45;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessagingAuthorizationChecker $authorization,
        private readonly MessageBusInterface $bus,
        private readonly MessagingNotificationService $alerts,
        private readonly SchemaSelfHeal $schemaSelfHeal,
        private readonly MessagingSettingsService $settings,
    ) {
    }

    /** Historique complet des appels de l'utilisateur connecté. */
    #[Route('/api/calls', name: 'api_calls_history', methods: ['GET'])]
    public function history(Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        $page = max(1, (int) $request->query->get('page', 1));
        $limit = min(100, max(1, (int) $request->query->get('itemsPerPage', 50)));
        $qb = $this->em->getRepository(Call::class)->createQueryBuilder('c')
            ->where('c.caller = :me')->orWhere('c.callee = :me')
            ->setParameter('me', $user)
            ->orderBy('c.createdAt', 'DESC')
            ->setFirstResult(($page - 1) * $limit)
            ->setMaxResults($limit);
        $calls = $qb->getQuery()->getResult();

        $items = [];
        foreach ($calls as $call) {
            if (!$call instanceof Call) continue;
            $incoming = (string) ($call->getCallee()?->getId() ?? '') === (string) $user->getId();
            $peer = $incoming ? $call->getCaller() : $call->getCallee();
            $label = $peer ? trim((string) $peer->getPrenom() . ' ' . (string) $peer->getNom()) : '';
            if ($label === '') $label = (string) ($peer?->getTelephone() ?? 'Numéro masqué');
            $items[] = [
                'id' => $call->getId(),
                'conversationId' => $call->getConversation()?->getId(),
                'kind' => $call->getKind(),
                'statut' => $call->getStatut(),
                'issue' => $call->getIssue(),
                'direction' => $incoming ? 'IN' : 'OUT',
                'missed' => $call->getStartedAt() === null && in_array($call->getStatut(), [Call::STATUT_SONNERIE, Call::STATUT_REFUSE, Call::STATUT_MANQUE], true),
                'duree' => $call->getDureeSecondes(),
                'createdAt' => $call->getCreatedAt()?->format('c'),
                'startedAt' => $call->getStartedAt()?->format('c'),
                'roomName' => $call->getRoomName(),
                'peer' => $peer ? [
                    'id' => (string) $peer->getId(),
                    'nom' => $peer->getNom(),
                    'prenom' => $peer->getPrenom(),
                    'telephone' => $peer->getTelephone(),
                    'photoProfil' => $peer->getPhotoProfil(),
                    'displayName' => $label,
                ] : null,
            ];
        }

        return new JsonResponse(['items' => $items, 'page' => $page, 'itemsPerPage' => $limit, 'total' => count($items)]);
    }

    /** Génère un vrai lien Jitsi partageable, pour un appel vocal ou vidéo. */
    #[Route('/api/calls/link', name: 'api_call_link_create', methods: ['POST'])]
    public function createLink(Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }
        $kind = strtoupper(trim((string) ($request->toArray()['kind'] ?? 'VIDEO')));
        if (!in_array($kind, [Call::KIND_AUDIO, Call::KIND_VIDEO], true)) {
            $kind = Call::KIND_VIDEO;
        }
        $roomName = 'MediSecours-link-' . bin2hex(random_bytes(12));
        $origin = $request->headers->get('Origin') ?? '';
        if ($origin !== '' && preg_match('#^https?://#i', $origin)) {
            $base = rtrim($origin, '/');
        } else {
            $configured = trim((string) ($_ENV['APP_FRONTEND_URL'] ?? $_ENV['FRONTEND_URL'] ?? ''));
            $base = $configured !== '' ? rtrim($configured, '/') : rtrim($request->getSchemeAndHttpHost(), '/');
        }
        $url = $base . '/visio?room=' . rawurlencode($roomName) . '&kind=' . $kind;

        return new JsonResponse([
            'roomName' => $roomName,
            'url' => $url,
            'kind' => $kind,
            'organizer' => [
                'id' => (string) $user->getId(),
                'displayName' => trim((string) $user->getPrenom() . ' ' . (string) $user->getNom()),
                'photoProfil' => $user->getPhotoProfil(),
            ],
        ], 201);
    }

    /** initiate : POST /api/calls { conversationId, kind } */
    #[Route('/api/calls', name: 'api_call_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('call.create');
        $caller = $this->requireUser();
        $data = $request->toArray();
        $conversation = $this->em->getRepository(Conversation::class)->find((int) ($data['conversationId'] ?? 0));
        if (!$conversation instanceof Conversation) {
            throw new NotFoundHttpException('Conversation introuvable.');
        }

        $callee = $this->otherParticipant($conversation, $caller);
        if ($callee === null) {
            throw new AccessDeniedHttpException('Participant introuvable.');
        }
        if ($conversation->getParticipants()->count() === 2 && $this->settings->eitherBlocked($caller, $callee)) {
            throw new AccessDeniedHttpException('Ce contact est bloqué.');
        }
        $write = $this->authorization->canWrite($conversation, $caller);
        if (!$write['ok']) {
            throw new AccessDeniedHttpException($write['motif']);
        }
        $callerRow = $this->authorization->findParticipantRow($conversation, $caller);
        if ($callerRow !== null && !$callerRow->isPeutAppeler()) {
            throw new AccessDeniedHttpException('Votre rôle ne permet pas les appels dans cette discussion.');
        }
        if ($conversation->getSos() === null && !$this->isWithinHours($conversation)) {
            throw new BadRequestHttpException('Les appels ne sont pas autorisés en dehors des horaires établis.');
        }

        $kind = strtoupper((string) ($data['kind'] ?? Call::KIND_AUDIO));
        $roomName = 'MediSecours-' . $conversation->getId() . '-' . bin2hex(random_bytes(8));
        $call = (new Call())
            ->setConversation($conversation)
            ->setCaller($caller)
            ->setCallee($callee)
            ->setKind($kind === Call::KIND_VIDEO ? Call::KIND_VIDEO : Call::KIND_AUDIO)
            ->setStatut(Call::STATUT_SONNERIE)
            ->setRoomName($roomName);
        $this->em->persist($call);
        // Flush d'abord : le message d'appel et la signalisation ont besoin
        // du vrai identifiant d'appel (sinon callId null côté client).
        $this->em->flush();

        $this->appendCallMessage($conversation, $caller, 'Appel sortant', [
            'callId' => $call->getId(), 'roomName' => $roomName,
            'kind' => $call->getKind(), 'statut' => Call::STATUT_SONNERIE,
        ]);
        $this->em->flush();
        foreach ($this->callParticipants($call) as $participant) {
            if ((string) $participant->getId() === (string) $caller->getId()) continue;
            try {
                $this->alerts->callInitiated($call, $participant);
            } catch (\Throwable) {
                // La notification est best-effort : elle ne bloque pas l'appel.
            }
            // Ne pas écraser la clé « kind » de signalisation ('offer') :
            // le type d'appel voyage dans « callMode » (voir signal()).
            $this->signal($call, $caller, $participant, 'offer', [
                'callId' => $call->getId(),
                'roomName' => $roomName,
                'callerName' => trim((string) $caller->getPrenom() . ' ' . (string) $caller->getNom()),
                'callerPhotoProfil' => $caller->getPhotoProfil(),
                'sdp' => $data['sdp'] ?? null,
            ]);
        }

        return new JsonResponse(['call' => $this->serialize($call)], 201);
    }

    /** Relaie une offre, une réponse SDP ou un candidat ICE. */
    #[Route('/api/calls/{id}/signal', name: 'api_call_signal', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function signalEndpoint(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $call = $this->findCall($id);
        if (!$this->isCallParticipant($user, $call)) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cet appel.');
        }
        $data = $request->toArray();
        $kind = (string) ($data['kind'] ?? '');
        if (!in_array($kind, ['offer', 'answer', 'ice', 'hangup', 'busy', 'cancel', 'decline'], true)) {
            throw new BadRequestHttpException('Type de signal inconnu.');
        }
        $target = (string) $user->getId() === (string) $call->getCaller()?->getId() ? $call->getCallee() : $call->getCaller();
        $this->signal($call, $user, $target, $kind, [
            'callId' => $call->getId(),
            'roomName' => $call->getRoomName(),
            'sdp' => $data['sdp'] ?? null,
            'candidate' => $data['candidate'] ?? null,
        ]);

        if ($kind === 'hangup') {
            $this->end($call, 'TERMINE');
        }

        return new JsonResponse(['ok' => true]);
    }

    #[Route('/api/calls/{id}/accept', name: 'api_call_accept', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function accept(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $call = $this->findCall($id);
        // Tout participant destinataire peut accepter (appel de groupe inclus).
        if ((string) $user->getId() === (string) $call->getCaller()?->getId() || !$this->isCallParticipant($user, $call)) {
            throw new AccessDeniedHttpException('Seul un destinataire peut accepter.');
        }
        if ($call->getStartedAt() === null) {
            $call->setStartedAt(new \DateTimeImmutable());
        }
        $call->setStatut(Call::STATUT_EN_COURS);
        $this->em->flush();
        // Prévenir tous les autres participants : plus de sonnerie chez eux.
        foreach ($this->callParticipants($call) as $participant) {
            if ((string) $participant->getId() === (string) $user->getId()) continue;
            $this->signal($call, $user, $participant, 'answer', [
                'callId' => $call->getId(),
                'roomName' => $call->getRoomName(),
            ]);
        }

        return new JsonResponse(['call' => $this->serialize($call)]);
    }

    #[Route('/api/calls/{id}/decline', name: 'api_call_decline', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function decline(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $call = $this->findCall($id);
        if ((string) $user->getId() === (string) $call->getCaller()?->getId() || !$this->isCallParticipant($user, $call)) {
            throw new AccessDeniedHttpException('Seul un destinataire peut refuser.');
        }
        $caller = $call->getCaller();
        $isCallee = $call->getCallee() instanceof User
            && (string) $call->getCallee()->getId() === (string) $user->getId();
        if (!$isCallee) {
            // Appel de groupe : un autre participant qui refuse ne termine
            // pas l'appel pour tout le monde, il prévient juste l'appelant.
            if ($caller instanceof User) {
                $this->signal($call, $user, $caller, 'decline', ['callId' => $call->getId()]);
            }
            return new JsonResponse(['call' => $this->serialize($call)]);
        }
        $this->end($call, 'REFUSE');
        if ($caller instanceof User) {
            try {
                $this->alerts->callMissed($call, $caller);
            } catch (\Throwable) {
            }
        }

        return new JsonResponse(['call' => $this->serialize($call)]);
    }

    #[Route('/api/calls/{id}/end', name: 'api_call_end', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function endEndpoint(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $call = $this->findCall($id);
        if (!$this->isCallParticipant($user, $call)) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cet appel.');
        }
        $wasRinging = $call->getStartedAt() === null;
        $this->end($call, 'TERMINE');
        foreach ($this->callParticipants($call) as $target) {
            if ((string) $target->getId() === (string) $user->getId()) continue;
            if ($wasRinging) $this->alerts->callMissed($call, $target);
            else $this->alerts->callEnded($call, $target);
        }

        return new JsonResponse(['call' => $this->serialize($call)]);
    }

    /** Identifiants TURN éphémères pour le client WebRTC. */
    #[Route('/api/calls/turn-credentials', name: 'api_call_turn', methods: ['GET'])]
    public function turnCredentials(): JsonResponse
    {
        $this->requireUser();
        $ttl = (int) ($_ENV['WEBRTC_TURN_TTL'] ?? 3600);
        $username = time() + $ttl;
        $secret = (string) ($_ENV['WEBRTC_TURN_SECRET'] ?? '');
        $credential = $secret !== '' ? base64_encode(hash_hmac('sha1', (string) $username, $secret, true)) : '';

        return new JsonResponse([
            'urls' => array_values(array_filter(array_map('trim', explode(',', (string) ($_ENV['WEBRTC_STUN_URLS'] ?? 'stun:stun.l.google.com:19302'))))),
            'turnUrl' => (string) ($_ENV['WEBRTC_TURN_URL'] ?? ''),
            'username' => (string) $username,
            'credential' => $credential,
            'ttl' => $ttl,
        ]);
    }

    private function end(Call $call, string $issue): void
    {
        // Idempotent : un second /end (timeout des deux côtés, offre tardive…)
        // ne doit ni réécrire le statut ni dupliquer le message d'appel.
        if ($call->getEndedAt() !== null) {
            return;
        }
        $now = new \DateTimeImmutable();
        $call->setStatut($issue === 'REFUSE' ? Call::STATUT_REFUSE : ($call->getStartedAt() === null ? Call::STATUT_MANQUE : Call::STATUT_TERMINE))
            ->setIssue($issue)
            ->setEndedAt($now);
        if ($call->getStartedAt() !== null) {
            $call->setDureeSecondes(max(0, $now->getTimestamp() - $call->getStartedAt()->getTimestamp()));
        }
        $this->em->flush();

        $label = $issue === 'REFUSE' ? 'Appel refusé'
            : ($call->getStartedAt() === null ? 'Appel manqué' : 'Appel de ' . $this->formatDuration($call->getDureeSecondes()));
        $this->appendCallMessage($call->getConversation(), $call->getCaller(), $label, [
            'callId' => $call->getId(),
            'roomName' => $call->getRoomName(),
            'kind' => $call->getKind(),
            'statut' => $call->getStatut(),
            'duree' => $call->getDureeSecondes(),
        ]);
        $this->em->flush();

        if ($call->getCaller() !== null && $call->getCallee() !== null) {
            $this->bus->dispatch(new WebSocketNotification(
                event: 'call.ended',
                payload: [
                    'callId' => $call->getId(),
                    'conversationId' => (string) $call->getConversation()?->getId(),
                    'issue' => $issue,
                    'duree' => $call->getDureeSecondes(),
                ],
                targetUserIds: array_map(static fn (User $user): string => (string) $user->getId(), $this->callParticipants($call)),
            ));
        }
    }

    private function signal(Call $call, User $from, ?User $to, string $kind, array $extra): void
    {
        if ($to === null) {
            return;
        }
        $this->bus->dispatch(new WebSocketNotification(
            event: 'call.signal',
            payload: array_merge([
                'callId' => $call->getId(),
                'conversationId' => (string) $call->getConversation()?->getId(),
                'fromUserId' => (string) $from->getId(),
                'toUserId' => (string) $to->getId(),
                'kind' => $kind,
                'callMode' => $call->getKind(),
            ], $extra),
            targetUserIds: [(string) $to->getId()],
        ));
    }

    private function appendCallMessage(?Conversation $conversation, ?User $author, string $label, array $payload = []): void
    {
        if ($conversation === null || $author === null) {
            return;
        }
        $message = (new Message())
            ->setConversation($conversation)
            ->setExpediteur($author)
            ->setContenu($label)
            ->setStatut(Message::STATUT_ENVOYE)
            ->setTypeMessage(Message::TYPE_APPEL)
            ->setPayload($payload);
        $this->em->persist($message);
        $conversation->setDernierMessage($message)->setUpdatedAt(new \DateTimeImmutable());
    }

    private function isWithinHours(Conversation $conversation): bool
    {
        $centre = $conversation->getEtablissement();
        if ($centre === null) {
            return true;
        }
        $policy = $this->em->getRepository(CallPolicy::class)->findOneBy(['etablissement' => $centre]);
        if ($policy === null) {
            return true;
        }
        $now = new \DateTimeImmutable('Africa/Douala');
        $time = $now->format('H:i');
        $day = strtoupper(substr($now->format('D'), 0, 3));
        $map = ['MON' => 'LUN', 'TUE' => 'MAR', 'WED' => 'MER', 'THU' => 'JEU', 'FRI' => 'VEN', 'SAT' => 'SAM', 'SUN' => 'DIM'];
        $day = $map[$day] ?? $day;

        $jours = (string) ($policy->getJours() ?? '');
        $debut = (string) ($policy->getHeureDebut() ?? '');
        $fin = (string) ($policy->getHeureFin() ?? '');
        if ($jours === '' || $debut === '' || $fin === '') {
            return true;
        }

        return str_contains($jours, $day)
            && $time >= $debut
            && $time <= $fin;
    }

    /** @return User[] Tous les participants de la conversation de l'appel. */
    private function callParticipants(Call $call): array
    {
        $users = [];
        foreach ([$call->getCaller(), $call->getCallee()] as $user) {
            if ($user instanceof User) $users[$user->getId()->toString()] = $user;
        }
        foreach ($call->getConversation()?->getParticipants() ?? [] as $user) {
            if ($user instanceof User) $users[$user->getId()->toString()] = $user;
        }
        return array_values($users);
    }

    private function isCallParticipant(User $user, Call $call): bool
    {
        foreach ($this->callParticipants($call) as $participant) {
            if ($participant->getId()->toString() === $user->getId()->toString()) return true;
        }
        return false;
    }

    private function otherParticipant(Conversation $conversation, User $user): ?User
    {
        foreach ($conversation->getParticipants() as $participant) {
            if ($participant instanceof User && (string) $participant->getId() !== (string) $user->getId()) {
                return $participant;
            }
        }

        return null;
    }

    private function findCall(int $id): Call
    {
        $call = $this->em->getRepository(Call::class)->find($id);
        if (!$call instanceof Call) {
            throw new NotFoundHttpException('Appel introuvable.');
        }

        return $call;
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        return $user;
    }

    private function serialize(Call $call): array
    {
        return [
            'id' => $call->getId(),
            'conversationId' => (string) $call->getConversation()?->getId(),
            'callerId' => (string) $call->getCaller()?->getId(),
            'calleeId' => (string) $call->getCallee()?->getId(),
            'kind' => $call->getKind(),
            'statut' => $call->getStatut(),
            'issue' => $call->getIssue(),
            'duree' => $call->getDureeSecondes(),
            'roomName' => $call->getRoomName(),
        ];
    }

    private function formatDuration(int $seconds): string
    {
        return $seconds >= 60 ? floor($seconds / 60) . ' minute(s)' : $seconds . ' seconde(s)';
    }
}
