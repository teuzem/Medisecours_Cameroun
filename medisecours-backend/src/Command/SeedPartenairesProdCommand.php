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
 * Seed de contrôle pour la mise en marché : 10 établissements camerounais de
 * premier plan, avec leurs données publiques réelles et leurs logos officiels
 * lorsqu'ils sont exploitables. Il sert uniquement à vérifier le carrousel
 * partenaires sur l'environnement de production avant l'inscription réelle
 * des établissements.
 *
 * Marqueur dédié : description + domaine e-mail. Il ne recouvre pas le seed
 * local `app:seed-partenaires-demo`.
 *
 * Seed   : php bin/console app:seed-partenaires-prod --env=prod --no-interaction
 * Purge  : php bin/console app:seed-partenaires-prod --purge --env=prod --no-interaction
 */
#[AsCommand(
    name: 'app:seed-partenaires-prod',
    description: '[CONTRÔLE PROD] Seme 10 établissements de référence avec logos officiels pour valider le carrousel partenaires.',
)]
final class SeedPartenairesProdCommand extends Command
{
    /** nom, type, ville, région, latitude, longitude, téléphone, logo officiel, photo. */
    private const ETABLISSEMENTS = [
        [
            'Hôpital Central de Yaoundé', 'hopital_central', 'Yaoundé', 'Centre',
            3.8714, 11.5104, '+237 243 68 03 24',
            'https://www.hopitalcentralyaounde.cm/vendor/images/logo/logo-hcy.jpeg',
            null,
        ],
        [
            'Hôpital Général de Yaoundé', 'hopital_general', 'Yaoundé', 'Centre',
            3.8940, 11.5110, '+237 6 57 60 30 39',
            'https://hopitalgeneraldeyaounde.cm/images/logo/logo-hgy.png',
            'https://upload.wikimedia.org/wikipedia/commons/e/e9/H%C3%B4pital_G%C3%A9n%C3%A9ral_de_Yaound%C3%A9.jpg',
        ],
        [
            'Centre Hospitalier Universitaire de Yaoundé', 'chu', 'Yaoundé', 'Centre',
            3.8627, 11.4966, '+237 672 59 26 95',
            'https://chuy.cm/assets/logos/chu-logo.png',
            'https://upload.wikimedia.org/wikipedia/commons/1/1b/University_Teaching_Hospital_of_Yaounde_%28CHU%29_2014_from_behind.jpg',
        ],
        [
            'Hôpital Général de Douala', 'hopital_general', 'Douala', 'Littoral',
            4.0710, 9.7827, '+237 233 50 01 01',
            'https://demo.hgd.cm/wp-content/uploads/2022/03/Logo-HGD-2.png',
            'https://upload.wikimedia.org/wikipedia/commons/c/cc/H%C3%B4pital_G%C3%A9n%C3%A9ral_de_Douala_%28cropped%29.JPG',
        ],
        [
            'Hôpital Laquintinie de Douala', 'hopital_central', 'Douala', 'Littoral',
            4.0420, 9.7042, '+237 243 38 03 64',
            'https://www.hopitallaquintinie.cm/images/logo-laquintinie.png',
            null,
        ],
        [
            'Centre Pasteur du Cameroun', 'laboratoire', 'Yaoundé', 'Centre',
            3.8514, 11.4607, '+237 691 81 96 85',
            'https://pasteur-yaounde.org/wp-content/uploads/2024/09/cpc_logo.png',
            null,
        ],
        [
            'Hôpital Gynéco-Obstétrique et Pédiatrique de Douala', 'hopital_general', 'Douala', 'Littoral',
            3.9916, 9.7969, '+237 233 50 43 00',
            null,
            null,
        ],
        [
            'Hôpital Jamot de Yaoundé', 'hopital_general', 'Yaoundé', 'Centre',
            3.8667, 11.4890, null,
            null,
            null,
        ],
        [
            'Centre Hospitalier Régional de Bafoussam', 'hopital_regional', 'Bafoussam', 'Ouest',
            5.4778, 10.4176, null,
            null,
            'https://upload.wikimedia.org/wikipedia/commons/7/7d/Hopital_regional_de_Bafoussam.jpg',
        ],
        [
            'Centre Hospitalier Régional de Maroua', 'hopital_regional', 'Maroua', 'Extrême-Nord',
            10.5918, 14.3159, null,
            null,
            'https://upload.wikimedia.org/wikipedia/commons/7/7b/Portail_h%C3%B4pital_Maroua.jpg',
        ],
    ];

