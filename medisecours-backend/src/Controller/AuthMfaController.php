<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\SecurityChallenge;
use App\Entity\User;
use App\Entity\UserSecurityKey;
use App\Service\AuthSessionFactory;
use App\Service\DeviceParser;
use App\Service\MfaVerificationService;
use App\Service\SecurityAuditService;
use App\Service\SecurityChallengeService;
use App\Service\SecurityMailerService;
use App\Service\TrustedDeviceService;
use App\Service\WebAuthnService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Seconde étape de connexion (ticket MFA émis par /api/auth/login ou /api/auth/google)
 * et connexion sans mot de passe par passkey. Toutes les routes sont publiques
 * par nature (le client n'a pas encore de session) et strictement limitées en débit.
 */
class AuthMfaController extends AbstractController
{
    public function __construct(
        private readonly AuthSessionFactory $sessionFactory,
        private readonly MfaVerificationService $mfaVerification,
        private readonly SecurityChallengeService $challenges,
        private readonly SecurityAuditService $audit,
        private readonly SecurityMailerService $securityMailer,
        private readonly WebAuthnService $webAuthn,
        private readonly EntityManagerInterface $entityManager,
        private readonly TrustedDeviceService $trustedDevices,
        private readonly DeviceParser $deviceParser,
    ) {
    }

    /**
     * Vérifie le second facteur. Body : { ticket, method: 'totp'|'recovery'|'email', code, factorId? }
     * En cas de succès : session complète (cookies + token), identique à /api/auth/login.
     */
    #[Route('/api/auth/mfa/verify', name: 'api_auth_mfa_verify', methods: ['POST'])]
    public function verify(
        Request $request,
        #[Autowire(service: 'limiter.security_mfa')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data) || !isset($data['ticket'], $data['code'])) {
            return new JsonResponse(['error' => 'Ticket et code obligatoires.'], Response::HTTP_BAD_REQUEST);
        }

        $challenge = $this->challenges->load((string) $data['ticket'], [SecurityChallenge::PURPOSE_MFA_LOGIN]);
        if (!$challenge?->getUser() instanceof User) {
            return new JsonResponse(['error' => 'Session de vérification invalide ou expirée.'], Response::HTTP_BAD_REQUEST);
        }
        $user = $challenge->getUser();
        $method = is_string($data['method'] ?? null) ? $data['method'] : 'totp';
        $code = trim((string) $data['code']);

        $verified = false;
        $auditAction = null;

        switch ($method) {
            case 'totp':
                $result = $this->mfaVerification->verifyTotp($user, $code);
                $verified = $result['ok'];
                $auditAction = 'login_totp';
                break;
            case 'recovery':
                $verified = $this->mfaVerification->verifyRecoveryCode($user, $code);
                $auditAction = 'login_recovery_code';
                break;
            case 'email':
                $expected = $challenge->getChallenge();
                $normalized = preg_replace('/\s+/', '', $code) ?? '';
                if (is_string($expected) && preg_match('/^[a-f0-9]{64}$/', $expected) && ctype_digit($normalized) && hash_equals($expected, hash('sha256', $normalized))) {
                    $verified = true;
                }
                $auditAction = 'login_email_code';
                break;
            default:
                return new JsonResponse(['error' => 'Méthode de vérification inconnue.'], Response::HTTP_BAD_REQUEST);
        }

        if (!$verified) {
            $this->challenges->fail($challenge);
            $this->audit->log($user, 'mfa_verification_failed', $request, ['method' => $method]);

            return new JsonResponse(['error' => 'Code invalide ou déjà utilisé.'], Response::HTTP_BAD_REQUEST);
        }

        if (!$this->challenges->consume($challenge)) {
            return new JsonResponse(['error' => 'Session de vérification invalide ou expirée.'], Response::HTTP_BAD_REQUEST);
        }

        if (isset($data['trustDevice']) && (bool) $data['trustDevice']) {
            $rawSignal = $request->headers->get('x-device-signal');
            $signal = is_string($rawSignal) && preg_match('/^[a-f0-9]{64}$/i', $rawSignal) === 1
                ? strtolower($rawSignal)
                : null;
            $parsed = $this->deviceParser->parse($request->headers->get('User-Agent') ?? '', $signal);
            $this->trustedDevices->trust($user, [
                'fingerprint' => $parsed['fingerprint'] ?? null,
                'signal' => $signal,
                'label' => trim(($parsed['browser'] ?? 'Navigateur') . ' sur ' . ($parsed['os'] ?? 'système inconnu')),
                'browser' => $parsed['browser'] ?? null,
                'os' => $parsed['os'] ?? null,
                'deviceType' => $parsed['deviceType'] ?? null,
            ]);
            $this->audit->log($user, 'session_trusted', $request);
        }

        $session = $this->sessionFactory->issueFullSession($user, $request, $auditAction ?? 'login');

        return $this->sessionResponse($session);
    }

    /**
     * Envoie un code à 6 chiffres à l'adresse email du compte (méthode de secours MFA).
     * Body : { ticket }
     */
    #[Route('/api/auth/mfa/email-code', name: 'api_auth_mfa_email_code', methods: ['POST'])]
    public function resendEmailCode(
        Request $request,
        #[Autowire(service: 'limiter.security_email_otp')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de demandes. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $data = json_decode($request->getContent(), true);
        $challenge = $this->challenges->load(is_array($data) ? ($data['ticket'] ?? null) : null, [SecurityChallenge::PURPOSE_MFA_LOGIN]);
        if (!$challenge?->getUser() instanceof User) {
            return new JsonResponse(['error' => 'Session de vérification invalide ou expirée.'], Response::HTTP_BAD_REQUEST);
        }
        if (!$this->securityMailer->isEnabled()) {
            return new JsonResponse(['error' => 'L\'envoi d\'emails est désactivé sur la plateforme.'], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $challenge->setChallenge(hash('sha256', $code));
        $this->entityManager->persist($challenge);
        $this->entityManager->flush();
        $this->securityMailer->sendEmailOtp($challenge->getUser(), $code);
        $this->audit->log($challenge->getUser(), 'mfa_email_code_sent', $request);

        return new JsonResponse(['sent' => true]);
    }

    /**
     * Options WebAuthn pour se connecter avec une passkey.
     * Body : { ticket? } - avec ticket, la passkey complète la double authentification ;
     * sans ticket, connexion directe sans mot de passe (credential découvrable).
     */
    #[Route('/api/auth/mfa/passkey-options', name: 'api_auth_mfa_passkey_options', methods: ['POST'])]
    public function passkeyOptions(
        Request $request,
        #[Autowire(service: 'limiter.security_mfa')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $data = json_decode($request->getContent(), true);
        $ticket = is_array($data) ? ($data['ticket'] ?? null) : null;

        $challenge = $this->webAuthn->newChallenge();
        $allowCredentials = null;
        $userName = null;

        if (is_string($ticket) && trim($ticket) !== '') {
            $mfaChallenge = $this->challenges->load($ticket, [SecurityChallenge::PURPOSE_MFA_LOGIN]);
            if (!$mfaChallenge?->getUser() instanceof User) {
                return new JsonResponse(['error' => 'Session de vérification invalide ou expirée.'], Response::HTTP_BAD_REQUEST);
            }
            $allowCredentials = $this->credentialsFor($mfaChallenge->getUser());
            if ($allowCredentials === []) {
                return new JsonResponse(['error' => 'Aucune clé d\'accès n\'est enregistrée pour ce compte.'], Response::HTTP_BAD_REQUEST);
            }
            $userName = $mfaChallenge->getUser()->getEmail();
            $this->challenges->setChallenge($mfaChallenge, $challenge);
            $options = $this->webAuthn->authenticationOptions($challenge, $allowCredentials);

            return new JsonResponse(['options' => $options, 'challengeTicket' => $ticket, 'mode' => 'mfa']);
        }

        $created = $this->challenges->create(null, SecurityChallenge::PURPOSE_PASSKEY_LOGIN, $challenge);
        // Sans ticket : authentification découvrable, l'authenticateur propose les clés connues.
        $options = $this->webAuthn->authenticationOptions($challenge, null);

        return new JsonResponse(['options' => $options, 'challengeTicket' => $created['ticket'], 'mode' => 'passwordless']);
    }

    /**
     * Vérifie l'assertion WebAuthn. Body : { challengeTicket, response }
     */
    #[Route('/api/auth/mfa/passkey-verify', name: 'api_auth_mfa_passkey_verify', methods: ['POST'])]
    public function passkeyVerify(
        Request $request,
        #[Autowire(service: 'limiter.security_mfa')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data) || !isset($data['challengeTicket'], $data['response'])) {
            return new JsonResponse(['error' => 'Requête incomplète.'], Response::HTTP_BAD_REQUEST);
        }

        $challenge = $this->challenges->load((string) $data['challengeTicket'], [
            SecurityChallenge::PURPOSE_MFA_LOGIN,
            SecurityChallenge::PURPOSE_PASSKEY_LOGIN,
        ]);
        if (!$challenge) {
            return new JsonResponse(['error' => 'Session de vérification invalide ou expirée.'], Response::HTTP_BAD_REQUEST);
        }

        $response = $data['response'];
        $credentialId = is_array($response) ? (is_string($response['rawId'] ?? null) ? (string) $response['rawId'] : (is_string($response['id'] ?? null) ? (string) $response['id'] : null)) : null;
        if (!is_string($credentialId)) {
            return new JsonResponse(['error' => 'Réponse WebAuthn incomplète.'], Response::HTTP_BAD_REQUEST);
        }

        $stored = $this->entityManager->getRepository(UserSecurityKey::class)->findOneBy(['credentialId' => $credentialId]);
        if (!$stored instanceof UserSecurityKey) {
            $this->challenges->fail($challenge);
            return new JsonResponse(['error' => 'Clé d\'accès inconnue.'], Response::HTTP_BAD_REQUEST);
        }
        if ($challenge->getUser() instanceof User && $stored->getUser()?->getId() != $challenge->getUser()->getId()) {
            $this->challenges->fail($challenge);
            return new JsonResponse(['error' => 'Clé d\'accès inconnue pour ce compte.'], Response::HTTP_BAD_REQUEST);
        }

        try {
            $result = $this->webAuthn->verifyAuthentication(
                $response,
                (string) $challenge->getChallenge(),
                $stored->getCredentialId(),
                $stored->getPublicKeyPem(),
                $stored->getSignCount(),
            );
        } catch (\RuntimeException $exception) {
            $this->challenges->fail($challenge);
            $this->audit->log($stored->getUser(), 'passkey_verification_failed', $request);

            return new JsonResponse(['error' => $exception->getMessage()], Response::HTTP_BAD_REQUEST);
        }

        $stored->setSignCount($result['newSignCount']);
        $stored->setLastUsedAt(new \DateTimeImmutable());
        $this->entityManager->persist($stored);
        $this->entityManager->flush();

        if (!$this->challenges->consume($challenge)) {
            return new JsonResponse(['error' => 'Session de vérification invalide ou expirée.'], Response::HTTP_BAD_REQUEST);
        }

        $user = $stored->getUser();
        if (!$user instanceof User) {
            return new JsonResponse(['error' => 'Compte introuvable.'], Response::HTTP_BAD_REQUEST);
        }

        // La passkey sans ticket est un point d'entrée public autonome : sans
        // ce contrôle, un administrateur pourrait ouvrir une session depuis le
        // bouton « passkey » du formulaire grand public. Les tickets MFA sont
        // délivrés soit par le portail admin (autorisé), soit par les autres
        // formulaires où les administrateurs sont déjà refusés en amont.
        if ($challenge->getPurpose() === SecurityChallenge::PURPOSE_PASSKEY_LOGIN && $user->isPlatformAdmin()) {
            return new JsonResponse([
                'error' => 'Identifiants invalides.',
                'code' => 'admin_portal_required',
            ], Response::HTTP_UNAUTHORIZED);
        }

        if ($user->isBanni() || !$user->isActif()) {
            return new JsonResponse(['error' => 'Ce compte n\'est pas disponible.'], Response::HTTP_FORBIDDEN);
        }

        $action = $challenge->getPurpose() === SecurityChallenge::PURPOSE_MFA_LOGIN ? 'login_passkey_mfa' : 'login_passkey';
        $session = $this->sessionFactory->issueFullSession($user, $request, $action);

        return $this->sessionResponse($session);
    }

    /** @return list<array{id: string, transports: list<string>}> */
    private function credentialsFor(User $user): array
    {
        $keys = $this->entityManager->getRepository(UserSecurityKey::class)->findBy(['user' => $user]);

        return array_map(
            static fn (UserSecurityKey $key) => ['id' => $key->getCredentialId(), 'transports' => $key->getTransports()],
            $keys
        );
    }

    /** @param array{token: string, user: array<string, mixed>, cookies: list<\Symfony\Component\HttpFoundation\Cookie>} $session */
    private function sessionResponse(array $session): JsonResponse
    {
        $response = new JsonResponse(['token' => $session['token'], 'user' => $session['user'], 'mfaVerified' => true]);
        foreach ($session['cookies'] as $cookie) {
            $response->headers->setCookie($cookie);
        }

        return $response;
    }
}
