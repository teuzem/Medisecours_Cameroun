<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Témoignages utilisateurs (Stories) : carrousel public et éditeur privé. */
final class Version20261130000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Crée la table story pour les témoignages MediSecours+';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE IF NOT EXISTS story (
            id SERIAL NOT NULL,
            auteur_id UUID NOT NULL,
            titre VARCHAR(180) NOT NULL,
            slug VARCHAR(200) NOT NULL,
            resume VARCHAR(320) DEFAULT NULL,
            contenu JSONB DEFAULT NULL,
            couverture_media_id INT DEFAULT NULL,
            statut VARCHAR(20) DEFAULT \'BROUILLON\' NOT NULL,
            vues INT DEFAULT 0 NOT NULL,
            created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
            updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
            published_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
            PRIMARY KEY(id)
        )');
        $this->addSql('CREATE UNIQUE INDEX IF NOT EXISTS uniq_story_slug ON story (slug)');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_story_statut_published ON story (statut, published_at DESC)');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_story_auteur ON story (auteur_id)');
        $this->addSql('ALTER TABLE story ADD CONSTRAINT fk_story_auteur FOREIGN KEY (auteur_id) REFERENCES "user" (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE story ADD CONSTRAINT fk_story_couverture FOREIGN KEY (couverture_media_id) REFERENCES media_object (id) ON DELETE SET NULL NOT DEFERRABLE INITIALLY IMMEDIATE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE IF EXISTS story');
    }
}
