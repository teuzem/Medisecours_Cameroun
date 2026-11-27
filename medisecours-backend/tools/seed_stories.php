<?php
// Données de DÉMONSTRATION LOCALES : 20 témoignages publiés pour le carrousel
// de la page d'accueil. À purger avant la mise en production.
// Usage : php tools/seed_stories.php
require __DIR__ . '/../vendor/autoload.php';

use App\Entity\Story;
use App\Entity\User;
use Symfony\Component\Dotenv\Dotenv;

(new Dotenv())->bootEnv(__DIR__ . '/../.env');

$environment = getenv('APP_ENV') ?: ($_ENV['APP_ENV'] ?? ($_SERVER['APP_ENV'] ?? 'prod'));
$debug = filter_var(getenv('APP_DEBUG') ?: ($_ENV['APP_DEBUG'] ?? ($_SERVER['APP_DEBUG'] ?? false)), FILTER_VALIDATE_BOOLEAN);
$kernel = new \App\Kernel($environment, $debug);
$kernel->boot();
$em = $kernel->getContainer()->get('doctrine')->getManager();

$users = array_values(array_filter(
    $em->getRepository(User::class)->findAll(),
    static fn(User $u): bool => !in_array('ROLE_ADMIN', $u->getRoles(), true)
        && !in_array('ROLE_SUPER_ADMIN', $u->getRoles(), true)
));
if (count($users) === 0) {
    fwrite(STDERR, "Aucun utilisateur non administrateur trouvé. Chargez d'abord les fixtures.\n");
    exit(1);
}

$groups = [];
foreach ($users as $candidate) {
    $key = strtolower((new \ReflectionClass($candidate))->getShortName());
    $groups[$key][] = $candidate;
}
$groups = array_values(array_filter($groups, static fn(array $group): bool => count($group) > 0));

$titles = [
    'J’ai appelé SOS à 3 heures du matin',
    'Mon premier accouchement suivi de bout en bout',
    'Un médecin est venu jusqu’au village',
    'La carte m’a guidée vers le bon centre',
    'Mon fils a été pris en charge en moins d’une heure',
    'J’ai compris les gestes qui sauvent',
    'Le dossier médical m’a suivi d’un centre à l’autre',
    'Une journée avec l’équipe de l’hôpital',
    'Je n’étais pas seule pour ma grossesse',
    'Le rappel de vaccination a sauvé mon bébé',
    'De la consultation au rétablissement',
    'Les premiers soins au marché de Mokolo',
    'Mon père a eu une prise en charge rapide',
    'J’ai trouvé un centre ouvert la nuit',
    'La messagerie m’a mis en relation avec un médecin',
    'Un suivi clair après une chute',
    'L’équipe a gardé le contact après ma sortie',
    'J’ai partagé mon itinéraire avec ma famille',
    'Une alerte SOS bien gérée au village',
    'MediSecours+ m’a redonné confiance',
];

if ($em->getRepository(Story::class)->count([]) > 0) {
    echo "Stories déjà présentes, aucun ajout.\n";
    $kernel->shutdown();
    exit(0);
}

foreach ($titles as $index => $titre) {
    $group = $groups[$index % count($groups)];
    /** @var User $auteur */
    $auteur = $group[intdiv($index, count($groups)) % count($group)];
    $roleKey = strtolower((new \ReflectionClass($auteur))->getShortName());
    $role = match ($roleKey) {
        'medecin' => 'médecin',
        'personnelsante', 'personnel' => 'personnel de santé',
        'etablissementmanager', 'etablissement' => 'responsable d’établissement',
        default => 'patient',
    };
    $resumes = [
        'Une alerte envoyée à 3 heures du matin, et une équipe déjà prête à intervenir.',
        'Mon premier accouchement suivi de la première consultation jusqu’à la sortie.',
        'Un médecin est venu jusqu’au village, alors que je pensais devoir faire 60 kilomètres.',
        'La carte m’a montré le centre ouvert le plus proche, avec le bon itinéraire.',
        'Mon fils a été pris en charge en moins d’une heure, sans perdre son dossier.',
        'J’ai appris les gestes qui sauvent et j’ai su quoi faire au bon moment.',
        'Mon dossier médical m’a suivi d’un centre à l’autre, sans papier à refaire.',
        'Une journée ordinaire à l’hôpital, racontée par celle qui y travaille.',
        'Je n’étais pas seule pendant ma grossesse. Les rappels arrivaient au bon moment.',
        'Le rappel de vaccination du bébé est venu exactement quand il fallait.',
        'De la première douleur au rétablissement, chaque étape était expliquée.',
        'Un geste simple appris à temps a changé la journée au marché de Mokolo.',
        'Mon père a été orienté vers le bon service dès son arrivée.',
        'J’ai trouvé un centre ouvert la nuit, à deux pas de chez moi.',
        'La messagerie m’a permis de parler à un médecin avant de me déplacer.',
        'Après une chute, le suivi était clair et les rendez-vous bien espacés.',
        'L’équipe a gardé le contact après ma sortie d’hospitalisation.',
        'J’ai partagé mon itinéraire avec ma famille, qui savait où j’étais.',
        'Une alerte SOS bien gérée au village, avec les bons intervenants.',
        'Aujourd’hui je sais quoi faire face à une urgence. Cela change tout.',
    ];
    $roleSentence = match ($role) {
        'médecin' => 'En tant que médecin, je vois chaque jour la différence que fait une bonne orientation.',
        'personnel de santé' => 'Sur le terrain, l’essentiel est d’avoir les bonnes informations au bon moment.',
        'responsable d’établissement' => 'Notre équipe a pu préparer l’accueil avant même l’arrivée du patient.',
        default => 'Avant, je ne savais pas vers qui me tourner. Cette fois, tout a été simple.',
    };
    $paragraphs = [
        "Je me souviens encore de ce jour. Tout est allé très vite, et j’ai eu besoin de repères clairs.",
        $roleSentence,
        'Ce qui m’a le plus marquée, c’est le suivi. Chaque étape était expliquée, et personne n’est resté sans nouvelle.',
        'Aujourd’hui, je recommande la plateforme autour de moi, parce qu’elle a changé notre façon de réagir face à l’urgence.',
    ];
    $content = ['type' => 'doc', 'content' => []];
    foreach ($paragraphs as $p) {
        $content['content'][] = ['type' => 'paragraph', 'content' => [['type' => 'text', 'text' => $p]]];
    }

    $story = new Story();
    $story->setAuteur($auteur)
        ->setTitre($titre)
        ->setSlug('temoignage-' . ($index + 1) . '-' . substr(bin2hex(random_bytes(2)), 0, 4));
    $story->setResume($resumes[$index]);
    $story->setContenu($content);
    $story->publish();
    $published = new \DateTimeImmutable('-' . ($index + 1) . ' days');
    $story->setPublishedAt($published);
    $em->persist($story);
}

$em->flush();
echo count($titles) . " stories de démonstration créées.\n";
$kernel->shutdown();
