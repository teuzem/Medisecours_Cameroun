<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Identifiants administratifs des établissements (24 novembre 2026).
 *
 * Le papier à en-tête des documents officiels (ordonnances, certificats,
 * attestations, carnets, bordereaux) imprime déjà les emplacements RCCM,
 * NIU et agrément — mais les colonnes n'existaient pas : les documents
 * sortaient « nus » côté identifiants. Cette migration ajoute les trois
 * colonnes (nullable, rétro-compatible), reprises par :
 *
 *  - CentreDeSante (rccm / niu / agrement) — sérialisés en lecture/écriture ;
 *  - /api/documents/seaux — expose les identifiants aux gabarits imprimables ;
 *  - /api/carte/mon-etablissement — édition depuis l'espace établissement.
 *
 * Idempotente : rejouable sur une base qui l'a déjà.
 */
final class Version20261124000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Identifiants administratifs des établissements (centre_de_sante.rccm, .niu, .agrement)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE centre_de_sante ADD COLUMN IF NOT EXISTS rccm VARCHAR(64) DEFAULT NULL');
        $this->addSql('ALTER TABLE centre_de_sante ADD COLUMN IF NOT EXISTS niu VARCHAR(64) DEFAULT NULL');
        $this->addSql('ALTER TABLE centre_de_sante ADD COLUMN IF NOT EXISTS agrement VARCHAR(190) DEFAULT NULL');
        $this->addSql('COMMENT ON COLUMN centre_de_sante.rccm IS \'Numéro RCCM (registre du commerce et du crédit mobilier)\'');
        $this->addSql('COMMENT ON COLUMN centre_de_sante.niu IS \'Numéro d’identifiant unique (contribuable)\'');
        $this->addSql('COMMENT ON COLUMN centre_de_sante.agrement IS \'Numéro d’agrément / autorisation d’exercice délivré par le MINSANTE\'');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE centre_de_sante DROP COLUMN IF EXISTS agrement');
        $this->addSql('ALTER TABLE centre_de_sante DROP COLUMN IF EXISTS niu');
        $this->addSql('ALTER TABLE centre_de_sante DROP COLUMN IF EXISTS rccm');
    }
}
