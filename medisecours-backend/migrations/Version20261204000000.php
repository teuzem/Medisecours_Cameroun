<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Salle de visioconférence associée aux appels de messagerie. */
final class Version20261204000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute la salle Jitsi des appels';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE call ADD COLUMN IF NOT EXISTS room_name VARCHAR(120) DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX IF NOT EXISTS uniq_call_room_name ON call (room_name)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE call DROP COLUMN IF EXISTS room_name');
    }
}
