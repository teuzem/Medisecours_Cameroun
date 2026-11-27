<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\User;
use App\Service\MessagingSettingsService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\Routing\Annotation\Route;

/** Réglages « Paramètres > Discussions » accessibles depuis tous les tableaux de bord. */
class MessagingSettingsController extends AbstractController
{
    public function __construct(private readonly MessagingSettingsService $settings)
    {
    }

    #[Route('/api/me/messaging-settings', name: 'api_me_messaging_settings_get', methods: ['GET'])]
    public function current(): JsonResponse
    {
        return new JsonResponse($this->settings->get($this->requireUser())->toArray());
    }

    #[Route('/api/me/messaging-settings', name: 'api_me_messaging_settings_patch', methods: ['PATCH'])]
    public function update(Request $request): JsonResponse
    {
        $data = $request->toArray();
        if (!is_array($data)) {
            throw new \Symfony\Component\HttpKernel\Exception\BadRequestHttpException('Requête invalide.');
        }

        return new JsonResponse($this->settings->update($this->requireUser(), $data)->toArray());
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        return $user;
    }
}
