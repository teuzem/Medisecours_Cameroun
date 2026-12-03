<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\User;
use App\Service\PresenceService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\Routing\Annotation\Route;

/** Signalement de présence pour les discussions en temps réel. */
class PresenceController extends AbstractController
{
    public function __construct(private readonly PresenceService $presence)
    {
    }

    #[Route('/api/me/presence', name: 'api_me_presence', methods: ['POST'])]
    public function update(Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }
        $online = (bool) ($request->toArray()['online'] ?? true);
        if ($online) $this->presence->setOnline($user);
        else $this->presence->setOffline($user);

        return new JsonResponse([
            'estEnLigne' => $user->isEstEnLigne(),
            'dernierePresence' => $user->getDernierePresence()?->format('c'),
        ]);
    }
}
