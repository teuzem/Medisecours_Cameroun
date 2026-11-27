<?php

declare(strict_types=1);

/**
 * Jeu de test complet du circuit SOS — Centre de santé Mère et Enfants Rosaire.
 *
 * Usage : php tools/seed_sos_rosaire.php
 * Relançable sans doublon : les comptes et les alertes sont remis à zéro.
 * Nettoyage : php tools/remove_sos_rosaire.php
 *
 * MOT DE PASSE COMMUN : SosTest@2026!
 * Les adresses email se terminent par @rosaire.cm (fictif) ou
 * @medisecours.batirlepays.com pour le portail admin.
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
$password = $hasher->hash('SosTest@2026!');

use App\Entity\Admin;
use App\Entity\AffiliationMedecin;
use App\Entity\DemandeSos;
use App\Entity\EtablissementEquipe;
use App\Entity\EtablissementManager;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\SosTrace;
use App\Entity\User;

// ---------------------------------------------------------------------------
// Établissement cible
// ---------------------------------------------------------------------------

$centre = $em->getRepository(App\Entity\CentreDeSante::class)->findOneBy(['nom' => 'Centre de santé Mère et Enfants Rosaire']);
if (!$centre) {
    $centre = $em->getRepository(App\Entity\CentreDeSante::class)->findOneBy(['nom' => 'Centre de Santé Mère et Enfants Rosaire']);
}
if (!$centre) {
    // En production, le centre ajouté par l'équipe est retrouvé par son nom.
    // En local, on le crée pour permettre les essais complets.
    $centre = new App\Entity\CentreDeSante();
    $centre->setNom('Centre de santé Mère et Enfants Rosaire')
        ->setType('hopital_general')
        ->setAdresse('Quartier Simbock / Nkozoa, Yaoundé')
        ->setVille('Yaoundé')
        ->setRegion('Centre')
        ->setRegionCode('CE')
        ->setDepartement('Mfoundi')
        ->setLatitude(3.9780)
        ->setLongitude(11.5210)
        ->setTelephone('+237 677 86 58 83')
        ->setEmail('contact@rosaire.cm')
        ->setHoraires('24h/24 - 7j/7')
        ->setStatut('public')
        ->setQuartier('Simbock')
        ->setDescription('Centre de santé Mère et Enfants Rosaire — urgences, maternité, pédiatrie, chirurgie et réanimation.')
        ->setSpecialites(['Médecine générale', 'Urgences', 'Pédiatrie', 'Gynécologie obstétrique', 'Cardiologie', 'Chirurgie', 'Réanimation', 'Neurologie'])
        ->setServices(['Urgences 24h/24', 'Maternité', 'Pédiatrie', 'Chirurgie', 'Réanimation', 'Ambulance', 'Laboratoire', 'Pharmacie'])
        ->setEstActif(true)
        ->setUrgences24h(true)
        ->setVerificationStatut('VERIFIE')
        ->setSource('manuel');
    $em->persist($centre);
    $em->flush();
    echo "Centre créé localement : " . $centre->getNom() . "\n";
}
if ($centre->getLatitude() === null || $centre->getLongitude() === null) {
    $centre->setLatitude(3.9780)->setLongitude(11.5210);
}
if (!$centre->isEstActif()) {
    $centre->setEstActif(true);
}
if (!$centre->isUrgences24h()) {
    $centre->setUrgences24h(true);
}
$em->flush();
$latC = (float) $centre->getLatitude();
$lngC = (float) $centre->getLongitude();

// ---------------------------------------------------------------------------
// Utilisateurs
// ---------------------------------------------------------------------------

function userByEmail(Doctrine\ORM\EntityManager $em, string $email, string $class): User
{
    $user = $em->getRepository(User::class)->findOneBy(['email' => $email]);
    if (!$user instanceof $class) {
        $user = new $class();
        $user->setEmail($email);
    }
    return $user;
}

function teamMember(Doctrine\ORM\EntityManager $em, User $user, App\Entity\CentreDeSante $centre, string $role): void
{
    $member = $em->getRepository(EtablissementEquipe::class)->findOneBy([
        'user' => $user, 'etablissement' => $centre,
    ]);
    if (!$member instanceof EtablissementEquipe) {
        $member = (new EtablissementEquipe())->setUser($user)->setEtablissement($centre);
        $em->persist($member);
    }
    $member->setRole($role)->setStatut('ACTIF')->setUpdatedAt(new DateTimeImmutable());
}

function baseUser(User $user, string $prenom, string $nom, string $tel, string $hash): void
{
    $user->setPrenom($prenom)->setNom($nom)->setTelephone($tel)
        ->setEmailVerified(true)->setActif(true)->setBanni(false)
        ->setPassword($hash)
        ->setLatitude(null)->setLongitude(null);
}

// Manager
$manager = userByEmail($em, 'sos.manager@rosaire.cm', EtablissementManager::class);
baseUser($manager, 'Marie-Claire', 'Ndjongo', '+237 677 12 45 90', $password);
$manager->setRoles(['ROLE_USER', 'ROLE_ETABLISSEMENT'])
    ->setEtablissementNom($centre->getNom())
    ->setFonction('Directrice des soins infirmiers');
teamMember($em, $manager, $centre, 'DIRECTEUR');
$em->persist($manager);

// Admins (portail admin : domaine verrouillé)
$admin = userByEmail($em, 'sos.admin@medisecours.batirlepays.com', Admin::class);
baseUser($admin, 'Paul', 'Eyenga', '+237 670 11 22 33', $password);
$admin->setRoles(['ROLE_USER', 'ROLE_ADMIN']);
$em->persist($admin);

$super = userByEmail($em, 'sos.superadmin@medisecours.batirlepays.com', Admin::class);
baseUser($super, 'Amina', 'Bekolo', '+237 675 44 55 66', $password);
$super->setRoles(['ROLE_USER', 'ROLE_ADMIN', 'ROLE_SUPER_ADMIN']);
$em->persist($super);

// Patient demandeur connecté
$patient = userByEmail($em, 'sos.patient@rosaire.cm', Patient::class);
baseUser($patient, 'Jean-Pierre', 'Mbarga', '+237 690 55 12 34', $password);
$patient->setRoles(['ROLE_USER', 'ROLE_PATIENT']);
$em->persist($patient);

// Médecins habilités et affiliés
$docteurs = [
    ['sos.dr.ngono@rosaire.cm', 'Hubert', 'Ngono', 'MEDECINE GENERALE', 'Médecine générale', 'Urgences'],
    ['sos.dr.fotso@rosaire.cm', 'Clarisse', 'Fotso', 'PEDIATRIE', 'Pédiatrie', 'Pédiatrie'],
    ['sos.dr.essomba@rosaire.cm', 'Sylvie', 'Essomba', 'GYNECOLOGIE', 'Gynécologie obstétrique', 'Maternité'],
    ['sos.dr.bekolo@rosaire.cm', 'Luc', 'Bekolo', 'CARDIOLOGIE', 'Cardiologie', 'Cardiologie'],
    ['sos.dr.tchoumi@rosaire.cm', 'Serge', 'Tchoumi', 'CHIRURGIE', 'Chirurgie générale', 'Chirurgie'],
    ['sos.dr.mvondo@rosaire.cm', 'Aline', 'Mvondo', 'REANIMATION', 'Réanimation', 'Réanimation'],
    ['sos.dr.ayissi@rosaire.cm', 'Didier', 'Ayissi', 'NEUROLOGIE', 'Neurologie', 'Neurologie'],
];
$medecins = [];
foreach ($docteurs as [$email, $prenom, $nom, $code, $specialite, $fonction]) {
    $med = userByEmail($em, $email, Medecin::class);
    baseUser($med, $prenom, $nom, '+237 6' . random_int(10, 99) . ' ' . random_int(10, 99) . ' ' . random_int(10, 99) . ' ' . random_int(10, 99), $password);
    $med->setRoles(['ROLE_USER', 'ROLE_MEDECIN'])
        ->setEstValide(true)
        ->setSpecialite($specialite)
        ->setSpecialites([$specialite])
        ->setSosAlertesActive(true)
        ->setLatitude($latC)->setLongitude($lngC);
    teamMember($em, $med, $centre, 'MEDECIN');
    $med->setEtablissementActif($centre)->setServiceActif($fonction);
    $affiliation = $em->getRepository(AffiliationMedecin::class)->findOneBy([
        'medecin' => $med, 'etablissement' => $centre,
    ]);
    if (!$affiliation instanceof AffiliationMedecin) {
        $affiliation = (new AffiliationMedecin())->setMedecin($med)->setEtablissement($centre);
        $em->persist($affiliation);
    }
    $affiliation->setStatut('ACCEPTEE')->setFonction($fonction)
        ->setServiceMedical($fonction)->setUpdatedAt(new DateTimeImmutable());
    $em->persist($med);
    $medecins[$code] = $med;
}

// Personnels de santé
$personnels = [
    ['sos.ambulancier1@rosaire.cm', 'Pierre', 'Atangana', PersonnelSante::TYPE_AMBULANCIER, 'Ambulancier', 'AMBULANCIER'],
    ['sos.ambulancier2@rosaire.cm', 'Roger', 'Nkoulou', PersonnelSante::TYPE_AMBULANCIER, 'Ambulancier', 'AMBULANCIER'],
    ['sos.infirmier@rosaire.cm', 'Josiane', 'Mballa', PersonnelSante::TYPE_INFIRMIER, 'Infirmière de triage', 'INFIRMIER'],
    ['sos.sagefemme@rosaire.cm', 'Chantal', 'Biloa', PersonnelSante::TYPE_SAGE_FEMME, 'Sage-femme', 'SAGE_FEMME'],
    ['sos.archiviste@rosaire.cm', 'Eric', 'Zang', PersonnelSante::TYPE_ARCHIVISTE, 'Archiviste médical', 'LECTURE'],
];
$ambulanciers = [];
foreach ($personnels as [$email, $prenom, $nom, $type, $fonction, $role]) {
    $staff = userByEmail($em, $email, PersonnelSante::class);
    baseUser($staff, $prenom, $nom, '+237 6' . random_int(10, 99) . ' ' . random_int(10, 99) . ' ' . random_int(10, 99) . ' ' . random_int(10, 99), $password);
    $staff->setRoles(['ROLE_USER', 'ROLE_PERSONNEL'])
        ->setTypePersonnel($type)
        ->setStatutValidation(PersonnelSante::VALIDATION_VALIDE)
        ->setFonction($fonction)
        ->setEtablissement($centre)
        ->setEnService($type === PersonnelSante::TYPE_AMBULANCIER)
        ->setLatitude($latC)->setLongitude($lngC);
    teamMember($em, $staff, $centre, $role);
    $em->persist($staff);
    if ($type === PersonnelSante::TYPE_AMBULANCIER) {
        $ambulanciers[] = $staff;
    }
}

$em->flush();

// ---------------------------------------------------------------------------
// Preuves synthétiques mais lisibles par le serveur
// ---------------------------------------------------------------------------

$png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
$photoSuffisante = 'data:image/png;base64,' . base64_encode("\x89PNG\r\n\x1a\n" . str_repeat('a', 70_000));
$videoSuffisante = 'data:video/webm;base64,' . base64_encode(str_repeat("\x1a\x45\xdf\xa3", 170_000));
$videoFaible = 'data:video/webm;base64,' . base64_encode(str_repeat("\x1a\x45\xdf\xa3", 30_000));

// ---------------------------------------------------------------------------
// Alertes SOS
// ---------------------------------------------------------------------------

function trace(Doctrine\ORM\EntityManager $em, DemandeSos $sos, string $action, ?User $auteur, array $details = []): void
{
    $em->persist((new SosTrace())->setSos($sos)->setAction($action)->setAuteur($auteur)->setDetails($details));
}

function proches(Doctrine\ORM\EntityManager $em, float $lat, float $lng): array
{
    $rows = $em->getRepository(App\Entity\CentreDeSante::class)->findProches($lat, $lng, 50, 6);
    $out = [];
    foreach ($rows as $c) {
        if (!$c instanceof App\Entity\CentreDeSante) continue;
        $out[] = [
            'id' => $c->getId(), 'nom' => $c->getNom(), 'distance' => $c->getDistance() ?? 0,
            'telephone' => $c->getTelephone(), 'type' => $c->getType(), 'ville' => $c->getVille(),
            'adresse' => $c->getAdresse(), 'urgences24h' => $c->isUrgences24h(),
        ];
    }
    return $out;
}

function sosBase(Doctrine\ORM\EntityManager $em, string $label, array $data, App\Entity\CentreDeSante $centre): DemandeSos
{
    $description = '[TEST-SOS] ' . $label . ' — ' . ($data['description'] ?? '');
    $sos = $em->getRepository(DemandeSos::class)->findOneBy(['description' => $description]);
    if (!$sos instanceof DemandeSos) {
        $sos = new DemandeSos();
    }
    $sos->setNom($data['nom'] ?? 'Patient test')
        ->setTelephone($data['telephone'] ?? '+237 690 00 00 00')
        ->setLatitude($data['lat'] ?? 3.9780)
        ->setLongitude($data['lng'] ?? 11.5210)
        ->setDescription($description)
        ->setAgePatient($data['age'] ?? null)
        ->setEnceinte((bool) ($data['enceinte'] ?? false))
        ->setUrgenceVitale((bool) ($data['vitale'] ?? false))
        ->setEtablissement($centre)
        ->setSuiviToken(bin2hex(random_bytes(24)))
        ->setProches(proches($em, (float) ($data['lat'] ?? 3.9780), (float) ($data['lng'] ?? 11.5210)));
    return $sos;
}

$maintenant = new DateTimeImmutable();
$scenarios = [];

// 1. En attente de vérification — personne âgée, douleur thoracique
$s = sosBase($em, 'Douleur thoracique personne âgée', [
    'nom' => 'Elie Njonga', 'telephone' => '+237 691 22 33 44', 'age' => 72,
    'vitale' => true, 'description' => 'Douleur thoracique brutale depuis 20 minutes, antécédent cardiaque',
], $centre);
$s->setStatut('EN_COURS')->setGravite(DemandeSos::GRAVITE_URGENTE)
    ->setTriageNiveau(DemandeSos::TRIAGE_ORANGE)->setTriageSource('AUTOMATIQUE')
    ->setSireneActive(false)->setPreuvePhoto($photoSuffisante)->setPreuveType(DemandeSos::PREUVE_PHOTO)
    ->setPreuveQualite(DemandeSos::PREUVE_SUFFISANTE);
$em->persist($s);
trace($em, $s, SosTrace::ACTION_CREEE, null);
trace($em, $s, SosTrace::ACTION_ENVOYEE, null, ['etablissementId' => $centre->getId()]);
$scenarios[] = $s;

// 2. Vérifiée, sirène active — enfant, paludisme grave
$s = sosBase($em, 'Paludisme grave enfant', [
    'nom' => 'Awa Tchinda', 'telephone' => '+237 694 55 66 77', 'age' => 4,
    'vitale' => true, 'description' => 'Fièvre élevée et convulsions, paludisme suspecté depuis la nuit',
    'lat' => 3.9805, 'lng' => 11.5230,
], $centre);
$s->setStatut('VERIFIEE')->setGravite(DemandeSos::GRAVITE_URGENTE)
    ->setTriageNiveau(DemandeSos::TRIAGE_ROUGE)->setTriageSource('HUMAIN')
    ->setSireneActive(true)
    ->setVerifiePar($manager)->setVerifieAt($maintenant->modify('-2 minutes'))
    ->setVerificationComment('Convulsions actives, enfant inconscient')
    ->setSignesVitaux(['conscience' => 'INCONSCIENT', 'respiration' => 'DIFFICILE', 'saignement' => 'AUCUN'])
    ->setRecommandations(['Avis de réanimation pédiatrique immédiat', 'Transport sous surveillance'])
    ->setPreuvePhoto($videoSuffisante)->setPreuveType(DemandeSos::PREUVE_VIDEO)
    ->setPreuveQualite(DemandeSos::PREUVE_SUFFISANTE)->setPreuveDureeSec(8);
$em->persist($s);
trace($em, $s, SosTrace::ACTION_CREEE, null);
trace($em, $s, SosTrace::ACTION_CONFIRMEE, $manager, ['gravite' => 'URGENTE']);
trace($em, $s, SosTrace::ACTION_SIRENE_ACTIVEE, $manager);
$scenarios[] = $s;

// 3. Vérifiée légère — entorse, pour ambulancier
$s = sosBase($em, 'Entorse cheville', [
    'nom' => 'Bruno Okalla', 'telephone' => '+237 696 12 78 90', 'age' => 31,
    'description' => 'Entorse de la cheville après chute au marché',
    'lat' => 3.9770, 'lng' => 11.5190,
], $centre);
$s->setStatut('VERIFIEE')->setGravite(DemandeSos::GRAVITE_LEGERE)
    ->setTriageNiveau(DemandeSos::TRIAGE_JAUNE)->setTriageSource('HUMAIN')
    ->setSireneActive(false)->setVerifiePar($manager)->setVerifieAt($maintenant->modify('-5 minutes'))
    ->setPreuvePhoto($png1x1)->setPreuveType(DemandeSos::PREUVE_PHOTO)
    ->setPreuveQualite(DemandeSos::PREUVE_FAIBLE);
$em->persist($s);
trace($em, $s, SosTrace::ACTION_CREEE, null);
trace($em, $s, SosTrace::ACTION_CONFIRMEE, $manager, ['gravite' => 'LEGERE']);
$scenarios[] = $s;

// 4. En prise en charge — AVC, départ déjà déclaré
$s = sosBase($em, 'AVC suspecté', [
    'nom' => 'Madeleine Owona', 'telephone' => '+237 693 40 11 22', 'age' => 58,
    'vitale' => true, 'description' => 'Paralysie du côté gauche et trouble de la parole depuis 45 minutes',
    'lat' => 3.9760, 'lng' => 11.5250,
], $centre);
$s->setStatut('EN_PRISE_EN_CHARGE')->setGravite(DemandeSos::GRAVITE_CRITIQUE)
    ->setTriageNiveau(DemandeSos::TRIAGE_ROUGE)->setTriageSource('HUMAIN')
    ->setSireneActive(false)
    ->setVerifiePar($manager)->setVerifieAt($maintenant->modify('-12 minutes'))
    ->setPrisEnChargePar($medecins['NEUROLOGIE'])->setPrisEnChargeAt($maintenant->modify('-10 minutes'))
    ->setPriseEnChargeType('MEDECIN')
    ->setDepartAt($maintenant->modify('-7 minutes'))
    ->setSpecialiteRequise(DemandeSos::SPECIALITE_NEUROLOGIE)
    ->setBesoinEquipeSpecialisee(true)
    ->setPreuvePhoto($videoSuffisante)->setPreuveType(DemandeSos::PREUVE_VIDEO)
    ->setPreuveQualite(DemandeSos::PREUVE_SUFFISANTE)->setPreuveDureeSec(11);
$em->persist($s);
trace($em, $s, SosTrace::ACTION_CREEE, null);
trace($em, $s, SosTrace::ACTION_CONFIRMEE, $manager);
trace($em, $s, SosTrace::ACTION_PRISE_EN_CHARGE, $medecins['NEUROLOGIE']);
trace($em, $s, SosTrace::ACTION_SIRENE_ETEINTE, $medecins['NEUROLOGIE']);
trace($em, $s, SosTrace::ACTION_DEPART, $medecins['NEUROLOGIE']);
$scenarios[] = $s;

// 5. Urgence obstétricale — équipe spécialisée demandée
$s = sosBase($em, 'Hémorragie obstétricale', [
    'nom' => 'Béatrice Manga', 'telephone' => '+237 698 33 44 55', 'age' => 29, 'enceinte' => true,
    'vitale' => true, 'description' => 'Saignement important et prééclampsie à 8 mois de grossesse',
], $centre);
$s->setStatut('VERIFIEE')->setGravite(DemandeSos::GRAVITE_CRITIQUE)
    ->setTriageNiveau(DemandeSos::TRIAGE_ROUGE)->setTriageSource('HUMAIN')
    ->setSireneActive(true)->setVerifiePar($manager)->setVerifieAt($maintenant->modify('-4 minutes'))
    ->setBesoinEquipeSpecialisee(true)->setSpecialiteRequise(DemandeSos::SPECIALITE_OBSTETRIQUE)
    ->setMotifSpecialisation('Hémorragie anté-partum avec prééclampsie, geste obstétrical urgent')
    ->setEquipeSpecialiseeDemandeeAt($maintenant->modify('-3 minutes'))
    ->setSignesVitaux(['saignement' => 'HEMORRAGIE', 'douleur' => 'SEVERE', 'conscience' => 'CONFUS'])
    ->setRecommandations(['Avis obstétrical immédiat', 'Prévoir bloc opératoire et maternité'])
    ->setPreuvePhoto($videoFaible)->setPreuveType(DemandeSos::PREUVE_VIDEO)
    ->setPreuveQualite(DemandeSos::PREUVE_FAIBLE)->setPreuveDureeSec(2);
$em->persist($s);
trace($em, $s, SosTrace::ACTION_CREEE, null);
trace($em, $s, SosTrace::ACTION_CONFIRMEE, $manager);
trace($em, $s, SosTrace::ACTION_EQUIPE_SPECIALISEE, $manager, ['specialite' => 'OBSTETRIQUE']);
$scenarios[] = $s;

// 6. Détérioration en ambulance — accident de la route
$s = sosBase($em, 'Accident de la route avec détérioration', [
    'nom' => 'Patrick Nguema', 'telephone' => '+237 697 88 99 00', 'age' => 34,
    'vitale' => true, 'description' => 'Accident de la route, hémorragie au bras, garrot posé sur place',
    'lat' => 3.9810, 'lng' => 11.5180,
], $centre);
$s->setStatut('EN_PRISE_EN_CHARGE')->setGravite(DemandeSos::GRAVITE_CRITIQUE)
    ->setTriageNiveau(DemandeSos::TRIAGE_ROUGE)->setTriageSource('HUMAIN')
    ->setSireneActive(false)->setVerifiePar($manager)->setVerifieAt($maintenant->modify('-20 minutes'))
    ->setPrisEnChargePar($ambulanciers[0])->setPrisEnChargeAt($maintenant->modify('-18 minutes'))
    ->setPriseEnChargeType('AMBULANCIER')
    ->setDepartAt($maintenant->modify('-16 minutes'))->setArriveeAt($maintenant->modify('-9 minutes'))
    ->setPatientEmbarqueAt($maintenant->modify('-7 minutes'))
    ->setEquipeSpecialiseeSurPlaceAt($maintenant->modify('-11 minutes'))
    ->setRemiseAmbulanceAt($maintenant->modify('-8 minutes'))
    ->setDeterioration([
        'date' => $maintenant->modify('-3 minutes')->format('c'), 'etape' => 'TRANSPORT',
        'signes' => ['respiration' => 'DIFFICILE', 'conscience' => 'CONFUS'],
        'note' => 'Détérioration respiratoire en route, patient confus',
        'auteur' => 'Pierre Atangana',
    ])
    ->setPreuvePhoto($videoSuffisante)->setPreuveType(DemandeSos::PREUVE_VIDEO)
    ->setPreuveQualite(DemandeSos::PREUVE_SUFFISANTE)->setPreuveDureeSec(14);
$em->persist($s);
trace($em, $s, SosTrace::ACTION_CREEE, null);
trace($em, $s, SosTrace::ACTION_CONFIRMEE, $manager);
trace($em, $s, SosTrace::ACTION_PRISE_EN_CHARGE, $ambulanciers[0]);
trace($em, $s, SosTrace::ACTION_EQUIPE_SUR_PLACE, $medecins['CHIRURGIE']);
trace($em, $s, SosTrace::ACTION_REMISE_AMBULANCE, $medecins['CHIRURGIE']);
trace($em, $s, SosTrace::ACTION_DETERIORATION, $ambulanciers[0]);
$scenarios[] = $s;

// 7. Brûlure étendue — greffe probable
$s = sosBase($em, 'Brûlure étendue', [
    'nom' => 'Salomon Belinga', 'telephone' => '+237 695 10 20 30', 'age' => 40,
    'vitale' => true, 'description' => 'Brûlure étendue aux deux bras, greffe de peau probable',
], $centre);
$s->setStatut('VERIFIEE')->setGravite(DemandeSos::GRAVITE_CRITIQUE)
    ->setTriageNiveau(DemandeSos::TRIAGE_ROUGE)->setTriageSource('HUMAIN')
    ->setSireneActive(true)->setVerifiePar($manager)->setVerifieAt($maintenant->modify('-6 minutes'))
    ->setBesoinEquipeSpecialisee(true)->setSpecialiteRequise(DemandeSos::SPECIALITE_CHIRURGIE)
    ->setPreuvePhoto($photoSuffisante)->setPreuveType(DemandeSos::PREUVE_PHOTO)
    ->setPreuveQualite(DemandeSos::PREUVE_SUFFISANTE);
$em->persist($s);
trace($em, $s, SosTrace::ACTION_CREEE, null);
trace($em, $s, SosTrace::ACTION_CONFIRMEE, $manager);
$scenarios[] = $s;

// 8. Alerte traitée et admise — historique
$s = sosBase($em, 'Paludisme grave admis', [
    'nom' => 'Nadine Fongang', 'telephone' => '+237 692 70 80 90', 'age' => 27,
    'vitale' => true, 'description' => 'Paludisme grave avec convulsions, admise en réanimation',
], $centre);
$s->setStatut('TRAITEE')->setGravite(DemandeSos::GRAVITE_URGENTE)
    ->setTriageNiveau(DemandeSos::TRIAGE_ROUGE)->setTriageSource('HUMAIN')
    ->setSireneActive(false)->setVerifiePar($manager)->setVerifieAt($maintenant->modify('-2 hours'))
    ->setPrisEnChargePar($medecins['REANIMATION'])->setPrisEnChargeAt($maintenant->modify('-1 hours 55 minutes'))
    ->setResoluAt($maintenant->modify('-1 hours'))
    ->setPreuvePhoto($png1x1)->setPreuveType(DemandeSos::PREUVE_PHOTO)
    ->setPreuveQualite(DemandeSos::PREUVE_FAIBLE);
$em->persist($s);
trace($em, $s, SosTrace::ACTION_CREEE, null);
trace($em, $s, SosTrace::ACTION_CONFIRMEE, $manager);
trace($em, $s, SosTrace::ACTION_TRAITEE, $medecins['REANIMATION']);
$scenarios[] = $s;

$em->flush();

echo "Jeu de test SOS Rosaire prêt.\n";
echo "Centre : " . $centre->getNom() . " (id " . $centre->getId() . ")\n";
echo "Comptes : " . count($docteurs) . " médecins, " . count($personnels) . " personnels, 1 manager, 1 admin, 1 super-admin, 1 patient\n";
echo "Alertes : " . count($scenarios) . " scénarios cliniques\n";
echo "Mot de passe : SosTest@2026!\n";
