<?php

declare(strict_types=1);

/** Horaires de visite de d├®monstration pour les ├®tablissements v├®rifi├®s. */

$root = dirname(__DIR__);
require $root . '/vendor/autoload.php';
(new Symfony\Component\Dotenv\Dotenv())->bootEnv($root . '/.env');

$environment = getenv('APP_ENV') ?: ($_ENV['APP_ENV'] ?? ($_SERVER['APP_ENV'] ?? 'prod'));
$debug = filter_var(getenv('APP_DEBUG') ?: ($_ENV['APP_DEBUG'] ?? ($_SERVER['APP_DEBUG'] ?? false)), FILTER_VALIDATE_BOOLEAN);
$kernel = new App\Kernel($environment, $debug);
$kernel->boot();
$em = $kernel->getContainer()->get('doctrine')->getManager();

$centres = $em->createQueryBuilder()
    ->select('c')
    ->from(App\Entity\CentreDeSante::class, 'c')
    ->where("c.verificationStatut = 'VERIFIE'")
    ->andWhere('c.estActif = true')
    ->getQuery()
    ->getResult();

$schedules = [
    'M├®decine g├®n├®rale' => ['Visite des proches au sein du service.', [[1, '14:00', '16:00'], [2, '14:00', '16:00'], [3, '14:00', '16:00']]],
    'Maternit├®' => ['Visite limit├®e ├á deux personnes par accouchement.', [[1, '15:00', '17:00'], [4, '15:00', '17:00']]],
    'P├®diatrie' => ['Un seul accompagnateur par enfant.', [[2, '13:00', '15:00'], [5, '13:00', '15:00']]],
];

foreach ($centres as $centre) {
    if (!$centre instanceof App\Entity\CentreDeSante) {
        continue;
    }
    foreach ($schedules as $service => [$note, $slots]) {
        $row = $em->getRepository(App\Entity\VisiteHoraire::class)->findOneBy([
            'centre' => $centre,
            'service' => $service,
        ]);
        if (!$row instanceof App\Entity\VisiteHoraire) {
            $row = (new App\Entity\VisiteHoraire())->setCentre($centre)->setService($service);
            $em->persist($row);
        }
        $row->setNote($note)->setCreneaux(array_map(static fn (array $slot): array => [
            'jour' => $slot[0],
            'debut' => $slot[1],
            'fin' => $slot[2],
        ], $slots));
    }
}
$em->flush();
printf("Horaires de visite pr├¬ts pour %d ├®tablissements v├®rifi├®s.\n", count($centres));
