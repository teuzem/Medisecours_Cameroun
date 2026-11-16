<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Préférences de sécurité du compte (alertes, délai de session, exigence MFA). */
#[ORM\Entity]
#[ORM\Table(name: 'user_security_settings')]
class UserSecuritySettings
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\OneToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, unique: true, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\Column]
    private bool $loginNotifications = true;

    #[ORM\Column]
    private bool $newDeviceAlerts = true;

    #[ORM\Column]
    private int $sessionTimeoutMinutes = 10080;

    #[ORM\Column]
    private bool $requireMfaForSensitive = false;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $backupCodesGeneratedAt = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getUser(): ?User { return $this->user; }
    public function setUser(User $user): static { $this->user = $user; return $this; }
    public function isLoginNotifications(): bool { return $this->loginNotifications; }
    public function setLoginNotifications(bool $loginNotifications): static { $this->loginNotifications = $loginNotifications; return $this; }
    public function isNewDeviceAlerts(): bool { return $this->newDeviceAlerts; }
    public function setNewDeviceAlerts(bool $newDeviceAlerts): static { $this->newDeviceAlerts = $newDeviceAlerts; return $this; }
    public function getSessionTimeoutMinutes(): int { return $this->sessionTimeoutMinutes; }
    public function setSessionTimeoutMinutes(int $sessionTimeoutMinutes): static { $this->sessionTimeoutMinutes = $sessionTimeoutMinutes; return $this; }
    public function isRequireMfaForSensitive(): bool { return $this->requireMfaForSensitive; }
    public function setRequireMfaForSensitive(bool $requireMfaForSensitive): static { $this->requireMfaForSensitive = $requireMfaForSensitive; return $this; }
    public function getBackupCodesGeneratedAt(): ?\DateTimeImmutable { return $this->backupCodesGeneratedAt; }
    public function setBackupCodesGeneratedAt(?\DateTimeImmutable $backupCodesGeneratedAt): static { $this->backupCodesGeneratedAt = $backupCodesGeneratedAt; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
    public function getUpdatedAt(): \DateTimeImmutable { return $this->updatedAt; }
    public function touch(): static { $this->updatedAt = new \DateTimeImmutable(); return $this; }
}
