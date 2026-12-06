<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Panneau d'informations du contact : éphémère, verrouillage, blocage, listes. */
final class Version20261208000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute messages éphémères, verrouillage des discussions, suppression pour soi et réglages de blocage/listes';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS ephemeral_seconds INT DEFAULT NULL');
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS ephemeral_since TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE conversation_participant ADD COLUMN IF NOT EXISTS lock_pin_hash VARCHAR(255) DEFAULT NULL');
        $this->addSql('ALTER TABLE conversation_participant ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE user_messaging_settings ADD COLUMN IF NOT EXISTS blocked_user_ids JSON DEFAULT \'[]\' NOT NULL');
        $this->addSql('ALTER TABLE user_messaging_settings ADD COLUMN IF NOT EXISTS chat_lists JSON DEFAULT \'[]\' NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE user_messaging_settings DROP COLUMN IF EXISTS chat_lists');
        $this->addSql('ALTER TABLE user_messaging_settings DROP COLUMN IF EXISTS blocked_user_ids');
        $this->addSql('ALTER TABLE conversation_participant DROP COLUMN IF EXISTS hidden_at');
        $this->addSql('ALTER TABLE conversation_participant DROP COLUMN IF EXISTS lock_pin_hash');
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS ephemeral_since');
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS ephemeral_seconds');
    }
}
