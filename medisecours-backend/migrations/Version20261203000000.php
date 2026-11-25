<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Épinglage des messages avec durée. */
final class Version20261203000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute les champs d’épinglage des messages';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE message ADD COLUMN IF NOT EXISTS pine_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE message ADD COLUMN IF NOT EXISTS pin_until TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE message DROP COLUMN IF EXISTS pine_at');
        $this->addSql('ALTER TABLE message DROP COLUMN IF EXISTS pin_until');
    }
}
