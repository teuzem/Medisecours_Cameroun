<?php

declare(strict_types=1);

/**
 * Nettoyage des établissements de démonstration seedés en début de projet.
 *
 * Sont conservés :
 *  - les établissements du carrousel d'accueil (équipe DIRECTEUR active) ;
 *  - ceux référencés par une donnée réelle : comptes, SOS, consultations,
 *    dossiers, hospitalisations, affiliations, équipes, avis, etc. ;
 *  - ceux listés dans KEEP_CENTRE_IDS (variable d'environnement optionnelle).
 *
 * Usage :
 *   php tools/cleanup_demo_centres.php            # simulation, rien ne change
 *   php tools/cleanup_demo_centres.php --apply    # suppression effective
 */

$root = dirname(__DIR__);
require $root . '/vendor/autoload.php';
(new Symfony\Component\Dotenv\Dotenv())->bootEnv($root . '/.env');

$apply = in_array('--apply', $argv ?? [], true);
$extra = array_filter(array_map('intval', explode(',', (string) (getenv('KEEP_CENTRE_IDS') ?: ''))));

$environment = getenv('APP_ENV') ?: ($_ENV['APP_ENV'] ?? ($_SERVER['APP_ENV'] ?? 'prod'));
$debug = filter_var(getenv('APP_DEBUG') ?: ($_ENV['APP_DEBUG'] ?? ($_SERVER['APP_DEBUG'] ?? false)), FILTER_VALIDATE_BOOLEAN);
$kernel = new App\Kernel($environment, $debug);
$kernel->boot();
$conn = $kernel->getContainer()->get('doctrine')->getConnection();

$carousel = array_map('intval', $conn->executeQuery(
    "SELECT DISTINCT c.id FROM centre_de_sante c
     JOIN etablissement_equipe e ON e.etablissement_id = c.id
     WHERE e.role = 'DIRECTEUR' AND e.statut = 'ACTIF' AND c.est_actif = true"
)->fetchFirstColumn());

$referenceQueries = [
    "SELECT DISTINCT etablissement_id FROM \"user\" WHERE etablissement_id IS NOT NULL",
    "SELECT DISTINCT etablissement_actif_id FROM \"user\" WHERE etablissement_actif_id IS NOT NULL",
    'SELECT DISTINCT etablissement_id FROM demande_sos WHERE etablissement_id IS NOT NULL',
    'SELECT DISTINCT etablissement_id FROM consultation WHERE etablissement_id IS NOT NULL',
    'SELECT DISTINCT centre_id FROM dossier_medical WHERE centre_id IS NOT NULL',
    'SELECT DISTINCT centre_id FROM hospitalisation WHERE centre_id IS NOT NULL',
    'SELECT DISTINCT etablissement_id FROM affiliation_medecin WHERE etablissement_id IS NOT NULL',
    'SELECT DISTINCT etablissement_id FROM etablissement_equipe WHERE etablissement_id IS NOT NULL',
    'SELECT DISTINCT etablissement_id FROM avis_etablissement WHERE etablissement_id IS NOT NULL',
    'SELECT DISTINCT etablissement_id FROM suggestion_etablissement WHERE etablissement_id IS NOT NULL',
    'SELECT DISTINCT centre_id FROM carte_saved_place WHERE centre_id IS NOT NULL',
    'SELECT DISTINCT centre_id FROM consultation_tarif WHERE centre_id IS NOT NULL',
    'SELECT DISTINCT etablissement_id FROM call_policy WHERE etablissement_id IS NOT NULL',
];

$referenced = [];
foreach ($referenceQueries as $sql) {
    foreach ($conn->executeQuery($sql)->fetchFirstColumn() as $id) {
        $referenced[] = (int) $id;
    }
}

$keep = array_values(array_unique(array_merge($carousel, $referenced, $extra)));
$total = (int) $conn->executeQuery('SELECT COUNT(*) FROM centre_de_sante')->fetchOne();
$keepCount = count($keep);
$toDelete = $total - $keepCount;

printf("Établissements : %d au total, %d conservés, %d à supprimer.\n", $total, $keepCount, $toDelete);
printf("Conservés (carrousel + références + KEEP_CENTRE_IDS) : %s\n", implode(',', $keep));

if ($toDelete <= 0) {
    echo "Rien à nettoyer.\n";
    exit(0);
}

$ph = implode(',', array_fill(0, $keepCount, '?'));
$rows = $conn->executeQuery(
    "SELECT id, nom, verification_statut FROM centre_de_sante WHERE id NOT IN ($ph) ORDER BY id",
    array_map('intval', $keep),
)->fetchAllAssociative();

printf("Premiers établissements concernés :\n");
foreach (array_slice($rows, 0, 10) as $r) {
    printf("  #%s %s [%s]\n", $r['id'], $r['nom'], $r['verification_statut']);
}
if (count($rows) > 10) printf("  … et %d autres\n", count($rows) - 10);

if (!$apply) {
    echo "\nSimulation : aucun changement. Relancer avec --apply pour supprimer.\n";
    echo "Recommandé avant : pg_dump -Fc -f backup-avant-nettoyage.dump <base>\n";
    exit(0);
}

$conn->beginTransaction();
try {
    $deleted = $conn->executeStatement(
        "DELETE FROM centre_de_sante WHERE id NOT IN ($ph)",
        array_map('intval', $keep),
    );
    $conn->commit();
} catch (Throwable $e) {
    $conn->rollBack();
    fwrite(STDERR, "Échec du nettoyage : " . $e->getMessage() . "\n");
    exit(1);
}

$remaining = (int) $conn->executeQuery('SELECT COUNT(*) FROM centre_de_sante')->fetchOne();
printf("Nettoyage terminé : %d établissements supprimés, %d conservés.\n", $deleted, $remaining);
