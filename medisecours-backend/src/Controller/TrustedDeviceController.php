<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\User;
use App\Service\DeviceParser;
use App\Service\SecurityAuditService;
use App\Service\SessionService;
use App\Service\TrustedDeviceService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[Route('/api/security/trusted-devices')]
#[IsGranted('ROLE_USER')]
class TrustedDeviceController extends AbstractController
{
    public function __construct(
        private readonly TrustedDeviceService $trustedDevices,
        private readonly SessionService $sessions,
        private readonly DeviceParser $deviceParser,
        private readonly SecurityAuditService $audit,
        private readonly UserPasswordHasherInterface $passwordHasher,
    ) {
    }

    #[Route('', name: 'api_trusted_devices_list', methods: ['GET'])]
    public function list(): JsonResponse
    {
        $user = $this->currentUser();
        return new JsonResponse(['devices' => $this->trustedDevices->list($user)]);
    }

    /**
     * Approuve l'appareil courant. Le mot de passe est exigé pour éviter
     * qu'un tiers ayant accès à un navigateur déverrouillé ajoute un appareil.
     */
    #[Route('', name: 'api_trusted_devices_trust', methods: ['POST'])]
    public function trustCurrent(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$this->passwordMatches($user, $request)) {
            return new JsonResponse(['error' => 'Mot de passe incorrect.'], Response::HTTP_FORBIDDEN);
        }

        $token = $this->sessions->findUsableRefreshToken($request->cookies->get('medisecours_refresh'));
        $userAgent = $token?->getUserAgent() ?? ($request->headers->get('User-Agent') ?? '');
        $rawSignal = $request->headers->get('x-device-signal');
        $signal = is_string($rawSignal) && preg_match('/^[a-f0-9]{64}$/i', $rawSignal) === 1
            ? strtolower($rawSignal)
            : $token?->getDeviceSignal();
        $parsed = $this->deviceParser->parse($userAgent, $signal);

        // Secret à haute entropie généré côté serveur : le navigateur le
        // conserve en cookie HttpOnly et le présente à la connexion suivante.
        $secret = bin2hex(random_bytes(32));
        $device = $this->trustedDevices->trust($user, [
            'fingerprint' => $parsed['fingerprint'] ?? null,
            'signal' => $signal,
            'secretHash' => hash('sha256', $secret),
            'label' => $this->label($parsed),
            'browser' => $parsed['browser'] ?? null,
            'os' => $parsed['os'] ?? null,
            'deviceType' => $parsed['deviceType'] ?? null,
            'city' => $token?->getCity(),
            'country' => $token?->getCountry(),
        ]);

        if ($token !== null) {
            $this->sessions->setFamilyTrusted($user, $token->getFamily(), true);
        }
        $this->audit->log($user, 'session_trusted', $request, ['device' => $device->getId()]);

        $response = new JsonResponse(['ok' => true, 'id' => $device->getId()]);
        $response->headers->setCookie(new Cookie(
            'medisecours_trusted_device',
            $secret,
            $device->getExpiresAt()->getTimestamp(),
            '/',
            null,
            $request->isSecure(),
            true,
            false,
            Cookie::SAMESITE_LAX,
        ));

        return $response;
    }

    #[Route('/{id}', name: 'api_trusted_devices_revoke', methods: ['DELETE'], requirements: ['id' => '[0-9]+'])]
    public function revoke(int $id, Request $request): JsonResponse
    {
        $user = $this->currentUser();
        $ok = $this->trustedDevices->revoke($user, $id);
        if ($ok) {
            $this->audit->log($user, 'session_untrusted', $request, ['device' => $id]);
        }

        $response = new JsonResponse(['ok' => $ok], $ok ? Response::HTTP_OK : Response::HTTP_NOT_FOUND);
        if ($ok && $request->cookies->has('medisecours_trusted_device')) {
            $response->headers->clearCookie('medisecours_trusted_device', '/', null, $request->isSecure(), true, false, Cookie::SAMESITE_LAX);
        }

        return $response;
    }

    #[Route('', name: 'api_trusted_devices_revoke_all', methods: ['DELETE'])]
    public function revokeAll(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        $count = $this->trustedDevices->revokeAll($user);
        $this->audit->log($user, 'session_untrusted', $request, ['count' => $count]);

        $response = new JsonResponse(['ok' => true, 'revoked' => $count]);
        $response->headers->clearCookie('medisecours_trusted_device', '/', null, $request->isSecure(), true, false, Cookie::SAMESITE_LAX);

        return $response;
    }

    /** @param array{browser?: ?string, os?: ?string, deviceType?: ?string, deviceModel?: ?string} $parsed */
    private function label(array $parsed): string
    {
        return trim(
            ($parsed['browser'] ?? 'Navigateur')
            . (isset($parsed['deviceModel']) && $parsed['deviceModel'] !== '' ? ' · ' . $parsed['deviceModel'] : '')
            . ' sur ' . ($parsed['os'] ?? 'système inconnu')
        );
    }

    private function currentUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw $this->createAccessDeniedException();
        }
        return $user;
    }

    private function passwordMatches(User $user, Request $request): bool
    {
        $data = json_decode($request->getContent(), true);
        $password = is_array($data) && isset($data['password']) && is_string($data['password']) ? $data['password'] : '';
        return $password !== '' && $this->passwordHasher->isPasswordValid($user, $password);
    }
}
