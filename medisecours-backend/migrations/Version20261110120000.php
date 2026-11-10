<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Circuit de laboratoire : demandes, prélèvements, résultats structurés,
 * validation signée et publication au dossier du patient.
 *
 * L'ensemble est idempotent : un déploiement interrompu peut être rejoué
 * sans provoquer d'erreur de schéma.
 */
final class Version20261110120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add laboratory exams (requests, samples, OCR results, signed validation, publication)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE SEQUENCE IF NOT EXISTS examen_laboratoire_id_seq INCREMENT BY 1 MINVALUE 1 START 1');
        $this->addSql('CREATE TABLE IF NOT EXISTS examen_laboratoire (
            id INT NOT NULL,
            numero VARCHAR(30) NOT NULL,
            dossier_id INT NOT NULL,
            patient_id UUID NOT NULL,
            centre_id INT NOT NULL,
            demande_par_id UUID DEFAULT NULL,
            technicien_id UUID DEFAULT NULL,
            valide_par_id UUID DEFAULT NULL,
            type_examen VARCHAR(40) NOT NULL,
            libelle VARCHAR(255) NOT NULL,
            priorite VARCHAR(20) DEFAULT \'NORMALE\' NOT NULL,
            statut VARCHAR(20) DEFAULT \'DEMANDE\' NOT NULL,
            prelevement_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
            resultat_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
            resultats JSON DEFAULT NULL,
            conclusion TEXT DEFAULT NULL,
            commentaire TEXT DEFAULT NULL,
            ocr_texte TEXT DEFAULT NULL,
            ocr_confiance DOUBLE PRECISION DEFAULT NULL,
            document_url VARCHAR(500) DEFAULT NULL,
            signature_hash VARCHAR(64) DEFAULT NULL,
            cachet_url TEXT DEFAULT NULL,
            valide_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
            publie_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
            created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
            updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
            PRIMARY KEY(id)
        )');
        $this->addSql('COMMENT ON COLUMN examen_laboratoire.prelevement_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('COMMENT ON COLUMN examen_laboratoire.resultat_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('COMMENT ON COLUMN examen_laboratoire.valide_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('COMMENT ON COLUMN examen_laboratoire.publie_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('COMMENT ON COLUMN examen_laboratoire.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('COMMENT ON COLUMN examen_laboratoire.updated_at IS \'(DC2Type:datetime_immutable)\'');

        $this->addSql('CREATE UNIQUE INDEX IF NOT EXISTS UNIQ_EXAMEN_LABO_NUMERO ON examen_laboratoire (numero)');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_examen_labo_centre_statut ON examen_laboratoire (centre_id, statut)');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_examen_labo_dossier ON examen_laboratoire (dossier_id)');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_examen_labo_patient ON examen_laboratoire (patient_id)');
        $this->addSql('CREATE INDEX IF NOT EXISTS IDX_EXAMEN_LABO_DEMANDE_PAR ON examen_laboratoire (demande_par_id)');
        $this->addSql('CREATE INDEX IF NOT EXISTS IDX_EXAMEN_LABO_TECHNICIEN ON examen_laboratoire (technicien_id)');
        $this->addSql('CREATE INDEX IF NOT EXISTS IDX_EXAMEN_LABO_VALIDE_PAR ON examen_laboratoire (valide_par_id)');

        $this->addSql('ALTER TABLE examen_laboratoire DROP CONSTRAINT IF EXISTS FK_EXAMEN_LABO_DOSSIER');
        $this->addSql('ALTER TABLE examen_laboratoire ADD CONSTRAINT FK_EXAMEN_LABO_DOSSIER FOREIGN KEY (dossier_id) REFERENCES dossier_medical (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE examen_laboratoire DROP CONSTRAINT IF EXISTS FK_EXAMEN_LABO_PATIENT');
        $this->addSql('ALTER TABLE examen_laboratoire ADD CONSTRAINT FK_EXAMEN_LABO_PATIENT FOREIGN KEY (patient_id) REFERENCES "user" (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE examen_laboratoire DROP CONSTRAINT IF EXISTS FK_EXAMEN_LABO_CENTRE');
        $this->addSql('ALTER TABLE examen_laboratoire ADD CONSTRAINT FK_EXAMEN_LABO_CENTRE FOREIGN KEY (centre_id) REFERENCES centre_de_sante (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE examen_laboratoire DROP CONSTRAINT IF EXISTS FK_EXAMEN_LABO_DEMANDE_PAR');
        $this->addSql('ALTER TABLE examen_laboratoire ADD CONSTRAINT FK_EXAMEN_LABO_DEMANDE_PAR FOREIGN KEY (demande_par_id) REFERENCES "user" (id) ON DELETE SET NULL');
        $this->addSql('ALTER TABLE examen_laboratoire DROP CONSTRAINT IF EXISTS FK_EXAMEN_LABO_TECHNICIEN');
        $this->addSql('ALTER TABLE examen_laboratoire ADD CONSTRAINT FK_EXAMEN_LABO_TECHNICIEN FOREIGN KEY (technicien_id) REFERENCES "user" (id) ON DELETE SET NULL');
        $this->addSql('ALTER TABLE examen_laboratoire DROP CONSTRAINT IF EXISTS FK_EXAMEN_LABO_VALIDE_PAR');
        $this->addSql('ALTER TABLE examen_laboratoire ADD CONSTRAINT FK_EXAMEN_LABO_VALIDE_PAR FOREIGN KEY (valide_par_id) REFERENCES "user" (id) ON DELETE SET NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE IF EXISTS examen_laboratoire');
        $this->addSql('DROP SEQUENCE IF EXISTS examen_laboratoire_id_seq');
    }
}
