<?php

declare(strict_types=1);

/*
 * Générateur de credentials VAPID pour le déploiement Coolify de MediSecours+.
 *
 * Usages :
 *   php generate-vapid-coolify.php
 *       génère une nouvelle paire, la vérifie, l'enregistre dans
 *       .env.vapid-coolify.local (ignoré par git) et affiche les variables.
 *
 *   php generate-vapid-coolify.php --show
 *       réaffiche les variables enregistrées, sans rien régénérer.
 *
 *   php generate-vapid-coolify.php --subject=mailto:support@exemple.cm
 *       utilisé lors d'une génération pour changer le subject.
 *
 *   php generate-vapid-coolify.php --check=https://api.exemple.cm
 *       compare la clé publique enregistrée avec celle servie par
 *       GET /api/push/vapid-key sur le serveur de production.
 *
 * Variables à coller dans Coolify, service backend, section Environment :
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
 *
 * Le frontend n'a aucune variable VAPID : il récupère la clé publique
 * depuis GET /api/push/vapid-key. Rien à coller côté Next.js.
 */

const STORE_FILE = __DIR__ . '/.env.vapid-coolify.local';
const DEFAULT_SUBJECT = 'mailto:support@medisecours.batirlepays.com';
const REQUIRED_KEYS = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'];

/** @return never */
function fail(string $message): void
{
    fwrite(STDERR, "Erreur : {$message}\n");
    exit(1);
}

function base64Url(string $raw): string
{
    return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
}

/** @return string|null */
function findOpenSslConfig(): ?string
{
    $candidates = [
        'C:\\Program Files\\Git\\usr\\ssl\\openssl.cnf',
        'C:\\Program Files\\Git\\mingw64\\etc\\ssl\\openssl.cnf',
        '/etc/ssl/openssl.cnf',
        '/usr/lib/ssl/openssl.cnf',
        '/usr/local/etc/openssl/openssl.cnf',
    ];
    foreach ($candidates as $path) {
        if (is_file($path)) {
            return $path;
        }
    }

    return null;
}

/**
 * OpenSSL lit sa configuration au démarrage de PHP : un putenv() dans le
 * script arrive trop tard sur Windows. Si la génération directe échoue, on
 * relance donc un petit processus PHP avec OPENSSL_CONF positionné, puis on
 * rapatrie le PEM pour le vérifier ici.
 */
