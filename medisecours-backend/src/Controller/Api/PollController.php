<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Conversation;
use App\Entity\Message;
use App\Entity\PollVote;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Service\MessagingNotificationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Annotation\Route;

/** Sondages dans les conversations de messagerie. */
class PollController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessageBusInterface $bus,
        private readonly MessagingNotificationService $alerts,
    ) {
    }

    #[Route('/api/messages/{id}/poll/vote', name: 'api_message_poll_vote', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function vote(int $id, Request $request): JsonResponse
    {
        $user = $this->user();
        $message = $this->em->getRepository(Message::class)->find($id);
        if (!$message instanceof Message || $message->getTypeMessage() !== Message::TYPE_SONDAGE) {
            throw new NotFoundHttpException('Sondage introuvable.');
        }
        $this->assertParticipant($message, $user);

        $data = $request->toArray();
        $options = $message->getPayload()['options'] ?? [];
        $multiple = (bool) ($message->getPayload()['multiple'] ?? false);
        $requested = $data['option'] ?? -1;
        $indices = is_array($requested) ? array_map('intval', $requested) : [(int) $requested];
        foreach ($indices as $option) {
            if ($option < 0 || $option >= count($options)) {
                throw new BadRequestHttpException('Option invalide.');
            }
        }

        $repo = $this->em->getRepository(PollVote::class);
        $existing = $repo->findBy(['message' => $message, 'user' => $user]);
        $byIndex = [];
        foreach ($existing as $vote) {
            if ($vote instanceof PollVote) $byIndex[$vote->getOptionIndex()] = $vote;
        }
        if ($multiple) {
            // Bascule chaque option demandée, conserve les autres.
            foreach ($indices as $option) {
                if (isset($byIndex[$option])) {
                    $this->em->remove($byIndex[$option]);
                } else {
                    $vote = (new PollVote())->setMessage($message)->setUser($user)->setOptionIndex($option);
                    $this->em->persist($vote);
                }
            }
        } else {
            foreach ($existing as $vote) {
                if ($vote instanceof PollVote) $this->em->remove($vote);
            }
            foreach ($indices as $option) {
                $vote = (new PollVote())->setMessage($message)->setUser($user)->setOptionIndex($option);
                $this->em->persist($vote);
            }
        }
        $this->em->flush();

        $result = $this->results($message, $user);
        $this->broadcast($message, $result);
        $author = $message->getExpediteur();
        if ($author instanceof User && (string) $author->getId() !== (string) $user->getId()) {
            $this->alerts->pollVoted($message, $user, $author);
        }

        return new JsonResponse($result);
    }

    #[Route('/api/messages/{id}/poll/vote', name: 'api_message_poll_unvote', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function unvote(int $id): JsonResponse
    {
        $user = $this->user();
        $message = $this->em->getRepository(Message::class)->find($id);
        if (!$message instanceof Message || $message->getTypeMessage() !== Message::TYPE_SONDAGE) {
            throw new NotFoundHttpException('Sondage introuvable.');
        }
        $this->assertParticipant($message, $user);
        $existing = $this->em->getRepository(PollVote::class)->findOneBy(['message' => $message, 'user' => $user]);
        if ($existing instanceof PollVote) {
            $this->em->remove($existing);
            $this->em->flush();
        }
        $result = $this->results($message, $user);
        $this->broadcast($message, $result);
        $author = $message->getExpediteur();
        if ($author instanceof User && (string) $author->getId() !== (string) $user->getId()) {
            $this->alerts->pollVoted($message, $user, $author);
        }

        return new JsonResponse($result);
    }

    #[Route('/api/messages/{id}/poll/results', name: 'api_message_poll_results', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function getResults(int $id): JsonResponse
    {
        $user = $this->user();
        $message = $this->em->getRepository(Message::class)->find($id);
        if (!$message instanceof Message || $message->getTypeMessage() !== Message::TYPE_SONDAGE) {
            throw new NotFoundHttpException('Sondage introuvable.');
        }
        $this->assertParticipant($message, $user);

        return new JsonResponse($this->results($message, $user));
    }

    /** Détail des votes : qui a voté quoi, pour le bouton « Voir les votes ». */
    #[Route('/api/messages/{id}/poll/voters', name: 'api_message_poll_voters', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function voters(int $id): JsonResponse
    {
        $user = $this->user();
        $message = $this->em->getRepository(Message::class)->find($id);
        if (!$message instanceof Message || $message->getTypeMessage() !== Message::TYPE_SONDAGE) {
            throw new NotFoundHttpException('Sondage introuvable.');
        }
        $this->assertParticipant($message, $user);

        $votes = $this->em->getRepository(PollVote::class)->findBy(['message' => $message], ['createdAt' => 'ASC']);
        $options = $message->getPayload()['options'] ?? [];
        $groups = [];
        foreach ($votes as $vote) {
            if (!$vote instanceof PollVote) continue;
            $idx = $vote->getOptionIndex();
            $voter = $vote->getUser();
            $groups[$idx][] = [
                'id' => (string) $voter?->getId(),
                'nom' => trim(($voter?->getPrenom() ?? '') . ' ' . ($voter?->getNom() ?? '')),
                'photoProfil' => $voter?->getPhotoProfil(),
            ];
        }
        $out = [];
        foreach ($options as $i => $label) {
            $out[] = ['index' => $i, 'label' => $label, 'voters' => $groups[$i] ?? []];
        }

        return new JsonResponse(['messageId' => $id, 'options' => $out]);
    }

    private function results(Message $message, User $user): array
    {
        $options = $message->getPayload()['options'] ?? [];
        $votes = $this->em->getRepository(PollVote::class)->findBy(['message' => $message]);
        $counts = array_fill(0, count($options), 0);
        $mine = [];
        foreach ($votes as $vote) {
            if (!$vote instanceof PollVote) continue;
            $idx = $vote->getOptionIndex();
            if (isset($counts[$idx])) $counts[$idx]++;
            if ((string) ($vote->getUser()?->getId() ?? '') === (string) $user->getId()) $mine[] = $idx;
        }
        $total = array_sum($counts);
        $out = [];
        foreach ($options as $i => $label) {
            $out[] = [
                'index' => $i,
                'label' => $label,
                'votes' => $counts[$i] ?? 0,
                'percentage' => $total > 0 ? (int) round(($counts[$i] / $total) * 100) : 0,
            ];
        }

        return [
            'messageId' => $message->getId(),
            'options' => $out,
            'totalVotes' => $total,
            'myOption' => $mine[0] ?? null,
            'myOptions' => $mine,
        ];
    }

    private function broadcast(Message $message, array $result): void
    {
        $conv = $message->getConversation();
        if (!$conv) return;
        $targets = array_values(array_map(
            static fn (User $u): string => (string) $u->getId(),
            array_filter($conv->getParticipants()->toArray(), static fn (User $u): bool => (string) $u->getId() !== (string) ($message->getExpediteur()?->getId() ?? '')),
        ));
        if ($targets) {
            $this->bus->dispatch(new WebSocketNotification(
                event: 'message.reaction',
                payload: ['_type' => 'poll.updated', 'messageId' => $message->getId(), 'conversationId' => (string) $conv->getId()] + $result,
                targetUserIds: $targets,
            ));
        }
    }

    private function assertParticipant(Message $message, User $user): void
    {
        $conv = $message->getConversation();
        if (!$conv instanceof Conversation || (!$conv->getParticipants()->contains($user))) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cette conversation.');
        }
    }

    private function user(): User
    {
        $u = $this->getUser();
        if (!$u instanceof User) throw new AccessDeniedHttpException('Authentification requise.');
        return $u;
    }
}
