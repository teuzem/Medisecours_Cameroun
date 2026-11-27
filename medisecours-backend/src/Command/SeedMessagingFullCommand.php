<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\Admin;
use App\Entity\AffiliationMedecin;
use App\Entity\Call;
use App\Entity\CentreDeSante;
use App\Entity\Consultation;
use App\Entity\Conversation;
use App\Entity\ConversationParticipant;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\EtablissementEquipe;
use App\Entity\EtablissementManager;
use App\Entity\Medecin;
use App\Entity\Message;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\PollVote;
use App\Entity\Reaction;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

/** Jeu de données réaliste pour tester toute la messagerie MediSecours+. */
#[AsCommand(name: 'app:seed-messaging-full', description: 'Seed complet de la messagerie (Centre Pasteur, profils, soins, conversations)')]
class SeedMessagingFullCommand extends Command
{
    private const DOMAIN = '@seed.medisecours.local';
    private const PASSWORD = 'Seed@2026!';
    private const MARK = 'SEED-MSG-2026';

    private int $messagesCreated = 0;

    /** Domaine autorisé par le portail d'administration (voir app.admin_email_domain). */
    private function adminEmail(): string
    {
        $domain = strtolower(trim((string) ($_ENV['ADMIN_EMAIL_DOMAIN'] ?? '')));
        if ($domain === '') { $domain = 'medisecours.batirlepays.com'; }

        return 'admin.seed@' . $domain;
    }

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly UserPasswordHasherInterface $hasher,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addOption('purge', null, InputOption::VALUE_NONE, 'Supprime uniquement les données de ce seed')
            ->addOption('force', null, InputOption::VALUE_NONE, 'Autorise le seed en environnement de production')
            ->addOption('skip-messages', null, InputOption::VALUE_NONE, 'Crée seulement les profils et les soins');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $env = $_SERVER['APP_ENV'] ?? 'dev';
        if ($env === 'prod' && !$input->getOption('force')) {
            $output->writeln('<error>En production, ajoutez --force pour lancer ce seed.</error>');
            return Command::FAILURE;
        }
        if ($input->getOption('purge')) { return $this->purge($output); }

