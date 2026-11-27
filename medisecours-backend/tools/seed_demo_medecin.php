<?php

declare(strict_types=1);

/**
 * Jeu de démonstration massif pour le circuit de télémédecine.
 * Usage : php tools/seed_demo_medecin.php
 * Relançable sans doublon.
 */

// En production, le seed n'est autorisé qu'avec --force explicite.
$environment = getenv('APP_ENV') ?: 'dev';
if ($environment === 'prod' && !in_array('--force', $argv ?? [], true)) {
    fwrite(STDERR, "En production, relancer avec --force pour créer les données de démonstration.\n");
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

$centre = $em->getRepository(App\Entity\CentreDeSante::class)->find(3)
    ?? $em->getRepository(App\Entity\CentreDeSante::class)->findOneBy([]);
if (!$centre) {
    fwrite(STDERR, "Aucun établissement disponible.\n");
    exit(1);
}

// Médecin de démonstration.
$email = 'demo.medecin@medisecours.local';
$doctor = $em->getRepository(App\Entity\Medecin::class)->findOneBy(['email' => $email]);
if (!$doctor) {
    $doctor = new App\Entity\Medecin();
    $doctor->setEmail($email);
}
$doctor->setRoles(['ROLE_USER', 'ROLE_MEDECIN'])
    ->setPrenom('Amina')
    ->setNom('Dembele')
    ->setTelephone('670000001')
    ->setSpecialite('Médecine générale')
    ->setNumeroOrdre('ORD-2026-8841')
    ->setEstValide(true)
    ->setEmailVerified(true)
    ->setActif(true)
    ->setPassword($hasher->hash('Demo@2026!'));
$em->persist($doctor);

$affiliation = $em->getRepository(App\Entity\AffiliationMedecin::class)->findOneBy([
    'medecin' => $doctor,
    'etablissement' => $centre,
]);
if (!$affiliation) {
    $affiliation = (new App\Entity\AffiliationMedecin())
        ->setMedecin($doctor)
        ->setEtablissement($centre)
        ->setCreatedBy(null);
    $em->persist($affiliation);
}
$affiliation->setStatut('ACCEPTEE')
    ->setFonction('Médecin généraliste')
    ->setSalle('Cabinet 12')
    ->setTeleconsultation(true)
    ->setPlanning([
        ['jour' => 'lundi', 'debut' => '08:00', 'fin' => '18:00'],
        ['jour' => 'mardi', 'debut' => '08:00', 'fin' => '18:00'],
        ['jour' => 'mercredi', 'debut' => '08:00', 'fin' => '18:00'],
        ['jour' => 'jeudi', 'debut' => '08:00', 'fin' => '18:00'],
        ['jour' => 'vendredi', 'debut' => '08:00', 'fin' => '17:00'],
    ]);
$em->flush();

// Disponibilités hebdomadaires.
foreach ($em->getRepository(App\Entity\MedecinDisponibilite::class)->findBy(['medecin' => $doctor]) as $row) {
    $em->remove($row);
}
$em->flush();
for ($day = 1; $day <= 6; $day++) {
    $block = (new App\Entity\MedecinDisponibilite())
        ->setMedecin($doctor)
        ->setCentre($centre)
        ->setJourSemaine($day)
        ->setHeureDebut($day === 6 ? '08:00' : '08:00')
        ->setHeureFin($day === 6 ? '13:00' : '18:00')
        ->setActif(true);
    $em->persist($block);
}

// Tarifs : un large éventail de services et spécialités.
$prices = [
    'Médecine générale' => [5000, 30], 'Consultation médicale' => [5000, 30],
    'Urgences' => [8000, 30], 'Soins intensifs' => [25000, 60], 'Réanimation' => [35000, 60],
    'Chirurgie générale' => [45000, 60], 'Chirurgie orthopédique' => [50000, 60],
    'Chirurgie pédiatrique' => [45000, 60], 'Cardiologie' => [15000, 30],
    'Pneumologie' => [12000, 30], 'Gastro-entérologie' => [15000, 30],
    'Endocrinologie' => [14000, 30], 'Neurologie' => [16000, 30],
    'Dermatologie' => [10000, 20], 'Ophtalmologie' => [12000, 30],
    'ORL' => [10000, 20], 'Stomatologie' => [10000, 20], 'Rhumatologie' => [12000, 30],
    'Néphrologie' => [16000, 30], 'Hématologie' => [16000, 30], 'Oncologie' => [20000, 45],
    'Psychiatrie' => [15000, 45], 'Psychologie clinique' => [12000, 45],
    'Pédiatrie' => [8000, 30], 'Néonatologie' => [12000, 30], 'Maternité' => [10000, 30],
    'Obstétrique' => [15000, 45], 'Gynécologie' => [12000, 30], 'Planning familial' => [8000, 30],
    'Sage-femme' => [7000, 30], 'Nutrition' => [10000, 30], 'Diabétologie' => [12000, 30],
    'Allergologie' => [10000, 30], 'Infectiologie' => [14000, 30], 'Médecine du travail' => [10000, 30],
    'Laboratoire' => [5000, 15], 'Imagerie médicale' => [12000, 30], 'Échographie' => [10000, 20],
    'Radiologie' => [12000, 20], 'Scanner' => [35000, 30], 'IRM' => [60000, 45],
    'Pharmacie' => [3000, 15], 'Kinésithérapie' => [8000, 30], 'Rééducation' => [8000, 30],
    'Soins infirmiers' => [5000, 20], 'Pansements' => [4000, 15], 'Vaccination' => [5000, 15],
    'Consultation prénatale' => [8000, 30], 'Suivi postnatal' => [7000, 30],
    'Dépistage cancer' => [10000, 30], 'Téléconsultation' => [5000, 30],
];
foreach ($prices as $name => [$amount, $duration]) {
    $tarif = $em->getRepository(App\Entity\ConsultationTarif::class)->findOneBy(['centre' => $centre, 'specialite' => $name]);
    if (!$tarif) {
        $tarif = (new App\Entity\ConsultationTarif())->setCentre($centre)->setSpecialite($name);
        $em->persist($tarif);
    }
    $tarif->setMontant($amount)->setDureeMinutes($duration)->setTeleconsultation(true)->setActif(true)->touch();
}

// Compte Google Meet actif pour la démonstration.
$connection = $em->getRepository(App\Entity\MeetingConnection::class)->findOneBy([
    'user' => $doctor,
    'provider' => App\Entity\MeetingConnection::PROVIDER_GOOGLE,
]);
if (!$connection) {
    $connection = (new App\Entity\MeetingConnection())->setUser($doctor)->setProvider(App\Entity\MeetingConnection::PROVIDER_GOOGLE);
    $em->persist($connection);
}
$connection->setActif(true)->setEmail($email)->setExternalId('demo-google')->touch();
$em->flush();

// Patients de démonstration.
$patients = [];
$names = [
    ['Ngando', 'Claire', '671111111'], ['Mbarga', 'Paul', '672222222'], ['Ngo', 'Marie', '673333333'],
    ['Fotso', 'Jean', '674444444'], ['Tchoumi', 'Aline', '675555555'], ['Kamdem', 'Serge', '676666666'],
    ['Mvondo', 'Rose', '677777777'], ['Bekolo', 'Luc', '678888888'], ['Eyenga', 'Sandra', '679999999'],
    ['Talla', 'Michel', '680000000'], ['Njami', 'Béatrice', '681111111'], ['Sona', 'David', '682222222'],
];
foreach ($names as [$last, $first, $phone]) {
    $mail = 'demo.patient.' . strtolower($first) . '@medisecours.local';
    $patient = $em->getRepository(App\Entity\Patient::class)->findOneBy(['email' => $mail]);
    if (!$patient) {
        $patient = new App\Entity\Patient();
        $patient->setEmail($mail);
        $em->persist($patient);
    }
    $patient->setRoles(['ROLE_USER', 'ROLE_PATIENT'])
        ->setPrenom($first)
        ->setNom($last)
        ->setTelephone($phone)
        ->setEmailVerified(true)
        ->setActif(true)
        ->setPassword($hasher->hash('Demo@2026!'));
    $patients[] = $patient;
}
$em->flush();

// Consultations de démonstration : passées, à venir, annulées, payées.
$reasons = ['Contrôle de routine', 'Douleurs thoraciques', 'Suivi diabète', 'Consultation prénatale', 'Fièvre persistante', 'Suivi hypertension'];
$specialties = array_keys($prices);
$existing = (int) $em->createQueryBuilder()
    ->select('COUNT(c.id)')
    ->from(App\Entity\Consultation::class, 'c')
    ->where('c.medecin = :doctor')
    ->andWhere('c.motif LIKE :prefix')
    ->setParameter('doctor', $doctor)
    ->setParameter('prefix', 'DEMO-%')
    ->getQuery()
    ->getSingleScalarResult();

for ($i = $existing; $i < 60; $i++) {
    $patient = $patients[$i % count($patients)];
    $days = $i < 30 ? -rand(1, 45) : rand(1, 30);
    $start = (new \DateTimeImmutable())->modify($days . ' days')->setTime(8 + ($i % 9), ($i % 2) * 30, 0);
    if ((int) $start->format('w') === 0) {
        $start = $start->modify('+1 day');
    }
    $duration = $prices[$specialties[$i % count($specialties)]][1];
    $end = $start->modify('+' . $duration . ' minutes');
    $status = $i % 7 === 0 ? 'ANNULE' : ($i < 30 ? 'TERMINE' : 'EN_ATTENTE_PAIEMENT');
    if ($i >= 30 && $i % 3 === 0) {
        $status = 'CONFIRME';
    }

    $consultation = (new App\Entity\Consultation())
        ->setPatient($patient)
        ->setMedecin($doctor)
        ->setEtablissement($centre)
        ->setMotif('DEMO-' . sprintf('%03d', $i + 1) . ' ' . $reasons[$i % count($reasons)])
        ->setSpecialite($specialties[$i % count($specialties)])
        ->setMode(App\Entity\Consultation::MODE_TELECONSULTATION)
        ->setStatut($status)
        ->setStatutRendezVous($status)
        ->setMontant($prices[$specialties[$i % count($specialties)]][0])
        ->setDevise('XAF')
        ->setDateConsultation($start)
        ->setDateDebut($start)
        ->setDateFin($end)
        ->setMeetingProvider(App\Entity\MeetingConnection::PROVIDER_GOOGLE)
        ->setPaymentStatus($status === 'CONFIRME' ? 'PAYE' : 'EN_ATTENTE')
        ->setReminderOffsets([1440, 120, 60, 30, 15]);
    if ($status === 'CONFIRME') {
        $consultation->setMeetingUrl('https://meet.google.com/demo-' . sprintf('%03d', $i + 1))
            ->setMeetingId('demo-' . $i)
            ->setTermineeAt($status === 'TERMINE' ? $end : null);
    }
    $em->persist($consultation);
    $em->flush();

    if ($status === 'CONFIRME') {
        $transaction = (new App\Entity\PaymentTransaction())
            ->setConsultation($consultation)
            ->setPayeur($patient)
            ->setProvider(App\Entity\PaymentTransaction::PROVIDER_FLUTTERWAVE)
            ->setReference('DEMO-FLW-' . sprintf('%05d', $i + 1))
            ->setMontant($consultation->getMontant())
            ->setDevise('XAF')
            ->setStatut(App\Entity\PaymentTransaction::STATUT_SUCCES)
            ->setValideeAt($start->modify('-1 day'))
            ->setNumeroFacture('FACT-DEMO-' . sprintf('%05d', $i + 1))
            ->setFactureGenereeAt($start->modify('-1 day'));
        $em->persist($transaction);
    }

    if ($status !== 'ANNULE') {
        foreach ([1440, 120, 60, 30, 15] as $offset) {
            $reminder = (new App\Entity\ConsultationReminder())
                ->setConsultation($consultation)
                ->setDestinataire($patient)
                ->setOffsetMinutes($offset)
                ->setFireAt($start->modify('-' . $offset . ' minutes'))
                ->setStatut($start->modify('-' . $offset . ' minutes') < new \DateTimeImmutable() ? 'ENVOYE' : 'EN_ATTENTE');
            if ($reminder->getStatut() === 'ENVOYE') {
                $reminder->setSentAt($reminder->getFireAt());
            }
            $em->persist($reminder);
        }
    }
}

$em->flush();
printf("Médecin demo : %s / Demo@2026!\n", $email);
printf("Établissement : %s\n", $centre->getNom());
printf("Tarifs : %d, consultations : 60\n", count($prices));
