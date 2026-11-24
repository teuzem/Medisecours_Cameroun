<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Demandes d'intégration d'établissements non référencés, soumises par les médecins. */
final class Version20261130010000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Crée la table demande_integration_etablissement';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE IF NOT EXISTS demande_integration_etablissement (
            id SERIAL NOT NULL,
            medecin_id UUID NOT NULL,
            nom VARCHAR(255) NOT NULL,
            ville VARCHAR(100) DEFAULT NULL,
            type VARCHAR(50) DEFAULT NULL,
            adresse VARCHAR(255) DEFAULT NULL,
            telephone VARCHAR(50) DEFAULT NULL,
            email_pro VARCHAR(180) DEFAULT NULL,
            fonction VARCHAR(255) DEFAULT NULL,
            motif TEXT DEFAULT NULL,
            statut VARCHAR(20) DEFAULT \'EN_ATTENTE\' NOT NULL,
            created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
            updated_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
            traitee_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
            traitee_par_id UUID DEFAULT NULL,
            PRIMARY KEY(id)
        )');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_demande_integration_statut ON demande_integration_etablissement (statut, created_at DESC)');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_demande_integration_medecin ON demande_integration_etablissement (medecin_id)');
        $this->addSql('ALTER TABLE demande_integration_etablissement ADD CONSTRAINT fk_demande_integration_medecin FOREIGN KEY (medecin_id) REFERENCES "user" (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE demande_integration_etablissement ADD CONSTRAINT fk_demande_integration_traitee_par FOREIGN KEY (traitee_par_id) REFERENCES "user" (id) ON DELETE SET NULL NOT DEFERRABLE INITIALLY IMMEDIATE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE IF EXISTS demande_integration_etablissement');
    }
}
