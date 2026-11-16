<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\AffiliationMedecin;
use App\Entity\AvisPersonnel;
use App\Entity\CentreDeSante;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\EtablissementEquipe;
use App\Entity\ExamenLaboratoire;
use App\Entity\EtablissementManager;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\SignatureNumerique;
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
 * Comptes de démonstration pour un usage en recette uniquement.
 *
 * Idempotent : chaque compte est retrouvé par son e-mail et mis à jour,
 * jamais dupliqué. Garanties de robustesse :
 *
 *  - chaque profil est traité et commité isolément : un échec sur un profil
 *    est journalisé puis le seed continue, il ne peut pas annuler tout le
 *    lot (plus de transaction globale) ;
 *  - les chaînes sont normalisées (trim, longueurs bornées aux contraintes
 *    des colonnes) et les champs nullables explicites sont remis à null
 *    quand ils n'ont pas de valeur (pas de chaîne vide parasite) ;
 *  - un pré-contrôle vérifie que les colonnes `id` de `avis_personnel` et
 *    `dossier_medical` sont bien en identité : si le schéma a été créé par
 *    une vieille révision de `app:repair-schema`, le message indique la
 *    commande de réparation à rejouer au lieu d'échouer en silence.
 *
 * Ce seed n'est jamais appelé par l'entrypoint de production : il est
 * réservé aux démonstrations. Mot de passe commun : `Demo@2026!`.
 */
#[AsCommand(
    name: 'app:seed-demo-personnels',
    description: 'Comptes de démonstration (personnels, médecins, gestionnaire, patients) - idempotent et robuste.',
)]
class SeedDemoPersonnelsCommand extends Command
{
    private const DEMO_PASSWORD = 'Demo@2026!';

    /** Image de démonstration (PNG 1×1) pour les signatures enregistrées. */
    private const SIGNATURE_IMAGE_DEMO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    /**
     * @var array<int, array{email: string, prenom: string, nom: string, type: string, fonction: string, ordre: ?string, photo: string, couverture: string, notes: array<int, int>}>
     */
    private const PROFILS = [
        [
            'email' => 'demo.infirmiere@medisecours.cm',
            'prenom' => 'Aïcha',
            'nom' => 'Ngo Bassong',
            'type' => PersonnelSante::TYPE_INFIRMIER,
            'fonction' => 'Infirmière diplômée d’État - soins généraux',
            'ordre' => 'IDE-CM-2026-0142',
            'photo' => '/images/landing/soins-infirmiere.jpg',
            'couverture' => '/images/landing/hero-equipes.jpg',
            'notes' => [5, 5, 4],
        ],
        [
            'email' => 'demo.aidesoignant@medisecours.cm',
            'prenom' => 'Paul',
            'nom' => 'Mbarga',
            'type' => PersonnelSante::TYPE_AIDE_SOIGNANT,
            'fonction' => 'Aide-soignant - accompagnement et hygiène',
            'ordre' => null,
            'photo' => '/images/landing/soins-kangourou.jpg',
            'couverture' => '/images/landing/hero-soins.jpg',
            'notes' => [5, 4, 4],
        ],
        [
            'email' => 'demo.pharmacienne@medisecours.cm',
            'prenom' => 'Clarisse',
            'nom' => 'Ewane',
            'type' => PersonnelSante::TYPE_PHARMACIEN,
            'fonction' => 'Pharmacienne - dispensation et conseil',
            'ordre' => 'PH-CM-2026-0087',
            'photo' => '/images/landing/soins-laboratoire.jpg',
            'couverture' => '/images/landing/hero-consultation.jpg',
            'notes' => [5, 5, 5],
        ],
        [
            'email' => 'demo.accueil@medisecours.cm',
            'prenom' => 'Jean-Pierre',
            'nom' => 'Fotso',
            'type' => PersonnelSante::TYPE_RECEPTIONNISTE,
            'fonction' => 'Agent d’accueil - admissions et orientation',
            'ordre' => null,
            'photo' => '/images/landing/terrain-centre.jpg',
            'couverture' => '/images/landing/hero-carte.jpg',
            'notes' => [4, 4, 3],
        ],
        [
            'email' => 'demo.ambulancier@medisecours.cm',
            'prenom' => 'Aristide',
            'nom' => 'Nkoulou',
            'type' => PersonnelSante::TYPE_AMBULANCIER,
            'fonction' => 'Ambulancier - transport sanitaire',
            'ordre' => null,
            'photo' => '/images/landing/hero-urgences.jpg',
            'couverture' => '/images/landing/hero-urgences.jpg',
            'notes' => [5, 4, 5],
        ],
        [
            'email' => 'demo.infirmier2@medisecours.cm',
            'prenom' => 'Blaise',
            'nom' => 'Tchoumi',
            'type' => PersonnelSante::TYPE_INFIRMIER,
            'fonction' => 'Infirmier - urgences et soins intensifs',
            'ordre' => 'IDE-CM-2026-0188',
            'photo' => '/images/landing/hero-soins.jpg',
            'couverture' => '/images/landing/terrain-consultation.jpg',
            'notes' => [4, 5, 4],
        ],
        [
            'email' => 'demo.pharmacien2@medisecours.cm',
            'prenom' => 'Éric',
            'nom' => 'Mballa',
            'type' => PersonnelSante::TYPE_PHARMACIEN,
            'fonction' => 'Pharmacien - stock et traçabilité',
            'ordre' => 'PH-CM-2026-0104',
            'photo' => '/images/landing/terrain-yaounde.jpg',
            'couverture' => '/images/landing/hero-carte.jpg',
            'notes' => [4, 4, 5],
        ],
        [
            'email' => 'demo.aidesoignante2@medisecours.cm',
            'prenom' => 'Solange',
            'nom' => 'Abena',
            'type' => PersonnelSante::TYPE_AIDE_SOIGNANT,
            'fonction' => 'Aide-soignante - maternité',
            'ordre' => null,
            'photo' => '/images/landing/soins-kangourou.jpg',
            'couverture' => '/images/landing/hero-equipes.jpg',
            'notes' => [5, 4, 5],
        ],
        [
            'email' => 'demo.sagefemme@medisecours.cm',
            'prenom' => 'Madeleine',
            'nom' => 'Etoundi',
            'type' => PersonnelSante::TYPE_SAGE_FEMME,
            'fonction' => 'Sage-femme diplômée d’État - suivi grossesse et accouchement',
            'ordre' => 'SF-CM-2026-0031',
            'photo' => '/images/landing/soins-kangourou.jpg',
            'couverture' => '/images/landing/hero-equipes.jpg',
            'notes' => [5, 5, 4],
        ],
        [
            'email' => 'demo.labo@medisecours.cm',
            'prenom' => 'Didier',
            'nom' => 'Kuate',
            'type' => PersonnelSante::TYPE_TECHNICIEN_LABO,
            'fonction' => 'Technicien de laboratoire - analyses médicales',
            'ordre' => 'TL-CM-2026-0019',
            'photo' => '/images/landing/soins-laboratoire.jpg',
            'couverture' => '/images/landing/hero-consultation.jpg',
            'notes' => [4, 5, 4],
        ],
        [
            'email' => 'demo.radio@medisecours.cm',
            'prenom' => 'Aminatou',
            'nom' => 'Bello',
            'type' => PersonnelSante::TYPE_MANIPULATEUR_RADIO,
            'fonction' => 'Manipulateur en radiologie - imagerie et radiographie',
            'ordre' => 'MR-CM-2026-0024',
            'photo' => '/images/landing/hero-soins.jpg',
            'couverture' => '/images/landing/hero-carte.jpg',
            'notes' => [4, 4, 5],
        ],
        [
            'email' => 'demo.archiviste@medisecours.cm',
            'prenom' => 'Christelle',
            'nom' => 'Manga',
            'type' => PersonnelSante::TYPE_ARCHIVISTE,
            'fonction' => 'Archiviste - gestion des dossiers médicaux',
            'ordre' => null,
            'photo' => '/images/landing/terrain-centre.jpg',
            'couverture' => '/images/landing/hero-equipes.jpg',
            'notes' => [5, 4, 4],
        ],
    ];

