<?php

declare(strict_types=1);

/**
 * Retire tous les comptes et les alertes créés par seed_sos_rosaire.php.
 *
 * Usage : php tools/remove_sos_rosaire.php
 * L'établissement « Centre de santé Mère et Enfants Rosaire » n'est PAS supprimé.
 */

$root = dirname(__DIR__);
require $root . '/vendor/autoload.php';
(new Symfony\Component\Dotenv\Dotenv())->bootEnv($root . '/.env');

$environment = getenv('APP_ENV') ?: ($_ENV['APP_ENV'] ?? ($_SERVER['APP_ENV'] ?? 'prod'));
$debug = filter_var(getenv('APP_DEBUG') ?: ($_ENV['APP_DEBUG'] ?? ($_SERVER['APP_DEBUG'] ?? false)), FILTER_VALIDATE_BOOLEAN);
$kernel = new App\Kernel($environment, $debug);
$kernel->boot();
$conn = $kernel->getContainer()->get('doctrine')->getConnection();

$emails = [
    'sos.manager@rosaire.cm',
    'sos.admin@medisecours.batirlepays.com',
    'sos.superadmin@medisecours.batirlepays.com',
    'sos.patient@rosaire.cm',
    'sos.dr.ngono@rosaire.cm',
    'sos.dr.fotso@rosaire.cm',
    'sos.dr.essomba@rosaire.cm',
    'sos.dr.bekolo@rosaire.cm',
    'sos.dr.tchoumi@rosaire.cm',
    'sos.dr.mvondo@rosaire.cm',
    'sos.dr.ayissi@rosaire.cm',
    'sos.ambulancier1@rosaire.cm',
    'sos.ambulancier2@rosaire.cm',
    'sos.infirmier@rosaire.cm',
    'sos.sagefemme@rosaire.cm',
    'sos.archiviste@rosaire.cm',
];

$placeholders = implode(',', array_fill(0, count($emails), '?'));
$userIds = $conn->executeQuery("SELECT id FROM \"user\" WHERE email IN ($placeholders)", $emails)->fetchFirstColumn();
$sosIds = $conn->executeQuery("SELECT id FROM demande_sos WHERE description LIKE '[TEST-SOS]%'")->fetchFirstColumn();

if ($userIds === [] && $sosIds === []) {
    echo "Rien à supprimer : jeu de test SOS Rosaire déjà absent.\n";
    exit(0);
}

$inUsers = $userIds === [] ? 'NULL' : implode(',', array_fill(0, count($userIds), '?'));
$inSos = $sosIds === [] ? 'NULL' : implode(',', array_fill(0, count($sosIds), '?'));
$paramsUsers = array_map(static fn ($v) => (string) $v, $userIds);
$paramsSos = array_map(static fn ($v) => (int) $v, $sosIds);

$conn->beginTransaction();
try {
    if ($sosIds !== []) {
        $conn->executeStatement("DELETE FROM sos_trace WHERE sos_id IN ($inSos)", $paramsSos);

        $convIds = $conn->executeQuery("SELECT id FROM conversation WHERE sos_id IN ($inSos)", $paramsSos)->fetchFirstColumn();
        if ($convIds !== []) {
            $inConv = implode(',', array_fill(0, count($convIds), '?'));
            $convParams = array_map(static fn ($v) => (int) $v, $convIds);
            $conn->executeStatement("DELETE FROM message WHERE conversation_id IN ($inConv)", $convParams);
            $conn->executeStatement("DELETE FROM conversation_participant WHERE conversation_id IN ($inConv)", $convParams);
            $conn->executeStatement("DELETE FROM conversation WHERE id IN ($inConv)", $convParams);
        }

        $conn->executeStatement("DELETE FROM demande_sos WHERE id IN ($inSos)", $paramsSos);
    }

    if ($userIds !== []) {
        // Certaines relations n'ont pas de ON DELETE (messages, consultations,
        // prescriptions, médias) : on les détache ou on les supprime d'abord.
        $conn->executeStatement("UPDATE consultation SET medecin_id = NULL WHERE medecin_id IN ($inUsers)", $paramsUsers);
        $conn->executeStatement("DELETE FROM prescription WHERE patient_id IN ($inUsers) OR medecin_id IN ($inUsers)", array_merge($paramsUsers, $paramsUsers));
        $conn->executeStatement("DELETE FROM consultation WHERE patient_id IN ($inUsers)", $paramsUsers);
        $conn->executeStatement("DELETE FROM message WHERE expediteur_id IN ($inUsers)", $paramsUsers);
        $conn->executeStatement("UPDATE media_object SET uploaded_by_id = NULL WHERE uploaded_by_id IN ($inUsers)", $paramsUsers);
        $conn->executeStatement("DELETE FROM push_subscription WHERE user_id IN ($inUsers)", $paramsUsers);
        $conn->executeStatement("DELETE FROM notification WHERE recipient_id IN ($inUsers)", $paramsUsers);
        $conn->executeStatement("DELETE FROM affiliation_medecin WHERE medecin_id IN ($inUsers)", $paramsUsers);
        $conn->executeStatement("DELETE FROM etablissement_equipe WHERE user_id IN ($inUsers)", $paramsUsers);
        $conn->executeStatement("DELETE FROM \"user\" WHERE id IN ($inUsers)", $paramsUsers);
    }

    $conn->commit();
} catch (Throwable $e) {
    $conn->rollBack();
    fwrite(STDERR, "Échec du nettoyage : " . $e->getMessage() . "\n");
    exit(1);
}

printf("Nettoyage terminé : %d comptes, %d alertes SOS supprimés.\n", count($userIds), count($sosIds));
echo "Le centre Rosaire et les comptes réels sont conservés.\n";
