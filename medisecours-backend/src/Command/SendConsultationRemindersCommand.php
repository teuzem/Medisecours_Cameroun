<?php

declare(strict_types=1);

namespace App\Command;

use App\Service\ConsultationReminderService;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

#[AsCommand(name: 'app:send-consultation-reminders', description: 'Envoie les rappels de consultation arrivés à échéance')]
final class SendConsultationRemindersCommand extends Command
{
    public function __construct(
        private readonly ConsultationReminderService $reminders,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('dry-run', null, InputOption::VALUE_NONE, 'Afficher sans envoyer');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        if ($input->getOption('dry-run')) {
            $rows = $this->reminders->dueReminders();
            $output->writeln(sprintf('<info>Mode simulation : %d rappel(s) arrivés à échéance.</info>', count($rows)));
            foreach ($rows as $row) {
                $output->writeln(sprintf(
                    '  consultation #%d · %s · palier %d min · échéance %s',
                    $row->getConsultation()?->getId() ?? 0,
                    $row->getDestinataire()?->getEmail() ?? 'destinataire inconnu',
                    $row->getOffsetMinutes(),
                    $row->getFireAt()->format('c'),
                ));
            }

            return Command::SUCCESS;
        }
        $result = $this->reminders->sendDue();
        $output->writeln(sprintf('Rappels traités : %d, envoyés : %d', $result['total'], $result['envoyes']));

        return Command::SUCCESS;
    }
}
