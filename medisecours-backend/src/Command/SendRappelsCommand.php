<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\Grossesse;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\PushSubscription;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Service\GoogleCalendarService;
use App\Service\ReminderService;
use App\Service\WebPushService;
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
        private readonly GoogleCalendarService $googleCalendar,
        private readonly WebPushService $push,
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
        $today = ReminderService::doualaToday();
        /** @var array<string, array{centre: \App\Entity\CentreDeSante, linkPath: string, count: int}> $staffSummaries */
        $staffSummaries = [];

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
                $this->collectStaffSummaries($patient, $today, $staffSummaries);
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

        if (!$dryRun) {
            $staffPushes = $this->pushStaffSummaries($staffSummaries, $today);
            $total['push'] += $staffPushes;

            $this->ioSyncGoogleCalendar($io);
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

    /**
     * Agrège, par établissement, les échéances dues aujourd'hui (CPN, DPA,
     * CPON, vaccinations, ordonnances) pour un patient donné.
     *
     * @param array<string, array{centre: \App\Entity\CentreDeSante, linkPath: string, count: int}> $labels
     */
    private function collectStaffSummaries(Patient $patient, \DateTimeImmutable $today, array &$labels): void
    {
        $duJour = array_filter(
            $this->reminders->computeForPatient($patient, $today),
            static fn (array $rappel): bool => (int) ($rappel['joursAvant'] ?? 1) <= 0,
        );

        foreach ($duJour as $rappel) {
            $centre = $this->centreForRappel($rappel);
            if ($centre === null) {
                continue;
            }
            $type = (string) ($rappel['type'] ?? '');
            $isPharmacie = $type === ReminderService::TYPE_PHARMACIE;
            $role = $isPharmacie ? 'pharmacie' : 'vaccination';
            $linkPath = $isPharmacie
                ? '/personnel/pharmacie'
                : ($type === ReminderService::TYPE_VACCIN ? '/personnel/vaccinations' : '/personnel/maternite');
            $key = $centre->getId() . '|' . $role;
            if (!isset($labels[$key])) {
                $labels[$key] = ['centre' => $centre, 'linkPath' => $linkPath, 'count' => 0];
            }
            $labels[$key]['count']++;
        }
    }

    /** @param array<string, mixed> $rappel */
    private function centreForRappel(array $rappel): ?\App\Entity\CentreDeSante
    {
        $grossesseId = (int) ($rappel['grossesseId'] ?? 0);
        if ($grossesseId > 0) {
            $grossesse = $this->em->getRepository(Grossesse::class)->find($grossesseId);

            return $grossesse?->getCentre();
        }
        if (($rappel['type'] ?? '') === ReminderService::TYPE_PHARMACIE) {
            $ordonnance = $this->em->getRepository(\App\Entity\OrdonnancePharmacie::class)->find((int) ($rappel['referenceId'] ?? 0));

            return $ordonnance?->getCentre();
        }

        return null;
    }

    /**
     * Envoie une notification push persistante récapitulative aux soignants
     * connectés de chaque établissement concerné (une seule par service et
     * par jour, tag stable). Retourne le nombre de pushes livrés.
     *
     * @param array<string, array{centre: \App\Entity\CentreDeSante, linkPath: string, count: int}> $summaries
     */
    private function pushStaffSummaries(array $summaries, \DateTimeImmutable $today): int
    {
        $sent = 0;
        $dirty = false;
        $day = $today->format('Y-m-d');

        foreach ($summaries as $item) {
            $types = [
                PersonnelSante::TYPE_SAGE_FEMME,
                PersonnelSante::TYPE_INFIRMIER,
                PersonnelSante::TYPE_AIDE_SOIGNANT,
            ];
            if (str_contains($item['linkPath'], 'pharmacie')) {
                $types = [PersonnelSante::TYPE_PHARMACIEN];
            }

            $centre = $item['centre'];
            $staff = $this->em->getRepository(PersonnelSante::class)->findBy(['etablissement' => $centre]);

            foreach ($staff as $member) {
                if (!$member->isEnService() || !in_array($member->getTypePersonnel(), $types, true)) {
                    continue;
                }
                $subscriptions = $this->em->getRepository(PushSubscription::class)->findBy(['user' => $member]);
                foreach ($subscriptions as $subscription) {
                    $payload = [
                        'title' => 'MediSecours+ : rappels du service',
                        'body' => sprintf('%d échéance(s) à relancer aujourd\'hui.', $item['count']),
                        'detail' => 'Ouvrez MediSecours pour relancer vos patients en attente.',
                        'url' => $item['linkPath'],
                        'tag' => sprintf('staff-rappels-%s-%d-%s', $day, (int) $centre->getId(), sha1($item['linkPath'])),
                        'requireInteraction' => true,
                        'renotify' => false,
                    ];
                    $result = $this->push->send(
                        $subscription->getEndpoint(),
                        $subscription->getPublicKey(),
                        $subscription->getAuthSecret(),
                        $payload,
                    );
                    if ($result['ok']) {
                        $subscription->setLastSuccessAt(new \DateTimeImmutable());
                        $sent++;
                        $dirty = true;
                        continue;
                    }
                    if ($result['gone']) {
                        $this->em->remove($subscription);
                        $dirty = true;
                    }
                }
            }
        }

        if ($dirty) {
            $this->em->flush();
        }

        return $sent;
    }

    /** Synchronise les Google Agenda connectés (patients et soignants). */
    private function ioSyncGoogleCalendar(SymfonyStyle $io): void
    {
        try {
            $rows = $this->em->getConnection()->fetchAllAssociative('SELECT user_id FROM google_calendar_connection');
        } catch (\Throwable $exception) {
            $io->warning('Google Agenda : table de connexion indisponible — synchronisation ignorée.');

            return;
        }

        foreach ($rows as $row) {
            try {
                $user = $this->em->getRepository(User::class)->find((string) $row['user_id']);
            } catch (\Throwable) {
                $user = null;
            }
            if (!$user instanceof User) {
                continue;
            }
            try {
                $result = $this->googleCalendar->syncForUser($user);
                $io->writeln(sprintf(
                    'Google Agenda <info>%s</info> : %d créé(s), %d mis à jour, %d retiré(s).',
                    $user->getEmail() ?? (string) $row['user_id'],
                    $result['created'],
                    $result['updated'],
                    $result['deleted'],
                ));
            } catch (\Throwable $exception) {
                $io->warning(sprintf('Google Agenda (%s) : %s', $user->getEmail() ?? 'utilisateur', $exception->getMessage()));
            }
        }
    }
}
