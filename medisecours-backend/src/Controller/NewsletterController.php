<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\NewsletterSubscriber;
use App\Service\NewsletterEmailService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Lettre santé MediSecours - double opt-in, désinscription en un clic.
 *
 * - POST /api/newsletter/subscribe : inscription (ou ré-envoi de la
 *   confirmation si l'adresse est en attente). Consentement explicite
 *   obligatoire. Honeypot anti-robots.
 * - GET  /api/newsletter/confirm   : validation du token de double opt-in.
 * - GET  /api/newsletter/unsubscribe : désinscription en un clic.
 *
 * Sans transport SMTP (MAIL_ENABLED=0), l'adresse est confirmée
 * immédiatement afin que le formulaire reste opérationnel - même règle que
 * la vérification d'email à l'inscription.
 *
 * Les réponses ne révèlent jamais si une adresse est déjà membre, au-delà
 * du statut `already_subscribed` nécessaire à une UX correcte côté site.
 */
#[Route('/api/newsletter', name: 'api_newsletter_')]
final class NewsletterController extends AbstractController
{
    private const MAX_TOKEN_LENGTH = 128;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NewsletterEmailService $emailService,
        #[Autowire(service: 'limiter.api_newsletter')]
        private readonly RateLimiterFactory $subscribeLimiter,
        #[Autowire(service: 'limiter.api_public')]
        private readonly RateLimiterFactory $publicLimiter,
    ) {
    }

    #[Route('/subscribe', name: 'subscribe', methods: ['POST'])]
    public function subscribe(Request $request): JsonResponse
    {
        if (!$this->subscribeLimiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return $this->json(['message' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        try {
            $payload = $request->toArray();
        } catch (\Throwable) {
            return $this->json(['message' => 'Corps de requête invalide.'], Response::HTTP_BAD_REQUEST);
        }

        // Honeypot : un robot qui remplit le champ invisible reçoit un succès vide.
        if (trim((string) ($payload['website'] ?? '')) !== '') {
            return $this->json(['status' => 'pending']);
        }

        if (($payload['consent'] ?? false) !== true) {
            return $this->json(['message' => 'Le consentement est nécessaire pour recevoir la lettre.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $email = NewsletterSubscriber::normalizeEmail((string) ($payload['email'] ?? ''));
        if (!NewsletterSubscriber::isValidEmail($email)) {
            return $this->json(['message' => 'Adresse email invalide.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $locale = strtolower(trim((string) ($payload['locale'] ?? 'fr')));
        $locale = in_array($locale, ['fr', 'en'], true) ? $locale : 'fr';
        $source = mb_substr(trim((string) ($payload['source'] ?? 'footer')), 0, 120) ?: 'footer';

        $subscriber = $this->em->getRepository(NewsletterSubscriber::class)->findOneBy(['email' => $email]);

        if ($subscriber !== null && $subscriber->getStatus() === NewsletterSubscriber::STATUS_CONFIRMED) {
            return $this->json(['status' => 'already_subscribed']);
        }

        $isNew = $subscriber === null;
        if ($isNew) {
            $subscriber = new NewsletterSubscriber();
            $subscriber->setEmail($email);
            $subscriber->markPending($locale, $source, new \DateTimeImmutable());
            $this->em->persist($subscriber);
        } else {
            // Pending ou désinscrit : on (re)génère les tokens et on renvoie l'email.
            $subscriber->markPending($locale, $source, new \DateTimeImmutable());
        }

        $confirmToken = $subscriber->issueConfirmToken();
        $unsubscribeToken = $subscriber->issueUnsubscribeToken();
        // Persister d'abord : le lien envoyé par email doit toujours être valide.
        $this->em->flush();

        if (!$this->emailService->isEnabled()) {
            // Pas de SMTP : le consentement ayant été donné explicitement, on active sans attendre.
            $subscriber->confirm();
            $this->em->flush();

            return $this->json(['status' => 'confirmed']);
        }

        $sent = $this->emailService->sendConfirmation($subscriber, $confirmToken, $unsubscribeToken);
        if (!$sent) {
            // Transport en échec : ne pas bloquer l'utilisateur, aligné sur la règle d'inscription compte.
            $subscriber->confirm();
            $this->em->flush();

            return $this->json(['status' => 'confirmed']);
        }

        return $this->json(['status' => 'pending']);
    }

    #[Route('/confirm', name: 'confirm', methods: ['GET', 'POST'])]
    public function confirm(Request $request): JsonResponse
    {
        if (!$this->publicLimiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return $this->json(['message' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $token = $this->extractToken($request);
        if ($token === null) {
            return $this->json(['status' => 'invalid'], Response::HTTP_BAD_REQUEST);
        }

        $subscriber = $this->em->getRepository(NewsletterSubscriber::class)
            ->findOneBy(['confirmTokenHash' => NewsletterSubscriber::hashToken($token)]);

        if ($subscriber === null || !$subscriber->isConfirmTokenValid($token)) {
            return $this->json(['status' => 'invalid'], Response::HTTP_BAD_REQUEST);
        }

        $subscriber->confirm();
        $this->em->flush();

        try {
            $this->emailService->sendWelcome((string) $subscriber->getEmail(), $subscriber->getLocale());
        } catch (\Throwable) {
            // Le bienvenue ne bloque pas la confirmation.
        }

        return $this->json(['status' => 'confirmed']);
    }

    #[Route('/unsubscribe', name: 'unsubscribe', methods: ['GET', 'POST'])]
    public function unsubscribe(Request $request): JsonResponse
    {
        if (!$this->publicLimiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return $this->json(['message' => 'Trop de tentatives. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $token = $this->extractToken($request);
        if ($token === null) {
            return $this->json(['status' => 'invalid'], Response::HTTP_BAD_REQUEST);
        }

        $subscriber = $this->em->getRepository(NewsletterSubscriber::class)
            ->findOneBy(['unsubscribeTokenHash' => NewsletterSubscriber::hashToken($token)]);

        if ($subscriber === null || !$subscriber->isUnsubscribeTokenValid($token)) {
            return $this->json(['status' => 'invalid'], Response::HTTP_BAD_REQUEST);
        }

        // Idempotent : se désinscrire deux fois renvoie le même succès.
        $subscriber->unsubscribe();
        $this->em->flush();

        return $this->json(['status' => 'unsubscribed']);
    }

    private function extractToken(Request $request): ?string
    {
        $token = $request->query->get('token');

        if ($token === null && $request->isMethod('POST')) {
            try {
                $payload = $request->toArray();
                $token = $payload['token'] ?? null;
            } catch (\Throwable) {
                $token = null;
            }
        }

        if (!is_string($token)) {
            return null;
        }
        $token = trim($token);

        if ($token === '' || mb_strlen($token) > self::MAX_TOKEN_LENGTH || !ctype_xdigit($token)) {
            return null;
        }

        return $token;
    }

}
