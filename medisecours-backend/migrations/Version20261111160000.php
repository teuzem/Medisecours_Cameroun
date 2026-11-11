<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Publications des établissements de santé et formats professionnels.
 *
 * Le même fil social sert désormais les profils des soignants et les pages
 * des structures : un post peut être signé par l'établissement ou par un
 * membre actif de son équipe. Les documents PDF, événements, offres d'emploi
 * et articles disposent de champs dédiés.
 *
 * Toutes les instructions sont idempotentes pour supporter un rejeu après
 * interruption de déploiement.
 */
final class Version20261111160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add establishment publications, identity, documents and structured metadata';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE personnel_publication ALTER COLUMN personnel_id DROP NOT NULL');
        $this->addSql('ALTER TABLE personnel_publication ADD COLUMN IF NOT EXISTS etablissement_id INT DEFAULT NULL');
        $this->addSql('ALTER TABLE personnel_publication ADD COLUMN IF NOT EXISTS au_nom_etablissement BOOLEAN DEFAULT FALSE NOT NULL');
        $this->addSql('ALTER TABLE personnel_publication ADD COLUMN IF NOT EXISTS document_media_id INT DEFAULT NULL');
        $this->addSql('ALTER TABLE personnel_publication ADD COLUMN IF NOT EXISTS metadata JSON DEFAULT NULL');

        $this->addSql('CREATE INDEX IF NOT EXISTS idx_publication_etablissement_created ON personnel_publication (etablissement_id, created_at)');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_publication_document ON personnel_publication (document_media_id)');

        $this->addSql('ALTER TABLE personnel_publication DROP CONSTRAINT IF EXISTS fk_publication_etablissement');
        $this->addSql('ALTER TABLE personnel_publication ADD CONSTRAINT fk_publication_etablissement FOREIGN KEY (etablissement_id) REFERENCES centre_de_sante (id) ON DELETE CASCADE');

        $this->addSql('ALTER TABLE personnel_publication DROP CONSTRAINT IF EXISTS fk_publication_document');
        $this->addSql('ALTER TABLE personnel_publication ADD CONSTRAINT fk_publication_document FOREIGN KEY (document_media_id) REFERENCES media_object (id) ON DELETE SET NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE personnel_publication DROP CONSTRAINT IF EXISTS fk_publication_document');
        $this->addSql('ALTER TABLE personnel_publication DROP CONSTRAINT IF EXISTS fk_publication_etablissement');
        $this->addSql('DROP INDEX IF EXISTS idx_publication_document');
        $this->addSql('DROP INDEX IF EXISTS idx_publication_etablissement_created');
        $this->addSql('ALTER TABLE personnel_publication DROP COLUMN IF EXISTS metadata');
        $this->addSql('ALTER TABLE personnel_publication DROP COLUMN IF EXISTS document_media_id');
        $this->addSql('ALTER TABLE personnel_publication DROP COLUMN IF EXISTS au_nom_etablissement');
        $this->addSql('ALTER TABLE personnel_publication DROP COLUMN IF EXISTS etablissement_id');

        // La contrainte d'origine ne peut être restaurée que si aucun post
        // d'établissement ne subsiste.
        $this->addSql('DO $$
            BEGIN
                IF NOT EXISTS (SELECT 1 FROM personnel_publication WHERE personnel_id IS NULL) THEN
                    ALTER TABLE personnel_publication ALTER COLUMN personnel_id SET NOT NULL;
                END IF;
            END $$');
    }
}
