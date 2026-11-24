<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\PushSubscription;
use App\Service\WebPushService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Abonnements Web Push (VAPID) des appareils de l'utilisateur.
 *
 * Le frontend enregistre son service worker, demande la permission de
 * notification puis soumet l'abonnement du navigateur. Les rappels santé
 * (CPN, CPON, vaccinations, DPA) sont livrés en push par app:send-rappels
 * et restent affichés jusqu'à interaction (requireInteraction côté
 * navigateur, tag stable par rappel).
 */
#[Route('/api/push')]
#[IsGranted('ROLE_USER')]
class PushController extends AbstractController
{
    public function __construct(
        private readonly \Doctrine\ORM\EntityManagerInterface $em,
        private readonly WebPushService $push,
    ) {
    }

    /** Clé publique VAPID attendue par le navigateur pour s'abonner. */
    #[Route('/vapid-key', name: 'api_push_vapid_key', methods: ['GET'])]
    public function vapidKey(): JsonResponse
    {
        if (!$this->push->isConfigured()) {
            return new JsonResponse(['publicKey' => null, 'configured' => false]);
        }

        return new JsonResponse(['publicKey' => $this->push->vapidPublicKey(), 'configured' => true]);
    }

    /** État de la configuration VAPID et des abonnements enregistrés. */
    #[Route('/status', name: 'api_push_status', methods: ['GET'])]
    public function status(): JsonResponse
    {
        $user = $this->getUser();
        $subscriptions = $this->em->getRepository(PushSubscription::class)->findBy(['user' => $user]);

        return new JsonResponse([
            'configured' => $this->push->isConfigured(),
            'publicKey' => $this->push->isConfigured() ? $this->push->vapidPublicKey() : null,
            'count' => count($subscriptions),
            'subscriptions' => array_map(static function (PushSubscription $subscription): array {
                $endpoint = $subscription->getEndpoint();

                return [
                    'host' => (string) (parse_url($endpoint, PHP_URL_HOST) ?? ''),
                    'lastSuccessAt' => $subscription->getLastSuccessAt()?->format('c'),
                ];
            }, $subscriptions),
        ]);
    }

    /**
     * Envoie une notification de contrôle à tous les appareils abonnés.
     *
     * La réponse indique le nombre d'abonnements chez qui la livraison a
     * réussi et le nombre d'abonnements retirés (endpoint expiré ou clé VAPID
     * remplacée). Aucune donnée de santé n'est incluse dans le message.
     */
    #[Route('/test', name: 'api_push_test', methods: ['POST'])]
    public function test(): JsonResponse
    {
        $user = $this->getUser();
        $subscriptions = $this->em->getRepository(PushSubscription::class)->findBy(['user' => $user]);
        if ($subscriptions === []) {
            return new JsonResponse([
                'error' => 'Aucun appareil abonné. Activez les notifications depuis la page Sécurité.',
                'delivered' => 0,
                'subscriptions' => 0,
            ], Response::HTTP_NOT_FOUND);
        }

        $payload = [
            'title' => 'MediSecours+',
            'body' => 'Notification de contrôle : les notifications push fonctionnent sur cet appareil.',
            'appName' => 'MediSecours+',
            'url' => '/notifications',
            'tag' => 'push-test-' . date('Y-m-d-H-i-s'),
            'requireInteraction' => true,
            'renotify' => true,
        ];

        $delivered = 0;
        $removed = 0;
        $dirty = false;
        foreach ($subscriptions as $subscription) {
            $result = $this->push->send(
                $subscription->getEndpoint(),
                $subscription->getPublicKey(),
                $subscription->getAuthSecret(),
                $payload,
            );
            if ($result['ok']) {
                $delivered++;
                $subscription->setLastSuccessAt(new \DateTimeImmutable());
                $dirty = true;
                continue;
            }
            if ($result['gone']) {
                $this->em->remove($subscription);
                $removed++;
                $dirty = true;
            }
        }
        if ($dirty) {
            $this->em->flush();
        }

        return new JsonResponse([
            'delivered' => $delivered,
            'subscriptions' => count($subscriptions),
            'removed' => $removed,
        ], $delivered > 0 ? Response::HTTP_OK : Response::HTTP_BAD_GATEWAY);
    }

    /** Enregistre (ou met à jour) un abonnement push de l'appareil courant. */
    #[Route('/subscriptions', name: 'api_push_subscribe', methods: ['POST'])]
    public function subscribe(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        if (!is_array($data)) {
            return new JsonResponse(['error' => 'Requête invalide.'], 400);
        }

        $endpoint = isset($data['endpoint']) && is_string($data['endpoint']) ? trim($data['endpoint']) : '';
        $publicKey = isset($data['keys']['p256dh']) && is_string($data['keys']['p256dh']) ? trim($data['keys']['p256dh']) : '';
        $authSecret = isset($data['keys']['auth']) && is_string($data['keys']['auth']) ? trim($data['keys']['auth']) : '';
        $userAgent = isset($data['userAgent']) && is_string($data['userAgent']) ? $data['userAgent'] : $request->headers->get('User-Agent');

        if (!str_starts_with($endpoint, 'https://') || strlen($endpoint) < 40 || strlen($endpoint) > 2000) {
            return new JsonResponse(['error' => 'Endpoint push invalide.'], 422);
        }
        if (strlen($publicKey) < 60 || strlen($authSecret) < 16) {
            return new JsonResponse(['error' => 'Clés push invalides.'], 422);
        }

        $user = $this->getUser();

        $subscription = $this->em->getRepository(PushSubscription::class)->findOneBy(['endpoint' => $endpoint]);
        if ($subscription === null) {
            $subscription = new PushSubscription();
            $this->em->persist($subscription);
        }

        $subscription
            ->setUser($user)
            ->setEndpoint($endpoint)
            ->setPublicKey($publicKey)
            ->setAuthSecret($authSecret)
            ->setUserAgent($userAgent);

        $this->em->flush();

        return new JsonResponse(['ok' => true, 'id' => $subscription->getId()]);
    }

    /** Désabonne un appareil (par endpoint) ou tous les appareils de l'utilisateur. */
    #[Route('/subscriptions', name: 'api_push_unsubscribe', methods: ['DELETE'])]
    public function unsubscribe(Request $request): JsonResponse
    {
        $user = $this->getUser();
        $data = json_decode($request->getContent(), true);
        $endpoint = is_array($data) && isset($data['endpoint']) && is_string($data['endpoint']) ? trim($data['endpoint']) : null;

        $repo = $this->em->getRepository(PushSubscription::class);
        if ($endpoint !== null) {
            $subscription = $repo->findOneBy(['endpoint' => $endpoint, 'user' => $user]);
            if ($subscription !== null) {
                $this->em->remove($subscription);
                $this->em->flush();
            }

            return new JsonResponse(['ok' => true]);
        }

        foreach ($repo->findBy(['user' => $user]) as $subscription) {
            $this->em->remove($subscription);
        }
        $this->em->flush();

        return new JsonResponse(['ok' => true]);
    }
}
