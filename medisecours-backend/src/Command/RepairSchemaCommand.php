<?php

declare(strict_types=1);

namespace App\Command;

use App\Service\SchemaRepairStatements;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Réparation de schéma idempotente (boot production).
 *
 * L'entrypoint l'exécute AVANT doctrine:migrations:migrate : quel que soit
 * l'état de migration_versions (release marquée « migrée » sans que ses
 * objets n'existent, restauration partielle, deploy interrompu - spirale du
 * 12 octobre), cette relecture reconstruit tout ce que cette release exige :
 * tables carte (avis, suggestions, affiliations, SOS, équipes), préférences,
 * signatures numériques, circuit personnel (dossiers, soins, pharmacie),
 * circuit laboratoire (examen_laboratoire), circuits du 16 novembre 2026
 * (imagerie, maternité, archives) et approfondissement du 20 novembre
 * 2026 (VAT/SP/fer+folique, nouveau-né, CPON - visite_postnatale - et
 * feuille de nursing - acte_nursing).
 *
 * Chaque ordre est indépendant et rejouable (IF NOT EXISTS partout) : un
 * ordre en échec est journalisé et les suivants sont quand même tentés. Le
 * code de sortie est FAILURE si au moins un ordre a échoué (l'entrypoint ne
 * traite cela que comme un WARNING : le boot n'est jamais bloqué).
 */
#[AsCommand(
    name: 'app:repair-schema',
    description: 'Rejoue de façon idempotente tout le DDL exigé par cette release (ne bloque jamais le boot).',
)]
class RepairSchemaCommand extends Command
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
    ) {
        parent::__construct();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $connection = $this->entityManager->getConnection();
        $failures = [];

        foreach (self::statements() as $index => $sql) {
            try {
                $connection->executeStatement($sql);
            } catch (\Throwable $e) {
                $failures[] = sprintf('[%d] %s - %s', $index, mb_substr(preg_replace('/\s+/', ' ', $sql), 0, 120), $e->getMessage());
            }
        }

        $total = \count(self::statements());
        $ok = $total - \count($failures);
        $io->text(sprintf('Schema repair: %d/%d statements applied.', $ok, $total));
        foreach ($failures as $failure) {
            $io->warning($failure);
        }

        return $failures === [] ? Command::SUCCESS : Command::FAILURE;
    }

    /**
     * @return list<string> ordres DDL indépendants, dans un ordre qui respecte
     * les dépendances de clés étrangères (tables d'abord, contraintes ensuite).
     *
     * La liste canonique vit dans App\Service\SchemaRepairStatements : le
     * démarrage (cette commande) et la réparation à l'exécution
     * (App\Service\SchemaSelfHeal) rejouent exactement les mêmes ordres.
     */
    private static function statements(): array
    {
        return SchemaRepairStatements::all();
    }
}