    private const MEDECINS = [
        [
            'email' => 'demo.medecin.generaliste@medisecours.cm',
            'prenom' => 'Roger',
            'nom' => 'Ngono',
            'specialite' => 'Médecine générale',
            'fonction' => 'Médecin généraliste',
            'ordre' => 'MED-CM-2026-1101',
            'photo' => '/images/landing/home-doctor-visit.jpg',
            'couverture' => '/images/landing/hero-consultation.jpg',
        ],
        [
            'email' => 'demo.medecin.cardio@medisecours.cm',
            'prenom' => 'Léa',
            'nom' => 'Fogue',
            'specialite' => 'Cardiologie',
            'fonction' => 'Cardiologue',
            'ordre' => 'MED-CM-2026-1102',
            'photo' => '/images/landing/soins-ophtalmologie.jpg',
            'couverture' => '/images/landing/hero-soins.jpg',
        ],
    ];

    private const COMMENTAIRES = [
        5 => 'Prise en charge remarquable, explications claires et beaucoup d’attention.',
        4 => 'Très bon accueil, soins réalisés avec professionnalisme et douceur.',
        3 => 'Accueil correct, le suivi pourrait être un peu plus rapide.',
    ];

    private const PATIENTS = [
        ['email' => 'demo.patient.mireille@medisecours.cm', 'prenom' => 'Mireille', 'nom' => 'Kamga', 'photo' => '/images/landing/soins-immunization.jpg'],
        ['email' => 'demo.patient.serge@medisecours.cm', 'prenom' => 'Serge', 'nom' => 'Tchoumi', 'photo' => '/images/landing/home-doctor-visit.jpg'],
        ['email' => 'demo.patient.nadege@medisecours.cm', 'prenom' => 'Nadège', 'nom' => 'Abena', 'photo' => '/images/landing/soins-ophtalmologie.jpg'],
    ];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly UserPasswordHasherInterface $passwordHasher,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addOption('centre', null, InputOption::VALUE_REQUIRED, 'Identifiant de l’établissement cible (par défaut : les trois premiers).')
            ->addOption('sans-dossiers', null, InputOption::VALUE_NONE, 'Ne pas créer les dossiers médicaux de démonstration.')
            ->addOption('sans-medecins', null, InputOption::VALUE_NONE, 'Ne pas créer les comptes médecins ni le gestionnaire de démonstration.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);

        $centres = $this->resolveCentres($input->getOption('centre'));
        if ($centres === []) {
            $io->error('Aucun établissement en base. Référencez d’abord un centre de santé réel.');

            return Command::FAILURE;
        }

        $this->assertIdentityColumns($io);

        $patients = $this->seedPatients($io);
        if ($patients === []) {
            $io->warning('Aucun patient de démonstration disponible : les avis et dossiers seront sautés.');
        }

        $sansDossiers = (bool) $input->getOption('sans-dossiers');
        $sansMedecins = (bool) $input->getOption('sans-medecins');

        $echecs = 0;

        // Personnels : isolation par profil
        $personnelStats = ['crees' => 0, 'misAJour' => 0, 'echecs' => 0];
        foreach (self::PROFILS as $index => $profil) {
            try {
                $resultat = $this->seedProfil($profil, $centres[$index % \count($centres)], $patients, $sansDossiers);
                if ($resultat === 'cree') {
                    ++$personnelStats['crees'];
                } elseif ($resultat === 'misAJour') {
                    ++$personnelStats['misAJour'];
                }
                $io->writeln(sprintf('  <info>✓ %s</info> (%s)', $profil['email'], $profil['type']));
            } catch (\Throwable $e) {
                ++$echecs;
                ++$personnelStats['echecs'];
                $io->warning(sprintf('Profil %s ignoré (%s).', $profil['email'], $e->getMessage()));
                $this->em->clear();
                // Recharger les patients après clear pour les profils suivants.
                $patients = $this->reloadPatients();
            }
        }

        // Médecins vérifiés + gestionnaire
        if (!$sansMedecins) {
            foreach (self::MEDECINS as $medecinDef) {
                try {
                    $this->seedMedecin($medecinDef, $centres[0], $patients);
                    $io->writeln(sprintf('  <info>✓ %s</info> (médecin vérifié)', $medecinDef['email']));
                } catch (\Throwable $e) {
                    ++$echecs;
                    $io->warning(sprintf('Médecin %s ignoré (%s).', $medecinDef['email'], $e->getMessage()));
                    $this->em->clear();
                    $patients = $this->reloadPatients();
                }
            }

            try {
                $this->seedGestionnaire($centres[0]);
                $io->writeln('  <info>✓ demo.gestionnaire@medisecours.cm</info> (gestionnaire d’établissement)');
            } catch (\Throwable $e) {
                ++$echecs;
                $io->warning(sprintf('Gestionnaire ignoré (%s).', $e->getMessage()));
                $this->em->clear();
            }
        }

        $io->success(sprintf(
            'Seed terminé : personnels %d créés / %d mis à jour / %d échecs isolés, médecins + gestionnaire %s, patients %d.',
            $personnelStats['crees'],
            $personnelStats['misAJour'],
            $personnelStats['echecs'],
            $sansMedecins ? 'sautés' : 'créés',
            \count($patients)
        ));

        $this->printCredentials($io, $sansMedecins);

        // Le seed est par construction tolérant : les échecs isolés sont
        // journalisés et comptabilisés, l'exécution globale reste un succès
        // tant que les établissements ont été résolus.
        return Command::SUCCESS;
    }

