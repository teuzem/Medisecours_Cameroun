<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Notification;
use App\Entity\PushSubscription;
use App\Entity\User;
use App\Service\Mailer\PlatformName;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Persistance des notifications in-app + diffusion Web Push persistante.
 *
 * Chaque notification créée est aussi envoyée en Web Push aux appareils
 * abonnés du destinataire (Android, iPhone, ordinateur). Les rappels santé
 * (`rappel_*`) possèdent déjà un envoi dédié avec une charge enrichie et ne
 * sont donc pas dupliqués ici.
 */
final class NotificationService
{
    /** Types déjà poussés par ReminderService (charge utile enrichie). */
    private const PUSHED_ELSEWHERE = [
        'rappel_anc',
        'rappel_dpa',
        'rappel_cpon',
        'rappel_vaccin',
        'rappel_pharmacie',
        'rappel_sante',
    ];

    private const BODY_MAX_LENGTH = 240;

    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly ?WebPushService $webPush = null,
    ) {
    }

    /**
     * @param array<string, mixed>|null $pushOptions Clés optionnelles : tag, url, requireInteraction
     */
    public function create(User $recipient, string $type, string $title, ?string $body = null, ?string $link = null, ?array $pushOptions = null): void
    {
        $notification = (new Notification())
            ->setRecipient($recipient)
            ->setType($type)
            ->setTitle($title)
            ->setBody($body)
            ->setLink($link);

        $this->entityManager->persist($notification);
        // Persist seul ne garantit pas l'enregistrement : chaque appelant ne
        // flush pas. On flush ici pour que LA NOTIFICATION ne soit jamais
        // perdue, quel que soit le role ou le controller appele.
        $this->entityManager->flush();

        if ($this->webPush === null || in_array($type, self::PUSHED_ELSEWHERE, true)) {
            return;
        }

        // Diffusion best-effort : un échec push ne doit jamais bloquer la
        // création de la notification en base.
        try {
            $this->fanOutPush($recipient, $type, $title, $body, $link, $pushOptions ?? []);
        } catch (\Throwable) {
            // Silencieux par conception.
        }
    }

    /** @param array<string, mixed> $options */
    private function fanOutPush(User $recipient, string $type, string $title, ?string $body, ?string $link, array $options): void
    {
        /** @var list<PushSubscription> $subscriptions */
        $subscriptions = $this->entityManager->getRepository(PushSubscription::class)->findBy(['user' => $recipient]);
        if ($subscriptions === []) {
            return;
        }

        $payload = [
            // Comme les applis modernes : le nom de la plateforme est le titre
            // de la notification sur l'appareil, le détail fait le corps.
            'title' => 'MediSecours+',
            'body' => $this->sanitizePayloadText(
                $type === 'security_login'
                    ? PlatformName::strip($title)
                    : PlatformName::strip($title . ' — ' . ($body ?? '')),
                self::BODY_MAX_LENGTH,
            ),
            'appName' => 'MediSecours+',
            'url' => is_string($options['url'] ?? null) && str_starts_with($options['url'], '/') ? $options['url'] : ($link ?? '/notifications'),
            'tag' => is_string($options['tag'] ?? null) ? $options['tag'] : 'notif-' . substr(hash('sha256', $type . '|' . $title . '|' . ($body ?? '')), 0, 40),
            'requireInteraction' => (bool) ($options['requireInteraction'] ?? false),
            'renotify' => true,
            // Le service worker adapte vibration/sonnerie (ex. call_incoming).
            'type' => $type,
        ];

        $dirty = false;
        foreach ($subscriptions as $subscription) {
            $result = $this->webPush->send(
                $subscription->getEndpoint(),
                $subscription->getPublicKey(),
                $subscription->getAuthSecret(),
                $payload,
            );
            if ($result['ok']) {
                $subscription->setLastSuccessAt(new \DateTimeImmutable());
                $dirty = true;
                continue;
            }
            if ($result['gone']) {
                $this->entityManager->remove($subscription);
                $dirty = true;
            }
        }

        if ($dirty) {
            // NOTE : l'appelant flush() lui-même ; ce flush est best-effort.
            try {
                $this->entityManager->flush();
            } catch (\Throwable) {
                // Silencieux : le push n'est jamais bloquant.
            }
        }
    }

    private function sanitizePayloadText(string $text, int $maxLength): string
    {
        $flat = trim((string) preg_replace('/\s+/u', ' ', strip_tags($text)));

        return mb_strlen($flat) > $maxLength ? mb_substr($flat, 0, $maxLength - 1) . '…' : $flat;
    }
}
