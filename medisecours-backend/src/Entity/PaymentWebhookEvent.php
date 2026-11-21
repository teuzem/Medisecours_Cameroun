<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Événement de webhook déjà traité, gardé pour l'idempotence. */
#[ORM\Entity]
#[ORM\Table(name: 'payment_webhook_event', uniqueConstraints: [
    new ORM\UniqueConstraint(name: 'uniq_payment_webhook', columns: ['provider', 'event_id']),
])]
class PaymentWebhookEvent
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER)]
    private ?int $id = null;

    #[ORM\Column(length: 30)]
    private string $provider = '';

    #[ORM\Column(length: 160)]
    private string $eventId = '';

    #[ORM\Column(length: 64)]
    private string $payloadHash = '';

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getProvider(): string { return $this->provider; }
    public function setProvider(string $provider): static { $this->provider = $provider; return $this; }
    public function getEventId(): string { return $this->eventId; }
    public function setEventId(string $id): static { $this->eventId = substr($id, 0, 160); return $this; }
    public function getPayloadHash(): string { return $this->payloadHash; }
    public function setPayloadHash(string $hash): static { $this->payloadHash = $hash; return $this; }
    public function getCreatedAt(): \DateTimeImmutable { return $this->createdAt; }
}
