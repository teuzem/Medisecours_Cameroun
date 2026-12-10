<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Message;
use App\Entity\Conversation;
use App\Entity\User;
use App\Entity\ViewOnceGrant;
use App\Message\WebSocketNotification;
use App\Service\MessagingAuthorizationChecker;
use App\Service\SchemaSelfHeal;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\ResponseHeaderBag;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Vue unique : ouverture consommée une seule fois, définitivement.
 *
 * Le jeton est généré côté serveur, lié au message, au destinataire et à
 * l'expéditeur, avec une durée de vie courte. Chaque morceau servi est
 * revalidé : consommé ou expiré, le contenu devient inaccessible.
 */
final class ViewOnceController extends AbstractController
{
    private const VIEWABLE_TYPES = [Message::TYPE_IMAGE, Message::TYPE_VIDEO, Message::TYPE_VOIX];
    private const TOKEN_TTL_MINUTES = 10;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessagingAuthorizationChecker $authorization,
        private readonly MessageBusInterface $bus,
        private readonly SchemaSelfHeal $schemaSelfHeal,
    ) {
    }

    /** Consomme l'ouverture : génère le jeton de lecture (une seule fois). */
    #[Route('/api/messages/{id}/view-once/open', name: 'api_message_view_once_open', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function open(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id);
        $this->assertViewableBy($message, $user);

        $payload = $message->getPayload() ?? [];
        if (!empty($payload['viewOnceOpenedAt']) || !empty($payload['viewOnceOpened'])) {
            throw new BadRequestHttpException('Ce média a déjà été ouvert. Il ne peut plus être rouvert.');
        }
        if ($message->getMedia() === null) {
            throw new NotFoundHttpException('Média introuvable.');
        }

        $this->schemaSelfHeal->ensureViewOnceTable();
        $sender = $message->getExpediteur();
        if (!$sender instanceof User) {
            throw new NotFoundHttpException('Expéditeur introuvable.');
        }

        $grant = (new ViewOnceGrant())
            ->setToken(bin2hex(random_bytes(32)))
            ->setMessage($message)
            ->setRecipient($user)
            ->setSender($sender)
            ->setStatut(ViewOnceGrant::STATUT_EN_ATTENTE)
            ->setExpiresAt(new \DateTimeImmutable('+' . self::TOKEN_TTL_MINUTES . ' minutes'))
            ->setStartedAt(new \DateTimeImmutable());
        $this->em->persist($grant);

        $openedAt = new \DateTimeImmutable();
        $payload['viewOnceOpened'] = true;
        $payload['viewOnceOpenedAt'] = $openedAt->format(\DATE_ATOM);
        $message->setPayload($payload)->setVuUniqueAt($openedAt);
        if ($message->getStatut() === Message::STATUT_ENVOYE || $message->getStatut() === Message::STATUT_LIVRE) {
            $message->setStatut(Message::STATUT_LU);
        }
        $this->em->flush();

        $media = $message->getMedia();
        $this->notifyOpened($message, $sender);

        return new JsonResponse([
            'ok' => true,
            'token' => $grant->getToken(),
            'expiresAt' => $grant->getExpiresAt()->format(\DATE_ATOM),
            'mimeType' => $media?->getMimeType(),
            'name' => $media?->getOriginalName(),
            'dureeVoix' => $message->getDureeVoix(),
            'statut' => $message->getStatut(),
        ]);
    }

    /** Brûle immédiatement le jeton (fin de lecture, fermeture, perte de visibilité). */
    #[Route('/api/messages/{id}/view-once/consume', name: 'api_message_view_once_consume', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function consume(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id);
        $token = trim((string) ($request->toArray()['token'] ?? ''));
        $this->consumeGrant($message, $user, $token !== '' ? $token : null);

        return new JsonResponse(['ok' => true]);
    }

    /** Diffuse le média protégé, morceau par morceau, uniquement avec un jeton valide. */
    #[Route('/api/messages/{id}/view-once/content', name: 'api_message_view_once_content', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function content(int $id, Request $request): Response
    {
        $user = $this->requireUser();
        $message = $this->findMessage($id);
        $this->assertCanReadContent($message, $user);

        $token = trim((string) $request->query->get('token', ''));
        $grant = $this->validGrant($message, $user, $token);
        if (!$grant instanceof ViewOnceGrant) {
            throw new AccessDeniedHttpException('Accès refusé. Ce média a déjà été ouvert ou le jeton a expiré.');
        }

        $media = $message->getMedia();
        if ($media === null || $media->getFilePath() === null || basename((string) $media->getFilePath()) !== $media->getFilePath()) {
            throw new NotFoundHttpException('Fichier introuvable.');
        }

        $path = dirname(__DIR__, 3) . '/var/uploads/media/' . $media->getFilePath();
        $data = $media->getData();
        if (($data === null || $data === '') && !is_file($path)) {
            throw new NotFoundHttpException('Fichier introuvable.');
        }

        $mimeType = $media->getMimeType() ?? 'application/octet-stream';
        $disposition = (str_starts_with($mimeType, 'image/') || str_starts_with($mimeType, 'video/') || str_starts_with($mimeType, 'audio/'))
            ? ResponseHeaderBag::DISPOSITION_INLINE
            : ResponseHeaderBag::DISPOSITION_ATTACHMENT;

        if ($data !== null && $data !== '') {
            $response = new Response($data);
            $response->headers->set('Content-Type', $mimeType);
            $response->headers->set('Content-Disposition', $response->headers->makeDisposition($disposition, $media->getOriginalName() ?? 'media', 'media'));
        } else {
            $response = new BinaryFileResponse($path);
            $response->headers->set('Content-Type', $mimeType);
            $response->headers->set('Content-Disposition', $response->headers->makeDisposition($disposition, $media->getOriginalName() ?? 'media', 'media'));
            $response->headers->set('Accept-Ranges', 'bytes');
            $response->prepare($request);
        }
        $response->headers->set('Cache-Control', 'private, no-store, max-age=0');
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('Content-Security-Policy', "default-src 'none'; sandbox");
        $response->headers->set('X-MediSecours-View-Once', '1');

        return $response;
    }

    private function assertViewableBy(Message $message, User $user): void
    {
        if (!\in_array($message->getTypeMessage(), self::VIEWABLE_TYPES, true)) {
            throw new BadRequestHttpException('Seuls les images, vidéos et messages vocaux peuvent être en vue unique.');
        }
        $payload = $message->getPayload() ?? [];
        if (empty($payload['viewOnce'])) {
            throw new BadRequestHttpException('Ce média n’est pas en vue unique.');
        }
        if ((string) ($message->getExpediteur()?->getId() ?? '') === (string) $user->getId()) {
            throw new AccessDeniedHttpException('L’expéditeur ne peut pas rouvrir un média en vue unique.');
        }
        $conversation = $message->getConversation();
        if (!$conversation instanceof Conversation || !$this->authorization->isParticipant($conversation, $user)) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cette discussion.');
        }
        if ($message->getVuUniqueAt() !== null || !empty($payload['viewOnceOpenedAt']) || !empty($payload['viewOnceOpened'])) {
            throw new AccessDeniedHttpException('Ce média a déjà été ouvert. Il ne peut plus être rouvert.');
        }
    }

    private function assertCanReadContent(Message $message, User $user): void
    {
        if (!\in_array($message->getTypeMessage(), self::VIEWABLE_TYPES, true)) {
            throw new BadRequestHttpException('Seuls les images, vidéos et messages vocaux peuvent être en vue unique.');
        }
        $payload = $message->getPayload() ?? [];
        if (empty($payload['viewOnce'])) {
            throw new BadRequestHttpException('Ce média n’est pas en vue unique.');
        }
        if ((string) ($message->getExpediteur()?->getId() ?? '') === (string) $user->getId()) {
            throw new AccessDeniedHttpException('L’expéditeur ne peut pas rouvrir un média en vue unique.');
        }
        $conversation = $message->getConversation();
        if (!$conversation instanceof Conversation || !$this->authorization->isParticipant($conversation, $user)) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cette discussion.');
        }
    }

    private function validGrant(Message $message, User $user, string $token): ?ViewOnceGrant
    {
        if ($token === '') return null;
        $this->schemaSelfHeal->ensureViewOnceTable();
        $grant = $this->em->getRepository(ViewOnceGrant::class)->findOneBy(['token' => $token]);
        if (!$grant instanceof ViewOnceGrant) return null;
        if ((string) ($grant->getMessage()?->getId() ?? '') !== (string) $message->getId()) return null;
        if ((string) ($grant->getRecipient()?->getId() ?? '') !== (string) $user->getId()) return null;
        if ($grant->getStatut() !== ViewOnceGrant::STATUT_EN_ATTENTE) return null;
        if ($grant->getExpiresAt() < new \DateTimeImmutable()) {
            $grant->setStatut(ViewOnceGrant::STATUT_EXPIRE);
            $this->em->flush();
            return null;
        }
        return $grant;
    }

    private function consumeGrant(Message $message, User $user, ?string $token): void
    {
        $this->schemaSelfHeal->ensureViewOnceTable();
        $qb = $this->em->getRepository(ViewOnceGrant::class)->createQueryBuilder('g')
            ->where('g.message = :message')
            ->andWhere('g.recipient = :user')
            ->andWhere('g.statut = :statut')
            ->setParameter('message', $message)
            ->setParameter('user', $user)
            ->setParameter('statut', ViewOnceGrant::STATUT_EN_ATTENTE);
        if ($token !== null && $token !== '') {
            $qb->andWhere('g.token = :token')->setParameter('token', $token);
        }
        foreach ($qb->getQuery()->getResult() as $grant) {
            if ($grant instanceof ViewOnceGrant) {
                $grant->setStatut(ViewOnceGrant::STATUT_CONSOMME)
                    ->setConsumedAt(new \DateTimeImmutable());
            }
        }
        $this->em->flush();
    }

    private function notifyOpened(Message $message, User $sender): void
    {
        try {
            $conversation = $message->getConversation();
            $this->bus->dispatch(new WebSocketNotification(
                event: 'view_once.opened',
                payload: [
                    'messageId' => $message->getId(),
                    'uuid' => $message->getUuid(),
                    'conversationId' => (string) ($conversation?->getId() ?? ''),
                    'statut' => Message::STATUT_LU,
                    'viewOnceOpenedAt' => (new \DateTimeImmutable())->format(\DATE_ATOM),
                    'userId' => (string) ($this->getUser()?->getId() ?? ''),
                ],
                targetUserIds: [(string) $sender->getId()],
            ));
        } catch (\Throwable) {
        }
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) throw new AccessDeniedHttpException('Authentification requise.');
        return $user;
    }

    private function findMessage(int $id): Message
    {
        $message = $this->em->getRepository(Message::class)->find($id);
        if (!$message instanceof Message) throw new NotFoundHttpException('Message introuvable.');
        return $message;
    }
}
