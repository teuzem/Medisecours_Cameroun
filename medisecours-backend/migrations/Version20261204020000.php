<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Portraits réels des trois cofondateurs, livrés avec le projet. */
final class Version20261204020000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Renseigne les portraits des trois cofondateurs dans team_member';
    }

    public function up(Schema $schema): void
    {
        $portraits = [
            ['NGOUMTSOP TEUZEM YEIAYEL', '/images/equipe/yeiayel.jpeg', 'top'],
            ['KAMSU TCHACHIM Brenda', '/images/equipe/brenda.jpeg', 'center'],
            ['NGABA Rostand', '/images/equipe/rostand.jpeg', 'center'],
        ];

        foreach ($portraits as [$name, $photo, $position]) {
            $this->addSql(sprintf(
                "UPDATE team_member SET photo = '%s', photo_position = '%s', updated_at = CURRENT_TIMESTAMP WHERE full_name = '%s' AND (photo IS NULL OR photo = '')",
                $photo,
                $position,
                str_replace("'", "''", $name),
            ));
        }
    }

    public function down(Schema $schema): void
    {
        $this->addSql("UPDATE team_member SET photo = NULL, photo_position = 'center', updated_at = CURRENT_TIMESTAMP WHERE full_name IN ('NGOUMTSOP TEUZEM YEIAYEL', 'KAMSU TCHACHIM Brenda', 'NGABA Rostand')");
    }
}
