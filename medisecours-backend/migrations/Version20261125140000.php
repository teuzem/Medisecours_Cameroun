<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Contexte d'exercice : établissement actif + service médical actif. */
final class Version20261125140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Service médical actif du médecin et service par affiliation';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS service_actif VARCHAR(120) DEFAULT NULL');
        $this->addSql('ALTER TABLE affiliation_medecin ADD COLUMN IF NOT EXISTS service_medical VARCHAR(120) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS service_actif');
        $this->addSql('ALTER TABLE affiliation_medecin DROP COLUMN IF EXISTS service_medical');
    }
}
