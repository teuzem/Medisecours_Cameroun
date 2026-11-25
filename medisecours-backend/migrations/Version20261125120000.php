<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Triage clinique SOS, équipe spécialisée et détérioration en transport. */
final class Version20261125120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Enrichissement du triage SOS : signes cliniques, équipe spécialisée, détérioration et qualité des preuves';
    }

    public function up(Schema $schema): void
    {
        $this->addSql("ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS triage_niveau VARCHAR(10) DEFAULT 'A_EVALUER' NOT NULL");
        $this->addSql("ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS triage_par_id UUID DEFAULT NULL");
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS triage_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS signes_vitaux JSON DEFAULT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS recommandations JSON DEFAULT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS besoin_equipe_specialisee BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS specialite_requise VARCHAR(80) DEFAULT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS motif_specialisation TEXT DEFAULT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS equipe_specialisee_demandee_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS equipe_specialisee_sur_place_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS remise_ambulance_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS deterioration JSON DEFAULT NULL');
        $this->addSql('ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS preuve_qualite VARCHAR(20) DEFAULT NULL');
        $this->addSql("ALTER TABLE demande_sos ADD COLUMN IF NOT EXISTS triage_source VARCHAR(20) DEFAULT 'AUTOMATIQUE' NOT NULL");

        $this->addSql('DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = \'fk_sos_triage_par\') THEN ALTER TABLE demande_sos ADD CONSTRAINT fk_sos_triage_par FOREIGN KEY (triage_par_id) REFERENCES "user" (id) ON DELETE SET NULL; END IF; END $$;');
    }

    public function down(Schema $schema): void
    {
        foreach ([
            'triage_niveau', 'triage_par_id', 'triage_at', 'signes_vitaux', 'recommandations',
            'besoin_equipe_specialisee', 'specialite_requise', 'motif_specialisation',
            'equipe_specialisee_demandee_at', 'equipe_specialisee_sur_place_at',
            'remise_ambulance_at', 'deterioration', 'preuve_qualite', 'triage_source',
        ] as $column) {
            $this->addSql(sprintf('ALTER TABLE demande_sos DROP COLUMN IF EXISTS %s', $column));
        }
    }
}