    private function printCredentials(SymfonyStyle $io, bool $sansMedecins): void
    {
        $io->title('Identifiants de connexion (démo, mot de passe commun : '.self::DEMO_PASSWORD.')');

        $lignes = '';
        if (!$sansMedecins) {
            $lignes .= "MÉDECINS (vérifiés, affiliés, /medecin)\n";
            foreach (self::MEDECINS as $medecin) {
                $lignes .= sprintf(" %-40s %s - %s\n", $medecin['email'], self::DEMO_PASSWORD, $medecin['fonction']);
            }
            $lignes .= "GESTIONNAIRE D’ÉTABLISSEMENT (/espace-etablissement)\n";
            $lignes .= sprintf(" %-40s %s - Direction et validation\n", 'demo.gestionnaire@medisecours.cm', self::DEMO_PASSWORD);
        }
        $lignes .= "PERSONNELS (/personnel, tous validés + équipe active)\n";
        foreach (self::PROFILS as $profil) {
            $lignes .= sprintf(" %-40s %s - %s\n", $profil['email'], self::DEMO_PASSWORD, $profil['fonction']);
        }
        $lignes .= "PATIENTS (/patient)\n";
        foreach (self::PATIENTS as $patient) {
            $lignes .= sprintf(" %-40s %s - %s %s\n", $patient['email'], self::DEMO_PASSWORD, $patient['prenom'], $patient['nom']);
        }

        $io->writeln($lignes);
    }

    /**
     * Pré-contrôle de robustesse : les inserts Doctrine (stratégie IDENTITY)
     * exigent des colonnes `id` en identité. Si un vieux schéma les a créées
     * en INT simple, on prévient avec la commande de réparation exacte.
     */
    private function assertIdentityColumns(SymfonyStyle $io): void
    {
        foreach (['avis_personnel', 'dossier_medical'] as $table) {
            try {
                $isIdentity = $this->em->getConnection()->fetchOne(
                    'SELECT is_identity FROM information_schema.columns WHERE table_name = :table AND column_name = :col',
                    ['table' => $table, 'col' => 'id']
                );
                if ($isIdentity === 'NO' || $isIdentity === false) {
                    $io->warning(sprintf(
                        'Colonne %s.id en INT simple : rejouez `php bin/console app:repair-schema` pour la convertir en identité (les inserts échoueraient en 23502).',
                        $table
                    ));
                }
            } catch (\Throwable) {
                // Base inaccessible ou catalogue différent : le seed signalera l'erreur exacte plus bas.
            }
        }
    }

