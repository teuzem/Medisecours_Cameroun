<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Détection avancée des appareils (27 novembre 2026).
 *
 * Enrichit chaque session (refresh_token) et chaque accès journalisé
 * (security_audit_log) avec les informations réelles de l'équipement :
 * versions du navigateur et du système, modèle de l'appareil, empreinte
 * stable et localisation approximative déduite de l'IP publique.
 *
 * notification.message_id permet d'ouvrir l'email correspondant dans la
 * boîte de l'utilisateur et de marquer l'email comme lu à son ouverture.
 *
 * Idempotente : rejouable sur une base qui l'a déjà (IF NOT EXISTS).
 */
final class Version20261127000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Détection avancée des appareils (versions, modèle, empreinte, localisation) et identification MIME des emails';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS browser_version VARCHAR(30) DEFAULT NULL');
        $this->addSql('ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS os_version VARCHAR(30) DEFAULT NULL');
        $this->addSql('ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS device_model VARCHAR(120) DEFAULT NULL');
        $this->addSql('ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS device_fingerprint VARCHAR(64) DEFAULT NULL');
        $this->addSql('ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS device_signal VARCHAR(64) DEFAULT NULL');
        $this->addSql('ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS city VARCHAR(120) DEFAULT NULL');
        $this->addSql('ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS country VARCHAR(120) DEFAULT NULL');
        $this->addSql('ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS country_code VARCHAR(10) DEFAULT NULL');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_refresh_token_fingerprint ON refresh_token (user_id, device_fingerprint)');

        $this->addSql('ALTER TABLE notification ADD COLUMN IF NOT EXISTS message_id VARCHAR(191) DEFAULT NULL');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_notification_message_id ON notification (message_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX IF EXISTS idx_notification_message_id');
        $this->addSql('ALTER TABLE notification DROP COLUMN IF EXISTS message_id');
        $this->addSql('DROP INDEX IF EXISTS idx_refresh_token_fingerprint');
        $this->addSql('ALTER TABLE refresh_token DROP COLUMN IF EXISTS country_code');
        $this->addSql('ALTER TABLE refresh_token DROP COLUMN IF EXISTS country');
        $this->addSql('ALTER TABLE refresh_token DROP COLUMN IF EXISTS city');
        $this->addSql('ALTER TABLE refresh_token DROP COLUMN IF EXISTS device_fingerprint');
        $this->addSql('ALTER TABLE refresh_token DROP COLUMN IF EXISTS device_signal');
        $this->addSql('ALTER TABLE refresh_token DROP COLUMN IF EXISTS device_model');
        $this->addSql('ALTER TABLE refresh_token DROP COLUMN IF EXISTS os_version');
        $this->addSql('ALTER TABLE refresh_token DROP COLUMN IF EXISTS browser_version');
    }
}
