<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Liens professionnels publics des profils de santé : site web et réseaux
 * sociaux. Idempotent pour rejouer une migration interrompue.
 */
final class Version20261111130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add public professional links (website, LinkedIn, Facebook, Instagram, X, TikTok, YouTube) to users';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS site_web VARCHAR(500) DEFAULT NULL');
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS linkedin_url VARCHAR(500) DEFAULT NULL');
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS facebook_url VARCHAR(500) DEFAULT NULL');
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS instagram_url VARCHAR(500) DEFAULT NULL');
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS x_url VARCHAR(500) DEFAULT NULL');
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS tiktok_url VARCHAR(500) DEFAULT NULL');
        $this->addSql('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS youtube_url VARCHAR(500) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS site_web');
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS linkedin_url');
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS facebook_url');
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS instagram_url');
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS x_url');
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS tiktok_url');
        $this->addSql('ALTER TABLE "user" DROP COLUMN IF EXISTS youtube_url');
    }
}
