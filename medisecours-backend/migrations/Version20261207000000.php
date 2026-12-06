<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Motif d'absence dédié, sans écraser le compte rendu médical. */
final class Version20261207000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute le motif d’absence des consultations présentielles';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE consultation ADD COLUMN IF NOT EXISTS motif_absence TEXT DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE consultation DROP COLUMN IF EXISTS motif_absence');
    }
}
