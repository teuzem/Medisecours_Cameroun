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
        if (array_key_exists('callFavorites', $data)) {
            $settings->setCallFavorites($this->sanitizeFavorites($data['callFavorites']));
        }
        if (array_key_exists('blockedUserIds', $data)) {
            $settings->setBlockedUserIds($this->sanitizeIdList($data['blockedUserIds']));
        }
        if (array_key_exists('chatLists', $data)) {
            $settings->setChatLists($this->sanitizeChatLists($data['chatLists']));
        }
        $this->em->flush();

        return $settings;
    }

    /** @return list<string> Identifiants bloqués par l'utilisateur. */
    public function blockedUserIds(User $user): array
    {
        return $this->get($user)->getBlockedUserIds();
    }

    /** Vrai si $owner a bloqué $target (comparaison en chaînes). */
    public function hasBlocked(User $owner, User|string $target): bool
    {
        $targetId = $target instanceof User ? (string) $target->getId() : (string) $target;
        return in_array($targetId, $this->blockedUserIds($owner), true);
    }

    /** Blocage dans un sens ou dans l'autre (les deux ne peuvent plus communiquer). */
    public function eitherBlocked(User $first, User $second): bool
    {
        return $this->hasBlocked($first, $second) || $this->hasBlocked($second, $first);
    }

    /** @return list<string> */
    private function sanitizeIdList(mixed $ids): array
    {
        if (!is_array($ids)) return [];
        $out = [];
        $seen = [];
        foreach (array_slice($ids, 0, 500) as $id) {
            $id = trim((string) $id);
            if ($id === '' || isset($seen[$id]) || mb_strlen($id) > 64) continue;
            $seen[$id] = true;
            $out[] = $id;
        }

        return $out;
    }

    /** @return array<int, array<string, mixed>> */
    private function sanitizeChatLists(mixed $lists): array
    {
        if (!is_array($lists)) return [];
        $out = [];
        $seen = [];
        foreach (array_slice($lists, 0, 20) as $list) {
            if (!is_array($list)) continue;
            $id = trim((string) ($list['id'] ?? ''));
            $name = mb_substr(trim((string) ($list['name'] ?? '')), 0, 60);
            if ($id === '' || $name === '' || isset($seen[$id]) || mb_strlen($id) > 64) continue;
            $seen[$id] = true;
            $ids = [];
            foreach (array_slice(is_array($list['conversationIds'] ?? null) ? $list['conversationIds'] : [], 0, 500) as $cid) {
                $cid = (int) $cid;
                if ($cid > 0) $ids[] = $cid;
            }
            $out[] = ['id' => $id, 'name' => $name, 'conversationIds' => array_values(array_unique($ids))];
        }

        return $out;
    }

    /** @return array<int, array<string, string>> */
    private function sanitizeFavorites(mixed $favorites): array
    {
        if (!is_array($favorites)) return [];
        $out = [];
        $seen = [];
        foreach (array_slice($favorites, 0, 100) as $entry) {
            if (!is_array($entry)) continue;
            $id = trim((string) ($entry['id'] ?? ''));
            if ($id === '' || isset($seen[$id]) || mb_strlen($id) > 190) continue;
            $seen[$id] = true;
            $out[] = [
                'id' => $id,
                'displayName' => mb_substr(trim((string) ($entry['displayName'] ?? '')), 0, 120),
                'telephone' => mb_substr(trim((string) ($entry['telephone'] ?? '')), 0, 40),
                'photoProfil' => mb_substr(trim((string) ($entry['photoProfil'] ?? '')), 0, 500),
                'type' => mb_substr(trim((string) ($entry['type'] ?? '')), 0, 30),
            ];
        }

        return $out;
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
