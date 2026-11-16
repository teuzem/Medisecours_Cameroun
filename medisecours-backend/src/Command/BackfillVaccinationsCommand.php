<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\Grossesse;
use App\Service\VaccinationScheduleService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Génère rétroactivement le calendrier vaccinal EPI pour les accouchements
 * déjà enregistrés avant l'activation du module (utile aussi comme filet de
 * sécurité après une restauration de base).
 *
 * Usage : php bin/console app:backfill-vaccinations [--dry-run]
 */
#[AsCommand(name: 'app:backfill-vaccinations', description: 'Génère les calendriers vaccinaux EPI des accouchements existants')]
final class BackfillVaccinationsCommand extends Command
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly VaccinationScheduleService $vaccinations,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('dry-run', null, InputOption::VALUE_NONE, 'Affiche sans créer');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $dryRun = (bool) $input->getOption('dry-run');

        $grossesses = $this->em->getRepository(Grossesse::class)
            ->createQueryBuilder('g')
            ->andWhere('g.dateAccouchement IS NOT NULL')
            ->getQuery()
            ->getResult();

        if ($grossesses === []) {
            $io->success('Aucun accouchement à traiter.');

            return Command::SUCCESS;
        }

        if ($dryRun) {
            $io->writeln(sprintf('%d accouchement(s) seraient traités.', count($grossesses)));

            return Command::SUCCESS;
        }

        $doses = 0;
        $accouchements = 0;
        foreach ($grossesses as $grossesse) {
            $creees = $this->vaccinations->generateForGrossesse($grossesse);
            $this->vaccinations->markBirthDoses($grossesse);
            if ($creees > 0) {
                $accouchements++;
                $doses += $creees;
            }
        }
        $this->em->flush();

        $io->success(sprintf('%d calendrier(s) généré(s), %d dose(s) créée(s).', $accouchements, $doses));

        return Command::SUCCESS;
    }
}
