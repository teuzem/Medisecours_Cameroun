<?php

declare(strict_types=1);

/**
 * Retire les comptes et dossiers créés par seed_accreditations_test.php.
 *
 * Usage : php tools/remove_accreditations_test.php
 * N'efface aucun compte réel : seules les adresses @medisecours.local dédiées
 * au test de l'accréditation sont supprimées.
 */

$root = dirname(__DIR__);
require $root . '/vendor/autoload.php';
(new Symfony\Component\Dotenv\Dotenv())->bootEnv($root . '/.env');

$environment = getenv('APP_ENV') ?: ($_ENV['APP_ENV'] ?? ($_SERVER['APP_ENV'] ?? 'prod'));
$debug = filter_var(getenv('APP_DEBUG') ?: ($_ENV['APP_DEBUG'] ?? ($_SERVER['APP_DEBUG'] ?? false)), FILTER_VALIDATE_BOOLEAN);
$kernel = new App\Kernel($environment, $debug);
$kernel->boot();
$em = $kernel->getContainer()->get('doctrine')->getManager();

$emails = [
    'accredit.test1@medisecours.local',
    'accredit.test2@medisecours.local',
    'accredit.test3@medisecours.local',
    'accredit.test4@medisecours.local',
];

$removedDoctors = 0;
$removedAccreditations = 0;

foreach ($emails as $email) {
    $doctor = $em->getRepository(App\Entity\Medecin::class)->findOneBy(['email' => $email]);
    if (!$doctor instanceof App\Entity\Medecin) {
        continue;
    }

    $rows = $em->getRepository(App\Entity\AccreditationMedecin::class)->findBy(['medecin' => $doctor]);
    foreach ($rows as $row) {
        foreach ($em->getRepository(App\Entity\AccreditationDocument::class)->findBy(['accreditation' => $row]) as $doc) {
            $em->remove($doc);
        }
        foreach ($em->getRepository(App\Entity\VerificationEvent::class)->findBy(['accreditation' => $row]) as $event) {
            $em->remove($event);
        }
        $em->remove($row);
        $removedAccreditations++;
    }

    foreach ($em->getRepository(App\Entity\AffiliationMedecin::class)->findBy(['medecin' => $doctor]) as $affiliation) {
        $em->remove($affiliation);
    }

    $em->remove($doctor);
    $removedDoctors++;
}

$em->flush();

printf("%d médecin(s) de test et %d accréditation(s) supprimés.\n", $removedDoctors, $removedAccreditations);
