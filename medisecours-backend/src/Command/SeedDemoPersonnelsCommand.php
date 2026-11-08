<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\AvisPersonnel;
use App\Entity\CentreDeSante;
use App\Entity\DossierMedical;
use App\Entity\EtablissementEquipe;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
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
 * Profils de démonstration pour l'espace personnel de santé.
 *
 * Le commandement est strictement idempotent : chaque compte est retrouvé par
 * son adresse e-mail et mis à jour, jamais dupliqué. Il est prévu pour les
 * environnements de recette et de démonstration ; il n'est jamais appelé par
 * l'entrypoint de production. Les identifiants générés sont affichés à la fin
 * pour permettre de vérifier chaque poste (accueil, soins, pharmacie,
 * ambulance) et le profil public noté par les patients.
 */
#[AsCommand(
    name: 'app:seed-demo-personnels',
    description: 'Crée des profils de démonstration riches pour les personnels de santé (idempotent).',
)]
class SeedDemoPersonnelsCommand extends Command
{
    /** Mot de passe commun aux comptes de démonstration. */
    private const DEMO_PASSWORD = 'Demo@2026!';

    /**
     * Profils : e-mail, prénom, nom, type, fonction, numéro d'ordre, photo,
     * couverture et notes reçues (1 à 5) pour les avis de démonstration.
     *
     * @var array<int, array{email: string, prenom: string, nom: string, type: string, fonction: string, ordre: ?string, photo: string, couverture: string, notes: array<int, int>}>
     */
    private const PROFILS = [
        [
            'email' => 'demo.infirmiere@medisecours.cm',
            'prenom' => 'Aïcha',
            'nom' => 'Ngo Bassong',
            'type' => PersonnelSante::TYPE_INFIRMIER,
            'fonction' => 'Infirmière diplômée d’État — soins généraux',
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
            'fonction' => 'Aide-soignant — accompagnement et hygiène',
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
            'fonction' => 'Pharmacienne — dispensation et conseil',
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
            'fonction' => 'Agent d’accueil — admissions et orientation',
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
            'fonction' => 'Ambulancier — transport sanitaire',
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
            'fonction' => 'Infirmier — urgences et soins intensifs',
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
            'fonction' => 'Pharmacien — stock et traçabilité',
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
            'fonction' => 'Aide-soignante — maternité',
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
            'fonction' => 'Sage-femme diplômée d’État — suivi grossesse et accouchement',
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
            'fonction' => 'Technicien de laboratoire — analyses médicales',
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
            'fonction' => 'Manipulateur en radiologie — imagerie et radiographie',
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
            'fonction' => 'Archiviste — gestion des dossiers médicaux',
            'ordre' => null,
            'photo' => '/images/landing/terrain-centre.jpg',
            'couverture' => '/images/landing/hero-equipes.jpg',
            'notes' => [5, 4, 4],
        ],
    ];

