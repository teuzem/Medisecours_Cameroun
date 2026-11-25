<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Cycle de vie du compte : fermeture et demande de suppression. */
final class Version20261201000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute compte_ferme_at et suppression_demandee_at sur user';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS compte_ferme_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS suppression_demandee_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS compte_ferme_at');
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS suppression_demandee_at');
    }
}
