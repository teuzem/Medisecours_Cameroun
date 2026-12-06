<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Préférences de discussion d'un utilisateur, appliquées par la messagerie
 * côté serveur afin qu'un réglage choice dans un tableau de bord soit respecté
 * sur tous les appareils, même sans notification ouverte.
 */
#[ORM\Entity]
#[ORM\Table(name: 'user_messaging_settings')]
#[ORM\UniqueConstraint(name: 'UNIQ_MESSAGING_SETTINGS_USER', columns: ['user_id'])]
class UserMessagingSettings
{
    public const THEME_DEFAULT = 'default';
    public const THEME_DARK = 'dark';
    public const THEME_LIGHT = 'light';
    public const THEMES = [self::THEME_DEFAULT, self::THEME_DARK, self::THEME_LIGHT];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\OneToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(name: 'user_id', nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    /** Garder une conversation archivée même quand un nouveau message arrive. */
    #[ORM\Column(options: ['default' => true])]
    private bool $keepArchived = true;

    /** Notifications de messagerie, y compris le Web Push. */
    #[ORM\Column(options: ['default' => true])]
    private bool $messageNotifications = true;

    /** Afficher l'aperçu du message dans la notification. */
    #[ORM\Column(options: ['default' => true])]
    private bool $messagePreviews = true;

    /** Thème par défaut appliqué à l'ouverture d'une discussion. */
    #[ORM\Column(length: 20, options: ['default' => self::THEME_DEFAULT])]
    private string $chatTheme = self::THEME_DEFAULT;

    /** Contacts favoris des appels, dans l'ordre choisi par l'utilisateur. */
    #[ORM\Column(type: 'json', options: ['default' => '[]'])]
    private array $callFavorites = [];

    /** Identifiants des utilisateurs bloqués par cet utilisateur. */
    #[ORM\Column(name: 'blocked_user_ids', type: 'json', options: ['default' => '[]'])]
    private array $blockedUserIds = [];

    /** Listes de discussions personnalisées : [{id, name, conversationIds[]}]. */
    #[ORM\Column(name: 'chat_lists', type: 'json', options: ['default' => '[]'])]
    private array $chatLists = [];

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(?User $user): static { $this->user = $user; return $this; }
    public function isKeepArchived(): bool { return $this->keepArchived; }
    public function setKeepArchived(bool $keepArchived): static { $this->keepArchived = $keepArchived; $this->touch(); return $this; }
    public function isMessageNotifications(): bool { return $this->messageNotifications; }
    public function setMessageNotifications(bool $enabled): static { $this->messageNotifications = $enabled; $this->touch(); return $this; }
    public function isMessagePreviews(): bool { return $this->messagePreviews; }
    public function setMessagePreviews(bool $enabled): static { $this->messagePreviews = $enabled; $this->touch(); return $this; }
    public function getChatTheme(): string { return $this->chatTheme; }
    public function setChatTheme(string $chatTheme): static
    {
        $this->chatTheme = in_array($chatTheme, self::THEMES, true) ? $chatTheme : self::THEME_DEFAULT;
        $this->touch();
        return $this;
    }
    /** @return array<int, array<string, mixed>> */
    public function getCallFavorites(): array { return $this->callFavorites; }
    public function setCallFavorites(array $favorites): static { $this->callFavorites = $favorites; $this->touch(); return $this; }
    /** @return list<string> */
    public function getBlockedUserIds(): array { return $this->blockedUserIds; }
    public function setBlockedUserIds(array $ids): static { $this->blockedUserIds = $ids; $this->touch(); return $this; }
    /** @return array<int, array<string, mixed>> */
    public function getChatLists(): array { return $this->chatLists; }
    public function setChatLists(array $lists): static { $this->chatLists = $lists; $this->touch(); return $this; }
    public function getUpdatedAt(): \DateTimeImmutable { return $this->updatedAt; }

    private function touch(): void { $this->updatedAt = new \DateTimeImmutable(); }

    public function toArray(): array
    {
        return [
            'keepArchived' => $this->keepArchived,
            'messageNotifications' => $this->messageNotifications,
            'messagePreviews' => $this->messagePreviews,
            'chatTheme' => $this->chatTheme,
            'callFavorites' => $this->callFavorites,
            'blockedUserIds' => $this->blockedUserIds,
            'chatLists' => $this->chatLists,
            'updatedAt' => $this->updatedAt->format('c'),
        ];
    }
}
