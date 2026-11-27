<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Contexte et suivi hospitalier des consultations en présentiel. */
final class Version20261127100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Service médical, origine et hospitalisation liée à la consultation';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE consultation ADD COLUMN IF NOT EXISTS service_medical VARCHAR(120) DEFAULT NULL');
        $this->addSql("ALTER TABLE consultation ADD COLUMN IF NOT EXISTS source_orientation VARCHAR(30) DEFAULT 'PATIENT' NOT NULL");
        $this->addSql('ALTER TABLE consultation ADD COLUMN IF NOT EXISTS hospitalisation_numero VARCHAR(60) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        foreach (['service_medical', 'source_orientation', 'hospitalisation_numero'] as $column) {
            $this->addSql(sprintf('ALTER TABLE consultation DROP COLUMN IF EXISTS %s', $column));
        }
    }
}
