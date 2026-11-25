<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Durée de la preuve vidéo, utilisée pour juger sa qualité. */
final class Version20261125130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajout de la durée de la preuve vidéo SOS';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS preuve_duree_sec INTEGER DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE demande_sos DROP COLUMN IF EXISTS preuve_duree_sec');
    }
}
