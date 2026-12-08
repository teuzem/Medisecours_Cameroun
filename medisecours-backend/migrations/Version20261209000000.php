<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Autorisations avancées des groupes et communautés, et rattachement à une communauté. */
final class Version20261209000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute les autorisations des groupes (modifier, envoyer, ajouter, lien, historique) et la communauté parente';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS members_can_edit_settings BOOLEAN DEFAULT true NOT NULL');
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS members_can_send BOOLEAN DEFAULT true NOT NULL');
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS members_can_add_members BOOLEAN DEFAULT true NOT NULL');
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS link_invite_enabled BOOLEAN DEFAULT true NOT NULL');
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS share_history_new_members BOOLEAN DEFAULT true NOT NULL');
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS community_id INT DEFAULT NULL');
        $this->addSql('ALTER TABLE conversation DROP CONSTRAINT IF EXISTS fk_conversation_community');
        $this->addSql('ALTER TABLE conversation ADD CONSTRAINT fk_conversation_community FOREIGN KEY (community_id) REFERENCES conversation (id) ON DELETE SET NULL NOT DEFERRABLE INITIALLY IMMEDIATE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE conversation DROP CONSTRAINT IF EXISTS fk_conversation_community');
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS community_id');
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS share_history_new_members');
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS link_invite_enabled');
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS members_can_add_members');
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS members_can_send');
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS members_can_edit_settings');
    }
}