    private function seedProfil(array $profil, CentreDeSante $centre, array $patients, bool $sansDossiers): string
    {
        $email = $this->cleanEmail($profil['email']);
        $personnel = $this->em->getRepository(User::class)->findOneBy(['email' => $email]);

        if ($personnel !== null && !$personnel instanceof PersonnelSante) {
            throw new \RuntimeException('adresse déjà utilisée par un autre type de compte');
        }

        $cree = $personnel === null;
        if ($cree) {
            $personnel = new PersonnelSante();
            $personnel->setEmail($email);
        }

        // Normalisation des chaînes : trim + bornes de longueur des colonnes.
        $personnel
            ->setPrenom($this->short($profil['prenom'], 255))
            ->setNom($this->short($profil['nom'], 255))
            ->setTelephone($this->buildPhone(10_000_000 + abs(crc32($email)) % 89_999_999))
            ->setPassword($this->passwordHasher->hashPassword($personnel, self::DEMO_PASSWORD))
            ->setRoles(['ROLE_USER', 'ROLE_PERSONNEL'])
            ->setEmailVerified(true)
            ->setActif(true)
            ->setBanni(false)
            ->setBanniMotif(null)
            ->setBanniAt(null)
            ->setTypePersonnel($profil['type'])
            ->setFonction($this->short($profil['fonction'], 150))
            ->setNumeroOrdre($profil['ordre'] !== null ? $this->short($profil['ordre'], 60) : null)
            ->setEtablissement($centre)
            ->setStatutValidation(PersonnelSante::VALIDATION_VALIDE)
            ->setValidationMotif(null)
            ->setValidatedAt(new \DateTimeImmutable('-30 days'))
            ->setPhotoProfil($this->safePath($profil['photo']))
            ->setPhotoCouverture($this->safePath($profil['couverture']))
            ->setEstEnLigne((abs(crc32($email)) % 2) === 0)
            ->setDernierePresence(new \DateTimeImmutable('-'.((abs(crc32($email)) % 20) + 1).' hours'));

        $this->em->persist($personnel);
        $this->em->flush();

        $this->linkTeam($personnel, $centre);
        $this->seedAvis($personnel, $patients, $profil['notes'] ?? []);
        $this->seedSignature($personnel, $profil['fonction']);

        if (!$sansDossiers) {
            $dossiers = $this->seedDossiers($personnel, $centre, $patients);
            foreach ($dossiers as $dossier) {
                $this->seedDemoDocument($personnel, $dossier);
            }
            if ($profil['type'] === PersonnelSante::TYPE_TECHNICIEN_LABO) {
                $this->seedExamensLaboratoire($personnel, $dossiers);
            }
        }

        $this->em->flush();

        return $cree ? 'cree' : 'misAJour';
    }

    private function seedMedecin(array $def, CentreDeSante $centre, array $patients): void
    {
        $email = $this->cleanEmail($def['email']);
        $medecin = $this->em->getRepository(User::class)->findOneBy(['email' => $email]);

        if ($medecin !== null && !$medecin instanceof Medecin) {
            throw new \RuntimeException('adresse déjà utilisée par un autre type de compte');
        }

        if ($medecin === null) {
            $medecin = new Medecin();
            $medecin->setEmail($email);
        }

        $planning = [
            ['jour' => 'lundi', 'debut' => '08:00', 'fin' => '17:00'],
            ['jour' => 'mardi', 'debut' => '08:00', 'fin' => '17:00'],
            ['jour' => 'mercredi', 'debut' => '08:00', 'fin' => '13:00'],
            ['jour' => 'jeudi', 'debut' => '08:00', 'fin' => '17:00'],
            ['jour' => 'vendredi', 'debut' => '08:00', 'fin' => '17:00'],
        ];

        $medecin
            ->setPrenom($this->short($def['prenom'], 255))
            ->setNom($this->short($def['nom'], 255))
            ->setTelephone($this->buildPhone(10_000_000 + abs(crc32($email)) % 89_999_999))
            ->setPassword($this->passwordHasher->hashPassword($medecin, self::DEMO_PASSWORD))
            ->setRoles(['ROLE_USER'])
            ->setEmailVerified(true)
            ->setActif(true)
            ->setSpecialite($this->short($def['specialite'], 255))
            ->setNumeroOrdre($this->short($def['ordre'], 100))
            ->setEstValide(true)
            ->setDisponibilites($planning)
            ->setDisponibilitesTexte('Lun-Ven 08:00-17:00, Mer 08:00-13:00')
            ->setPhotoProfil($this->safePath($def['photo']))
            ->setPhotoCouverture($this->safePath($def['couverture']))
            ->setEstEnLigne(true)
            ->setDernierePresence(new \DateTimeImmutable('-1 hours'));

        $this->em->persist($medecin);
        $this->em->flush();

        $affiliation = $this->em->getRepository(AffiliationMedecin::class)->findOneBy([
            'medecin' => $medecin,
            'etablissement' => $centre,
        ]);
        if ($affiliation === null) {
            $affiliation = (new AffiliationMedecin())
                ->setMedecin($medecin)
                ->setEtablissement($centre)
                ->setCreatedBy($medecin);
            $this->em->persist($affiliation);
        }
        $affiliation
            ->setFonction($this->short($def['fonction'], 255))
            ->setPlanning($planning)
            ->setTeleconsultation(true)
            ->setStatut('ACCEPTEE')
            ->setUpdatedAt(new \DateTimeImmutable());

        $this->linkMedecinTeam($medecin, $centre);
        $this->seedSignature($medecin, 'Dr');

        // Dossier de suivi démo : la consultation rattachée au dossier
        // incrémente le compteur de visites, via le même circuit réel que
        // ConsultationProcessor (ici simplifié, sans email ni SOS).
        if ($patients !== []) {
            $dossier = $this->em->getRepository(DossierMedical::class)->findOneBy([
                'centre' => $centre,
                'patient' => $patients[0],
            ]);
            if ($dossier !== null) {
                $dossier
                    ->setNombreVisites(max($dossier->getNombreVisites(), 3))
                    ->setDerniereVisiteAt(new \DateTimeImmutable('-2 days'));
            }
        }

        $this->em->flush();
    }

