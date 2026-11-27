<?php

declare(strict_types=1);

/**
 * Jeu de test du circuit d'accréditation multi-spécialités.
 *
 * Usage : php tools/seed_accreditations_test.php
 * Relançable sans doublon (les dossiers existants sont remis à jour).
 * Retrait après mise en production : php tools/remove_accreditations_test.php
 */

$environment = getenv('APP_ENV') ?: 'dev';
if ($environment === 'prod' && !in_array('--force', $argv ?? [], true)) {
    fwrite(STDERR, "En production, relancer avec --force pour créer les comptes de test.\n");
    exit(1);
}

$root = dirname(__DIR__);
require $root . '/vendor/autoload.php';
(new Symfony\Component\Dotenv\Dotenv())->bootEnv($root . '/.env');

$environment = getenv('APP_ENV') ?: ($_ENV['APP_ENV'] ?? ($_SERVER['APP_ENV'] ?? 'prod'));
$debug = filter_var(getenv('APP_DEBUG') ?: ($_ENV['APP_DEBUG'] ?? ($_SERVER['APP_DEBUG'] ?? false)), FILTER_VALIDATE_BOOLEAN);
$kernel = new App\Kernel($environment, $debug);
$kernel->boot();
$em = $kernel->getContainer()->get('doctrine')->getManager();
$hasher = new Symfony\Component\PasswordHasher\Hasher\NativePasswordHasher();

/** @var App\Entity\CentreDeSante[] $centres */
$centres = array_values($em->getRepository(App\Entity\CentreDeSante::class)->findBy([], ['id' => 'ASC']));
if (count($centres) < 2) {
    fwrite(STDERR, "Il faut au moins deux établissements pour les médecins multi-établissements.\n");
    exit(1);
}
$c1 = $centres[0];
$c2 = $centres[1] ?? $centres[0];
$c3 = $centres[2] ?? $centres[1] ?? $centres[0];

$admins = $em->getConnection()->executeQuery(
    'SELECT id FROM "user" WHERE roles::text LIKE :role AND actif = true AND banni = false ORDER BY created_at ASC LIMIT 1',
    ['role' => '%ROLE_ADMIN%'],
)->fetchFirstColumn();
$admin = $admins !== [] ? $em->getRepository(App\Entity\User::class)->find($admins[0]) : null;
if (!$admin instanceof App\Entity\User) {
    fwrite(STDERR, "Aucun administrateur actif. Exécuter d'abord : php tools/ensure-test-users.php\n");
    exit(1);
}

$password = $hasher->hash('Accredit@2026!');

/** Un PDF minimal, valide pour le contrôle des octets magiques. */
function pdfContent(string $label): string
{
    $safe = str_replace(['\\', '(', ')'], '', $label);
    $stream = "BT /F1 12 Tf 40 760 Td (MediSecours+ - $safe) Tj ET";

    return "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
        . "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
        . "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n"
        . "4 0 obj<</Length " . strlen($stream) . ">>stream\n{$stream}\nendstream endobj\n"
        . "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n"
        . "trailer<</Root 1 0 R>>\n%%EOF";
}

/**
 * @param array{specialite: string, numero: string, statut: string, ordre: string, reference: ?string} $spec
 */
