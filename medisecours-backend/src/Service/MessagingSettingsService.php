<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\User;
use App\Entity\UserMessagingSettings;
use App\Repository\UserPreferenceRepository;
use Doctrine\ORM\EntityManagerInterface;

/** Préférences de discussion appliquées côté serveur à tous les appareils. */
final class MessagingSettingsService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly UserPreferenceRepository $preferences,
    ) {
    }

    public function get(User $user): UserMessagingSettings
    {
        $settings = $this->em->getRepository(UserMessagingSettings::class)->findOneBy(['user' => $user]);
        if ($settings instanceof UserMessagingSettings) {
            return $settings;
        }

        $settings = (new UserMessagingSettings())->setUser($user);
        $this->em->persist($settings);
        $this->em->flush();

        return $settings;
    }

    /** Mise à jour partielle, seules les clés connues sont acceptées. */
    public function update(User $user, array $data): UserMessagingSettings
    {
        $settings = $this->get($user);
        foreach (['keepArchived', 'messageNotifications', 'messagePreviews'] as $key) {
            if (array_key_exists($key, $data)) {
                $settings->{'set' . ucfirst($key)}((bool) $data[$key]);
            }
        }
        if (array_key_exists('chatTheme', $data)) {
            $settings->setChatTheme((string) $data['chatTheme']);
        }
        $this->em->flush();

        return $settings;
    }

    /** Un nouveau message doit-il sortir la conversation des archivées ? */
    public function restoreArchivedOnNewMessage(User $user): bool
    {
        return !$this->get($user)->isKeepArchived();
    }

    public function notificationsEnabled(User $user): bool
    {
        if (!$this->get($user)->isMessageNotifications()) {
            return false;
        }
        // Le réglage historique « notifications.messages » des tableaux de bord
        // reste honoré pour les patients et médecins qui l'ont déjà modifié.
        $data = $this->preferences->findOneByUser($user)?->getData() ?? [];
        $messages = $data['notifications']['messages'] ?? null;

        return $messages === null ? true : (bool) $messages;
    }

    public function previewsEnabled(User $user): bool
    {
        return $this->get($user)->isMessagePreviews();
    }
}
