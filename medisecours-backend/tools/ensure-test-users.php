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

$kernel = new App\Kernel('dev', true);
$kernel->boot();
$em = $kernel->getContainer()->get('doctrine')->getManager();
$hasher = new Symfony\Component\PasswordHasher\Hasher\NativePasswordHasher();

$centre = $em->getRepository(App\Entity\CentreDeSante::class)->findOneBy([]);

$users = [
    ['email' => 'yeiayelngoumtsop@gmail.com', 'class' => App\Entity\Patient::class, 'roles' => ['ROLE_USER', 'ROLE_PATIENT'], 'prenom' => 'Yeiyel', 'nom' => 'Ngoumtsop'],
    ['email' => 'test.patient@medisecours.local', 'class' => App\Entity\Patient::class, 'roles' => ['ROLE_USER', 'ROLE_PATIENT'], 'prenom' => 'Patient', 'nom' => 'Test'],
    ['email' => 'test.medecin@medisecours.local', 'class' => App\Entity\Medecin::class, 'roles' => ['ROLE_USER', 'ROLE_MEDECIN'], 'prenom' => 'Medecin', 'nom' => 'Test', 'medecin' => true],
    ['email' => 'test.personnel@medisecours.local', 'class' => App\Entity\PersonnelSante::class, 'roles' => ['ROLE_USER', 'ROLE_PERSONNEL'], 'prenom' => 'Soignant', 'nom' => 'Test', 'personnel' => true],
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
    $em->persist($user);
    echo $email, ' pret (', get_class($user), ')', PHP_EOL;
}
$em->flush();
echo 'Mot de passe: Test@2026!', PHP_EOL;