function ensureAccreditation(
    Doctrine\ORM\EntityManagerInterface $em,
    App\Entity\Medecin $medecin,
    App\Entity\User $admin,
    array $spec,
): App\Entity\AccreditationMedecin {
    $repo = $em->getRepository(App\Entity\AccreditationMedecin::class);
    $acc = $repo->findOneBy(['medecin' => $medecin, 'specialite' => $spec['specialite']]);
    if (!$acc instanceof App\Entity\AccreditationMedecin) {
        $acc = (new App\Entity\AccreditationMedecin())->setMedecin($medecin)->setSpecialite($spec['specialite']);
        $em->persist($acc);
    }
    $acc->setNumeroOrdre($spec['numero'])
        ->setTypeAttestation('DEFINITIVE')
        ->setDateDelivrance(new DateTimeImmutable('2019-01-15'))
        ->setDateExpiration(null)
        ->setStatut($spec['statut'])
        ->setMotifRejet(null)
        ->setSoumisAt(new DateTimeImmutable('2026-11-20 09:00:00'))
        ->touch();

    $normalise = strtoupper(str_replace([' ', '-'], '', $spec['numero']));
    $acc->setNumeroOrdreNormalise($normalise);

    if ($spec['statut'] === App\Entity\AccreditationMedecin::STATUT_VALIDE) {
        $acc->setVerificationOrdreStatut(App\Entity\AccreditationMedecin::ORDRE_VERIFIE)
            ->setVerificationOrdreReference($spec['reference'] ?? 'ONMC-REGISTRE-' . substr(md5($spec['numero']), 0, 8))
            ->setVerificationOrdrePar($admin)
            ->setVerificationOrdreAt(new DateTimeImmutable('2026-11-21 10:30:00'))
            ->setReviewedBy($admin)
            ->setReviewedAt(new DateTimeImmutable('2026-11-21 11:00:00'));
    } else {
        $acc->setVerificationOrdreStatut(App\Entity\AccreditationMedecin::ORDRE_NON_VERIFIE)
            ->setVerificationOrdreReference(null)
            ->setVerificationOrdrePar(null)
            ->setVerificationOrdreAt(null)
            ->setReviewedBy(null)
            ->setReviewedAt(null);
    }

    foreach ($em->getRepository(App\Entity\AccreditationDocument::class)->findBy(['accreditation' => $acc]) as $old) {
        $em->remove($old);
    }
    $em->flush();

    $pieces = [
        App\Entity\AccreditationDocument::TYPE_DIPLOME => 'diplome.pdf',
        App\Entity\AccreditationDocument::TYPE_ATTESTATION_ORDRE => 'attestation_ordre.pdf',
        App\Entity\AccreditationDocument::TYPE_CNI => 'cni.pdf',
        App\Entity\AccreditationDocument::TYPE_PHOTO => 'photo_identite.pdf',
    ];
    foreach ($pieces as $type => $nom) {
        $content = pdfContent($spec['specialite'] . ' ' . $nom);
        $doc = (new App\Entity\AccreditationDocument())
            ->setAccreditation($acc)
            ->setType($type)
            ->setNomOriginal($nom)
            ->setMimeType('application/pdf')
            ->setTaille(strlen($content))
            ->setHashSha256(hash('sha256', $content))
            ->setContenu(base64_encode($content))
            ->setStatutControle('VALIDE')
            ->setNoteControle(null);
        $em->persist($doc);
    }
    $em->flush();

    return $acc;
}

function ensureAffiliation(
    Doctrine\ORM\EntityManagerInterface $em,
    App\Entity\Medecin $medecin,
    App\Entity\CentreDeSante $centre,
    string $fonction,
): void {
    $repo = $em->getRepository(App\Entity\AffiliationMedecin::class);
    $aff = $repo->findOneBy(['medecin' => $medecin, 'etablissement' => $centre]);
    if (!$aff instanceof App\Entity\AffiliationMedecin) {
        $aff = (new App\Entity\AffiliationMedecin())->setMedecin($medecin)->setEtablissement($centre);
        $em->persist($aff);
    }
    $aff->setStatut('ACCEPTEE')
        ->setFonction($fonction)
        ->setSalle('Cabinet accreditation')
        ->setTeleconsultation(true)
        ->setPlanning([['jour' => 'lundi', 'debut' => '08:00', 'fin' => '17:00']])
        ->setUpdatedAt(new DateTimeImmutable());
}

/** @param list<array{specialite: string, numero: string, statut: string, ordre: string, reference: ?string}> $specs */
function ensureDoctor(
    Doctrine\ORM\EntityManagerInterface $em,
    Symfony\Component\PasswordHasher\Hasher\NativePasswordHasher $hasher,
    string $password,
    string $email,
    string $prenom,
    string $nom,
    string $telephone,
    array $specs,
    ?App\Entity\CentreDeSante $actif,
): App\Entity\Medecin {
    $repo = $em->getRepository(App\Entity\Medecin::class);
    $doctor = $repo->findOneBy(['email' => $email]);
    if (!$doctor instanceof App\Entity\Medecin) {
        $doctor = new App\Entity\Medecin();
        $doctor->setEmail($email);
        $em->persist($doctor);
    }
    $doctor->setRoles(['ROLE_USER', 'ROLE_MEDECIN'])
        ->setPrenom($prenom)
        ->setNom($nom)
        ->setTelephone($telephone)
        ->setEmailVerified(true)
        ->setActif(true)
        ->setBanni(false)
        ->setPassword($password);

    $validated = array_values(array_filter($specs, static fn (array $s): bool => $s['statut'] === App\Entity\AccreditationMedecin::STATUT_VALIDE));
    $specialites = array_map(static fn (array $s): string => $s['specialite'], $validated);
    $doctor->setSpecialites($specialites);
    $doctor->setSpecialite($specialites[0] ?? $specs[0]['specialite']);
    $doctor->setNumeroOrdre($specs[0]['numero']);
    $doctor->setEstValide(true);
    $doctor->setEtablissementActif($actif);
    $em->flush();

    return $doctor;
}

