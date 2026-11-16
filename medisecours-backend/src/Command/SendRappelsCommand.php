<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\Grossesse;
use App\Entity\Patient;
use App\Message\WebSocketNotification;
use App\Service\ReminderService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Messenger\MessageBusInterface;

/**
 * Envoie les rappels santé du jour : CPN (contacts OMS 2016), DPA, CPON
 * (J2/J7/J42/J180) et doses EPI de l'enfant.
 *
 * À planifier quotidiennement (07:00 Africa/Douala) et idéalement aussi en
 * fin de journée. La commande est idempotente : chaque rappel est journalisé
 * dans reminder_send_log et n'est jamais ré-envoyé pour un même palier.
 * Les rappels en retard restent envoyés chaque jour tant que l'action
 * (CPN, CPON, dose) n'est pas réalisée.
 *
 * Canaux par rappel : notification in-app (toujours), email (si MAIL_ENABLED
 * ou DSN SMTP valide), push Web (si l'utilisateur a abonné un appareil).
 *
 * Exemples :
 *   php bin/console app:send-rappels
 *   php bin/console app:send-rappels --patient=uuid
 *   php bin/console app:send-rappels --dry-run
 */
#[AsCommand(name: 'app:send-rappels', description: 'Envoie les rappels santé du jour (CPN, DPA, CPON, vaccinations)')]
final class SendRappelsCommand extends Command
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ReminderService $reminders,
        private readonly MessageBusInterface $messageBus,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('patient', null, InputOption::VALUE_REQUIRED, 'Restreindre à un patient (UUID)');
        $this->addOption('dry-run', null, InputOption::VALUE_NONE, 'Calcule sans envoyer ni journaliser');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $dryRun = (bool) $input->getOption('dry-run');
        $patientOption = $input->getOption('patient');

        $qb = $this->em->getRepository(Grossesse::class)
            ->createQueryBuilder('g')
            ->select('DISTINCT IDENTITY(g.patient) AS patientId')
            ->andWhere('g.statut IN (:statuts)')
            ->setParameter('statuts', [Grossesse::STATUT_SUIVI, Grossesse::STATUT_ACCOUCHEE]);

        $patientIds = array_column($qb->getQuery()->getArrayResult(), 'patientId');

        if (is_string($patientOption) && $patientOption !== '') {
            $patientIds = array_values(array_filter($patientIds, static fn ($id) => (string) $id === $patientOption));
        }

        $total = ['patients' => 0, 'rappels' => 0, 'in_app' => 0, 'email' => 0, 'push' => 0];

        foreach ($patientIds as $patientId) {
            $patient = $this->em->getRepository(Patient::class)->find($patientId);
            if (!$patient instanceof Patient) {
                continue;
            }

            $total['patients']++;

            if ($dryRun) {
                $rappels = $this->reminders->computeForPatient($patient);
                $duJour = array_filter($rappels, static fn (array $r): bool => $r['joursAvant'] === 0 || $r['joursAvant'] < 0);
                $io->writeln(sprintf('Patient %s : %d rappel(s) à traiter aujourd\'hui (ou en retard)', (string) $patient->getId(), count($duJour)));
                $total['rappels'] += count($duJour);
                continue;
            }

            $stats = $this->reminders->sendRappelsForPatient($patient);
            $total['rappels'] += $stats['a_envoyer'];
            $total['in_app'] += $stats['in_app'];
            $total['email'] += $stats['email'];
            $total['push'] += $stats['push'];

            if ($stats['a_envoyer'] > 0) {
                try {
                    $this->messageBus->dispatch(new WebSocketNotification('rappel_sante', [
                        'count' => $stats['a_envoyer'],
                        'at' => (new \DateTimeImmutable())->format('c'),
                    ], [(string) $patient->getId()]));
                } catch (\Throwable) {
                    // Le WebSocket est un bonus : l'email et la notification suffisent.
                }
            }
        }

        $io->success(sprintf(
            '%d patient(s) traité(s), %d rappel(s) envoyé(s) : %d in-app, %d email(s), %d push.',
            $total['patients'],
            $total['rappels'],
            $total['in_app'],
            $total['email'],
            $total['push'],
        ));

        return Command::SUCCESS;
    }
}