    private function seedGestionnaire(CentreDeSante $centre): void
    {
        $email = 'demo.gestionnaire@medisecours.cm';
        $manager = $this->em->getRepository(User::class)->findOneBy(['email' => $email]);

        if ($manager !== null && !$manager instanceof EtablissementManager) {
            throw new \RuntimeException('adresse déjà utilisée par un autre type de compte');
        }

        if ($manager === null) {
            $manager = new EtablissementManager();
            $manager->setEmail($email);
        }

        $manager
            ->setPrenom('Nadia')
            ->setNom('Etoa')
            ->setTelephone($this->buildPhone(62_000_000))
            ->setPassword($this->passwordHasher->hashPassword($manager, self::DEMO_PASSWORD))
            ->setRoles(['ROLE_USER'])
            ->setEmailVerified(true)
            ->setActif(true)
            ->setEtablissementNom($this->short($centre->getNom(), 255))
            ->setFonction('Gestionnaire d’établissement')
            ->setPhotoProfil('/images/landing/hero-equipes.jpg');

        $this->em->persist($manager);
        $this->em->flush();

        $membre = $this->em->getRepository(EtablissementEquipe::class)->findOneBy([
            'etablissement' => $centre,
            'user' => $manager,
        ]);
        if ($membre === null) {
            $membre = (new EtablissementEquipe())
                ->setEtablissement($centre)
                ->setUser($manager)
                ->setInvitePar($manager);
            $this->em->persist($membre);
        }
        $membre
            ->setRole('DIRECTEUR')
            ->setStatut('ACTIF')
            ->setUpdatedAt(new \DateTimeImmutable());

        $this->seedSignature($manager, 'Gestionnaire');
        $this->em->flush();
    }

    private function linkTeam(PersonnelSante $personnel, CentreDeSante $centre): void
    {
        $membre = $this->em->getRepository(EtablissementEquipe::class)->findOneBy([
            'etablissement' => $centre,
            'user' => $personnel,
        ]);

        if ($membre === null) {
            $membre = new EtablissementEquipe();
            $membre
                ->setEtablissement($centre)
                ->setUser($personnel)
                ->setInvitePar($personnel);
            $this->em->persist($membre);
        }

        $membre
            ->setRole(PersonnelSante::ROLE_EQUIPE_MAP[$personnel->getTypePersonnel()] ?? 'LECTURE')
            ->setStatut('ACTIF')
            ->setUpdatedAt(new \DateTimeImmutable());
    }

    private function linkMedecinTeam(Medecin $medecin, CentreDeSante $centre): void
    {
        $membre = $this->em->getRepository(EtablissementEquipe::class)->findOneBy([
            'etablissement' => $centre,
            'user' => $medecin,
        ]);

        if ($membre === null) {
            $membre = (new EtablissementEquipe())
                ->setEtablissement($centre)
                ->setUser($medecin)
                ->setInvitePar($medecin);
            $this->em->persist($membre);
        }

        $membre
            ->setRole('MEDECIN')
            ->setStatut('ACTIF')
            ->setUpdatedAt(new \DateTimeImmutable());
    }

    /**
     * @param Patient[] $patients
     * @param int[]     $notes
     */
    private function seedAvis(PersonnelSante $personnel, array $patients, array $notes): void
    {
        foreach ($notes as $index => $note) {
            if (!isset($patients[$index])) {
                continue;
            }

            $avis = $this->em->getRepository(AvisPersonnel::class)->findOneBy([
                'personnel' => $personnel,
                'patient' => $patients[$index],
            ]);

            if ($avis === null) {
                $avis = new AvisPersonnel();
                $avis
                    ->setPersonnel($personnel)
                    ->setPatient($patients[$index])
                    ->setCreatedAt(new \DateTimeImmutable(sprintf('-%d days', ($index + 1) * 4)));
                $this->em->persist($avis);
            }

            $avis
                ->setNote($note)
                ->setCommentaire(self::COMMENTAIRES[$note] ?? self::COMMENTAIRES[4])
                ->setStatut(AvisPersonnel::STATUT_PUBLIE)
                ->setSignale(false)
                ->setUpdatedAt(new \DateTimeImmutable());
        }

        $this->em->flush();
        $avisRepository = $this->em->getRepository(AvisPersonnel::class);
        $personnel
            ->setTotalAvis($avisRepository->countPublished($personnel))
            ->setNoteMoyenne(round($avisRepository->getNoteMoyenne($personnel), 2));
    }