    /** Avis de démonstration (auteur, note, commentaire). */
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
            ->addOption('sans-dossiers', null, InputOption::VALUE_NONE, 'Ne pas créer les dossiers médicaux de démonstration.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);

        $centres = $this->resolveCentres($input->getOption('centre'));
        if ($centres === []) {
            $io->error('Aucun établissement en base. Référencez d’abord un centre de santé réel.');

            return Command::FAILURE;
        }

        $patients = $this->seedPatients($io);

        $this->em->beginTransaction();
        try {
            $crees = 0;
            $misAJour = 0;
            $personnels = [];

            foreach (self::PROFILS as $index => $profil) {
                $centre = $centres[$index % count($centres)];
                $personnel = $this->em->getRepository(User::class)->findOneBy(['email' => $profil['email']]);

                if ($personnel !== null && !$personnel instanceof PersonnelSante) {
                    $io->warning(sprintf(
                        'L’adresse %s appartient à un autre type de compte : profil ignoré.',
                        $profil['email']
                    ));
                    continue;
                }

                $nouveau = $personnel === null;
                if ($nouveau) {
                    $personnel = new PersonnelSante();
                    $personnel->setEmail($profil['email']);
                    ++$crees;
                } else {
                    ++$misAJour;
                }

                $personnel
                    ->setPrenom($profil['prenom'])
                    ->setNom($profil['nom'])
                    ->setTelephone('+237 6'.str_pad((string) (10_000_000 + $index * 1_111_111), 8, '0', STR_PAD_LEFT))
                    ->setPassword($this->passwordHasher->hashPassword($personnel, self::DEMO_PASSWORD))
                    ->setRoles(['ROLE_USER', 'ROLE_PERSONNEL'])
                    ->setEmailVerified(true)
                    ->setActif(true)
                    ->setBanni(false)
                    ->setBanniMotif(null)
                    ->setBanniAt(null)
                    ->setTypePersonnel($profil['type'])
                    ->setFonction($profil['fonction'])
                    ->setNumeroOrdre($profil['ordre'])
                    ->setEtablissement($centre)
                    ->setStatutValidation(PersonnelSante::VALIDATION_VALIDE)
                    ->setValidationMotif(null)
                    ->setValidatedAt(new \DateTimeImmutable('-30 days'))
                    ->setPhotoProfil($profil['photo'])
                    ->setPhotoCouverture($profil['couverture'])
                    ->setEstEnLigne($index % 2 === 0)
                    ->setDernierePresence(new \DateTimeImmutable('-'.($index + 1).' hours'));

                $this->em->persist($personnel);
                $this->em->flush();

                $this->linkTeam($personnel, $centre);
                $this->seedAvis($personnel, $patients, $profil['notes']);

                if (!$input->getOption('sans-dossiers')) {
                    $this->seedDossiers($personnel, $centre, $patients, $index);
                }

                $personnels[] = $personnel;
            }

            $this->em->flush();
            $this->em->commit();
        } catch (\Throwable $e) {
            $this->em->rollback();
            $io->error('Échec du seed, transaction annulée : '.$e->getMessage());

            return Command::FAILURE;
        }

        $io->success(sprintf(
            'Profils de démonstration prêts : %d créé(s), %d mis à jour, %d patient(s) de démonstration.',
            $crees,
            $misAJour,
            count($patients)
        ));
        $io->listing([
            'Connexion : <info>demo.infirmiere@medisecours.cm</info> / <info>'.self::DEMO_PASSWORD.'</info>',
            'Autres comptes : demo.aidesoignant@, demo.pharmacienne@, demo.accueil@, demo.ambulancier@, demo.infirmier2@, demo.pharmacien2@, demo.aidesoignante2@, demo.sagefemme@, demo.labo@, demo.radio@, demo.archiviste@ (même mot de passe)',
            'Les profils sont validés, rattachés à un établissement et publiés dans /personnels.',
        ]);

        return Command::SUCCESS;
    }

    /**
     * @return CentreDeSante[]
     */
    private function resolveCentres(?string $centreOption): array
    {
        if ($centreOption !== null && $centreOption !== '') {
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
                ->setPrenom($definition['prenom'])
                ->setNom($definition['nom'])
                ->setTelephone('+237 6'.str_pad((string) (90_000_000 + $index * 1_111_111), 8, '0', STR_PAD_LEFT))
                ->setPassword($this->passwordHasher->hashPassword($patient, self::DEMO_PASSWORD))
                ->setRoles(['ROLE_USER', 'ROLE_PATIENT'])
                ->setEmailVerified(true)
                ->setActif(true)
                ->setPhotoProfil($definition['photo']);

            $this->em->persist($patient);
            $patients[] = $patient;
        }

        $this->em->flush();

        return $patients;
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
                ->setStatut('ACTIF')
                ->setRole(PersonnelSante::ROLE_EQUIPE_MAP[$personnel->getTypePersonnel()] ?? 'LECTURE');
            $this->em->persist($membre);
        } elseif ($membre->getStatut() !== 'ACTIF') {
            $membre->setStatut('ACTIF');
        }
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

        // Les agrégats reflètent tous les avis publiés du soignant (y compris
        // ceux laissés par de vrais patients), pas seulement le jeu de
        // démonstration : un second passage ne fausse jamais la note affichée.
        $this->em->flush();
        $avisRepository = $this->em->getRepository(AvisPersonnel::class);
        $personnel
            ->setTotalAvis($avisRepository->countPublished($personnel))
            ->setNoteMoyenne(round($avisRepository->getNoteMoyenne($personnel), 2));
    }

    /**
     * Crée un dossier par patient pour alimenter les tableaux de bord
     * (répartition ouverts/clos, nombre de visites) sans toucher aux
     * consultations réelles.
     *
     * @param Patient[] $patients
     */
    private function seedDossiers(PersonnelSante $personnel, CentreDeSante $centre, array $patients, int $index): void
    {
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
            }

            $clos = ($position + $index) % 3 === 0;
            $visites = 1 + (($position + $index) % 5);
            $derniereVisite = new \DateTimeImmutable(sprintf('-%d days', ($position + $index) % 9));

            $dossier
                ->setStatut($clos ? DossierMedical::STATUT_CLOS : DossierMedical::STATUT_OUVERT)
                ->setNombreVisites($visites)
                ->setDerniereVisiteAt($derniereVisite)
                ->setClosedAt($clos ? $derniereVisite : null);
        }
    }
}
