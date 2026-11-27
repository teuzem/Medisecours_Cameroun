<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\MfaFactor;
use App\Entity\SecurityAuditLog;
use App\Entity\SecurityChallenge;
use App\Entity\User;
use App\Entity\UserSecurityKey;
use App\Service\DeviceParser;
use App\Service\MfaVerificationService;
use App\Service\SecurityAuditService;
use App\Service\SecurityUrl;
use App\Service\Mailer\PlatformMailer;
use App\Service\SecurityChallengeService;
use App\Service\SecurityCryptoService;
use App\Service\SecurityMailerService;
use App\Service\SessionService;
use App\Service\TotpService;
use App\Service\TrustedDeviceService;
use App\Service\WebAuthnService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Centre de sécurité du compte : double authentification (TOTP, passkeys),
 * codes de récupération, sessions actives, préférences et journal d'activité.
 */
class SecurityController extends AbstractController
{
    private const SESSION_TIMEOUT_OPTIONS = [60, 360, 720, 1440, 10080];

    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly MfaVerificationService $mfaVerification,
        private readonly SecurityChallengeService $challenges,
        private readonly SecurityAuditService $audit,
        private readonly SecurityMailerService $securityMailer,
        private readonly SessionService $sessionService,
        private readonly TotpService $totpService,
        private readonly SecurityCryptoService $crypto,
        private readonly WebAuthnService $webAuthn,
        private readonly DeviceParser $deviceParser,
        private readonly PlatformMailer $mailer,
        private readonly TrustedDeviceService $trustedDevices,
    ) {
    }

    /** État réel du transport email et des abonnements push (diagnostic). */
    #[Route('/api/security/mail-diagnostics', name: 'api_security_mail_diagnostics', methods: ['GET'])]
    public function mailDiagnostics(): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }
        $subscriptions = $this->entityManager->getRepository(\App\Entity\PushSubscription::class)->findBy(['user' => $user]);

        return new JsonResponse([
            'mail' => $this->mailer->diagnostics(),
            'push' => [
                'configured' => $this->mailer->diagnostics()['enabled'],
                'subscriptions' => count($subscriptions),
            ],
            'securityHref' => SecurityUrl::for($user),
        ]);
    }

    /** Envoie un email de test à l'utilisateur connecté et renvoie l'erreur réelle. */
    #[Route('/api/security/mail-test', name: 'api_security_mail_test', methods: ['POST'])]
    public function mailTest(
        #[Autowire('%app.sender_name%')] string $senderName,
        #[Autowire('%app.sender_email%')] string $senderEmail,
    ): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }
        $email = (string) $user->getEmail();
        if ($email === '') {
            return new JsonResponse(['ok' => false, 'error' => 'Aucune adresse email sur le compte.'], JsonResponse::HTTP_BAD_REQUEST);
        }

        try {
            $message = (new \Symfony\Component\Mime\Email())
                ->from(sprintf('%s <%s>', $senderName, $senderEmail))
                ->to($email)
                ->subject('MediSecours+ : email de test')
                ->html('<p>Test d’envoi depuis votre espace Sécurité MediSecours+.</p>')
                ->text('Test d’envoi depuis votre espace Sécurité MediSecours+.');
            $this->mailer->send($message);

            return new JsonResponse(['ok' => true, 'to' => $email]);
        } catch (\Throwable $e) {
            return new JsonResponse([
                'ok' => false,
                'error' => mb_substr($e->getMessage(), 0, 400),
                'diagnostics' => $this->mailer->diagnostics(),
            ], JsonResponse::HTTP_BAD_GATEWAY);
        }
    }

    /** Vue d'ensemble consommée par la page Sécurité. */
    #[Route('/api/security/overview', name: 'api_security_overview', methods: ['GET'])]
    public function overview(): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $settings = $this->mfaVerification->settingsFor($user);
        $status = $this->mfaVerification->status($user);

        return new JsonResponse([
            'account' => [
                'authProvider' => $user->getGoogleId() ? 'google' : 'local',
                'emailVerified' => $user->isEmailVerified(),
                'type' => $user->getDiscriminatorType(),
            ],
            'mfa' => $status,
            'settings' => $this->serializeSettings($settings),
        ]);
    }

    // ── Double authentification (TOTP) ───────────────────────────────────────

    /** Démarre l'enrôlement : crée un facteur non vérifié et retourne secret + URI. */
    #[Route('/api/security/mfa/enroll', name: 'api_security_mfa_enroll', methods: ['POST'])]
    public function enroll(
        Request $request,
        #[Autowire(service: 'limiter.security_mfa')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $data = json_decode($request->getContent() ?: '{}', true);
        $friendlyName = is_array($data) && is_string($data['friendlyName'] ?? null) ? trim($data['friendlyName']) : '';

        // Purge les enrôlements jamais confirmés de plus d'une heure.
        $this->entityManager->createQuery(
            'DELETE App\Entity\MfaFactor f WHERE f.user = :user AND f.verifiedAt IS NULL AND f.createdAt < :before'
        )->setParameter('user', $user)->setParameter('before', new \DateTimeImmutable('-1 hour'))->execute();

        $secret = $this->totpService->generateSecret();
        $factor = (new MfaFactor())
            ->setUser($user)
            ->setFriendlyName($friendlyName !== '' ? mb_substr($friendlyName, 0, 80) : 'Application d\'authentification')
            ->setSecretEncrypted($this->crypto->encrypt($secret));

        $this->entityManager->persist($factor);
        $this->entityManager->flush();

        $uri = $this->totpService->provisioningUri($this->webAuthn->rpName(), (string) $user->getEmail(), $secret);
        $this->audit->log($user, 'mfa_factor_created', $request);

        return new JsonResponse([
            'id' => $factor->getId(),
            'secret' => $secret,
            'uri' => $uri,
            'issuer' => $this->webAuthn->rpName(),
            'accountName' => $user->getEmail(),
        ]);
    }

    /** Confirme l'enrôlement avec un code TOTP : le facteur devient actif. */
    #[Route('/api/security/mfa/factors/{id}/verify', name: 'api_security_mfa_factor_verify', methods: ['POST'], requirements: ['id' => '[0-9]+'])]
    public function verifyFactor(
        int $id,
        Request $request,
        #[Autowire(service: 'limiter.security_mfa')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $factor = $this->entityManager->getRepository(MfaFactor::class)->findOneBy(['id' => $id, 'user' => $user]);
        if (!$factor instanceof MfaFactor) {
            return new JsonResponse(['error' => 'Facteur introuvable.'], Response::HTTP_NOT_FOUND);
        }
        if ($factor->isVerified()) {
            return new JsonResponse(['error' => 'Ce facteur est déjà actif.'], Response::HTTP_CONFLICT);
        }

        $data = json_decode($request->getContent(), true);
        $code = is_array($data) ? trim((string) ($data['code'] ?? '')) : '';

        try {
            $secret = $this->crypto->decrypt($factor->getSecretEncrypted());
        } catch (\Throwable) {
            return new JsonResponse(['error' => 'Le secret de ce facteur est illisible.'], Response::HTTP_INTERNAL_SERVER_ERROR);
        }

        $counter = $this->totpService->verify($secret, $code, 1, null);
        if ($counter === null) {
            $this->audit->log($user, 'mfa_enroll_failed', $request);

            return new JsonResponse(['error' => 'Code invalide. Vérifiez l\'heure de votre appareil et réessayez.'], Response::HTTP_BAD_REQUEST);
        }

        $factor->setVerifiedAt(new \DateTimeImmutable());
        $factor->setLastUsedAt(new \DateTimeImmutable());
        $factor->setLastCounter($counter);
        $this->entityManager->flush();
        $this->audit->log($user, 'mfa_enrolled', $request, ['factorId' => $factor->getId()]);
        try {
            $this->securityMailer->notifyMfaEnabled($user);
        } catch (\Throwable) {
            // L'email ne bloque pas la confirmation.
        }

        return new JsonResponse(['ok' => true, 'enabled' => true]);
    }

    /**
     * Supprime un facteur. Les facteurs vérifiés exigent une preuve
     * (mot de passe actuel ou code TOTP / code de récupération / code email).
     * Body : { password?, code?, method?: 'totp'|'recovery'|'email' }
     */
    #[Route('/api/security/mfa/factors/{id}', name: 'api_security_mfa_factor_delete', methods: ['DELETE'], requirements: ['id' => '[0-9]+'])]
    public function deleteFactor(
        int $id,
        Request $request,
        UserPasswordHasherInterface $passwordHasher,
        #[Autowire(service: 'limiter.account_sensitive')] RateLimiterFactory $sensitiveLimiter,
    ): JsonResponse {
        if (!$sensitiveLimiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez plus tard.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $factor = $this->entityManager->getRepository(MfaFactor::class)->findOneBy(['id' => $id, 'user' => $user]);
        if (!$factor instanceof MfaFactor) {
            return new JsonResponse(['error' => 'Facteur introuvable.'], Response::HTTP_NOT_FOUND);
        }

        if ($factor->isVerified()) {
            $data = json_decode($request->getContent(), true);
            $proofError = $this->requireProof($user, is_array($data) ? $data : [], $request, $passwordHasher);
            if ($proofError !== null) {
                return $proofError;
            }
        }

        $wasVerified = $factor->isVerified();
        $this->entityManager->remove($factor);
        $this->entityManager->flush();
        $this->audit->log($user, $wasVerified ? 'mfa_factor_removed' : 'mfa_factor_removed_unverified', $request, ['factorId' => $id]);

        return $this->afterSecurityChange($user, $request);
    }

    /** Envoi d'un code par email pour confirmer une action sensible. */
    #[Route('/api/security/mfa/email-proof', name: 'api_security_mfa_email_proof', methods: ['POST'])]
    public function sendEmailProof(
        Request $request,
        #[Autowire(service: 'limiter.security_email_otp')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de demandes. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }
        if (!$this->securityMailer->isEnabled()) {
            return new JsonResponse(['error' => 'L\'envoi d\'emails est désactivé sur la plateforme.'], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $challenge = $this->challenges->create($user, SecurityChallenge::PURPOSE_EMAIL_CODE, hash('sha256', $code), 8);
        $this->securityMailer->sendEmailOtp($user, $code);
        $this->audit->log($user, 'security_email_proof_sent', $request);

        return new JsonResponse(['sent' => true, 'expiresAt' => $challenge['expiresAt']->getTimestamp()]);
    }

    // ── Codes de récupération ───────────────────────────────────────────────

    #[Route('/api/security/recovery-codes', name: 'api_security_recovery_codes_status', methods: ['GET'])]
    public function recoveryCodesStatus(): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $settings = $this->mfaVerification->settingsFor($user);

        return new JsonResponse([
            'remaining' => $this->mfaVerification->recoveryCodesRemaining($user),
            'generatedAt' => $settings->getBackupCodesGeneratedAt()?->format(DATE_ATOM),
        ]);
    }

    /**
     * Génère 10 codes de récupération (les précédents sont invalidés).
     * Exige une preuve si des codes existent déjà. Body : { password?, code?, method? }
     */
    #[Route('/api/security/recovery-codes', name: 'api_security_recovery_codes_generate', methods: ['POST'])]
    public function recoveryCodesGenerate(
        Request $request,
        UserPasswordHasherInterface $passwordHasher,
        #[Autowire(service: 'limiter.account_sensitive')] RateLimiterFactory $sensitiveLimiter,
    ): JsonResponse {
        if (!$sensitiveLimiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez plus tard.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $remaining = $this->mfaVerification->recoveryCodesRemaining($user);
        $settings = $this->mfaVerification->settingsFor($user);
        $alreadyGenerated = $remaining > 0 || $settings->getBackupCodesGeneratedAt() !== null;

        if ($alreadyGenerated) {
            $data = json_decode($request->getContent(), true);
            $proofError = $this->requireProof($user, is_array($data) ? $data : [], $request, $passwordHasher);
            if ($proofError !== null) {
                return $proofError;
            }
        }

        $result = $this->mfaVerification->generateRecoveryCodes($user);
        $this->audit->log($user, 'backup_codes_generated', $request);
        try {
            $this->securityMailer->notifyRecoveryCodesGenerated($user);
        } catch (\Throwable) {
            // La notification ne doit jamais bloquer la réponse.
        }

        return new JsonResponse([
            'codes' => $result['codes'],
            'generatedAt' => $result['generatedAt']->format(DATE_ATOM),
            'remaining' => count($result['codes']),
        ]);
    }

    // ── Passkeys ────────────────────────────────────────────────────────────

    #[Route('/api/security/passkeys', name: 'api_security_passkeys_list', methods: ['GET'])]
    public function passkeys(): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $keys = $this->entityManager->getRepository(UserSecurityKey::class)->findBy(['user' => $user], ['createdAt' => 'DESC']);

        return new JsonResponse([
            'passkeys' => array_map(static fn (UserSecurityKey $key) => [
                'id' => $key->getId(),
                'keyName' => $key->getKeyName(),
                'deviceType' => $key->getDeviceType(),
                'backedUp' => $key->isBackedUp(),
                'createdAt' => $key->getCreatedAt()->format(DATE_ATOM),
                'lastUsedAt' => $key->getLastUsedAt()?->format(DATE_ATOM),
            ], $keys),
        ]);
    }

    /** Options d'enregistrement WebAuthn. Body : { } */
    #[Route('/api/security/passkeys/options', name: 'api_security_passkeys_options', methods: ['POST'])]
    public function passkeyOptions(
        Request $request,
        #[Autowire(service: 'limiter.security_mfa')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $keys = $this->entityManager->getRepository(UserSecurityKey::class)->findBy(['user' => $user]);
        $exclude = array_map(static fn (UserSecurityKey $key) => [
            'id' => $key->getCredentialId(),
            'transports' => $key->getTransports(),
        ], $keys);

        $challenge = $this->webAuthn->newChallenge();
        $created = $this->challenges->create($user, SecurityChallenge::PURPOSE_WEBAUTHN_REGISTER, $challenge);
        $userHandle = base64_encode((string) $user->getId());
        $displayName = trim(($user->getPrenom() ?? '') . ' ' . ($user->getNom() ?? ''));
        $options = $this->webAuthn->registrationOptions(
            rtrim(strtr($userHandle, '+/', '-_'), '='),
            (string) $user->getEmail(),
            $displayName !== '' ? $displayName : (string) $user->getEmail(),
            $challenge,
            $exclude
        );

        return new JsonResponse(['options' => $options, 'challengeTicket' => $created['ticket']]);
    }

    /** Finalise l'enregistrement. Body : { challengeTicket, response, keyName? } */
    #[Route('/api/security/passkeys/verify', name: 'api_security_passkeys_verify', methods: ['POST'])]
    public function passkeyVerify(
        Request $request,
        #[Autowire(service: 'limiter.security_mfa')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data) || !isset($data['challengeTicket'], $data['response'])) {
            return new JsonResponse(['error' => 'Requête incomplète.'], Response::HTTP_BAD_REQUEST);
        }

        $challenge = $this->challenges->load((string) $data['challengeTicket'], [SecurityChallenge::PURPOSE_WEBAUTHN_REGISTER]);
        if (!$challenge || $challenge->getUser()?->getId() != $user->getId()) {
            return new JsonResponse(['error' => 'Enregistrement invalide ou expiré.'], Response::HTTP_BAD_REQUEST);
        }

        try {
            $result = $this->webAuthn->verifyRegistration($data['response'], (string) $challenge->getChallenge());
        } catch (\RuntimeException $exception) {
            $this->challenges->fail($challenge);
            $this->audit->log($user, 'passkey_registration_failed', $request);

            return new JsonResponse(['error' => $exception->getMessage()], Response::HTTP_BAD_REQUEST);
        }

        if (!$this->challenges->consume($challenge)) {
            return new JsonResponse(['error' => 'Enregistrement invalide ou expiré.'], Response::HTTP_BAD_REQUEST);
        }

        $keyName = is_string($data['keyName'] ?? null) && trim($data['keyName']) !== ''
            ? mb_substr(trim($data['keyName']), 0, 80)
            : 'Ma clé d\'accès';

        $key = (new UserSecurityKey())
            ->setUser($user)
            ->setKeyName($keyName)
            ->setCredentialId($result['credentialId'])
            ->setPublicKeyPem($result['publicKeyPem'])
            ->setSignCount($result['signCount'])
            ->setTransports($result['transports'])
            ->setDeviceType($result['deviceType'])
            ->setBackedUp($result['backedUp']);

        $this->entityManager->persist($key);
        $this->entityManager->flush();
        $this->audit->log($user, 'passkey_registered', $request, ['keyName' => $keyName]);
        try {
            $this->securityMailer->notifyPasskeyRegistered($user, $keyName);
        } catch (\Throwable) {
            // L'email ne bloque pas l'enregistrement.
        }

        return new JsonResponse([
            'ok' => true,
            'passkey' => [
                'id' => $key->getId(),
                'keyName' => $key->getKeyName(),
                'deviceType' => $key->getDeviceType(),
                'backedUp' => $key->isBackedUp(),
                'createdAt' => $key->getCreatedAt()->format(DATE_ATOM),
                'lastUsedAt' => null,
            ],
        ]);
    }

    /** Supprime une passkey. Body : { password?, code?, method? } */
    #[Route('/api/security/passkeys/{id}', name: 'api_security_passkeys_delete', methods: ['DELETE'], requirements: ['id' => '[0-9]+'])]
    public function passkeyDelete(
        int $id,
        Request $request,
        UserPasswordHasherInterface $passwordHasher,
        #[Autowire(service: 'limiter.account_sensitive')] RateLimiterFactory $sensitiveLimiter,
    ): JsonResponse {
        if (!$sensitiveLimiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez plus tard.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $key = $this->entityManager->getRepository(UserSecurityKey::class)->findOneBy(['id' => $id, 'user' => $user]);
        if (!$key instanceof UserSecurityKey) {
            return new JsonResponse(['error' => 'Clé d\'accès introuvable.'], Response::HTTP_NOT_FOUND);
        }

        $data = json_decode($request->getContent(), true);
        $proofError = $this->requireProof($user, is_array($data) ? $data : [], $request, $passwordHasher);
        if ($proofError !== null) {
            return $proofError;
        }

        $keyName = (string) $key->getKeyName();
        $this->entityManager->remove($key);
        $this->entityManager->flush();
        $this->audit->log($user, 'passkey_removed', $request, ['keyName' => $keyName]);
        try {
            $this->securityMailer->notifyPasskeyRemoved($user, $keyName);
        } catch (\Throwable) {
            // L'email ne bloque pas la suppression.
        }

        return $this->afterSecurityChange($user, $request);
    }

    // ── Préférences de sécurité ─────────────────────────────────────────────

    #[Route('/api/security/settings', name: 'api_security_settings_get', methods: ['GET'])]
    public function settingsGet(): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        return new JsonResponse(['settings' => $this->serializeSettings($this->mfaVerification->settingsFor($user))]);
    }

    /** Body : { loginNotifications?, newDeviceAlerts?, sessionTimeoutMinutes?, requireMfaForSensitive? } */
    #[Route('/api/security/settings', name: 'api_security_settings_patch', methods: ['PATCH'])]
    public function settingsPatch(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data)) {
            return new JsonResponse(['error' => 'Requête invalide.'], Response::HTTP_BAD_REQUEST);
        }

        $settings = $this->mfaVerification->settingsFor($user);
        $changes = [];

        if (array_key_exists('loginNotifications', $data)) {
            $settings->setLoginNotifications((bool) $data['loginNotifications']);
            $changes[] = 'loginNotifications';
        }
        if (array_key_exists('newDeviceAlerts', $data)) {
            $settings->setNewDeviceAlerts((bool) $data['newDeviceAlerts']);
            $changes[] = 'newDeviceAlerts';
        }
        if (array_key_exists('sessionTimeoutMinutes', $data)) {
            $value = (int) $data['sessionTimeoutMinutes'];
            if (!in_array($value, self::SESSION_TIMEOUT_OPTIONS, true)) {
                return new JsonResponse(['error' => 'Délai de session invalide.'], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            $settings->setSessionTimeoutMinutes($value);
            $changes[] = 'sessionTimeoutMinutes';
        }
        if (array_key_exists('requireMfaForSensitive', $data)) {
            $required = (bool) $data['requireMfaForSensitive'];
            if ($required && !$this->mfaVerification->isEnabled($user)) {
                return new JsonResponse([
                    'error' => 'Activez d\'abord la double authentification pour exiger un code sur les actions sensibles.',
                    'code' => 'mfa_required',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            $settings->setRequireMfaForSensitive($required);
            $changes[] = 'requireMfaForSensitive';
        }

        if ($changes === []) {
            return new JsonResponse(['error' => 'Aucune modification fournie.'], Response::HTTP_BAD_REQUEST);
        }

        $settings->touch();
        $this->entityManager->persist($settings);
        $this->entityManager->flush();
        $this->audit->log($user, 'security_settings_updated', $request, ['changes' => $changes]);

        return new JsonResponse(['settings' => $this->serializeSettings($settings)]);
    }

    // ── Protection avancée (programme façon Advanced Protection de Google) ───

    /** Body : { enabled: bool } + preuve (password? / code? / method?). */
    #[Route('/api/security/advanced/protection', name: 'api_security_advanced_protection', methods: ['POST'])]
    public function advancedProtection(
        Request $request,
        UserPasswordHasherInterface $passwordHasher,
        #[Autowire(service: 'limiter.account_sensitive')] RateLimiterFactory $sensitiveLimiter,
    ): JsonResponse {
        if (!$sensitiveLimiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez plus tard.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data) || !array_key_exists('enabled', $data)) {
            return new JsonResponse(['error' => 'Requête invalide.'], Response::HTTP_BAD_REQUEST);
        }
        $enable = (bool) $data['enabled'];

        $proofError = $this->requireProof($user, $data, $request, $passwordHasher);
        if ($proofError !== null) {
            return $proofError;
        }

        $settings = $this->mfaVerification->settingsFor($user);

        if ($enable) {
            $factors = $this->mfaVerification->verifiedTotpFactors($user);
            $passkeys = $this->mfaVerification->passkeyCount($user);
            $codes = $this->mfaVerification->recoveryCodesRemaining($user);
            if ($factors === [] && $passkeys === 0) {
                return new JsonResponse([
                    'error' => 'Activez d\'abord une double authentification (application TOTP ou clé d\'accès).',
                    'code' => 'advanced_protection_needs_mfa',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            if ($codes === 0) {
                return new JsonResponse([
                    'error' => 'Générez d\'abord vos codes de récupération : ils sont indispensables au programme Protection avancée.',
                    'code' => 'advanced_protection_needs_codes',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $settings->setAdvancedProtection(true);
            $settings->setRequireMfaForSensitive(true);
            $settings->setLoginNotifications(true);
            $settings->setNewDeviceAlerts(true);
            $changes = ['advancedProtection', 'requireMfaForSensitive', 'loginNotifications', 'newDeviceAlerts'];
        } else {
            $settings->setAdvancedProtection(false);
            $changes = ['advancedProtection'];
        }

        $settings->touch();
        $this->entityManager->persist($settings);
        $this->entityManager->flush();
        $this->audit->log($user, $enable ? 'advanced_protection_enabled' : 'advanced_protection_disabled', $request);
        try {
            $this->securityMailer->notifyAdvancedProtectionChanged($user, $enable);
        } catch (\Throwable) {
            // L'email ne bloque pas le changement.
        }

        return new JsonResponse([
            'ok' => true,
            'advancedProtection' => $settings->isAdvancedProtection(),
            'settings' => $this->serializeSettings($settings),
        ]);
    }

    /**
     * Enregistre (ou remplace) l'email de récupération et envoie un code à
     * 6 chiffres pour le vérifier. Body : { email, password?, code?, method? }
     */
    #[Route('/api/security/advanced/recovery-email', name: 'api_security_advanced_recovery_email_set', methods: ['POST'])]
    public function setRecoveryEmail(
        Request $request,
        UserPasswordHasherInterface $passwordHasher,
        #[Autowire(service: 'limiter.account_sensitive')] RateLimiterFactory $sensitiveLimiter,
    ): JsonResponse {
        if (!$sensitiveLimiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez plus tard.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $data = json_decode($request->getContent(), true);
        $email = is_array($data) && is_string($data['email'] ?? null) ? mb_strtolower(trim($data['email'])) : '';
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 180) {
            return new JsonResponse(['error' => 'Adresse email invalide.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        if (mb_strtolower((string) $user->getEmail()) === $email) {
            return new JsonResponse(['error' => 'Choisissez une adresse différente de l\'email principal du compte.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $proofError = $this->requireProof($user, $data, $request, $passwordHasher);
        if ($proofError !== null) {
            return $proofError;
        }

        $settings = $this->mfaVerification->settingsFor($user);
        $settings->setRecoveryEmail($email);
        $settings->setRecoveryEmailVerified(false);
        $settings->touch();
        $this->entityManager->persist($settings);
        $this->entityManager->flush();
        $this->audit->log($user, 'recovery_email_set', $request, ['domain' => substr(strrchr((string) $email, '@') ?: '', 1)]);
        try {
            $this->securityMailer->notifyRecoveryEmailChanged($user, $email);
        } catch (\Throwable) {
            // La notification ne doit jamais bloquer la réponse.
        }

        $sent = $this->sendRecoveryEmailCode($user, $email);

        return new JsonResponse([
            'ok' => true,
            'registered' => true,
            'pendingVerification' => true,
            'sent' => $sent,
            'mailLocked' => !$this->securityMailer->isEnabled(),
            'settings' => $this->serializeSettings($settings),
        ]);
    }

    /** Vérifie le code à 6 chiffres reçu par l'adresse de récupération. Body : { code } */
    #[Route('/api/security/advanced/recovery-email/verify', name: 'api_security_advanced_recovery_email_verify', methods: ['POST'])]
    public function verifyRecoveryEmail(
        Request $request,
        #[Autowire(service: 'limiter.security_email_otp')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de demandes. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $data = json_decode($request->getContent(), true);
        $code = is_array($data) && is_string($data['code'] ?? null) ? preg_replace('/\s+/', '', $data['code']) : '';
        if (!is_string($code) || !ctype_digit($code) || strlen($code) !== 6) {
            return new JsonResponse(['error' => 'Code à 6 chiffres attendu.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $settings = $this->mfaVerification->settingsFor($user);
        $expectedEmail = $settings->getRecoveryEmail();
        if ($expectedEmail === null) {
            return new JsonResponse(['error' => 'Aucun email de récupération enregistré.'], Response::HTTP_CONFLICT);
        }

        $repository = $this->entityManager->getRepository(SecurityChallenge::class);
        // Le challenge associe le code (haché) à l'adresse en attente : le code
        // n'est valable que pour l'email actuellement enregistré.
        $challenge = $repository->findOneBy([
            'user' => $user,
            'purpose' => SecurityChallenge::PURPOSE_RECOVERY_EMAIL,
            'challenge' => hash('sha256', $code) . '|' . hash('sha256', $expectedEmail),
        ]);

        if (!$challenge instanceof SecurityChallenge || !$challenge->isConsumable()) {
            $this->audit->log($user, 'recovery_email_verify_failed', $request);

            return new JsonResponse(['error' => 'Code incorrect ou expiré. Demandez un nouvel envoi.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $this->challenges->consume($challenge);
        $settings->setRecoveryEmailVerified(true);
        $settings->touch();
        $this->entityManager->persist($settings);
        $this->entityManager->flush();
        $this->audit->log($user, 'recovery_email_verified', $request);
        try {
            $this->securityMailer->notifyRecoveryEmailVerified($user);
        } catch (\Throwable) {
            // La notification ne doit jamais bloquer la réponse.
        }

        return new JsonResponse(['ok' => true, 'verified' => true, 'settings' => $this->serializeSettings($settings)]);
    }

    /** Renvoie un code à 6 chiffres pour l'adresse de récupération en attente. */
    #[Route('/api/security/advanced/recovery-email/resend', name: 'api_security_advanced_recovery_email_resend', methods: ['POST'])]
    public function resendRecoveryEmailCode(
        Request $request,
        #[Autowire(service: 'limiter.security_email_otp')] RateLimiterFactory $limiter,
    ): JsonResponse {
        if (!$limiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de demandes. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $settings = $this->mfaVerification->settingsFor($user);
        $email = $settings->getRecoveryEmail();
        if ($email === null) {
            return new JsonResponse(['error' => 'Aucun email de récupération enregistré.'], Response::HTTP_CONFLICT);
        }

        $sent = $this->sendRecoveryEmailCode($user, $email);

        return new JsonResponse(['ok' => true, 'sent' => $sent, 'mailLocked' => !$this->securityMailer->isEnabled()]);
    }

    /** Retire l'email de récupération. Body : preuve (password? / code? / method?). */
    #[Route('/api/security/advanced/recovery-email', name: 'api_security_advanced_recovery_email_delete', methods: ['DELETE'])]
    public function deleteRecoveryEmail(
        Request $request,
        UserPasswordHasherInterface $passwordHasher,
        #[Autowire(service: 'limiter.account_sensitive')] RateLimiterFactory $sensitiveLimiter,
    ): JsonResponse {
        if (!$sensitiveLimiter->create($request->getClientIp())->consume(1)->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives. Réessayez plus tard.'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $data = json_decode($request->getContent(), true);
        $data = is_array($data) ? $data : [];
        $proofError = $this->requireProof($user, $data, $request, $passwordHasher);
        if ($proofError !== null) {
            return $proofError;
        }

        $settings = $this->mfaVerification->settingsFor($user);
        $settings->setRecoveryEmail(null);
        $settings->setRecoveryEmailVerified(false);
        $settings->touch();
        $this->entityManager->persist($settings);
        $this->entityManager->flush();
        $this->audit->log($user, 'recovery_email_removed', $request);
        try {
            $this->securityMailer->notifyRecoveryEmailChanged($user, null);
        } catch (\Throwable) {
            // La notification ne doit jamais bloquer la réponse.
        }

        return new JsonResponse(['ok' => true, 'settings' => $this->serializeSettings($settings)]);
    }

    private function sendRecoveryEmailCode(User $user, string $email): bool
    {
        if (!$this->securityMailer->isEnabled()) {
            return false;
        }
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        // challenge = sha256(code) | sha256(email) : lie le code à l'adresse en attente.
        $this->challenges->create($user, SecurityChallenge::PURPOSE_RECOVERY_EMAIL, hash('sha256', $code) . '|' . hash('sha256', $email), 10);
        $this->securityMailer->sendRecoveryEmailCode($email, $user, $code);

        return true;
    }

    // ── Sessions actives ────────────────────────────────────────────────────

    #[Route('/api/security/sessions', name: 'api_security_sessions_list', methods: ['GET'])]
    public function sessions(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $currentFamily = $this->currentFamily($request);
        $firstCreatedByFamily = $this->firstCreatedByFamily($user);

        $sessions = [];
        foreach ($this->sessionService->activeFamilies($user) as $token) {
            $family = $token->getFamily();
            $parsed = $this->deviceParser->parse($token->getUserAgent());
            $browser = $token->getBrowser() ?? $parsed['browser'];
            $os = $token->getOs() ?? $parsed['os'];
            $browserVersion = $token->getBrowserVersion() ?? $parsed['browserVersion'];
            $osVersion = $token->getOsVersion() ?? $parsed['osVersion'];
            $deviceModel = $token->getDeviceModel() ?? $parsed['deviceModel'];
            $label = trim($browser . ($browserVersion ? ' ' . $browserVersion : '') . ' · ' . $os . ($osVersion ? ' ' . $osVersion : '') . ($deviceModel ? ' · ' . $deviceModel : ''));
            if (($browser === 'Inconnu' || $browser === '') && ($os === 'Inconnu' || $os === '')) {
                // Anciennes sessions créées avant la détection avancée : on ne
                // peut pas deviner l'appareil, mais on l'affiche honnêtement.
                $label = $token->getUserAgent() ? $label : 'Appareil non identifié (ancienne session)';
            }
            $location = array_filter([$token->getCity(), $token->getCountry()]);
            $sessions[] = [
                'family' => $family,
                'browser' => $browser,
                'browserVersion' => $browserVersion,
                'os' => $os,
                'osVersion' => $osVersion,
                'deviceType' => $token->getDeviceType() ?? $parsed['deviceType'],
                'deviceModel' => $deviceModel,
                'deviceLabel' => $label,
                'deviceFingerprint' => $token->getDeviceFingerprint() ?? $parsed['fingerprint'],
                'ipAddress' => $token->getIpAddress(),
                'city' => $token->getCity(),
                'country' => $token->getCountry(),
                'countryCode' => $token->getCountryCode(),
                'locationLabel' => $location !== [] ? implode(', ', $location) : null,
                'userAgent' => $token->getUserAgent(),
                'engine' => $parsed['engine'],
                'createdAt' => ($firstCreatedByFamily[$family] ?? $token->getCreatedAt())->format(DATE_ATOM),
                'lastActiveAt' => $token->getLastActiveAt()?->format(DATE_ATOM) ?? $token->getCreatedAt()->format(DATE_ATOM),
                'expiresAt' => $token->getExpiresAt()->format(DATE_ATOM),
                'isTrusted' => $token->isTrusted(),
                'isCurrent' => $currentFamily !== null && hash_equals($currentFamily, $family),
            ];
        }

        usort($sessions, static fn (array $a, array $b) => [$b['isCurrent'] ? 1 : 0, $b['lastActiveAt']] <=> [$a['isCurrent'] ? 1 : 0, $a['lastActiveAt']]);

        return new JsonResponse(['sessions' => $sessions]);
    }

    /** Révoque une session (famille de refresh tokens). */
    #[Route('/api/security/sessions/{family}', name: 'api_security_sessions_revoke', methods: ['DELETE'], requirements: ['family' => '[a-f0-9]{64}'])]
    public function sessionRevoke(string $family, Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }
        $currentFamily = $this->currentFamily($request);
        if ($currentFamily !== null && hash_equals($currentFamily, $family)) {
            return new JsonResponse(['error' => 'Utilisez la déconnexion pour fermer la session courante.'], Response::HTTP_BAD_REQUEST);
        }

        $revoked = $this->sessionService->revokeFamilyForUser($user, $family);
        $this->entityManager->flush();
        $this->audit->log($user, 'session_revoked', $request, ['family' => substr($family, 0, 12)]);

        return new JsonResponse(['ok' => $revoked]);
    }

    /** Révoque toutes les autres sessions. */
    #[Route('/api/security/sessions/revoke-others', name: 'api_security_sessions_revoke_others', methods: ['POST'])]
    public function sessionsRevokeOthers(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }
        $currentFamily = $this->currentFamily($request);
        $revoked = $this->sessionService->revokeOtherFamilies($user, $currentFamily);
        $this->entityManager->flush();
        $this->audit->log($user, 'sessions_revoked_others', $request, ['count' => $revoked]);
        try {
            $this->securityMailer->notifySessionsRevokedOthers($user, $revoked);
        } catch (\Throwable) {
            // L'email ne bloque pas la révocation.
        }

        return new JsonResponse(['ok' => true, 'revoked' => $revoked]);
    }

    /** Marque une session comme fiable (ou non). Body : { trusted: bool } */
    #[Route('/api/security/sessions/{family}/trust', name: 'api_security_sessions_trust', methods: ['PATCH'], requirements: ['family' => '[a-f0-9]{64}'])]
    public function sessionTrust(string $family, Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data) || !array_key_exists('trusted', $data)) {
            return new JsonResponse(['error' => 'Le champ trusted est obligatoire.'], Response::HTTP_BAD_REQUEST);
        }
        $trusted = (bool) $data['trusted'];

        $found = $this->sessionService->setFamilyTrusted($user, $family, $trusted);
        $this->entityManager->flush();
        $this->audit->log($user, $trusted ? 'session_trusted' : 'session_untrusted', $request, ['family' => substr($family, 0, 12)]);

        $response = new JsonResponse(['ok' => $found > 0, 'trusted' => $trusted]);
        if ($trusted && $found > 0) {
            $parsed = $this->deviceParser->parse($request->headers->get('User-Agent'));
            $rawSecret = $request->cookies->get('medisecours_trusted_device');
            $secret = is_string($rawSecret) && preg_match('/^[a-f0-9]{64}$/i', $rawSecret) === 1
                ? strtolower($rawSecret)
                : bin2hex(random_bytes(32));
            $device = $this->trustedDevices->trust($user, [
                'fingerprint' => $parsed['fingerprint'] ?? null,
                'secretHash' => hash('sha256', $secret),
                'label' => $parsed['browser'] ?? 'Appareil',
                'browser' => $parsed['browser'] ?? null,
                'os' => $parsed['os'] ?? null,
                'deviceType' => $parsed['deviceType'] ?? null,
            ]);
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
        } elseif (!$trusted && $request->cookies->has('medisecours_trusted_device')) {
            $response->headers->clearCookie('medisecours_trusted_device', '/', null, $request->isSecure(), true, false, Cookie::SAMESITE_LAX);
        }

        return $response;
    }

    // ── Journal de sécurité ─────────────────────────────────────────────────

    #[Route('/api/security/audit-log', name: 'api_security_audit_log', methods: ['GET'])]
    public function auditLog(Request $request): JsonResponse
    {
        $user = $this->currentUser();
        if (!$user) {
            return $this->unauthorized();
        }

        $limit = min(50, max(1, (int) $request->query->get('limit', 20)));
        $offset = max(0, (int) $request->query->get('offset', 0));

        $repository = $this->entityManager->getRepository(SecurityAuditLog::class);
        $total = (int) $this->entityManager->createQuery(
            'SELECT COUNT(l.id) FROM App\Entity\SecurityAuditLog l WHERE l.user = :user'
        )->setParameter('user', $user)->getSingleScalarResult();

        $entries = $repository->findBy(['user' => $user], ['createdAt' => 'DESC'], $limit, $offset);

        return new JsonResponse([
            'items' => array_map(function (SecurityAuditLog $entry) {
                $parsed = $this->deviceParser->parse($entry->getUserAgent());
                $meta = $entry->getMetadata() ?? [];
                $description = is_string($meta['device'] ?? null) && $meta['device'] !== ''
                    ? $meta['device']
                    : $parsed['detailedLabel'];
                $location = array_filter([$meta['city'] ?? null, $meta['country'] ?? null]);

                return [
                    'id' => $entry->getId(),
                    'action' => $entry->getAction(),
                    'ipAddress' => $entry->getIpAddress(),
                    'deviceLabel' => $description,
                    'deviceType' => is_string($meta['deviceType'] ?? null) ? $meta['deviceType'] : $parsed['deviceType'],
                    'browser' => is_string($meta['browser'] ?? null) ? $meta['browser'] : $parsed['browser'],
                    'browserVersion' => is_string($meta['browserVersion'] ?? null) ? $meta['browserVersion'] : $parsed['browserVersion'],
                    'os' => is_string($meta['os'] ?? null) ? $meta['os'] : $parsed['os'],
                    'osVersion' => is_string($meta['osVersion'] ?? null) ? $meta['osVersion'] : $parsed['osVersion'],
                    'deviceModel' => is_string($meta['deviceModel'] ?? null) ? $meta['deviceModel'] : $parsed['deviceModel'],
                    'deviceFingerprint' => is_string($meta['deviceFingerprint'] ?? null) ? $meta['deviceFingerprint'] : $parsed['fingerprint'],
                    'locationLabel' => $location !== [] ? implode(', ', $location) : null,
                    'userAgent' => $entry->getUserAgent(),
                    'metadata' => $meta,
                    'createdAt' => $entry->getCreatedAt()->format(DATE_ATOM),
                ];
            }, $entries),
            'total' => $total,
            'limit' => $limit,
            'offset' => $offset,
        ]);
    }

    // ── Helpers ─────────────────────────────────────────────────────────────

    private function currentUser(): ?User
    {
        $user = $this->getUser();

        return $user instanceof User ? $user : null;
    }

    private function unauthorized(): JsonResponse
    {
        return new JsonResponse(['error' => 'Authentification requise.'], Response::HTTP_UNAUTHORIZED);
    }

    /** @return array<string, mixed> */
    private function serializeSettings(\App\Entity\UserSecuritySettings $settings): array
    {
        return [
            'loginNotifications' => $settings->isLoginNotifications(),
            'newDeviceAlerts' => $settings->isNewDeviceAlerts(),
            'sessionTimeoutMinutes' => $settings->getSessionTimeoutMinutes(),
            'requireMfaForSensitive' => $settings->isRequireMfaForSensitive(),
            'backupCodesGeneratedAt' => $settings->getBackupCodesGeneratedAt()?->format(DATE_ATOM),
            'emailProofEnabled' => $this->securityMailer->isEnabled(),
            'mailLocked' => !$this->securityMailer->isEnabled(),
            'advancedProtection' => $settings->isAdvancedProtection(),
            'recoveryEmail' => $settings->getRecoveryEmail(),
            'recoveryEmailVerified' => $settings->isRecoveryEmailVerified(),
        ];
    }

    /**
     * Exige une preuve (mot de passe OU second facteur) pour une action sensible.
     * Si la double authentification est active sur le compte, un mot de passe
     * seul ne suffit pas : un code (TOTP, récupération ou email) est requis.
     *
     * @param array<string, mixed> $data
     */
    private function requireProof(User $user, array $data, Request $request, UserPasswordHasherInterface $passwordHasher): ?JsonResponse
    {
        $mfaActive = $this->mfaVerification->isEnabled($user);
        $password = is_string($data['password'] ?? null) ? $data['password'] : '';
        $code = is_string($data['code'] ?? null) ? trim($data['code']) : '';
        $method = is_string($data['method'] ?? null) ? $data['method'] : ($code !== '' ? 'totp' : null);

        $passwordOk = $password !== '' && $passwordHasher->isPasswordValid($user, $password);
        $codeOk = false;

        if ($code !== '') {
            if ($method === 'recovery') {
                $codeOk = $this->mfaVerification->verifyRecoveryCode($user, $code);
            } elseif ($method === 'email') {
                $codeOk = $this->verifyEmailCode($user, $code);
            } else {
                $codeOk = $this->mfaVerification->verifyTotp($user, $code)['ok'];
            }
        }

        if ($mfaActive) {
            if ($codeOk) {
                $this->audit->log($user, 'step_up_ok', $request, ['method' => $method]);

                return null;
            }
            if ($code !== '') {
                $this->audit->log($user, 'step_up_failed', $request, ['method' => $method]);

                return new JsonResponse([
                    'error' => 'Code incorrect ou déjà utilisé.',
                    'code' => 'mfa_failed',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            return new JsonResponse([
                'error' => 'Entrez votre mot de passe et un code de double authentification.',
                'code' => 'mfa_required',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($passwordOk || $codeOk) {
            return null;
        }

        // Compte sans mot de passe local (Google) et sans MFA : on accepte la session.
        if ($user->getGoogleId() !== null && $password === '' && $code === '') {
            return null;
        }

        return new JsonResponse([
            'error' => $password !== '' ? 'Mot de passe incorrect.' : 'Fournissez une preuve (mot de passe ou code).',
            'code' => 'proof_required',
        ], Response::HTTP_UNPROCESSABLE_ENTITY);
    }

    private function verifyEmailCode(User $user, string $code): bool
    {
        $normalized = preg_replace('/\s+/', '', $code) ?? '';
        if (!ctype_digit($normalized)) {
            return false;
        }
        $hash = hash('sha256', $normalized);
        $repository = $this->entityManager->getRepository(SecurityChallenge::class);
        $challenge = $repository->findOneBy([
            'user' => $user,
            'purpose' => SecurityChallenge::PURPOSE_EMAIL_CODE,
            'challenge' => $hash,
        ]);
        if (!$challenge instanceof SecurityChallenge || !$challenge->isConsumable()) {
            return false;
        }

        return $this->challenges->consume($challenge);
    }

    /** Détecte la fin d'une modification et signale si la MFA vient d'être désactivée. */
    private function afterSecurityChange(User $user, Request $request): JsonResponse
    {
        $stillEnabled = $this->mfaVerification->isEnabled($user);
        if (!$stillEnabled) {
            $this->purgeRecoveryCodes($user);
            $this->audit->log($user, 'mfa_disabled', $request);
            try {
                $this->securityMailer->notifyMfaDisabled($user);
            } catch (\Throwable) {
                // La notification ne doit jamais bloquer la réponse.
            }
        }

        return new JsonResponse(['ok' => true, 'mfaEnabled' => $stillEnabled]);
    }

    private function purgeRecoveryCodes(User $user): void
    {
        try {
            $this->entityManager->createQuery('DELETE App\Entity\BackupCode c WHERE c.user = :user')
                ->setParameter('user', $user)
                ->execute();
            $settings = $this->mfaVerification->settingsFor($user);
            $settings->setBackupCodesGeneratedAt(null);
            $this->entityManager->persist($settings);
        } catch (\Throwable) {
            // Le nettoyage ne doit jamais bloquer la réponse.
        }
    }

    /** @return array<string, \DateTimeImmutable> */
    private function firstCreatedByFamily(User $user): array
    {
        $rows = $this->entityManager->createQuery(
            'SELECT t.family AS family, MIN(t.createdAt) AS firstCreated
             FROM App\Entity\RefreshToken t
             WHERE t.user = :user
             GROUP BY t.family'
        )->setParameter('user', $user)->getArrayResult();

        $map = [];
        foreach ($rows as $row) {
            $created = $row['firstCreated'];
            if ($created instanceof \DateTimeImmutable) {
                $map[$row['family']] = $created;
            } elseif ($created instanceof \DateTime) {
                $map[$row['family']] = \DateTimeImmutable::createFromMutable($created);
            } else {
                // PostgreSQL/PDO renvoie souvent les MIN() de timestamp en chaîne.
                try {
                    $map[$row['family']] = new \DateTimeImmutable((string) $created);
                } catch (\Throwable) {
                    continue;
                }
            }
        }

        return $map;
    }

    private function currentFamily(Request $request): ?string
    {
        $refreshCookie = $request->cookies->get('medisecours_refresh');
        if (!is_string($refreshCookie) || trim($refreshCookie) === '') {
            return null;
        }
        $token = $this->sessionService->findRefreshToken($refreshCookie);

        return $token?->getFamily();
    }
}