    /**
     * Crée ou met à jour un dossier par patient pour alimenter les tableaux
     * de bord et la démo du circuit complet (accueil → constantes → notes →
     * document signé), sans toucher aux consultations réelles.
     *
     * @param Patient[] $patients
     * @return DossierMedical[]
     */
    private function seedDossiers(PersonnelSante $personnel, CentreDeSante $centre, array $patients): array
    {
        $dossiers = [];
        foreach ($patients as $position => $patient) {
            $dossier = $this->em->getRepository(DossierMedical::class)->findOneBy([
                'centre' => $centre,
                'patient' => $patient,
            ]);

            if ($dossier === null) {
                $dossier = (new DossierMedical())
                    ->setCentre($centre)
                    ->setPatient($patient)
                    ->setOpenedBy($personnel);
                $this->em->persist($dossier);
                $this->em->flush();
            }

            $clos = ($position + abs(crc32($personnel->getEmail() ?? ''))) % 3 === 0;
            $visites = 1 + (($position + 2) % 5);
            $derniereVisite = new \DateTimeImmutable(sprintf('-%d days', ($position + 1) % 9));

            $dossier
                ->setStatut($clos ? DossierMedical::STATUT_CLOS : DossierMedical::STATUT_OUVERT)
                ->setNombreVisites($visites)
                ->setDerniereVisiteAt($derniereVisite)
                ->setClosedAt($clos ? $derniereVisite : null);

            $dossiers[] = $dossier;
        }

        $this->em->flush();

        return $dossiers;
    }

    /**
     * Trois bulletins de démonstration couvrent les étapes du circuit :
     * une demande qui attend le prélèvement, un bulletin à valider avec
     * résultats structurés, et un bulletin publié au dossier.
     *
     * @param DossierMedical[] $dossiers
     */
    private function seedExamensLaboratoire(PersonnelSante $technicien, array $dossiers): void
    {
        if (\count($dossiers) < 3) {
            return;
        }

        $centre = $technicien->getEtablissement();
        if ($centre === null) {
            return;
        }

        $modeles = [
            [
                'suffixe' => 'DEMANDE',
                'dossier' => $dossiers[0],
                'type' => 'HEMATOLOGIE',
                'libelle' => 'Numération formule sanguine',
                'priorite' => ExamenLaboratoire::PRIORITE_NORMALE,
                'statut' => ExamenLaboratoire::STATUT_DEMANDE,
                'resultats' => null,
                'conclusion' => null,
                'prelevementAt' => null,
                'resultatAt' => null,
                'valideAt' => null,
                'publieAt' => null,
            ],
            [
                'suffixe' => 'AVALIDER',
                'dossier' => $dossiers[1],
                'type' => 'BIOCHIMIE',
                'libelle' => 'Bilan lipidique et glycémie à jeun',
                'priorite' => ExamenLaboratoire::PRIORITE_URGENTE,
                'statut' => ExamenLaboratoire::STATUT_A_VALIDER,
                'resultats' => [
                    ['code' => 'GLY', 'libelle' => 'Glycémie à jeun', 'valeur' => '1,12', 'unite' => 'g/L', 'reference' => '0,70 - 1,10', 'interpretation' => 'HAUT'],
                    ['code' => 'CHOL', 'libelle' => 'Cholestérol total', 'valeur' => '1,78', 'unite' => 'g/L', 'reference' => '< 2,00', 'interpretation' => 'NORMAL'],
                    ['code' => 'HDL', 'libelle' => 'Cholestérol HDL', 'valeur' => '0,52', 'unite' => 'g/L', 'reference' => '> 0,40', 'interpretation' => 'NORMAL'],
                    ['code' => 'LDL', 'libelle' => 'Cholestérol LDL', 'valeur' => '1,06', 'unite' => 'g/L', 'reference' => '< 1,60', 'interpretation' => 'NORMAL'],
                ],
                'conclusion' => 'Glycémie légèrement supérieure à la norme. Contrôle recommandé à jeun dans trois mois.',
                'prelevementAt' => new \DateTimeImmutable('-1 day 08:15'),
                'resultatAt' => new \DateTimeImmutable('-4 hours'),
                'valideAt' => null,
                'publieAt' => null,
            ],
            [
                'suffixe' => 'PUBLIE',
                'dossier' => $dossiers[2],
                'type' => 'SEROLOGIE',
                'libelle' => 'Sérologie hépatite B',
                'priorite' => ExamenLaboratoire::PRIORITE_NORMALE,
                'statut' => ExamenLaboratoire::STATUT_PUBLIE,
                'resultats' => [
                    ['code' => 'HBSAG', 'libelle' => 'Antigène HBs', 'valeur' => 'Négatif', 'unite' => '', 'reference' => 'Négatif', 'interpretation' => 'NORMAL'],
                    ['code' => 'ANTIHBS', 'libelle' => 'Anticorps anti-HBs', 'valeur' => 'Positif', 'unite' => 'mUI/mL', 'reference' => '> 10', 'interpretation' => 'NORMAL'],
                ],
                'conclusion' => 'Profil immunitaire protecteur. Aucune hépatite B active détectée.',
                'prelevementAt' => new \DateTimeImmutable('-3 days 09:40'),
                'resultatAt' => new \DateTimeImmutable('-3 days 14:10'),
                'valideAt' => new \DateTimeImmutable('-2 days 10:05'),
                'publieAt' => new \DateTimeImmutable('-2 days 10:06'),
            ],
        ];

        foreach ($modeles as $modele) {
            $numero = 'LAB-DEMO-'.$modele['suffixe'];
            if ($this->em->getRepository(ExamenLaboratoire::class)->findOneBy(['numero' => $numero]) !== null) {
                continue;
            }

            /** @var DossierMedical $dossier */
            $dossier = $modele['dossier'];
            $examen = (new ExamenLaboratoire())
                ->setNumero($numero)
                ->setDossier($dossier)
                ->setPatient($dossier->getPatient())
                ->setCentre($centre)
                ->setDemandePar($technicien)
                ->setTechnicien($modele['statut'] === ExamenLaboratoire::STATUT_DEMANDE ? null : $technicien)
                ->setTypeExamen($modele['type'])
                ->setLibelle($modele['libelle'])
                ->setPriorite($modele['priorite'])
                ->setStatut($modele['statut'])
                ->setResultats($modele['resultats'])
                ->setConclusion($modele['conclusion'])
                ->setPrelevementAt($modele['prelevementAt'])
                ->setResultatAt($modele['resultatAt'])
                ->setValideAt($modele['valideAt'])
                ->setPublieAt($modele['publieAt']);

            if ($modele['valideAt'] !== null) {
                $examen
                    ->setValidePar($technicien)
                    ->setSignatureHash(hash('sha256', 'demo-labo|'.$numero.'|'.$dossier->getId()))
                    ->setCachetUrl($centre->getCachetUrl());
            }

            $this->em->persist($examen);

            if ($modele['statut'] === ExamenLaboratoire::STATUT_PUBLIE) {
                $this->em->persist((new DossierEvenement())
                    ->setDossier($dossier)
                    ->setPatient($dossier->getPatient())
                    ->setCentre($centre)
                    ->setType(DossierEvenement::TYPE_LABO)
                    ->setTitre('Résultat de laboratoire : '.$modele['libelle'])
                    ->setDetails([
                        'numero' => $numero,
                        'phase' => 'PUBLIE',
                        'typeExamen' => $modele['type'],
                        'resultats' => $modele['resultats'],
                        'conclusion' => $modele['conclusion'],
                        'validePar' => trim(($technicien->getNom() ?? '').' '.($technicien->getPrenom() ?? '')),
                    ])
                    ->setAuteur($technicien)
                    ->setSignatureHash($examen->getSignatureHash())
                    ->setCachetUrl($examen->getCachetUrl()));
            }
        }

        $this->em->flush();
    }

