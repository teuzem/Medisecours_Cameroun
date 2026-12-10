<?php

declare(strict_types=1);

namespace App\Command;

use App\Service\ScheduledMessageService;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Envoie les messages planifiés échus, à la date et à l'heure choisies.
 *
 * À planifier toutes les minutes, par exemple :
 *   * * * * * php bin/console app:messages:send-scheduled
 * La commande est idempotente : chaque message n'est livré qu'une fois.
 */
#[AsCommand(name: 'app:messages:send-scheduled', description: 'Envoie les messages planifiés arrivés à échéance')]
final class SendScheduledMessagesCommand extends Command
{
    public function __construct(private readonly ScheduledMessageService $scheduled)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('date', null, InputOption::VALUE_OPTIONAL, 'Date de référence ISO (sinon maintenant)');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $now = null;
        $value = $input->getOption('date');
        if (is_string($value) && trim($value) !== '') {
            try {
                $now = new \DateTimeImmutable(trim($value));
            } catch (\Throwable) {
                $io->error('Date invalide. Format attendu : ISO 8601.');

                return Command::INVALID;
            }
        }

        $sent = $this->scheduled->sendDue($now);
        $io->success(sprintf('%d message(s) planifié(s) envoyé(s).', $sent));

        return Command::SUCCESS;
    }
}
