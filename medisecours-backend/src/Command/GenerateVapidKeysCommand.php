<?php

declare(strict_types=1);

namespace App\Command;

use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Génère une paire de clés VAPID (EC P-256) pour les notifications Web
 * Push. La clé privée reste côté serveur (VAPID_PRIVATE_KEY, format PEM),
 * la clé publique (base64url, point non compressé) est livrée au navigateur
 * par /api/push/vapid-key (VAPID_PUBLIC_KEY).
 *
 * Usage : php bin/console app:generate-vapid-keys
 */
#[AsCommand(name: 'app:generate-vapid-keys', description: 'Génère une paire de clés VAPID (Web Push)')]
final class GenerateVapidKeysCommand extends Command
{
    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);

        $key = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
        if ($key === false) {
            $io->error('Génération de la clé impossible (ext-openssl requise).');

            return Command::FAILURE;
        }
        $details = openssl_pkey_get_details($key);
        $privatePem = '';
        if (!openssl_pkey_export($key, $privatePem)) {
            $io->error('Export de la clé privée impossible.');

            return Command::FAILURE;
        }
        $publicRaw = "\x04"
            . str_pad($details['ec']['x'], 32, "\x00", STR_PAD_LEFT)
            . str_pad($details['ec']['y'], 32, "\x00", STR_PAD_LEFT);
        $publicB64 = rtrim(strtr(base64_encode($publicRaw), '+/', '-_'), '=');

        $io->section('Clés VAPID générées');
        $io->writeln('Ajoutez ces variables d’environnement (backend) :');
        $io->newLine();
        $io->writeln('VAPID_PUBLIC_KEY=' . $publicB64);
        $io->newLine();
        $io->writeln('VAPID_PRIVATE_KEY="' . str_replace("\n", '\\n', trim($privatePem)) . '"');
        $io->newLine();
        $io->writeln('VAPID_SUBJECT=mailto:support@medisecours.batirlepays.com');
        $io->success('Ne committez jamais la clé privée.');

        return Command::SUCCESS;
    }
}