    /**
     * Un document officiel signé + cacheté par dossier permet de démontrer
     * immédiatement l'émission, le PDF cacheté et la non-répudiation.
     */
    private function seedDemoDocument(PersonnelSante $personnel, DossierMedical $dossier): void
    {
        $existant = $this->em->getRepository(DossierEvenement::class)->findOneBy([
            'dossier' => $dossier,
            'type' => DossierEvenement::TYPE_DOCUMENT,
        ]);
        if ($existant !== null) {
            return;
        }

        $centre = $dossier->getCentre();
        $reference = 'DOC-DEMO-'.strtoupper(substr(hash('sha256', (string) $dossier->getId().'|'.$personnel->getEmail()), 0, 8));
        $empreinte = hash('sha256', 'demo|'.$dossier->getId().'|'.$personnel->getId().'|'.$reference);

        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($centre)
            ->setType(DossierEvenement::TYPE_DOCUMENT)
            ->setTitre('Certificat médical - '.$reference)
            ->setDetails([
                'kind' => 'CERTIFICAT_MEDICAL',
                'reference' => $reference,
                'contenu' => 'Document de démonstration : le patient a été examiné au sein de l’établissement et son état est compatible avec la reprise de ses activités habituelles. Ce certificat est émis à titre de démonstration du circuit des documents signés.',
                'signatureHash' => $empreinte,
            ])
            ->setAuteur($personnel)
            ->setSignatureHash($empreinte)
            ->setCachetUrl($centre?->getCachetUrl()));

