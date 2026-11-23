<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Notes de télémédecine propres à une consultation. */
final class Version20261123140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute les notes de télémédecine sur la consultation';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE consultation ADD COLUMN IF NOT EXISTS notes_teleconsultation TEXT DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE consultation DROP COLUMN IF EXISTS notes_teleconsultation');
    }
}