    private const CONTROL_DESCRIPTION = 'SEED CONTRÔLE PROD — carrousel partenaires. À supprimer avant la mise en marché et l’inscription réelle des établissements.';
    private const CONTROL_EMAIL_DOMAIN = 'partenaires-controle.medisecours.cm';


    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly UserPasswordHasherInterface $passwordHasher,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption(
            'purge',
            null,
            InputOption::VALUE_NONE,
            'Retire tous les établissements, comptes et équipes semés par cette commande.'
        );
        $this->addOption(
            'force',
            null,
            InputOption::VALUE_NONE,
            'Confirme l’exécution en production (commande de contrôle temporaire).'
        );
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $isProd = ($_ENV['APP_ENV'] ?? ($_SERVER['APP_ENV'] ?? 'prod')) === 'prod';
        if ($isProd && !$input->getOption('purge') && !$input->getOption('force')) {
            $io->error('Commande de contrôle : en production, ajoutez --force pour confirmer, ou --purge pour nettoyer.');

            return Command::FAILURE;
        }
        $controlPassword = 'Ctl-' . bin2hex(random_bytes(9)) . '!Aa1';
        $centreRepo = $this->em->getRepository(CentreDeSante::class);
        $userRepo = $this->em->getRepository(User::class);
        $equipeRepo = $this->em->getRepository(EtablissementEquipe::class);

        if ($input->getOption('purge')) {
            $centres = $centreRepo->findBy(['description' => self::CONTROL_DESCRIPTION]);
            $users = $userRepo->findBy(['nom' => 'Partenaire Contrôle']);

            foreach ($centres as $centre) {
                $this->em->remove($centre);
            }
            foreach ($users as $user) {
                if (str_contains((string) $user->getEmail(), '@' . self::CONTROL_EMAIL_DOMAIN)) {
                    $this->em->remove($user);
                }
            }
            $this->em->flush();

            $io->success(sprintf(
                'Seed de contrôle supprimé : %d établissements, %d comptes directeurs.',
                count($centres),
                count($users)
            ));

            return Command::SUCCESS;
        }

        $created = 0;
        $updated = 0;

        foreach (self::ETABLISSEMENTS as $index => [$nom, $type, $ville, $region, $lat, $lon, $tel, $logo, $photo]) {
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
                    ->setImageUrl($photo)
                    ->setHoraires('24 h/24')
                    ->setUrgences24h(true)
                    ->setVerificationStatut('VERIFIE');
                $centre->setEstActif(true);
                $centre->setDescription(self::CONTROL_DESCRIPTION);
                $this->em->persist($centre);
                $created++;
            } else {
                if ($centre->getLogoUrl() === null && $logo !== null) {
                    $centre->setLogoUrl($logo);
                }
                if ($centre->getImageUrl() === null && $photo !== null) {
                    $centre->setImageUrl($photo);
                }
                $centre->setEstActif(true);
                $centre->setDescription(self::CONTROL_DESCRIPTION);
                $updated++;
            }

            $email = sprintf('controle-directeur-%02d@%s', $index + 1, self::CONTROL_EMAIL_DOMAIN);
            $user = $userRepo->findOneBy(['email' => $email]);

            if ($user === null) {
                $user = (new EtablissementManager())
                    ->setEmail($email)
                    ->setNom('Partenaire Contrôle')
                    ->setPrenom('Directeur')
                    ->setEtablissementNom($nom);
                $user->setPassword($this->passwordHasher->hashPassword($user, $controlPassword));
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

        $io->success('Seed de contrôle appliqué : 10 établissements de référence.');
        $io->text(sprintf('%d créés, %d mis à jour.', $created, $updated));
        $io->text(sprintf(
            'Comptes : controle-directeur-01..10@%s (mot de passe généré : %s).',
            self::CONTROL_EMAIL_DOMAIN,
            $controlPassword
        ));
        $io->warning('Contrôle temporaire. Purge obligatoire avant la mise en marché :');
        $io->text('php bin/console app:seed-partenaires-prod --purge --env=prod --no-interaction');

        return Command::SUCCESS;
    }
}
