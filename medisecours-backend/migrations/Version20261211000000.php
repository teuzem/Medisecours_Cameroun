<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Date de naissance et sexe des utilisateurs (souhaits d'anniversaire automatiques). */
final class Version20261211000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute date_naissance et sexe sur la table user pour les anniversaires automatiques';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS date_naissance DATE DEFAULT NULL');
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS sexe VARCHAR(1) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS sexe');
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS date_naissance');
    }
}
