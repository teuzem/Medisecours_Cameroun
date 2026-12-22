<?php

declare(strict_types=1);

namespace App\EventSubscriber;

use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;

#[AsEventListener(event: KernelEvents::RESPONSE)]
final class SecurityHeadersSubscriber
{
    public function __invoke(ResponseEvent $event): void
    {
        $request = $event->getRequest();
        $response = $event->getResponse();

        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('Referrer-Policy', 'no-referrer');
        // Micro/caméra/partage d'écran autorisés pour nos propres pages :
        // les appels Jitsi (iframe) en ont besoin, sinon le navigateur affiche
        // « Bloqué par le site » et coupe le micro.
        $response->headers->set('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self), display-capture=(self)');

        if ($request->isSecure()) {
            $response->headers->set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
        }

        if (str_starts_with($request->getPathInfo(), '/api/') && !$response->headers->has('Cache-Control')) {
            $response->headers->set('Cache-Control', 'no-store');
        }
    }
}
