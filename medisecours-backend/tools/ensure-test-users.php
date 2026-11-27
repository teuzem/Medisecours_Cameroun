<?php

declare(strict_types=1);

/**
 * Comptes de test locaux persistants (jamais utilisés en production).
 *
 * Usage : php tools/ensure-test-users.php
 * Crée ou remet à zéro trois comptes (patient, médecin, personnel soignant)
 * avec le mot de passe Test@2026! pour les tests de notifications en local.
 */

$root = dirname(__DIR__);
require $root . '/vendor/autoload.php';
(new Symfony\Component\Dotenv\Dotenv())->bootEnv($root . '/.env');

$environment = getenv('APP_ENV') ?: ($_ENV['APP_ENV'] ?? ($_SERVER['APP_ENV'] ?? 'prod'));
$debug = filter_var(getenv('APP_DEBUG') ?: ($_ENV['APP_DEBUG'] ?? ($_SERVER['APP_DEBUG'] ?? false)), FILTER_VALIDATE_BOOLEAN);
$kernel = new App\Kernel($environment, $debug);
$kernel->boot();
$em = $kernel->getContainer()->get('doctrine')->getManager();
$hasher = new Symfony\Component\PasswordHasher\Hasher\NativePasswordHasher();

$centre = $em->getRepository(App\Entity\CentreDeSante::class)->findOneBy([]);

$users = [
    ['email' => 'yeiayelngoumtsop@gmail.com', 'class' => App\Entity\Patient::class, 'roles' => ['ROLE_USER', 'ROLE_PATIENT'], 'prenom' => 'Yeiyel', 'nom' => 'Ngoumtsop'],
    ['email' => 'test.patient@medisecours.local', 'class' => App\Entity\Patient::class, 'roles' => ['ROLE_USER', 'ROLE_PATIENT'], 'prenom' => 'Patient', 'nom' => 'Test'],
    ['email' => 'test.medecin@medisecours.local', 'class' => App\Entity\Medecin::class, 'roles' => ['ROLE_USER', 'ROLE_MEDECIN'], 'prenom' => 'Medecin', 'nom' => 'Test', 'medecin' => true],
    ['email' => 'test.personnel@medisecours.local', 'class' => App\Entity\PersonnelSante::class, 'roles' => ['ROLE_USER', 'ROLE_PERSONNEL'], 'prenom' => 'Soignant', 'nom' => 'Test', 'personnel' => true],
    ['email' => 'test.archiviste@medisecours.local', 'class' => App\Entity\PersonnelSante::class, 'roles' => ['ROLE_USER', 'ROLE_PERSONNEL'], 'prenom' => 'Archive', 'nom' => 'Test', 'archiviste' => true],
    ['email' => 'test.admin@medisecours.local', 'class' => App\Entity\Admin::class, 'roles' => ['ROLE_USER', 'ROLE_ADMIN'], 'prenom' => 'Admin', 'nom' => 'Test'],
    ['email' => 'test.etablissement@medisecours.local', 'class' => App\Entity\EtablissementManager::class, 'roles' => ['ROLE_USER', 'ROLE_ETABLISSEMENT'], 'prenom' => 'Etablissement', 'nom' => 'Test', 'manager' => true],
];

foreach ($users as $spec) {
    $email = $spec['email'];
    $user = $em->getRepository(App\Entity\User::class)->findOneBy(['email' => $email]);
    if (!$user) {
        $class = $spec['class'];
        $user = new $class();
        $user->setEmail($email);
    }
    $user->setRoles($spec['roles'])
        ->setPrenom($spec['prenom'])
        ->setNom($spec['nom'])
        ->setEmailVerified(true)
        ->setActif(true)
        ->setPassword($hasher->hash('Test@2026!'));
    if (isset($spec['medecin'])) {
        $user->setEstValide(true)->setSpecialite('Medecine generale');
    }
    if (isset($spec['personnel'])) {
        $user->setTypePersonnel(App\Entity\PersonnelSante::TYPE_INFIRMIER)
            ->setStatutValidation(App\Entity\PersonnelSante::VALIDATION_VALIDE)
            ->setFonction('Infirmier de test');
        if ($centre) {
            $user->setEtablissement($centre);
        }
    }
    if (isset($spec['manager']) && $user instanceof App\Entity\EtablissementManager && $centre) {
        $user->setEtablissementNom($centre->getNom());
        $user->setFonction('Gestionnaire');
        $membre = $em->getRepository(App\Entity\EtablissementEquipe::class)->findOneBy([
            'user' => $user,
            'etablissement' => $centre,
        ]);
        if (!$membre) {
            $membre = new App\Entity\EtablissementEquipe();
            $membre->setUser($user)->setEtablissement($centre);
            $em->persist($membre);
        }
        $membre->setRole('GESTIONNAIRE')->setStatut('ACTIF');
    }
    if (isset($spec['archiviste']) && $user instanceof App\Entity\PersonnelSante) {
        $user->setTypePersonnel(App\Entity\PersonnelSante::TYPE_ARCHIVISTE)
            ->setStatutValidation(App\Entity\PersonnelSante::VALIDATION_VALIDE)
            ->setFonction('Archiviste médicale');
        if ($centre) {
            $user->setEtablissement($centre);
            $membre = $em->getRepository(App\Entity\EtablissementEquipe::class)->findOneBy([
                'user' => $user,
                'etablissement' => $centre,
            ]);
            if (!$membre) {
                $membre = new App\Entity\EtablissementEquipe();
                $membre->setUser($user)->setEtablissement($centre);
                $em->persist($membre);
            }
            $membre->setRole('LECTURE')->setStatut('ACTIF');
        }
    }
    $em->persist($user);
    echo $email, ' pret (', get_class($user), ')', PHP_EOL;
}
$em->flush();
echo 'Mot de passe: Test@2026!', PHP_EOL;
