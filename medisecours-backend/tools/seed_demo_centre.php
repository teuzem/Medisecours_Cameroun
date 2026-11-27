<?php
// Données de DÉMONSTRATION LOCALES — centre fictif principal des animations
// de la page d'accueil. À purger avant la mise en production.
// Usage : php tools/seed_demo_centre.php
require __DIR__ . '/../vendor/autoload.php';

use App\Entity\CentreDeSante;
use Symfony\Component\Dotenv\Dotenv;

(new Dotenv())->bootEnv(__DIR__ . '/../.env');

$environment = getenv('APP_ENV') ?: ($_ENV['APP_ENV'] ?? ($_SERVER['APP_ENV'] ?? 'prod'));
$debug = filter_var(getenv('APP_DEBUG') ?: ($_ENV['APP_DEBUG'] ?? ($_SERVER['APP_DEBUG'] ?? false)), FILTER_VALIDATE_BOOLEAN);
$kernel = new \App\Kernel($environment, $debug);
$kernel->boot();
$em = $kernel->getContainer()->get('doctrine')->getManager();
$repo = $em->getRepository(CentreDeSante::class);

$nom = 'Hôpital de Démonstration MediSecours+ (Yaoundé)';
$centre = $repo->findOneBy(['nom' => $nom]);
if (!$centre) {
    $centre = new CentreDeSante();
    $centre->setNom($nom);
}
$centre->setType('hopital_general');
$centre->setAdresse('Avenue de la République, Centre administratif');
$centre->setVille('Yaoundé');
$centre->setRegion('Centre');
$centre->setRegionCode('CE');
$centre->setDepartement('Mfoundi');
$centre->setLatitude(3.8792);
$centre->setLongitude(11.5169);
$centre->setTelephone('+237 222 00 00 00');
$centre->setEmail('demo@medisecours.batirlepays.com');
$centre->setSiteWeb('https://medisecours.batirlepays.com');
$centre->setImageUrl('https://upload.wikimedia.org/wikipedia/commons/e/e9/H%C3%B4pital_G%C3%A9n%C3%A9ral_de_Yaound%C3%A9.jpg');
$centre->setLogoUrl('http://localhost:3000/brand/medisecours-logo.png');
$centre->setHoraires('24h/24 - 7j/7');
$centre->setStatut('public');
$centre->setQuartier('Centre-ville');
$centre->setDescription('Établissement fictif utilisé uniquement pour les démonstrations interactives de la plateforme : signalement SOS, géolocalisation, itinéraire ambulance et prise en charge.');
$centre->setSpecialites(['Médecine générale', 'Urgences', 'Cardiologie', 'Pédiatrie']);
$centre->setServices(['Urgences 24h/24', 'Imagerie', 'Laboratoire', 'Pharmacie', 'Ambulance']);
$centre->setEstActif(true);
$centre->setUrgences24h(true);
$centre->setVerificationStatut('VERIFIE');
$centre->setSource('manuel');

$em->persist($centre);
$em->flush();
echo "Centre de démonstration prêt : id=" . $centre->getId() . " — " . $centre->getNom() . "\n";
$kernel->shutdown();
