<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\ContactMessage;
use App\Entity\User;
use App\Service\ContactEmailService;
use App\Service\NotificationService;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Formulaire de contact public (/contact).
 *
 * - POST /api/contact : valide, persiste et notifie l'équipe support
 *   (reply-to = visiteur). Honeypot anti-robots, double consentement
 *   (confidentialité) exigé.
 * - GET  /api/admin/contact-messages : liste paginée pour les admins.
 * - POST /api/admin/contact-messages/{id}/archive : archivage d'un message.
 *
 * Aucune IP n'est conservée. Les messages restent en base pour audit.
 */
#[Route('/api', name: 'api_contact_')]
final class ContactController extends AbstractController
{
    private const MIN_MESSAGE = 10;
    private const MAX_MESSAGE = 5000;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ContactEmailService $contactEmailService,
        private readonly NotificationService $notifications,
        private readonly LoggerInterface $logger,
        #[Autowire(service: 'limiter.api_contact')]
        private readonly RateLimiterFactory $formLimiter,
        #[Autowire(service: 'limiter.api_public')]
        private readonly RateLimiterFactory $publicLimiter,
    ) {
    }

    /** @return list<string> */
    private function adminEmails(): array
    {
        $rows = $this->em->getConnection()->fetchAllAssociative(
            'SELECT email FROM "user" WHERE (roles::text LIKE :admin OR roles::text LIKE :super) AND actif = true AND banni = false',
            ['admin' => '%ROLE_ADMIN%', 'super' => '%ROLE_SUPER_ADMIN%'],
        );

        return array_values(array_unique(array_filter(array_map(
            static fn (array $row): string => mb_strtolower(trim((string) ($row['email'] ?? ''))),
            $rows,
        ))));
    }

    /**
     * Notifie chaque administrateur actif : notification persistée + Web Push
     * ouvrant la fiche de la demande dans la console.
     */
    private function notifyAdmins(ContactMessage $contactMessage): void
    {
        $rows = $this->em->getConnection()->fetchAllAssociative(
            'SELECT id FROM "user" WHERE (roles::text LIKE :admin OR roles::text LIKE :super) AND actif = true AND banni = false',
            ['admin' => '%ROLE_ADMIN%', 'super' => '%ROLE_SUPER_ADMIN%'],
        );
        $adminIds = array_map(static fn (array $row): int => (int) $row['id'], $rows);

        if ($adminIds === []) {
            return;
        }

        $admins = $this->em->getRepository(User::class)->findBy(['id' => $adminIds]);
        $motifLabel = $this->contactEmailService->motifLabel($contactMessage->getMotif());
        $subject = $contactMessage->getSubject() !== '' ? $contactMessage->getSubject() : $motifLabel;
        $title = 'Nouvelle demande de contact';
        $body = sprintf('%s · %s', $contactMessage->getName(), mb_substr($subject, 0, 120));
        $link = '/admin/demandes-contact?message=' . $contactMessage->getId();

        foreach ($admins as $admin) {
            $this->notifications->create($admin, 'contact_message', $title, $body, $link);
        }

        $this->em->flush();
    }

    #[Route('/contact', name: 'submit', methods: ['POST'])]
    public function submit(Request $request): JsonResponse
    {
        if (!$this->formLimiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return $this->json(['message' => 'Trop de messages envoyés. Réessayez dans une minute.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        try {
            $payload = $request->toArray();
        } catch (\Throwable) {
            return $this->json(['message' => 'Corps de requête invalide.'], Response::HTTP_BAD_REQUEST);
        }

        // Honeypot : un robot reçoit un succès vide, rien n'est persisté ni envoyé.
        if (trim((string) ($payload['website'] ?? '')) !== '') {
            return $this->json(['status' => 'received']);
        }

        if (($payload['consent'] ?? false) !== true) {
            return $this->json(['message' => 'Le consentement à la politique de confidentialité est nécessaire.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $name = trim((string) ($payload['name'] ?? ''));
        if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
            return $this->json(['message' => 'Indiquez un nom valide (2 à 120 caractères).'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $email = mb_strtolower(trim((string) ($payload['email'] ?? '')), 'UTF-8');
        if ($email === '' || mb_strlen($email) > 180 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            return $this->json(['message' => 'Adresse email invalide.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $message = trim((string) ($payload['message'] ?? ''));
        if (mb_strlen($message) < self::MIN_MESSAGE || mb_strlen($message) > self::MAX_MESSAGE) {
            return $this->json(['message' => sprintf('Le message doit contenir entre %d et %d caractères.', self::MIN_MESSAGE, self::MAX_MESSAGE)], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $motif = ContactMessage::normalizeMotif((string) ($payload['motif'] ?? 'general'));
        $subject = mb_substr(trim((string) ($payload['subject'] ?? '')), 0, 160);
        $locale = strtolower(trim((string) ($payload['locale'] ?? 'fr')));

        $contactMessage = new ContactMessage();
        $contactMessage->setName($name);
        $contactMessage->setEmail($email);
        $contactMessage->setMotif($motif);
        $contactMessage->setSubject($subject);
        $contactMessage->setMessage($message);
        $contactMessage->setLocale($locale);

        $this->em->persist($contactMessage);
        $this->em->flush();

        // La notification est best-effort : le message est conservé même si l'envoi échoue.
        // Les administrateurs reçoivent le mail en copie et la notification push
        // via notifyAdmins() ci-dessous.
        $this->contactEmailService->notifySupport($contactMessage, $this->adminEmails());

        // Push + notification in-app aux administrateurs : la demande s'ouvre
        // directement sur la fiche (/admin/demandes-contact). Best-effort.
        try {
            $this->notifyAdmins($contactMessage);
        } catch (\Throwable $e) {
            $this->logger->warning('Notification admin de contact échouée.', ['id' => $contactMessage->getId(), 'message' => $e->getMessage()]);
        }

        return $this->json(['status' => 'received']);
    }

    #[Route('/admin/contact-messages', name: 'admin_list', methods: ['GET'])]
    public function adminList(Request $request): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        if (!$this->publicLimiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return $this->json(['message' => 'Trop de requêtes.'], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $status = trim((string) $request->query->get('status', ContactMessage::STATUS_NEW));
        $status = $status === ContactMessage::STATUS_ARCHIVED ? ContactMessage::STATUS_ARCHIVED : ContactMessage::STATUS_NEW;
        $page = max(1, $request->query->getInt('page', 1));
        $limit = min(50, max(1, $request->query->getInt('limit', 20)));

        $repository = $this->em->getRepository(ContactMessage::class);
        $total = $repository->count(['status' => $status]);
        $messages = $repository->findBy(
            ['status' => $status],
            ['createdAt' => 'DESC'],
            $limit,
            ($page - 1) * $limit
        );

        return $this->json([
            'items' => array_map(static fn (ContactMessage $m): array => [
                'id' => $m->getId(),
                'name' => $m->getName(),
                'email' => $m->getEmail(),
                'motif' => $m->getMotif(),
                'subject' => $m->getSubject(),
                'message' => $m->getMessage(),
                'locale' => $m->getLocale(),
                'createdAt' => $m->getCreatedAt()->format(\DateTimeInterface::ATOM),
            ], $messages),
            'total' => $total,
            'page' => $page,
            'limit' => $limit,
        ]);
    }

    #[Route('/admin/contact-messages/{id<\d+>}/archive', name: 'admin_archive', methods: ['POST'])]
    public function adminArchive(int $id): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        $message = $this->em->getRepository(ContactMessage::class)->find($id);
        if (!$message instanceof ContactMessage) {
            throw $this->createNotFoundException('Message introuvable.');
        }

        $message->setStatus(ContactMessage::STATUS_ARCHIVED);
        $this->em->flush();

        return $this->json(['status' => 'archived']);
    }
}