        $output->writeln('<info>Seed messagerie — environnement ' . $env . '</info>');
        $centre = $this->seedCentre($output);
        $this->seedAdmin($output);
        $manager = $this->seedManager($centre, $output);
        $doctors = $this->seedDoctors($centre, $output);
        $staff = $this->seedStaff($centre, $output);
        $patients = $this->seedPatients($centre, $doctors, $staff, $output);
        if (!$input->getOption('skip-messages')) {
            $this->seedMessaging($centre, $doctors, $staff, $patients, $output);
        }
        $this->em->flush();
        $output->writeln(sprintf('<info>Seed terminé : 1 centre, 1 admin, 1 manager, %d médecins, %d personnels, %d patients.</info>', count($doctors), count($staff), count($patients)));
        $output->writeln('<comment>Mot de passe de tous les comptes : ' . self::PASSWORD . '</comment>');
        return Command::SUCCESS;
    }

    private function seedCentre(OutputInterface $output): CentreDeSante
    {
        $nom = 'Centre Pasteur du Cameroun';
        $centre = $this->em->getRepository(CentreDeSante::class)->findOneBy(['nom' => $nom]);
        $created = false;
        if (!$centre instanceof CentreDeSante) { $centre = new CentreDeSante(); $centre->setNom($nom); $created = true; }
        $centre->setType('laboratoire')
            ->setAdresse('451 rue 2005, Yaoundé 2 (Messa)')
            ->setVille('Yaoundé')->setRegion('Centre')->setQuartier('Messa')
            ->setLatitude(3.87213)->setLongitude(11.51142)
            ->setTelephone('+237691819685')->setEmail('cpc@pasteur-yaounde.org')
            ->setSiteWeb('https://www.pasteur-yaounde.org/')
            ->setHoraires('Lundi–Dimanche : ouvert 24h/24')->setUrgences24h(true)
            ->setStatut('public')->setEstActif(true)
            ->setSpecialites(['Analyses médicales', 'Recherche biomédicale', 'Vaccination', 'Sérologie', 'Parasitologie'])
            ->setServices(['Service Express 24h/24', 'Centre de prélèvement de Ngousso', 'Analyses de biologie médicale', 'Vaccination'])
            ->setLangues(['Français', 'Anglais'])
            ->setDescription(self::MARK . ' — Centre Pasteur du Cameroun, siège de Yaoundé-Messa. Données publiques Google Maps et site officiel (pasteur-yaounde.org).')
            ->setVerificationStatut('VERIFIE')->setSource('google_places')->setLastSyncedAt(new \DateTimeImmutable());
        $this->em->persist($centre);
        $output->writeln($created ? '<info>Centre Pasteur créé.</info>' : '<info>Centre Pasteur mis à jour.</info>');
        return $centre;
    }

    private function seedAdmin(OutputInterface $output): Admin
    {
        $email = $this->adminEmail();
        $admin = $this->em->getRepository(User::class)->findOneBy(['email' => $email]);
        if (!$admin instanceof Admin) {
            $admin = new Admin();
            $admin->setEmail($email)->setNom('Administrateur')->setPrenom('Plateforme')
                ->setRoles(['ROLE_ADMIN', 'ROLE_SUPER_ADMIN', 'ROLE_USER'])
                ->setPassword($this->hasher->hashPassword($admin, self::PASSWORD))
                ->setTelephone('+237690000001')->setEmailVerified(true)->setActif(true);
            $this->em->persist($admin);
            $output->writeln('<info>Admin plateforme créé (connexion via le portail d’administration).</info>');
        }
        return $admin;
    }

    private function seedManager(CentreDeSante $centre, OutputInterface $output): EtablissementManager
    {
        $email = 'manager.pasteur' . self::DOMAIN;
        $manager = $this->em->getRepository(User::class)->findOneBy(['email' => $email]);
        if (!$manager instanceof EtablissementManager) {
            $manager = new EtablissementManager();
            $manager->setEmail($email)->setNom('Ngando')->setPrenom('Marie-Claire')
                ->setRoles(['ROLE_ETABLISSEMENT', 'ROLE_USER'])
                ->setPassword($this->hasher->hashPassword($manager, self::PASSWORD))
                ->setTelephone('+237690000002')->setEmailVerified(true)->setActif(true)
                ->setEtablissementNom($centre->getNom())->setFonction('Directrice administrative');
            $this->em->persist($manager);
            $this->team($manager, $centre, 'DIRECTEUR');
            $output->writeln('<info>Manager du Centre Pasteur créé.</info>');
        }
        return $manager;
    }

    /** @return Medecin[] */
    private function seedDoctors(CentreDeSante $centre, OutputInterface $output): array
    {
        $specs = [
            ['medecine', 'Jean-Pierre', 'Mbarga', 'Médecine générale'],
            ['pediatrie', 'Chantal', 'Nguefack', 'Pédiatrie'],
            ['biologie', 'Paul', 'Tchoumi', 'Biologie médicale'],
        ];
        $doctors = [];
        foreach ($specs as [$slug, $prenom, $nom, $specialite]) {
            $email = 'dr.' . $slug . self::DOMAIN;
            $doctor = $this->em->getRepository(User::class)->findOneBy(['email' => $email]);
            if (!$doctor instanceof Medecin) {
                $doctor = new Medecin();
                $doctor->setEmail($email)->setPrenom($prenom)->setNom($nom)
                    ->setRoles(['ROLE_MEDECIN', 'ROLE_USER'])
                    ->setPassword($this->hasher->hashPassword($doctor, self::PASSWORD))
                    ->setTelephone('+237690' . str_pad((string) random_int(100000, 999999), 6, '0', STR_PAD_LEFT))
                    ->setEmailVerified(true)->setActif(true)->setEstValide(true)
                    ->setSpecialite($specialite)->setSpecialites([$specialite])
                    ->setNumeroOrdre('ONMC-' . strtoupper(substr($slug, 0, 3)) . '-2026')
                    ->setEtablissementActif($centre);
                $this->em->persist($doctor);
                $this->affiliation($doctor, $centre, 'Médecin ' . $specialite);
                $this->team($doctor, $centre, 'MEDECIN');
            }
            $doctors[] = $doctor;
        }
        $output->writeln('<info>3 médecins affiliés et validés.</info>');
        return $doctors;
    }

    /** @return PersonnelSante[] */
    private function seedStaff(CentreDeSante $centre, OutputInterface $output): array
    {
        $types = [
            ['INFIRMIER', 'Amina', 'Bekolo', 'Infirmière', 'Infirmière de soins'],
            ['SAGE_FEMME', 'Rose', 'Tchinda', 'Sage-femme', 'Maternité'],
            ['TECHNICIEN_LABO', 'Serge', 'Kamga', 'Technicien de laboratoire', 'Laboratoire'],
            ['MANIPULATEUR_RADIO', 'Nadège', 'Abena', 'Manipulateur radio', 'Imagerie'],
            ['PHARMACIEN', 'Harriss', 'Ntantame', 'Pharmacien', 'Pharmacie'],
            ['RECEPTIONNISTE', 'Larissa', 'Fotso', 'Réceptionniste', 'Accueil'],
            ['AIDE_SOIGNANT', 'Elvira', 'Brenda', 'Aide-soignante', 'Soins'],
            ['AMBULANCIER', 'Yves', 'Zogo', 'Ambulancier', 'Transport sanitaire'],
            ['ARCHIVISTE', 'Brenda', 'Enow', 'Archiviste', 'Archives médicales'],
        ];
        $staff = [];
        foreach ($types as $i => [$type, $prenom, $nom, $roleEquipe, $fonction]) {
            $email = 'staff.' . strtolower($type) . self::DOMAIN;
            $person = $this->em->getRepository(User::class)->findOneBy(['email' => $email]);
            if (!$person instanceof PersonnelSante) {
                $person = new PersonnelSante();
                $person->setEmail($email)->setPrenom($prenom)->setNom($nom)
                    ->setRoles(['ROLE_PERSONNEL', 'ROLE_USER'])
                    ->setPassword($this->hasher->hashPassword($person, self::PASSWORD))
                    ->setTelephone('+237691' . str_pad((string) (100000 + $i), 6, '0', STR_PAD_LEFT))
                    ->setEmailVerified(true)->setActif(true)
                    ->setTypePersonnel($type)->setStatutValidation(PersonnelSante::VALIDATION_VALIDE)
                    ->setEtablissement($centre)->setFonction($fonction)
                    ->setNumeroOrdre('ORD-' . $type . '-' . (100 + $i));
                $this->em->persist($person);
                $this->team($person, $centre, $roleEquipe);
            }
            $staff[] = $person;
        }
        $output->writeln('<info>9 personnels de santé validés, tous rattachés au Centre Pasteur.</info>');
        return $staff;
    }

    /** @param Medecin[] $doctors @param PersonnelSante[] $staff @return Patient[] */
    private function seedPatients(CentreDeSante $centre, array $doctors, array $staff, OutputInterface $output): array
    {
        $first = ['Amina','Daniel','Ernestine','Guy','Marthe','Serge','Blandine','Calvin','Rose','Patrick','Clarisse','Hervé'];
        $last = ['Ngoumtsop','Talla','Fotso','Kamga','Mbia','Bekolo','Nguefack','Tchoumi','Mvogo','Essomba','Mbarga','Njontchou'];
        $patients = [];
        $n = 0;
        foreach ($doctors as $di => $doctor) {
            for ($i = 0; $i < 10; $i++) {
                $index = ($di * 10 + $i) % count($first);
                $email = 'patient' . ($di + 1) . '-' . ($i + 1) . self::DOMAIN;
                $patient = $this->em->getRepository(User::class)->findOneBy(['email' => $email]);
                if (!$patient instanceof Patient) {
                    $patient = new Patient();
                    $patient->setEmail($email)->setPrenom($first[$index])->setNom($last[($index + $di) % count($last)])
                        ->setRoles(['ROLE_PATIENT', 'ROLE_USER'])
                        ->setPassword($this->hasher->hashPassword($patient, self::PASSWORD))
                        ->setTelephone('+2376' . str_pad((string) (70000000 + $n), 8, '0', STR_PAD_LEFT))
                        ->setEmailVerified(true)->setActif(true)
                        ->setGroupeSanguin(['A+','O+','B+','AB+'][$n % 4])
                        ->setAllergies($n % 3 === 0 ? ['Pénicilline'] : []);
                    $this->em->persist($patient);
                    $dossier = new DossierMedical();
                    $dossier->setCentre($centre)->setPatient($patient)
                        ->setOpenedBy($staff[$n % count($staff)])
                        ->setNumero('D-SEED-' . str_pad((string) ($n + 1), 4, '0', STR_PAD_LEFT))
                        ->setStatut(DossierMedical::STATUT_OUVERT);
                    $this->em->persist($dossier);
                    for ($c = 0; $c < 2; $c++) {
                        $consultation = new Consultation();
                        $consultation->setPatient($patient)->setMedecin($doctor)->setEtablissement($centre)
                            ->setDossier($dossier)->setStatut(Consultation::STATUT_TERMINEE)
                            ->setMotif(self::MARK . ' — Consultation de suivi ' . ($c + 1))
                            ->setDateConsultation(new \DateTimeImmutable('-' . (10 + $n + $c * 15) . ' days'))
                            ->setCompteRendu('Bilan clinique à jeun. Pas d’anomalie majeure. Contrôle programmé.');
                        $this->em->persist($consultation);
                    }
                    $event = new DossierEvenement();
                    $event->setPatient($patient)->setDossier($dossier)->setCentre($centre)
                        ->setType(DossierEvenement::TYPE_CONSULTATION)
                        ->setTitre(self::MARK . ' — Consultation de suivi')
                        ->setDetails(['source' => 'seed', 'medecin' => $doctor->getPrenom() . ' ' . $doctor->getNom()])
                        ->setAuteur($doctor);
                    $this->em->persist($event);
                }
                $patients[] = $patient;
                $n++;
            }
        }
        $this->em->flush();
        $output->writeln(sprintf('<info>%d patients, dossiers et consultations créés (10 par médecin).</info>', count($patients)));
        return $patients;
    }

    /** @param Medecin[] $doctors @param PersonnelSante[] $staff @param Patient[] $patients */
    private function seedMessaging(CentreDeSante $centre, array $doctors, array $staff, array $patients, OutputInterface $output): void
    {
        $firstConv = null;
        foreach ($doctors as $di => $doctor) {
            for ($i = 0; $i < 10; $i++) {
                $patient = $patients[$di * 10 + $i];
                $conv = $this->conversation(Conversation::TYPE_DIRECT_SOINS, 'direct|' . $this->pairKey($doctor, $patient), $this->pairKey($doctor, $patient), [$doctor, $patient], $centre);
                if ($di === 0 && $i === 0) {
                    $firstConv = $conv;
                    // Favori du médecin : alimente le filtre « Favoris ».
                    foreach ($conv->getParticipantRows() as $row) {
                        if ($row->getUser()?->getId()?->toString() === $doctor->getId()->toString()) {
                            $row->setEstEpingle(true);
                        }
                    }
                }
                // Une conversation archivée pour tester le dossier « Archivées ».
                if ($di === 0 && $i === 9) { $conv->setArchiveAt(new \DateTimeImmutable('-2 days')); }
                $texts = [
                    'Bonjour ' . $patient->getPrenom() . ', votre bilan est disponible. Je reste à votre disposition.',
                    'Merci docteur, je vous envoie mes résultats.',
                    'Rappelez-moi si la fièvre persiste au-delà de 48 heures.',
                    'D’accord, je tiens informé.',
                ];
                foreach ($texts as $k => $text) {
                    $author = $k % 2 === 0 ? $doctor : $patient;
                    $status = ($k === 3 && $i % 2 === 0) ? Message::STATUT_ENVOYE : Message::STATUT_LU;
                    $msg = $this->message($conv, $author, $text, Message::TYPE_TEXTE, ['kind' => 'seed'], $status, '-' . (60 - $k * 5) . ' minutes');
                    if ($k === 0) { $conv->setDernierMessage($msg); }
                }
                // Conversation archivée réaliste : 14 messages non lus de la veille.
                if ($di === 0 && $i === 9) {
                    $last = null;
                    for ($k = 1; $k <= 14; $k++) {
                        $last = $this->message($conv, $patient, 'Message non lu ' . $k, Message::TYPE_TEXTE, ['kind' => 'seed'], Message::STATUT_ENVOYE, '-1 day');
                    }
                    if ($last instanceof Message) { $conv->setDernierMessage($last); }
                    $conv->setUpdatedAt(new \DateTimeImmutable('-1 day'));
                }
            }
        }

        $groupMembers = array_merge([$doctors[0]], array_slice($staff, 0, 4), array_slice($patients, 0, 5));
        $group = $this->conversation(Conversation::TYPE_GROUPE, self::MARK . '|groupe-soins', null, $groupMembers, $centre, 'Équipe soins Pasteur');
        $group->setTitre('Équipe soins Pasteur');
        $this->message($group, $doctors[0], 'Bienvenue dans l’équipe soins du Centre Pasteur.', Message::TYPE_TEXTE, ['kind' => 'seed']);
        $pinned = $this->message($group, $staff[0], 'Rappel : le Service Express est ouvert 24h/24.', Message::TYPE_TEXTE, ['kind' => 'seed']);
        $pinned->setPineAt(new \DateTimeImmutable('-1 day'))->setPinUntil(new \DateTimeImmutable('+6 days'));
        $this->react($pinned, $doctors[1], '👍');
        $mention = $this->message($group, $doctors[0],
            '@' . $staff[0]->getPrenom() . ' ' . $staff[0]->getNom() . ' merci de confirmer les analyses du jour.',
            Message::TYPE_TEXTE, ['kind' => 'seed', 'mentions' => [(string) $staff[0]->getId()]]);
        $this->react($mention, $staff[0], '🙏');

        $poll = $this->message($group, $doctors[0], 'Est-ce que je vais payer le chasuble de 1000 F ?', Message::TYPE_SONDAGE, [
            'kind' => 'seed', 'question' => 'Est-ce que je vais payer le chasuble de 1000 F ?',
            'options' => ['Oui', 'Non'], 'multiple' => true,
        ]);
        foreach ([$doctors[0], $staff[0], $staff[1], $patients[0]] as $voter) {
            $this->vote($poll, $voter, 0);
        }
        foreach ([$doctors[1], $staff[2]] as $voter) {
            $this->vote($poll, $voter, 1);
        }

        $communityMembers = array_merge([$doctors[0], $doctors[1]], $staff, array_slice($patients, 0, 12));
        $community = $this->conversation(Conversation::TYPE_COMMUNAUTE, self::MARK . '|communaute-pasteur', null, $communityMembers, $centre, 'Communauté du Centre Pasteur');
        $community->setTitre('Communauté du Centre Pasteur');
        $this->message($community, $staff[0], 'Bienvenue dans la communauté du Centre Pasteur.', Message::TYPE_TEXTE, ['kind' => 'seed']);

        $broadcastMembers = array_merge([$doctors[0]], array_slice($patients, 0, 10), array_slice($staff, 0, 3));
        $broadcast = $this->conversation(Conversation::TYPE_DIFFUSION, self::MARK . '|diffusion-info', null, $broadcastMembers, $centre, 'Informations santé');
        $broadcast->setTitre('Informations santé');
        $this->message($broadcast, $doctors[0], 'Campagne de vaccination : le service express est ouvert 24h/24.', Message::TYPE_TEXTE, ['kind' => 'seed']);

        if ($firstConv instanceof Conversation) {
            $this->message($firstConv, $doctors[0], 'Centre Pasteur du Cameroun, 451 rue 2005, Yaoundé', Message::TYPE_LOCALISATION, [
                'kind' => 'seed', 'latitude' => 3.87213, 'longitude' => 11.51142,
                'label' => 'Centre Pasteur du Cameroun, 451 rue 2005, Yaoundé',
            ]);
            $this->message($firstConv, $patients[0], 'Dr ' . $doctors[0]->getPrenom() . ' ' . $doctors[0]->getNom(), Message::TYPE_CONTACT, [
                'kind' => 'seed', 'prenom' => $doctors[0]->getPrenom(), 'nom' => $doctors[0]->getNom(),
                'telephone' => $doctors[0]->getTelephone(),
            ]);
        }

        $callConv = $firstConv;
        if ($callConv instanceof Conversation) {
            $this->message($callConv, $doctors[0], 'Appel vidéo manqué', Message::TYPE_APPEL, ['kind' => 'seed', 'statut' => 'MANQUE', 'type' => 'VIDEO']);
            $this->message($callConv, $doctors[0], 'Appel audio', Message::TYPE_APPEL, ['kind' => 'seed', 'statut' => 'TERMINE', 'type' => 'AUDIO', 'duree' => 245]);
            $already = $this->em->getRepository(Call::class)->findOneBy([
                'conversation' => $callConv, 'callee' => $doctors[0], 'statut' => Call::STATUT_SONNERIE,
            ]);
            if (!$already instanceof Call) {
                $missed = (new Call())->setConversation($callConv)->setCaller($patients[0])->setCallee($doctors[0])
                    ->setKind(Call::KIND_VIDEO)->setStatut(Call::STATUT_SONNERIE);
                $this->em->persist($missed);
            }
        }
        $this->em->flush();
        $output->writeln(sprintf(
            '<info>Messagerie créée : %d conversations directes + groupe, communauté, diffusion ; %d messages.</info>',
            count($doctors) * 10, $this->messagesCreated,
        ));
    }

    private function pairKey(User $a, User $b): string
    {
        $ids = [(string) $a->getId(), (string) $b->getId()];
        sort($ids);
        return implode(':', $ids);
    }

    /** @param User[] $participants */
    private function conversation(string $type, string $contexteKey, ?string $pairKey, array $participants, CentreDeSante $centre, ?string $label = null): Conversation
    {
        $existing = $this->em->getRepository(Conversation::class)->findOneBy(['contexteKey' => $contexteKey]);
        if ($existing instanceof Conversation) { return $existing; }
        $conv = (new Conversation())->setType($type)->setTitre($label ?? 'Discussion de soin')
            ->setContexteKey($contexteKey)->setContexteKeyLabel($label ?? 'Consultation')
            ->setPairKey($pairKey)->setEtablissement($centre)->setShareToken(bin2hex(random_bytes(16)));
        $seen = [];
        foreach ($participants as $user) {
            if (!$user instanceof User || isset($seen[$user->getId()->toString()])) { continue; }
            $seen[$user->getId()->toString()] = true;
            $conv->addParticipant($user);
            $row = (new ConversationParticipant())->setConversation($conv)->setUser($user)
                ->setRole($user instanceof Patient ? ConversationParticipant::ROLE_MEMBRE : ConversationParticipant::ROLE_MODERATEUR);
            $conv->addParticipantRow($row);
            $this->em->persist($row);
        }
        $conv->setUpdatedAt(new \DateTimeImmutable());
        $this->em->persist($conv);
        return $conv;
    }

    private function message(Conversation $conv, User $author, string $contenu, string $type, array $payload, string $statut = Message::STATUT_LU, string $at = '-1 hour'): Message
    {
        $existing = $this->em->getRepository(Message::class)->findOneBy([
            'conversation' => $conv, 'expediteur' => $author, 'contenu' => $contenu,
        ]);
        if ($existing instanceof Message) { return $existing; }

        $message = (new Message())->setConversation($conv)->setExpediteur($author)->setContenu($contenu)
            ->setTypeMessage($type)->setStatut($statut)->setPayload($payload)
            ->setUuid(sprintf('%04x%04x-%04x-4%03x-%04x-%04x%04x%04x',
                random_int(0, 0xffff), random_int(0, 0xffff), random_int(0, 0xffff), random_int(0, 0x0fff),
                random_int(0, 0x3fff) | 0x8000, random_int(0, 0xffff), random_int(0, 0xffff), random_int(0, 0xffff)))
            ->setCreatedAt(new \DateTimeImmutable($at));
        $this->em->persist($message);
        $this->messagesCreated++;
        return $message;
    }

    private function react(Message $message, User $user, string $emoji): void
    {
        if ($this->em->getRepository(Reaction::class)->findOneBy(['message' => $message, 'user' => $user, 'emoji' => $emoji]) instanceof Reaction) {
            return;
        }
        $this->em->persist((new Reaction())->setMessage($message)->setUser($user)->setEmoji($emoji));
    }

    private function vote(Message $message, User $user, int $optionIndex): void
    {
        if ($this->em->getRepository(PollVote::class)->findOneBy(['message' => $message, 'user' => $user, 'optionIndex' => $optionIndex]) instanceof PollVote) {
            return;
        }
        $this->em->persist((new PollVote())->setMessage($message)->setUser($user)->setOptionIndex($optionIndex));
    }

    private function affiliation(Medecin $doctor, CentreDeSante $centre, string $fonction): void
    {
        if ($this->em->getRepository(AffiliationMedecin::class)->findOneBy(['medecin' => $doctor, 'etablissement' => $centre]) instanceof AffiliationMedecin) { return; }
        $affiliation = (new AffiliationMedecin())->setMedecin($doctor)->setEtablissement($centre)
            ->setStatut('ACCEPTEE')->setFonction($fonction)->setCreatedBy(null);
        $this->em->persist($affiliation);
    }

    private function team(User $user, CentreDeSante $centre, string $role): void
    {
        if ($this->em->getRepository(EtablissementEquipe::class)->findOneBy(['user' => $user, 'etablissement' => $centre]) instanceof EtablissementEquipe) { return; }
        $team = (new EtablissementEquipe())->setUser($user)->setEtablissement($centre)->setRole($role)->setStatut('ACTIF');
        $this->em->persist($team);
    }

    private function purge(OutputInterface $output): int
    {
        $conn = $this->em->getConnection();
        $ids = $conn->fetchFirstColumn('SELECT id FROM "user" WHERE email LIKE ?', ['%' . self::DOMAIN]);
        $adminId = $conn->fetchOne('SELECT id FROM "user" WHERE email = ?', [$this->adminEmail()]);
        if ($adminId !== false && $adminId !== null) { $ids[] = (string) $adminId; }
        $params = array_values(array_unique(array_map('strval', $ids)));
        if ($params === []) {
            $output->writeln('<info>Rien à purger : aucun compte de test présent.</info>');
            return Command::SUCCESS;
        }
        $ph = implode(',', array_fill(0, count($params), '?'));
        $convIds = $conn->fetchFirstColumn('SELECT conversation_id FROM conversation_participants WHERE user_id IN (' . $ph . ')', $params);
        $convIds = array_values(array_unique(array_map('intval', $convIds)));
        $conn->beginTransaction();
        try {
            foreach (['message_receipt', 'reaction', 'message_deletion', 'poll_vote'] as $table) {
                $conn->executeStatement('DELETE FROM ' . $table . ' WHERE user_id IN (' . $ph . ')', $params);
            }
            if ($convIds !== []) {
                $cph = implode(',', array_fill(0, count($convIds), '?'));
                $cp = array_map('intval', $convIds);
                foreach (['message_receipt', 'reaction', 'message_edit_history', 'message_deletion', 'poll_vote'] as $table) {
                    $conn->executeStatement('DELETE FROM ' . $table . ' WHERE message_id IN (SELECT id FROM message WHERE conversation_id IN (' . $cph . '))', $cp);
                }
                $conn->executeStatement('DELETE FROM message WHERE conversation_id IN (' . $cph . ')', $cp);
                $conn->executeStatement('DELETE FROM conversation_participant WHERE conversation_id IN (' . $cph . ')', $cp);
                $conn->executeStatement('DELETE FROM conversation_participants WHERE conversation_id IN (' . $cph . ')', $cp);
                $conn->executeStatement('DELETE FROM call WHERE conversation_id IN (' . $cph . ')', $cp);
                $conn->executeStatement('DELETE FROM conversation WHERE id IN (' . $cph . ')', $cp);
            }
            $conn->executeStatement('DELETE FROM message WHERE expediteur_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM dossier_evenement WHERE patient_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM consultation WHERE patient_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM consultation WHERE medecin_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM dossier_medical WHERE patient_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM affiliation_medecin WHERE medecin_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM etablissement_equipe WHERE user_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM push_subscription WHERE user_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM notification WHERE recipient_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM refresh_token WHERE user_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM media_object WHERE uploaded_by_id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM "user" WHERE id IN (' . $ph . ')', $params);
            $conn->executeStatement('DELETE FROM centre_de_sante WHERE description LIKE ?', [self::MARK . '%']);
            $conn->commit();
        } catch (\Throwable $error) {
            $conn->rollBack();
            $output->writeln('<error>Purge annulée : ' . $error->getMessage() . '</error>');
            return Command::FAILURE;
        }
        $output->writeln(sprintf('<info>Purge terminée : %d comptes de test supprimés. Les comptes réels sont conservés.</info>', count($params)));
        return Command::SUCCESS;
    }
}
