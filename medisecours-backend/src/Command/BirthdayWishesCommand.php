<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\User;
use App\Service\BirthdayService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Envoie les souhaits d'anniversaire automatiques du jour à tous les
 * utilisateurs (message personnalisé + événement d'anniversaire dans la
 * discussion directe avec chaque contact concerné).
 *
 * À planifier quotidiennement (07:00 Africa/Douala), par exemple :
 *   php bin/console app:birthdays:notify
 * La commande est idempotente : un souhait n'est jamais renvoyé le même jour.
 */
#[AsCommand(name: 'app:birthdays:notify', description: 'Envoie les souhaits d\u2019anniversaire automatiques du jour dans la messagerie')]
class BirthdayWishesCommand extends Command
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly BirthdayService $birthdays,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addOption('user', null, InputOption::VALUE_OPTIONAL, 'UUID d\u2019un seul utilisateur (sinon tous)')
            ->addOption('date', null, InputOption::VALUE_OPTIONAL, 'Date de référence au format AAAA-MM-JJ (sinon aujourd\u2019hui)');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $today = null;
        $dateValue = $input->getOption('date');
        if (is_string($dateValue) && trim($dateValue) !== '') {
            try {
                $today = new \DateTimeImmutable(trim($dateValue));
            } catch (\Throwable) {
                $io->error('Date invalide, format attendu AAAA-MM-JJ.');

                return Command::INVALID;
            }
        }

        $userId = $input->getOption('user');
        if (is_string($userId) && trim($userId) !== '') {
            $user = $this->em->getRepository(User::class)->find(trim($userId));
            if (!$user instanceof User) {
                $io->error('Utilisateur introuvable.');

                return Command::FAILURE;
            }
            $users = [$user];
        } else {
            $users = $this->em->getRepository(User::class)->findBy(['actif' => true]);
        }

        $total = 0;
        foreach ($users as $user) {
            if (!$user instanceof User) continue;
            try {
                $total += $this->birthdays->sendTodaysWishesFor($user, $today);
            } catch (\Throwable $e) {
                $io->warning(sprintf('Échec pour %s : %s', (string) $user->getId(), $e->getMessage()));
            }
        }

        $io->success(sprintf('%d souhait(s) d\u2019anniversaire envoyé(s).', $total));

        return Command::SUCCESS;
    }
}
