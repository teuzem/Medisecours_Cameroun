<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Fondateurs présentés sur la page À propos. */
final class Version20261204010000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Ajoute les trois cofondateurs dans team_member';
    }

    public function up(Schema $schema): void
    {
        $now = (new \DateTimeImmutable())->format('Y-m-d H:i:s');
        $founders = [
            ['NGOUMTSOP TEUZEM YEIAYEL', 'Cofondateur', '{"website":"https:\/\/yeiayel.batirlepays.com"}', 1],
            ['KAMSU TCHACHIM Brenda', 'Cofondatrice', '{"website":"https:\/\/brenda.batirlepays.com"}', 2],
            ['NGABA Rostand', 'Cofondateur', '{}', 3],
        ];

        foreach ($founders as [$name, $role, $links, $order]) {
            $this->addSql(sprintf(
                "INSERT INTO team_member (full_name, role, bio, photo, photo_position, social_links, display_order, is_founder, active, created_at, updated_at)
                 SELECT '%s', '%s', NULL, NULL, 'center', '%s'::json, %d, true, true, '%s', NULL
                 WHERE NOT EXISTS (SELECT 1 FROM team_member WHERE full_name = '%s')",
                $name,
                $role,
                str_replace("'", "''", $links),
                $order,
                $now,
                str_replace("'", "''", $name),
            ));
        }
    }

    public function down(Schema $schema): void
    {
        $this->addSql("DELETE FROM team_member WHERE full_name IN ('NGOUMTSOP TEUZEM YEIAYEL', 'KAMSU TCHACHIM Brenda', 'NGABA Rostand')");
    }
}
