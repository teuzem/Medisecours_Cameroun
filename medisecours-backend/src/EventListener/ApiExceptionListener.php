<?php

declare(strict_types=1);

namespace App\EventListener;

use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Security\Core\Exception\AccessDeniedException;
use Symfony\Component\Security\Core\Exception\AuthenticationException;

/**
 * Termine toute exception non traitée par une réponse JSON propre pour
 * les routes /api/* (ou les requêtes qui demandent explicitement du JSON).
 *
 * Pourquoi : sans ce listener, une exception interne remonte jusqu'à
 * l'ErrorListener de Symfony et le frontend affiche « Internal Server Error »
 * sans aucun contexte. Ici :
 *
 * - 4xx (HttpExceptionInterface, erreurs d'accès) → message réel de
 *   l'exception (en français, sûr à afficher) dans `error` et `detail`.
 * - 5xx → message générique lisible ; la vraie cause est écrite dans les
 *   logs PHP (erreur_log) au lieu d'être exposée ou perdue.
 * - Les réponses JSON déjà produites par un listener en amont (p. ex.
 *   API Platform) sont conservées telles quelles, sauf pour les 5xx, dont
 *   le détail technique est remplacé par un message sûr.
 */
#[AsEventListener(event: KernelEvents::EXCEPTION, priority: -1024)]
final class ApiExceptionListener
{
    public function __invoke(ExceptionEvent $event): void
    {
        $request = $event->getRequest();
        $path = (string) $request->getPathInfo();
        $accept = (string) $request->headers->get('Accept', '');
        $isApi = str_starts_with($path, '/api/');
        $wantsJson = str_contains($accept, 'json');

        if (!$isApi && !$wantsJson) {
            return;
        }

        $exception = $event->getThrowable();
        $status = $this->statusOf($exception);

        if ($status >= 500) {
            $this->logCause($request->getMethod(), $path, $exception);
            // Message sûr : la cause réelle est écrite dans les logs (voir logCause),
            // jamais exposée en clair en production.
            $message = 'Une erreur interne est survenue. Réessayez plus tard.';
        } else {
            $message = trim((string) $exception->getMessage());
            if ($message === '') {
                $message = Response::$statusTexts[$status] ?? 'Requête invalide.';
            }
        }

        // Un listener en amont a déjà répondu : ne pas écraser une réponse
        // 4xx propre (API Platform, sécurité...). On force seulement le
        // nettoyage des 5xx pour ne jamais divulguer la vraie cause.
        $existing = $event->getResponse();
        if ($existing instanceof Response) {
            $existingType = (string) $existing->headers->get('Content-Type', '');
            $isJson = str_contains($existingType, 'json');
            if ($isJson && $existing->getStatusCode() < 500) {
                return;
            }
            if ($isJson && $status >= 500) {
                $existing->setContent((string) json_encode([
                    'error' => $message,
                    'detail' => $message,
                    'status' => $existing->getStatusCode(),
                ], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT));
                $existing->headers->set('Cache-Control', 'no-store');
                return;
            }
        }

        $response = new JsonResponse([
            'error' => $message,
            'detail' => $message,
            'status' => $status,
        ], $status);
        $response->headers->set('Cache-Control', 'no-store');

        if ($exception instanceof HttpExceptionInterface) {
            foreach ($exception->getHeaders() as $name => $value) {
                $response->headers->set($name, $value);
            }
        }

        $event->setResponse($response);
    }

    private function statusOf(\Throwable $exception): int
    {
        if ($exception instanceof HttpExceptionInterface) {
            $status = $exception->getStatusCode();
            return ($status >= 400 && $status <= 599) ? $status : 500;
        }
        if ($exception instanceof AccessDeniedException) {
            return 403;
        }
        if ($exception instanceof AuthenticationException) {
            return 401;
        }

        return 500;
    }

    private function logCause(string $method, string $path, \Throwable $exception): void
    {
        error_log(sprintf(
            '[medisecours] %s %s -> %s: %s (%s:%d)',
            $method,
            $path,
            $exception::class,
            $exception->getMessage(),
            $exception->getFile(),
            $exception->getLine(),
        ));
        error_log($exception->getTraceAsString());
    }
}