// 1. Spécialité unique, un seul établissement, dossier validé.
$d1 = ensureDoctor($em, $hasher, $password, 'accredit.test1@medisecours.local', 'Claire', 'Ngando', '691000001', [
    ['specialite' => 'Médecine générale', 'numero' => '1234/2018', 'statut' => App\Entity\AccreditationMedecin::STATUT_VALIDE, 'ordre' => 'VERIFIE', 'reference' => 'ONMC-TEST-0001'],
], $c1);
ensureAccreditation($em, $d1, $admin, ['specialite' => 'Médecine générale', 'numero' => '1234/2018', 'statut' => App\Entity\AccreditationMedecin::STATUT_VALIDE, 'ordre' => 'VERIFIE', 'reference' => 'ONMC-TEST-0001']);
ensureAffiliation($em, $d1, $c1, 'Médecin généraliste');

// 2. Spécialité unique, dossier soumis en attente d'instruction.
$d2 = ensureDoctor($em, $hasher, $password, 'accredit.test2@medisecours.local', 'Paul', 'Mbarga', '691000002', [
    ['specialite' => 'Cardiologie', 'numero' => 'P4567/2023', 'statut' => App\Entity\AccreditationMedecin::STATUT_SOUMIS, 'ordre' => 'NON_VERIFIE', 'reference' => null],
], $c1);
ensureAccreditation($em, $d2, $admin, ['specialite' => 'Cardiologie', 'numero' => 'P4567/2023', 'statut' => App\Entity\AccreditationMedecin::STATUT_SOUMIS, 'ordre' => 'NON_VERIFIE', 'reference' => null]);
ensureAffiliation($em, $d2, $c1, 'Cardiologue');

// 3. Deux spécialités validées, deux établissements, contexte = c1.
$d3 = ensureDoctor($em, $hasher, $password, 'accredit.test3@medisecours.local', 'Amina', 'Fotso', '691000003', [
    ['specialite' => 'Pédiatrie', 'numero' => '2345/2017', 'statut' => App\Entity\AccreditationMedecin::STATUT_VALIDE, 'ordre' => 'VERIFIE', 'reference' => 'ONMC-TEST-0003'],
    ['specialite' => 'Gynécologie médicale', 'numero' => '2346/2017', 'statut' => App\Entity\AccreditationMedecin::STATUT_VALIDE, 'ordre' => 'VERIFIE', 'reference' => 'ONMC-TEST-0004'],
], $c1);
foreach ([
    ['specialite' => 'Pédiatrie', 'numero' => '2345/2017', 'statut' => App\Entity\AccreditationMedecin::STATUT_VALIDE, 'ordre' => 'VERIFIE', 'reference' => 'ONMC-TEST-0003'],
    ['specialite' => 'Gynécologie médicale', 'numero' => '2346/2017', 'statut' => App\Entity\AccreditationMedecin::STATUT_VALIDE, 'ordre' => 'VERIFIE', 'reference' => 'ONMC-TEST-0004'],
] as $spec) {
    ensureAccreditation($em, $d3, $admin, $spec);
}
ensureAffiliation($em, $d3, $c1, 'Pédiatre');
ensureAffiliation($em, $d3, $c2, 'Gynécologue');

// 4. Deux spécialités, deux établissements, une en attente de complément.
$d4 = ensureDoctor($em, $hasher, $password, 'accredit.test4@medisecours.local', 'Serge', 'Tchoumi', '691000004', [
    ['specialite' => 'Chirurgie générale', 'numero' => '3456/2016', 'statut' => App\Entity\AccreditationMedecin::STATUT_VALIDE, 'ordre' => 'VERIFIE', 'reference' => 'ONMC-TEST-0005'],
    ['specialite' => 'Dermatologie', 'numero' => '12-34/2020', 'statut' => App\Entity\AccreditationMedecin::STATUT_EN_REVUE, 'ordre' => 'NON_VERIFIE', 'reference' => null],
], $c2);
foreach ([
    ['specialite' => 'Chirurgie générale', 'numero' => '3456/2016', 'statut' => App\Entity\AccreditationMedecin::STATUT_VALIDE, 'ordre' => 'VERIFIE', 'reference' => 'ONMC-TEST-0005'],
    ['specialite' => 'Dermatologie', 'numero' => '12-34/2020', 'statut' => App\Entity\AccreditationMedecin::STATUT_EN_REVUE, 'ordre' => 'NON_VERIFIE', 'reference' => null],
] as $spec) {
    $acc = ensureAccreditation($em, $d4, $admin, $spec);
    if ($spec['specialite'] === 'Dermatologie') {
        $acc->setMotifRejet('Joindre une attestation de formation en dermatologie.');
        $em->flush();
    }
}
ensureAffiliation($em, $d4, $c2, 'Chirurgien');
ensureAffiliation($em, $d4, $c3, 'Dermatologue');

$em->flush();

printf("Comptes de test d'accréditation créés (mot de passe : Accredit@2026!) :\n");
foreach ([$d1, $d2, $d3, $d4] as $d) {
    printf("  %s — %s %s\n", $d->getEmail(), $d->getPrenom(), $d->getNom());
}
printf("Établissements : %s | %s | %s\n", $c1->getNom(), $c2->getNom(), $c3->getNom());
