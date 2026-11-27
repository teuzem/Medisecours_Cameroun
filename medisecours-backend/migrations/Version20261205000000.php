<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Secret de confiance lié à un appareil (court-circuit MFA sécurisé). */
final class Version20261205000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute le hash du secret de confiance des appareils';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE trusted_device ADD COLUMN IF NOT EXISTS trust_secret_hash VARCHAR(64) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE trusted_device DROP COLUMN IF EXISTS trust_secret_hash');
    }
}
