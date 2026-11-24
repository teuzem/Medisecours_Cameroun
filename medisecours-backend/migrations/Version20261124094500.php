<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Libellé contextuel des groupes et communautés. */
final class Version20261124094500 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute le libellé contextuel aux conversations de groupe';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE conversation ADD COLUMN IF NOT EXISTS contexte_key_label VARCHAR(40) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE conversation DROP COLUMN IF EXISTS contexte_key_label');
    }
}
