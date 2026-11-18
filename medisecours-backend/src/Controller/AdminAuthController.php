<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\User;
use App\Service\AuthSessionFactory;
use App\Service\SecurityAuditService;
use App\Service\SecurityMailerService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Portail d'administration (/brenyayel-admin côté frontend).
 *
 * Réservé aux administrateurs de la plateforme disposant d'une adresse du
 * domaine interne (paramètre app.admin_email_domain, par défaut
 * medisecours.batirlepays.com). Ce domaine est le même que celui utilisé
 * pour joindre la plateforme ; aucun fournisseur externe (gmail, microsoft,
 * yahoo…) n'est accepté.
 *
 * La réponse d'échec est volontairement générique : impossible de savoir si
 * le compte existe, si l'email est du domaine interne ou si le mot de passe
 * est faux.
 */
#[Route('/api/auth', name: 'api_admin_auth_')]
class AdminAuthController extends AbstractController
{
    public function __construct(
        private readonly AuthSessionFactory $sessionFactory,
        private readonly SecurityAuditService $securityAudit,
        private readonly SecurityMailerService $securityMailer,
        private readonly string $adminEmailDomain,
    ) {
    }

    /**
     * Connexion au portail d'administration.
     * Rate limit : 10 tentatives / minute / IP.
     */
    #[Route('/admin-login', name: 'admin_login', methods: ['POST'])]
    public function adminLogin(
        Request $request,
        UserPasswordHasherInterface $passwordHasher,
        EntityManagerInterface $entityManager,
        #[Autowire(service: 'limiter.auth_login')] RateLimiterFactory $loginLimiter
    ): JsonResponse {
        $limiter = $loginLimiter->create($request->getClientIp());
        if (!$limiter->consume(1)->isAccepted()) {
            return new JsonResponse(
                ['error' => 'Trop de tentatives de connexion. Réessayez dans une minute.'],
                Response::HTTP_TOO_MANY_REQUESTS
            );
        }

        $data = json_decode($request->getContent(), true);
        if (!is_array($data) || !isset($data['email'], $data['password'])) {
            return new JsonResponse(['error' => 'Email et mot de passe obligatoires.'], Response::HTTP_BAD_REQUEST);
        }

        $email = strtolower(trim((string) $data['email']));
        $password = (string) $data['password'];
        $allowedDomain = strtolower(trim($this->adminEmailDomain));

        // Domaine interne uniquement : sinon on n'évalue même pas le mot de passe.
        // (empêche d'utiliser un compte patient/partenaire via ce portail)
        $emailDomain = strtolower((string) substr(strrchr($email, '@') ?: '', 1));
        $isInternalDomain = $allowedDomain !== '' && hash_equals($allowedDomain, $emailDomain);

        $user = $entityManager->getRepository(User::class)->findOneBy(['email' => $email]);

        // Compte verrouillé après trop d'échecs.
        if ($user instanceof User && $user->isLocked()) {
            $retry = $user->getLockedUntil()?->getTimestamp() ?? (time() + 900);

            return new JsonResponse([
                'error' => 'Trop d\'échecs de connexion. Compte verrouillé temporairement.',
                'code' => 'account_locked',
                'retryAfter' => max(60, $retry - time()),
            ], Response::HTTP_LOCKED);
        }

        $passwordValid = $user instanceof User
            && $isInternalDomain
            && $passwordHasher->isPasswordValid($user, $password);

        $isAdmin = $user instanceof User && (in_array('ROLE_ADMIN', $user->getRoles(), true) || in_array('ROLE_SUPER_ADMIN', $user->getRoles(), true));

        if (!$passwordValid || !$isAdmin) {
            if ($user instanceof User) {
                $wasUnlocked = !$user->isLocked();
                $user->registerFailedLogin();
                $this->securityAudit->log($user, 'admin_login_failed', $request);
                if ($wasUnlocked && $user->isLocked()) {
                    $this->securityAudit->log($user, 'login_locked', $request, ['lockMinutes' => 15]);
                    try {
                        $this->securityMailer->notifyAccountLocked($user, 15);
                    } catch (\Throwable) {
                        // L'alerte ne doit jamais bloquer la réponse.
                    }
                }
                $entityManager->flush();
            }

            return new JsonResponse(['error' => 'Identifiants invalides.'], Response::HTTP_UNAUTHORIZED);
        }

        if ($user->isBanni()) {
            return new JsonResponse(['error' => 'Votre compte a été banni.'], Response::HTTP_FORBIDDEN);
        }

        if (!$user->isActif()) {
            return new JsonResponse(['error' => 'Votre compte est désactivé.'], Response::HTTP_FORBIDDEN);
        }

        if (!$user->isEmailVerified() && $user->getEmailVerificationToken() !== 'delivery_unavailable') {
            return new JsonResponse([
                'error' => 'Confirmez votre adresse email avant de vous connecter.',
            ], Response::HTTP_FORBIDDEN);
        }

        $result = $this->sessionFactory->buildLoginResult($user, $request);
        $entityManager->flush();

        if (isset($result['mfaRequired'])) {
            $this->securityAudit->log($user, 'admin_login_mfa_challenged', $request);

            return new JsonResponse($result);
        }

        $this->securityAudit->log($user, 'admin_login', $request, ['email' => $email]);

        $response = new JsonResponse([
            'token' => $result['token'],
            'user' => $result['user'],
        ]);
        foreach ($result['cookies'] as $cookie) {
            $response->headers->setCookie($cookie);
        }

        return $response;
    }
}
