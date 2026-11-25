<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Ajoute la région aux demandes d'intégration d'établissement. */
final class Version20261130030000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute la colonne region a demande_integration_etablissement';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE demande_integration_etablissement ADD COLUMN region VARCHAR(100) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE demande_integration_etablissement DROP COLUMN region');
    }
}
