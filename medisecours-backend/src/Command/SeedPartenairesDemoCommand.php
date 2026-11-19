<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\CentreDeSante;
use App\Entity\EtablissementEquipe;
use App\Entity\EtablissementManager;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

/**
 * DONNÉES DE DÉMONSTRATION — uniquement pour tester localement le bandeau
 * « partenaires » de la page d'accueil (défilement, monogrammes, logos).
 *
 * Ne pas exécuter en production : ces structures sont de vraies institutions
 * camerounaises et aucun accord de partenariat n'a été donné. La vitrine
 * publique n'affiche en production QUE les établissements rattachés à un
 * directeur validé (rôle DIRECTEUR, statut ACTIF) — le seed crée volontairement
 * les comptes directeurs de démo pour que ce filtre passe en local.
 *
 * Nettoyage propre : php bin/console app:seed-partenaires-demo --purge
 */
#[AsCommand(
    name: 'app:seed-partenaires-demo',
    description: '[DÉMO LOCAL] Seme 20 établissements camerounais + directeurs démo pour tester le bandeau partenaires.',
)]
final class SeedPartenairesDemoCommand extends Command
{
    /** Chaque entrée : nom, type, ville, région, latitude, longitude, téléphone, logo officiel (ou null). */
    private const ETABLISSEMENTS = [
        ['Hôpital Central de Yaoundé', 'hopital_central', 'Yaoundé', 'Centre', 3.8699, 11.5104, '+237 243 68 03 24', 'https://www.hopitalcentralyaounde.cm/vendor/images/logo/logo-hcy.jpeg'],
        ['Hôpital Général de Yaoundé', 'hopital_general', 'Yaoundé', 'Centre', 3.8668, 11.5150, '+237 6 57 60 30 39', 'https://hopitalgeneraldeyaounde.cm/images/logo/logo-hgy.png'],
        ['Centre Hospitalier Universitaire de Yaoundé', 'chu', 'Yaoundé', 'Centre', 3.8605, 11.4970, '+237 672 59 26 95', 'https://chuy.cm/assets/logos/chu-logo.png'],
        ['Hôpital Laquintinie de Douala', 'hopital_central', 'Douala', 'Littoral', 4.0420, 9.7042, '+237 243 38 03 64', 'https://www.hopitallaquintinie.cm/images/logo-laquintinie.png'],
        ['Hôpital Général de Douala', 'hopital_general', 'Douala', 'Littoral', 4.0710, 9.7827, '+237 233 50 01 01', 'https://demo.hgd.cm/wp-content/uploads/2022/03/Logo-HGD-2.png'],
        ['Centre Pasteur du Cameroun', 'laboratoire', 'Yaoundé', 'Centre', 3.8514, 11.4607, '+237 691 81 96 85', 'https://pasteur-yaounde.org/wp-content/uploads/2024/09/cpc_logo.png'],
        ['Hôpital Gynéco-Obstétrique et Pédiatrique de Douala', 'hopital_general', 'Douala', 'Littoral', 3.9916, 9.7969, '+237 233 50 43 00', null],
        ['Hôpital Jamot de Yaoundé', 'hopital_general', 'Yaoundé', 'Centre', 3.8667, 11.4890, null, null],
        ['Hôpital de l’Amitié Sino-Camerounaise de Yaoundé', 'hopital_general', 'Yaoundé', 'Centre', 3.8772, 11.5501, null, null],
        ['Hôpital Régional de Bafoussam', 'hopital_regional', 'Bafoussam', 'Ouest', 5.4778, 10.4176, null, null],
        ['Hôpital Régional de Garoua', 'hopital_regional', 'Garoua', 'Nord', 9.3011, 13.3970, null, null],
        ['Hôpital Régional de Maroua', 'hopital_regional', 'Maroua', 'Extrême-Nord', 10.5918, 14.3159, null, null],
        ['Hôpital Régional de Limbe', 'hopital_regional', 'Limbe', 'Sud-Ouest', 4.0176, 9.2065, null, null],
        ['Hôpital Protestant de Ndoungué', 'clinique_privee', 'Ndoungué', 'Littoral', 4.6088, 9.8642, null, null],
        ['Hôpital Baptiste de Mbingo', 'clinique_privee', 'Mbingo', 'Nord-Ouest', 5.9333, 10.2000, null, null],
        ['Hôpital Régional de Buéa', 'hopital_regional', 'Buéa', 'Sud-Ouest', 4.1527, 9.2430, null, null],
        ['Hôpital Régional de Ngaoundéré', 'hopital_regional', 'Ngaoundéré', 'Adamaoua', 7.3223, 13.5848, null, null],
        ['Hôpital Régional d’Ebolowa', 'hopital_regional', 'Ebolowa', 'Sud', 2.9009, 11.1514, null, null],
        ['Hôpital Régional de Bamenda', 'hopital_regional', 'Bamenda', 'Nord-Ouest', 5.9599, 10.1455, null, null],
        ['Hôpital Régional de Bertoua', 'hopital_regional', 'Bertoua', 'Est', 4.5773, 13.6854, null, null],
    ];