        $this->em->flush();
    }

    /**
     * Signature numérique de démonstration : pré-remplit les pads des
     * actes (soins, documents, clôtures) pour tester la non-répudiation
     * sans saisir de signature à chaque fois.
     */
    private function seedSignature(User $user, string $grade): void
    {
        $actuelle = $this->em->getRepository(SignatureNumerique::class)->findOneActiveByUser($user);
        if ($actuelle !== null) {
            return;
        }

        $image = self::demoSignatureImage($user);

        $this->em->persist((new SignatureNumerique())
            ->setUtilisateur($user)
            ->setImageData($image)
            ->setHashSha256(hash('sha256', $image))
            ->setGrade($this->short($grade, 120))
            ->setSignedAt(new \DateTimeImmutable())
            ->setEstActive(true));
    }

    /**
     * Image de signature de démonstration DISTINCTE par utilisateur :
     * un paraphe déterministe dérivé de l'identifiant (courbe pseudo-aléatoire
     * lissée + initiales) évite de recopier la même signature sur tous les
     * profils du jeu de données de démo. GD étant optionnel, le repli reste
     * le PNG constant historique.
     */
    private static function demoSignatureImage(User $user): string
    {
        if (!function_exists('imagecreatetruecolor')) {
            return self::SIGNATURE_IMAGE_DEMO;
        }

        $seed = crc32(((string) $user->getId()).'|'.(string) $user->getEmail());
        mt_srand($seed);

        $width = 280;
        $height = 96;
        $image = imagecreatetruecolor($width, $height);
        imagesavealpha($image, true);
        $transparent = imagecolorallocatealpha($image, 0, 0, 0, 127);
        imagefill($image, 0, 0, $transparent);

        $palettes = [
            [30, 58, 95],
            [23, 74, 107],
            [17, 115, 90],
            [88, 28, 135],
            [127, 29, 29],
            [21, 94, 117],
        ];
        [$r, $g, $b] = $palettes[$seed % count($palettes)];
        $ink = imagecolorallocate($image, $r, $g, $b);

        // Paraphe : polyligne lissée pseudo-aléatoire mais déterministe.
        $points = [];
        $x = 14 + ($seed % 14);
        $y = 56 + ($seed % 10) - 5;
        $points[] = [$x, $y];
        for ($i = 0; $i < 5; $i++) {
            $x += 34 + mt_rand(-8, 14);
            $y = 18 + mt_rand(0, 52);
            $points[] = [min($x, $width - 84), $y];
        }
        for ($i = 1; $i < count($points); $i++) {
            [$x1, $y1] = $points[$i - 1];
            [$x2, $y2] = $points[$i];
            for ($d = -1; $d <= 1; $d++) {
                imageline($image, $x1, $y1 + $d, $x2, $y2 + $d, $ink);
                imageline($image, $x1, $y1 + $d - 1, $x2, $y2 + $d - 1, $ink);
            }
        }
        // Trait croisé de fin de paraphe.
        imageline($image, $width - 96, 74, $width - 18, 22, $ink);
        imageline($image, $width - 92, 30, $width - 34, 68, $ink);

        // Initiales du signataire.
        $initials = mb_strtoupper(mb_substr((string) $user->getPrenom(), 0, 1).mb_substr((string) $user->getNom(), 0, 1));
        if ($initials !== '') {
            imagestring($image, 5, $width - 78, 40, $initials, $ink);
        }

        ob_start();
        imagepng($image);
        $binary = (string) ob_get_clean();
        imagedestroy($image);
        mt_srand();

        return 'data:image/png;base64,'.base64_encode($binary);
    }

    /**
     * @return CentreDeSante[]
     */
    private function resolveCentres(?string $centreOption): array
    {
        if ($centreOption !== null && trim($centreOption) !== '') {
            $centre = $this->em->getRepository(CentreDeSante::class)->find((int) $centreOption);

            return $centre ? [$centre] : [];
        }

        return $this->em->getRepository(CentreDeSante::class)
            ->createQueryBuilder('c')
            ->orderBy('c.id', 'ASC')
            ->setMaxResults(3)
            ->getQuery()
            ->getResult();
    }

    /**
     * @return Patient[]
     */
    private function seedPatients(SymfonyStyle $io): array
    {
        $patients = [];
        foreach (self::PATIENTS as $index => $definition) {
            // Journalisation par patient : un patient problématique ne doit
            // pas bloquer les suivants.
            try {
                $patient = $this->em->getRepository(User::class)->findOneBy(['email' => $definition['email']]);
                if ($patient !== null && !$patient instanceof Patient) {
                    $io->warning('Le compte patient de démonstration '.$definition['email'].' existe avec un autre type : ignoré.');
                    continue;
                }
                if ($patient === null) {
                    $patient = new Patient();
                    $patient->setEmail($definition['email']);
                }

                $patient
                    ->setPrenom($this->short($definition['prenom'], 255))
                    ->setNom($this->short($definition['nom'], 255))
                    ->setTelephone($this->buildPhone(90_000_000 + $index * 1_111_111))
                    ->setPassword($this->passwordHasher->hashPassword($patient, self::DEMO_PASSWORD))
                    ->setRoles(['ROLE_USER', 'ROLE_PATIENT'])
                    ->setEmailVerified(true)
                    ->setActif(true)
                    ->setPhotoProfil($this->safePath($definition['photo']));

                $this->em->persist($patient);
                $this->em->flush();
                $patients[] = $patient;
            } catch (\Throwable $e) {
                $io->warning('Patient de démonstration '.$definition['email'].' ignoré ('.$e->getMessage().').');
                $this->em->clear();
            }
        }

        return $patients;
    }

    /**
     * Recharge les patients après un clear() (échec isolé d'un profil).
     *
     * @return Patient[]
     */
    private function reloadPatients(): array
    {
        $patients = [];
        foreach (self::PATIENTS as $definition) {
            $patient = $this->em->getRepository(User::class)->findOneBy(['email' => $definition['email']]);
            if ($patient instanceof Patient) {
                $patients[] = $patient;
            }
        }

        return $patients;
    }

    private function cleanEmail(string $email): string
    {
        return mb_strtolower(trim($email));
    }

    private function short(?string $value, int $max): string
    {
        return mb_substr(trim((string) $value), 0, $max);
    }

    private function safePath(string $path): string
    {
        return trim($path) !== '' ? trim($path) : '/images/landing/terrain-centre.jpg';
    }

    /** Téléphone camerounais toujours valide dans le seed. */
    private function buildPhone(int $suite): string
    {
        return '+237 6'.str_pad((string) $suite, 8, '0', STR_PAD_LEFT);
    }
}
