<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Numérotation séquentielle des factures OHADA des consultations payées. */
final class Version20261129000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Factures des paiements de consultation : numéro séquentiel et date de génération';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE payment_transaction ADD COLUMN IF NOT EXISTS numero_facture VARCHAR(60) DEFAULT NULL');
        $this->addSql('ALTER TABLE payment_transaction ADD COLUMN IF NOT EXISTS facture_generee_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_payment_facture ON payment_transaction (numero_facture)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX IF EXISTS idx_payment_facture');
        $this->addSql('ALTER TABLE payment_transaction DROP COLUMN IF EXISTS facture_generee_at');
        $this->addSql('ALTER TABLE payment_transaction DROP COLUMN IF EXISTS numero_facture');
    }
}
