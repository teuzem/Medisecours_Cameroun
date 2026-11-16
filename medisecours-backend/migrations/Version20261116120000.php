<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Déclaration de grossesse faite par la patiente (16 novembre 2026, 12:00).
 *
 * La patiente renseigne lors de son inscription (ou depuis son espace)
 * qu'elle est enceinte, avec la date des dernières règles puis mettre à
 * jour son estimation. Ces deux colonnes conditionnent l'accès aux modules
 * de suivi maternité / vaccination : les comptes sans déclaration et sans
 * grossesse enregistrée n'y ont pas accès. Les comptes ayant accouché
 * (accouchement enregistré sur la plateforme) ont accès au carnet de
 * vaccination de l'enfant.
 *
 * Idempotente : rejouable sur une base qui l'a déjà.
 */
final class Version20261116120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Patient : déclaration de grossesse à l\'inscription (user.grossesse_declaree, .grossesse_declaree_ddr)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS grossesse_declaree BOOLEAN DEFAULT \'false\' NOT NULL');
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS grossesse_declaree_ddr DATE DEFAULT NULL');
        $this->addSql('COMMENT ON COLUMN "user".grossesse_declaree IS \'Patiente ayant déclaré être enceinte (inscription ou espace patient)\'');
        $this->addSql('COMMENT ON COLUMN "user".grossesse_declaree_ddr IS \'(DC2Type:date_immutable) Date des dernières règles déclarée par la patiente\'');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS grossesse_declaree_ddr');
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS grossesse_declaree');
    }
}
