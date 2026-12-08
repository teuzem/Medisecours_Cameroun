<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Étiquette de membre par groupe (texte libre sous le nom, comme WhatsApp). */
final class Version20261210000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute l étiquette de membre par groupe sur conversation_participant';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE conversation_participant ADD COLUMN IF NOT EXISTS member_tag VARCHAR(60) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE conversation_participant DROP COLUMN IF EXISTS member_tag');
    }
}
