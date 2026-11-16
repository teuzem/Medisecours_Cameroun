<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\AgendaFeed;
use App\Entity\Patient;
use App\Service\IcsService;
use App\Service\ReminderService;
use DateTimeZone;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Agenda MediSecours : flux iCalendar d'abonnement et événement unique.
 *
 * Le flux /api/agenda/feed.ics?token=... liste les rappels santé à venir
 * (CPN, CPON, vaccinations EPI, DPA) sur les 12 prochains mois. Google
 * Agenda, Apple Calendar et Outlook peuvent s'y abonner via l'URL : les
 * rappels apparaissent automatiquement, sans action de l'utilisateur.
 * Le flux est public mais protégé par un jeton non devinable de 64
 * caractères hexadécimaux, régénérable à tout moment.
 */
#[Route('/api/agenda')]
class AgendaController extends AbstractController
{
    public function __construct(
        private readonly \Doctrine\ORM\EntityManagerInterface $em,
        private readonly ReminderService $reminders,
        private readonly string $appUrl,
    ) {
    }

    /** Fiche abonnement : crée (ou retourne) le flux de l'utilisateur. */
    #[Route('/token', name: 'api_agenda_token', methods: ['POST'])]
    #[IsGranted('ROLE_USER')]
    public function token(): JsonResponse
    {
        $user = $this->getUser();
        $feed = $this->em->getRepository(AgendaFeed::class)->findOneBy(['user' => $user]);
        if ($feed === null) {
            $feed = (new AgendaFeed())->setUser($user);
            $this->em->persist($feed);
            $this->em->flush();
        }

        return new JsonResponse($this->serializeFeed($feed->getToken()));
    }

    /** Régénère le jeton ; l'ancienne URL est immédiatement invalidée. */
    #[Route('/token/regenerate', name: 'api_agenda_token_regenerate', methods: ['POST'])]
    #[IsGranted('ROLE_USER')]
    public function regenerate(): JsonResponse
    {
        $user = $this->getUser();
        $feed = $this->em->getRepository(AgendaFeed::class)->findOneBy(['user' => $user]);
        if ($feed === null) {
            $feed = (new AgendaFeed())->setUser($user);
            $this->em->persist($feed);
        }
        $feed->regenerate();
        $this->em->flush();

        return new JsonResponse($this->serializeFeed($feed->getToken()));
    }

    /** Flux iCalendar public (jeton requis), utilisé pour l'abonnement. */
    #[Route('/feed.ics', name: 'api_agenda_feed', methods: ['GET'])]
    public function feed(\Symfony\Component\HttpFoundation\Request $request): Response
    {
        $token = (string) $request->query->get('token', '');
        $feed = $this->em->getRepository(AgendaFeed::class)->findOneBy(['token' => $token]);
        if ($feed === null) {
            return new Response('Flux introuvable.', Response::HTTP_NOT_FOUND, ['Content-Type' => 'text/plain; charset=utf-8']);
        }

        $user = $feed->getUser();
        $today = ReminderService::doualaToday();
        $events = [];

        $rappels = [];
        if ($user instanceof Patient) {
            $rappels = $this->reminders->computeForPatient($user, $today, 400, 60);
        } elseif ($user instanceof \App\Entity\PersonnelSante) {
            // Personnel soignant : le flux liste les échéances maternité et
            // pharmacie de SON établissement (visible dans son agenda).
            $rappels = $this->reminders->computeForPersonnel($user, $today, 180, 250);
        }

        $horizon = $today->modify('+400 days');
        foreach ($rappels as $rappel) {
            $jour = new \DateTimeImmutable($rappel['dateDay'], new DateTimeZone('Africa/Douala'));
            if ($jour < $today->modify('-7 days') || $jour > $horizon) {
                continue;
            }
            $start = ReminderService::rappelDateTime($jour);
            $events[] = [
                'uid' => $rappel['uid'],
                'summary' => 'MediSecours+ : ' . $rappel['titre'],
                'description' => $rappel['detail'] . "\n\nOuvrir MediSecours : " . rtrim($this->appUrl, '/') . $rappel['linkPath'],
                'start' => $start,
                'end' => $start->modify('+1 hour'),
                'location' => $rappel['location'] ?? null,
                'url' => rtrim($this->appUrl, '/') . $rappel['linkPath'],
            ];
        }

        $calendar = IcsService::calendar($events, 'MediSecours - Rappels santé');

        $response = new Response($calendar, Response::HTTP_OK, [
            'Content-Type' => 'text/calendar; charset=utf-8; method=PUBLISH',
            'Content-Disposition' => 'inline; filename="medisecours-rappels.ics"',
        ]);
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }

    /** Événement unique .ics pour un rappel (téléchargement / ajout direct). */
    #[Route('/event.ics', name: 'api_agenda_event', methods: ['GET'])]
    #[IsGranted('ROLE_USER')]
    public function event(\Symfony\Component\HttpFoundation\Request $request): Response
    {
        $user = $this->getUser();
        $patient = $user instanceof Patient ? $user : null;
        $type = (string) $request->query->get('type', '');
        $referenceId = (int) $request->query->get('ref', -1);

        if ($patient === null) {
            return new Response('Indisponible.', Response::HTTP_FORBIDDEN, ['Content-Type' => 'text/plain; charset=utf-8']);
        }

        $today = ReminderService::doualaToday();
        foreach ($this->reminders->computeForPatient($patient, $today, 400, 400) as $rappel) {
            if ($rappel['type'] === strtoupper($type) && (int) $rappel['referenceId'] === $referenceId) {
                $ics = IcsService::calendar([[
                    'uid' => $rappel['uid'],
                    'summary' => 'MediSecours+ : ' . $rappel['titre'],
                    'description' => $rappel['detail'] . "\n\nOuvrir MediSecours : " . rtrim($this->appUrl, '/') . $rappel['linkPath'],
                    'start' => $rappel['date'],
                    'end' => $rappel['date']->modify('+1 hour'),
                    'location' => $rappel['location'] ?? null,
                    'url' => rtrim($this->appUrl, '/') . $rappel['linkPath'],
                ]], 'MediSecours - Rappels santé');

                return new Response($ics, Response::HTTP_OK, [
                    'Content-Type' => 'text/calendar; charset=utf-8; method=PUBLISH',
                    'Content-Disposition' => 'attachment; filename="medisecours-rappel.ics"',
                ]);
            }
        }

        return new Response('Rappel introuvable.', Response::HTTP_NOT_FOUND, ['Content-Type' => 'text/plain; charset=utf-8']);
    }

    /** @return array<string, string> */
    private function serializeFeed(string $token): array
    {
        $base = rtrim($this->appUrl, '/');
        $feedUrl = $base . '/api/agenda/feed.ics?token=' . $token;
        $webcalUrl = preg_replace('#^https?://#', 'webcal://', $feedUrl) ?? $feedUrl;

        return [
            'token' => $token,
            'feedUrl' => $feedUrl,
            'webcalUrl' => $webcalUrl,
            'googleCalendarSubscribeUrl' => 'https://calendar.google.com/calendar/render?cid=' . rawurlencode($feedUrl),
            'instructions' => 'Dans Google Agenda : Autres agendas > À partir de l’URL, collez le lien du flux. Dans Apple Calendar : Fichier > Nouvel abonnement calendrier. Dans Outlook : Ajouter un calendrier > À partir d’Internet.',
        ];
    }
}
