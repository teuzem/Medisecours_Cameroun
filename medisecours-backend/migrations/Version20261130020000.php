<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Recherche d'établissements insensible aux accents (autocomplétion). */
final class Version20261130020000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Active l’extension PostgreSQL unaccent pour la recherche d’établissements';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE EXTENSION IF NOT EXISTS unaccent');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP EXTENSION IF EXISTS unaccent');
    }
}