    private const DEMO_DESCRIPTION = 'DONNÉE DE DÉMONSTRATION — seed local pour tester le défilement du bandeau partenaires. Ne pas déployer en production.';
    private const DEMO_EMAIL_DOMAIN = 'partenaires-demo.medisecours.test';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly UserPasswordHasherInterface $passwordHasher,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('purge', null, InputOption::VALUE_NONE, 'Supprime les établissements, comptes et équipes de démonstration.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $centreRepo = $this->em->getRepository(CentreDeSante::class);
        $userRepo = $this->em->getRepository(User::class);
        $equipeRepo = $this->em->getRepository(EtablissementEquipe::class);

        if ($input->getOption('purge')) {
            $demoCentres = $centreRepo->findBy(['description' => self::DEMO_DESCRIPTION]);
            $demoUsers = $userRepo->findBy(['nom' => 'Partenaire Demo']);
            foreach ($demoCentres as $centre) {
                $this->em->remove($centre);
            }
            foreach ($demoUsers as $user) {
                if (str_contains((string) $user->getEmail(), '@' . self::DEMO_EMAIL_DOMAIN)) {
                    $this->em->remove($user);
                }
            }
            $this->em->flush();
            $io->success(sprintf('Données de démonstration purgées : %d établissements, %d comptes.', count($demoCentres), count($demoUsers)));

            return Command::SUCCESS;
        }

        $created = 0;
        $updated = 0;
        foreach (self::ETABLISSEMENTS as $index => [$nom, $type, $ville, $region, $lat, $lon, $tel, $logo]) {
            $centre = $centreRepo->findOneBy(['nom' => $nom]);
            if ($centre === null) {
                $centre = (new CentreDeSante())
                    ->setNom($nom)
                    ->setType($type)
                    ->setAdresse($ville)
                    ->setVille($ville)
                    ->setRegion($region)
                    ->setStatut('public')
                    ->setLatitude($lat)
                    ->setLongitude($lon)
                    ->setTelephone($tel)
                    ->setLogoUrl($logo)
                    ->setHoraires('Non renseigné');
                $centre->setEstActif(true);
                $centre->setDescription(self::DEMO_DESCRIPTION);
                $this->em->persist($centre);
                $created++;
            } else {
                // Ne JAMAIS écraser des données existantes avec des approximations de ville :
                // on enrichit seulement ce qui manque (les logos officiels, eux, sont forcés).
                if ($centre->getVille() === null) {
                    $centre->setVille($ville);
                }
                if ($centre->getRegion() === null) {
                    $centre->setRegion($region);
                }
                if ($centre->getLatitude() === null) {
                    $centre->setLatitude($lat);
                }
                if ($centre->getLongitude() === null) {
                    $centre->setLongitude($lon);
                }
                if ($centre->getTelephone() === null) {
                    $centre->setTelephone($tel);
                }
                $centre->setStatut('public');
                $centre->setEstActif(true);
                if ($centre->getDescription() === null || $centre->getDescription() === '') {
                    $centre->setDescription(self::DEMO_DESCRIPTION);
                }
                if ($logo !== null) {
                    $centre->setLogoUrl($logo);
                }
                $updated++;
            }

            $email = sprintf('demo-directeur-%02d@%s', $index + 1, self::DEMO_EMAIL_DOMAIN);
            $user = $userRepo->findOneBy(['email' => $email]);
            if ($user === null) {
                $user = (new EtablissementManager())
                    ->setEmail($email)
                    ->setNom('Partenaire Demo')
                    ->setPrenom('Directeur')
                    ->setEtablissementNom($nom);
                $user->setPassword($this->passwordHasher->hashPassword($user, 'Demo@2026!'));
                $this->em->persist($user);
            }

            $equipe = $equipeRepo->findOneBy(['etablissement' => $centre, 'user' => $user]);
            if ($equipe === null) {
                $equipe = (new EtablissementEquipe())
                    ->setEtablissement($centre)
                    ->setUser($user)
                    ->setRole('DIRECTEUR')
                    ->setStatut('ACTIF');
                $this->em->persist($equipe);
            } else {
                $equipe->setRole('DIRECTEUR');
                $equipe->setStatut('ACTIF');
            }
        }

        $this->em->flush();

        $io->warning('Données de DÉMONSTRATION semées en local : 20 établissements, 6 avec logos officiels, 14 en monogramme.');
        $io->text(sprintf('%d établissements créés, %d mis à jour.', $created, $updated));
        $io->text('Comptes démo : demo-directeur-01..20@' . self::DEMO_EMAIL_DOMAIN . ' (mot de passe : Demo@2026!).');
        $io->text('NE PAS DÉPLOYER EN PRODUCTION. Purger avec : php bin/console app:seed-partenaires-demo --purge');

        return Command::SUCCESS;
    }
}