function generatePrivatePem(): string
{
    $key = @openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
    if ($key !== false) {
        $pem = '';
        if (!openssl_pkey_export($key, $pem)) {
            fail('export PEM impossible');
        }

        return str_replace("\r\n", "\n", trim($pem)) . "\n";
    }

    $config = findOpenSslConfig();
    if ($config === null) {
        fail('openssl ne trouve pas openssl.cnf. Définissez OPENSSL_CONF avant de lancer le script.');
    }
    $code = '$k = @openssl_pkey_new(["curve_name" => "prime256v1", "private_key_type" => OPENSSL_KEYTYPE_EC]); '
        . 'if ($k === false) { exit(1); } '
        . 'openssl_pkey_export($k, $p); echo $p;';
    $env = array_merge(getenv() !== false ? getenv() : [], ['OPENSSL_CONF' => $config]);
    $process = @proc_open(
        [PHP_BINARY, '-r', $code],
        [1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
        $pipes,
        __DIR__,
        $env,
    );
    if (!is_resource($process)) {
        fail('impossible de relancer PHP pour la génération');
    }
    $out = stream_get_contents($pipes[1]);
    $err = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $status = proc_close($process);
    if ($status !== 0 || trim($out) === '') {
        fail('génération impossible même avec OPENSSL_CONF : ' . trim($err));
    }

    return str_replace("\r\n", "\n", trim($out)) . "\n";
}

function publicKeyFromPem(string $pem): string
{
    $key = openssl_pkey_get_private($pem);
    if ($key === false) {
        fail('clé privée PEM invalide');
    }
    $details = openssl_pkey_get_details($key);
    if (!is_array($details) || !isset($details['ec']['x'], $details['ec']['y'])) {
        fail('clé EC P-256 attendue');
    }

    return base64Url(
        "\x04"
        . str_pad($details['ec']['x'], 32, "\x00", STR_PAD_LEFT)
        . str_pad($details['ec']['y'], 32, "\x00", STR_PAD_LEFT)
    );
}

function escapedPem(string $pem): string
{
    return str_replace(["\r\n", "\n"], '\\n', trim($pem));
}

/** @return array<string, string> */
function loadStore(): array
{
    if (!is_file(STORE_FILE)) {
        fail('aucune clé enregistrée. Lancez d’abord : php generate-vapid-coolify.php');
    }
    $lines = file(STORE_FILE, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        fail('lecture du fichier local impossible');
    }

    $values = [];
    foreach ($lines as $line) {
        if (str_starts_with($line, '#') || !str_contains($line, '=')) {
            continue;
        }
        [$key, $value] = explode('=', $line, 2);
        $values[$key] = $value;
    }
    foreach (REQUIRED_KEYS as $key) {
        if (empty($values[$key])) {
            fail("variable absente du fichier local : {$key}");
        }
    }
    if (publicKeyFromPem(str_replace('\\n', "\n", $values['VAPID_PRIVATE_KEY'])) !== $values['VAPID_PUBLIC_KEY']) {
        fail('la clé publique enregistrée ne correspond pas à la clé privée');
    }

    return $values;
}

/** @return array{VAPID_PUBLIC_KEY: string, VAPID_PRIVATE_KEY: string, VAPID_SUBJECT: string} */
function generate(string $subject): array
{
    $pem = generatePrivatePem();
    $key = openssl_pkey_get_private($pem);
    if ($key === false) {
        fail('la clé privée générée est illisible');
    }
    $details = openssl_pkey_get_details($key);
    if (!is_array($details) || !isset($details['ec']['x'], $details['ec']['y'], $details['key'])) {
        fail('la clé générée n’est pas une clé EC P-256');
    }

    // Vérification cryptographique réelle, pas seulement une comparaison de chaînes.
    $signature = '';
    if (!openssl_sign('vapid-check', $signature, $key, OPENSSL_ALGO_SHA256)) {
        fail('signature de contrôle impossible');
    }
    if (openssl_verify('vapid-check', $signature, $details['key'], OPENSSL_ALGO_SHA256) !== 1) {
        fail('la clé privée ne correspond pas à la clé publique extraite');
    }

    $public = publicKeyFromPem($pem);

    $values = [
        'VAPID_PUBLIC_KEY' => $public,
        'VAPID_PRIVATE_KEY' => escapedPem($pem),
        'VAPID_SUBJECT' => $subject,
    ];

    $content = "# Généré le " . date('c') . " par generate-vapid-coolify.php\n"
        . "# Ne jamais committer ce fichier.\n"
        . "VAPID_PUBLIC_KEY={$values['VAPID_PUBLIC_KEY']}\n"
        . "VAPID_PRIVATE_KEY={$values['VAPID_PRIVATE_KEY']}\n"
        . "VAPID_SUBJECT={$values['VAPID_SUBJECT']}\n";
    if (file_put_contents(STORE_FILE, $content, LOCK_EX) === false) {
        fail('écriture du fichier local impossible');
    }

    return $values;
}

/** @param array<string, string> $values */
function display(array $values): void
{
    echo "À coller dans Coolify, service backend, Environment variables :\n\n";
    echo "VAPID_PUBLIC_KEY=" . $values['VAPID_PUBLIC_KEY'] . "\n";
    echo "VAPID_PRIVATE_KEY=" . $values['VAPID_PRIVATE_KEY'] . "\n";
    echo "VAPID_SUBJECT=" . $values['VAPID_SUBJECT'] . "\n\n";
    echo "Collez la valeur du privé SANS guillemets : elle commence par -----BEGIN et finit par -----END .\n";
    echo "Les sequences \\n doivent rester littérales : WebPushService les convertit en retours à la ligne.\n";
    echo "Aucune variable côté frontend : la publique est servie par /api/push/vapid-key.\n";
    echo "Après redéploiement, les anciens abonnements push deviennent invalides :\n";
    echo "les appareils doivent se réabonner depuis la page Sécurité.\n";
}

function checkRemote(string $baseUrl, string $expectedPublic): void
{
    $url = rtrim($baseUrl, '/') . '/api/push/vapid-key';
    $context = stream_context_create(['http' => ['timeout' => 15, 'ignore_errors' => true]]);
    $body = @file_get_contents($url, false, $context);
    if ($body === false) {
        echo "Vérification distante impossible : {$url}\n";
        return;
    }
    $data = json_decode($body, true);
    $served = is_array($data) ? ($data['publicKey'] ?? null) : null;
    if (!is_string($served)) {
        echo "Vérification distante : réponse inattendue de {$url}\n";
        return;
    }
    if (hash_equals($expectedPublic, $served)) {
        echo "Vérification distante OK : la clé publique en production correspond.\n";
    } else {
        echo "ATTENTION : la clé publique servie par {$url} ne correspond pas à la clé locale.\n";
    }
}

$args = array_slice($argv, 1);
$show = in_array('--show', $args, true);
$subject = DEFAULT_SUBJECT;
$checkUrl = null;
foreach ($args as $arg) {
    if (str_starts_with($arg, '--subject=')) {
        $subject = trim(substr($arg, 10));
    }
    if (str_starts_with($arg, '--check=')) {
        $checkUrl = trim(substr($arg, 8));
    }
}
if ($subject === '' || !str_starts_with($subject, 'mailto:')) {
    fail('le subject doit être une adresse mailto:, par défaut ' . DEFAULT_SUBJECT);
}

if ($checkUrl !== null) {
    $values = loadStore();
    display($values);
    checkRemote($checkUrl, $values['VAPID_PUBLIC_KEY']);
} elseif ($show) {
    display(loadStore());
} else {
    display(generate($subject));
}
