<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Envoi planifié des messages à une date et une heure précises. */
final class Version20261213000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute planifie_pour sur message pour les envois planifiés';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE message ADD COLUMN IF NOT EXISTS planifie_pour TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql("COMMENT ON COLUMN message.planifie_pour IS '(DC2Type:datetime_immutable)'");
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_message_planifie ON message (statut, planifie_pour)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX IF EXISTS idx_message_planifie');
        $this->addSql('ALTER TABLE message DROP COLUMN IF EXISTS planifie_pour');
    }
}
