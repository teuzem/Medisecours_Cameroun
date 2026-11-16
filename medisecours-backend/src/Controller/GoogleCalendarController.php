<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\User;
use App\Service\GoogleCalendarService;
use App\Service\SecurityAuditService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;
use Throwable;

/**
 * Connexion Google Agenda de l'utilisateur (OAuth2 hors ligne).
 *
 * Une fois connecté, ses rappels santé (CPN, DPA, CPON, vaccinations,
 * ordonnances) sont ajoutés automatiquement comme événements de son agenda :
 * à la connexion directe d'un rappel, à l'appui sur « Synchroniser », et à
 * chaque exécution de `app:send-rappels` (mise à jour idempotente, les
 * événements devenus obsolètes sont retirés).
 */
#[Route('/api/agenda/google')]
class GoogleCalendarController extends AbstractController
{
    public function __construct(
        private readonly GoogleCalendarService $googleCalendar,
        private readonly SecurityAuditService $audit,
        private readonly string $appUrl,
    ) {
    }

    /** État de la connexion Google Agenda (public de configuration + statut). */
    #[Route('/status', name: 'api_agenda_google_status', methods: ['GET'])]
    #[IsGranted('ROLE_USER')]
    public function status(): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Non authentifié.'], Response::HTTP_UNAUTHORIZED);
        }

        return new JsonResponse($this->googleCalendar->status($user));
    }

    /** Retourne l'URL d'autorisation Google vers laquelle le navigateur doit être redirigé. */
    #[Route('/connect', name: 'api_agenda_google_connect', methods: ['POST'])]
    #[IsGranted('ROLE_USER')]
    public function connect(Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Non authentifié.'], Response::HTTP_UNAUTHORIZED);
        }
        if (!$this->googleCalendar->isConfigured()) {
            return new JsonResponse(['error' => 'L\'intégration Google Agenda n\'est pas configurée sur la plateforme (GOOGLE_CALENDAR_CLIENT_ID / GOOGLE_CALENDAR_CLIENT_SECRET manquants).'], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        $data = json_decode($request->getContent() ?: '{}', true);
        $returnPath = is_array($data) && is_string($data['returnPath'] ?? null) ? $data['returnPath'] : '/';

        try {
            $url = $this->googleCalendar->authUrl($user, $returnPath);
        } catch (Throwable $exception) {
            return new JsonResponse(['error' => 'La connexion à Google Agenda a échoué.'], Response::HTTP_INTERNAL_SERVER_ERROR);
        }

        if ($url === null) {
            return new JsonResponse(['error' => 'L\'intégration Google Agenda n\'est pas configurée sur la plateforme.'], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        $this->audit->log($user, 'google_calendar_connect_started', $request);

        return new JsonResponse(['url' => $url]);
    }

    /** Callback public OAuth : échange le code et redirige vers le frontend. */
    #[Route('/callback', name: 'api_agenda_google_callback', methods: ['GET'])]
    public function callback(Request $request): RedirectResponse
    {
        $code = (string) $request->query->get('code', '');
        $state = (string) $request->query->get('state', '');
        $error = $request->query->get('error');

        if (!is_string($error) && $code !== '' && $state !== '') {
            $redirect = $this->googleCalendar->handleCallback($code, $state);

            return new RedirectResponse($redirect);
        }

        $appUrl = rtrim($this->appUrl, '/');

        return new RedirectResponse($appUrl . '/?google_calendar=cancelled');
    }

    /** Synchronise immédiatement les rappels vers l'agenda Google connecté. */
    #[Route('/sync', name: 'api_agenda_google_sync', methods: ['POST'])]
    #[IsGranted('ROLE_USER')]
    public function sync(Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Non authentifié.'], Response::HTTP_UNAUTHORIZED);
        }
        if (!$this->googleCalendar->isConfigured()) {
            return new JsonResponse(['error' => 'L\'intégration Google Agenda n\'est pas configurée sur la plateforme.'], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        try {
            $result = $this->googleCalendar->syncForUser($user);
        } catch (Throwable $exception) {
            return new JsonResponse(['error' => 'La synchronisation a échoué. Réessayez dans un instant.'], Response::HTTP_INTERNAL_SERVER_ERROR);
        }

        if (!$result['connected']) {
            return new JsonResponse(['error' => 'Google Agenda n\'est pas encore connecté (ou la connexion a expiré). Reconnectez-le puis relancez la synchronisation.'] + $result, Response::HTTP_PRECONDITION_REQUIRED);
        }

        $this->audit->log($user, 'google_calendar_synced', $request, ['created' => $result['created'], 'updated' => $result['updated'], 'deleted' => $result['deleted']]);

        return new JsonResponse($result);
    }

    /** Déconnecte Google Agenda (les événements déjà créés restent en place). */
    #[Route('/disconnect', name: 'api_agenda_google_disconnect', methods: ['POST'])]
    #[IsGranted('ROLE_USER')]
    public function disconnect(Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Non authentifié.'], Response::HTTP_UNAUTHORIZED);
        }

        try {
            $this->googleCalendar->disconnect($user);
        } catch (Throwable $exception) {
            return new JsonResponse(['error' => 'La déconnexion a échoué.'], Response::HTTP_INTERNAL_SERVER_ERROR);
        }

        $this->audit->log($user, 'google_calendar_disconnected', $request);

        return new JsonResponse(['connected' => false]);
    }
}
