<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Vue unique : jetons d'ouverture unique des médias sensibles. */
final class Version20261212000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Cree la table view_once_grant pour les medias en vue unique';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE message ADD COLUMN IF NOT EXISTS vu_unique_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql("COMMENT ON COLUMN message.vu_unique_at IS '(DC2Type:datetime_immutable)'");
        $this->addSql("CREATE TABLE IF NOT EXISTS view_once_grant (
            id SERIAL NOT NULL,
            token VARCHAR(64) NOT NULL,
            message_id INT NOT NULL REFERENCES message(id) ON DELETE CASCADE,
            recipient_id UUID NOT NULL REFERENCES \"user\"(id) ON DELETE CASCADE,
            sender_id UUID NOT NULL REFERENCES \"user\"(id) ON DELETE CASCADE,
            statut VARCHAR(20) NOT NULL DEFAULT 'EN_ATTENTE',
            expires_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
            consumed_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
            started_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
            PRIMARY KEY(id)
        )");
        $this->addSql('CREATE UNIQUE INDEX IF NOT EXISTS uniq_view_once_token ON view_once_grant (token)');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_view_once_token ON view_once_grant (token)');
        $this->addSql('CREATE INDEX IF NOT EXISTS idx_view_once_message ON view_once_grant (message_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE IF EXISTS view_once_grant');
        $this->addSql('ALTER TABLE message DROP COLUMN IF EXISTS vu_unique_at');
    }
}
