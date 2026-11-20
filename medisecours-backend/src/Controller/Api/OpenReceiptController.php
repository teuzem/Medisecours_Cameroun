<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Notification;
use App\Repository\NotificationRepository;
use App\Service\Mailer\PlatformMailer;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Accusé d'ouverture des emails reflétés dans la boîte de l'utilisateur.
 *
 * Endpoint public mais protégé par un token HMAC (APP_SECRET) : les clients
 * mail chargent les images sans cookie de session. Le token ne révèle pas
 * l'identifiant MIME du message en clair et ne peut pas être forgé.
 */
final class OpenReceiptController
{
    private const PIXEL = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

    #[Route('/api/notifications/track/{token}.gif', name: 'api_notifications_open_receipt', methods: ['GET'], requirements: ['token' => '[A-Za-z0-9._~-]+'])]
    public function __invoke(
        string $token,
        NotificationRepository $notifications,
        EntityManagerInterface $entityManager,
        PlatformMailer $mailer,
    ): Response {
        $pixel = base64_decode(self::PIXEL, true) ?: '';
        $response = new Response($pixel, Response::HTTP_OK, [
            'Content-Type' => 'image/gif',
            'Cache-Control' => 'no-store, no-cache, must-revalidate, max-age=0',
            'Content-Length' => (string) strlen($pixel),
            'X-Content-Type-Options' => 'nosniff',
        ]);

        $messageId = $mailer->verifyOpenReceiptToken($token);
        if ($messageId === null) {
            return $response;
        }
        $notification = $notifications->findOneBy(['messageId' => $messageId, 'type' => 'email']);
        if ($notification instanceof Notification && $notification->getReadAt() === null) {
            $notification->setReadAt(new \DateTimeImmutable());
            $entityManager->flush();
        }

        return $response;
    }
}
