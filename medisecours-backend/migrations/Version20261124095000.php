<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Jetons de partage des groupes de messagerie. */
final class Version20261124095000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute le jeton de partage des groupes de messagerie';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS share_token VARCHAR(40) DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX IF NOT EXISTS uniq_conversation_share_token ON conversation (share_token)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS share_token');
    }
}
