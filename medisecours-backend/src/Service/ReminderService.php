<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Grossesse;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\ReminderSendLog;
use App\Entity\User;
use App\Entity\VaccinationEnfant;
use App\Entity\VisitePostnatale;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Moteur de rappels de santé MediSecours.
 *
 * Calcule, pour un patient, les rappels à venir et en retard :
 *
 *  - ANC (CPN) : les 8 contacts OMS 2016 (12, 20, 26, 30, 34, 36, 38 et 40 SA).
 *    Un contact est honoré dès que le nombre de CPN enregistrées est
 *    supérieur ou égal à son numéro.
 *  - DPA : rappel de la date prévue d'accouchement (J-14, J-7, J-3, J-1, J0).
 *  - CPON : 48h (POST_J2), J7 (POST_J7), J42 (POST_J42), J180 (POST_J180)
 *    après l'accouchement, jusqu'à ce que la visite soit saisie.
 *  - VACCIN : doses du calendrier EPI Cameroun non administrées.
 *  - PHARMACIE : ordonnances en attente de retrait ou d'administration à la
 *    pharmacie (relances J-3, J-1, J0), tant que l'ordonnance n'est pas
 *    administrée ou retirée.
 *
 * Envoi : paliers exacts J-7, J-3, J-1, J-0 (DPA : J-14..J-0), puis relance
 * quotidienne tant que l'action n'est pas faite (rappel persistant). Chaque
 * envoi est journalisé (reminder_send_log) par (type, référence, palier) :
 * idempotence stricte, aucun doublon même si la commande est rejouée.
 *
 * Canaux par rappel : notification in-app (toujours), email (si service
 * mail actif), push Web (si au moins un appareil abonné). Un flux iCalendar
 * temps réel (AgendaFeed) complète ces rappels côté calendrier.
 */
final class ReminderService
{
    public const TYPE_ANC = 'ANC';
    public const TYPE_DPA = 'DPA';
    public const TYPE_CPON = 'CPON';
    public const TYPE_VACCIN = 'VACCIN';
    public const TYPE_PHARMACIE = 'PHARMACIE';

    /** Paliers en jours avant l'échéance. */
    public const PALIERS_CPN = [7, 3, 1, 0];
    public const PALIERS_DPA = [14, 7, 3, 1, 0];
    public const PALIERS_CPON = [7, 3, 1, 0];
    public const PALIERS_VACCIN = [7, 3, 1, 0];
    public const PALIERS_PHARMACIE = [3, 1, 0];

    private const HORA_DOUALA = 9;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NotificationService $notifications,
        private readonly RappelEmailService $emailService,
        private readonly WebPushService $pushService,
    ) {
    }

    /** Date « du jour » dans le fuseau Africa/Douala, à minuit. */
    public static function doualaToday(?\DateTimeImmutable $now = null): \DateTimeImmutable
    {
        $now = $now ?? new \DateTimeImmutable('now', new \DateTimeZone('Africa/Douala'));

        return $now->setTimezone(new \DateTimeZone('Africa/Douala'))->setTime(0, 0, 0);
    }

    /** Horodatage du rappel (jour de l'échéance, 09:00 Douala). */
    public static function rappelDateTime(\DateTimeImmutable $jour): \DateTimeImmutable
    {
        return $jour->setTimezone(new \DateTimeZone('Africa/Douala'))->setTime(self::HORA_DOUALA, 0, 0);
    }

    /**
     * Calcule les échéances dues pour l'établissement d'un soignant :
     * grossesses SUIVI/ACCOUCHÉES du service (CPN, DPA, CPON, vaccins EPI)
     * et ordonnances en attente à la pharmacie. Les UID sont identiques à
     * ceux du flux patient (même grossesse/ordonnance) : chaque calendrier
     * ne reçoit qu'une fois l'événement correspondant.
     *
     * @param int $horizonDays horizon futur en jours
     * @param int $maxEvents    plafond du nombre d'échéances retournées
     * @return array<int, array<string, mixed>>
     */
    public function computeForPersonnel(\App\Entity\PersonnelSante $personnel, ?\DateTimeImmutable $today = null, int $horizonDays = 180, int $maxEvents = 250): array
    {
        $etablissement = $personnel->getEtablissement();
        if ($etablissement === null) {
            return [];
        }
        $today = self::doualaToday($today);
        $merged = [];

        $grossesses = $this->em->getRepository(Grossesse::class)->createQueryBuilder('g')
            ->leftJoin('g.patient', 'p')
            ->addSelect('p')
            ->andWhere('g.centre = :centre')
            ->andWhere('g.statut IN (:statuts)')
            ->setParameter('centre', $etablissement)
            ->setParameter('statuts', [Grossesse::STATUT_SUIVI, Grossesse::STATUT_ACCOUCHEE])
            ->orderBy('g.dpa', 'ASC')
            ->setMaxResults(150)
            ->getQuery()
            ->getResult();

        foreach ($grossesses as $grossesse) {
            $patient = $grossesse->getPatient();
            if (!$patient instanceof Patient) {
                continue;
            }
            foreach ($this->computeForGrossesse($patient, (int) $grossesse->getId(), $today, $horizonDays, 0) as $rappel) {
                $merged[$rappel['uid']] = $rappel;
                if (count($merged) >= $maxEvents) {
                    return array_values($merged);
                }
            }
        }

        // Ordonnances en attente de l'établissement : les mêmes échéances
        // que côté patient (J+3 après réception, puis quotidiennes).
        $depuis = $today->modify('-120 days');
        $ordonnances = $this->em->getRepository(\App\Entity\OrdonnancePharmacie::class)->createQueryBuilder('o')
            ->leftJoin('o.prescription', 'p')
            ->addSelect('p')
            ->andWhere('o.centre = :centre')
            ->andWhere('o.statut IN (:statuts)')
            ->andWhere('o.createdAt >= :depuis')
            ->setParameter('centre', $etablissement)
            ->setParameter('statuts', [
                \App\Entity\OrdonnancePharmacie::STATUT_RECUE,
                \App\Entity\OrdonnancePharmacie::STATUT_FACTUREE,
                \App\Entity\OrdonnancePharmacie::STATUT_PAYEE,
                \App\Entity\OrdonnancePharmacie::STATUT_A_ADMINISTRER,
            ])
            ->setParameter('depuis', $depuis)
            ->orderBy('o.createdAt', 'ASC')
            ->setMaxResults(100)
            ->getQuery()
            ->getResult();

        foreach ($ordonnances as $ordonnance) {
            $jour = $ordonnance->getCreatedAt()->setTime(0, 0, 0)->modify('+3 days');
            $joursAvant = (int) $today->diff($jour)->format('%r%a');
            if ($joursAvant > $horizonDays || $joursAvant < 0) {
                continue;
            }
            $reference = $ordonnance->getPrescription()?->getReference() ?? ('ORD-' . ($ordonnance->getId() ?? 0));
            $rappel = $this->baseRappel(null, [
                'type' => self::TYPE_PHARMACIE,
                'referenceId' => (int) ($ordonnance->getId() ?? 0),
                'titre' => 'Ordonnance en attente à la pharmacie',
                'detail' => sprintf(
                    'Ordonnance %s en attente de retrait ou d\'administration à la pharmacie.',
                    $reference
                ),
                'jour' => $jour,
                'joursAvant' => $joursAvant,
                'linkPath' => '/personnel/pharmacie',
                'location' => $etablissement->getNom(),
                'enRetard' => $joursAvant < 0,
            ]);
            $merged[$rappel['uid']] = $rappel;
            if (count($merged) >= $maxEvents) {
                break;
            }
        }

        return array_values($merged);
    }

    /**
     * Calcule tous les rappels (à venir et en retard) d'un patient.
     *
     * @param int $horizonDays horizon futur en jours (21 pour l'accueil, 400 pour le flux calendrier)
     * @param int $retardDays profondeur passée en jours pour les retards affichés
     * @return array<int, array<string, mixed>>
     */
    public function computeForPatient(Patient $patient, ?\DateTimeImmutable $today = null, int $horizonDays = 21, int $retardDays = 120): array
    {
        $today = self::doualaToday($today);
        $rappels = [];

        $grossesses = $this->em->getRepository(Grossesse::class)
            ->createQueryBuilder('g')
            ->andWhere('g.patient = :patient')
            ->andWhere('g.statut IN (:statuts)')
            ->setParameter('patient', $patient)
            ->setParameter('statuts', [Grossesse::STATUT_SUIVI, Grossesse::STATUT_ACCOUCHEE])
            ->orderBy('g.ddr', 'DESC')
            ->getQuery()
            ->getResult();

        foreach ($grossesses as $grossesse) {
            if ($grossesse->getStatut() === Grossesse::STATUT_SUIVI) {
                $rappels = array_merge($rappels, $this->rappelsPrenatals($grossesse, $today, $horizonDays, $retardDays));
                $dpa = $this->rappelDpa($grossesse, $today);
                if ($dpa['joursAvant'] <= $horizonDays) {
                    $rappels[] = $dpa;
                }
            }

            if ($grossesse->getStatut() === Grossesse::STATUT_ACCOUCHEE && $grossesse->getDateAccouchement()) {
                $rappels = array_merge($rappels, $this->rappelsPostnatals($grossesse, $today, $horizonDays, $retardDays));
                $rappels = array_merge($rappels, $this->rappelsVaccins($grossesse, $today, $horizonDays, $retardDays));
            }
        }

        // Ordonnances en attente à la pharmacie : le patient doit passer pour
        // récupérer (ou se faire administrer) son traitement.
        $rappels = array_merge($rappels, $this->rappelsPharmacie($patient, $today, $horizonDays, $retardDays));

        // Tri par date croissante, retards d'abord.
        usort($rappels, static function (array $a, array $b): int {
            if ($a['dateDay'] === $b['dateDay']) {
                return $a['referenceId'] <=> $b['referenceId'];
            }

            return $a['dateDay'] <=> $b['dateDay'];
        });

        return $rappels;
    }

    /**
     * Rappels vus par le personnel soignant (sage-femme, infirmier,
     * aide-soignant, pharmacien) à l'échelle de son établissement.
     *
     * Alimente deux usages : la synchronisation du calendrier du soignant
     * (Google Agenda via OAuth ou flux ICS) et la file des relances patient
     * depuis le tableau de bord. Un membre ne voit QUE les suivis rattachés
     * à SON établissement - jamais ceux des autres.
     *
     * Périmètre par poste : sage-femme, infirmier et aide-soignant voient
     * grossesses et vaccinations ; le pharmacien ne voit que ses ordonnances
     * en attente.
     *
     * @return array<int, array<string, mixed>>
     */
    public function computeForPersonnel(PersonnelSante $personnel, ?\DateTimeImmutable $today = null, int $horizonDays = 180, int $retardDays = 250): array
    {
        $today = self::doualaToday($today);
        $centre = $personnel->getEtablissement();
        if ($centre === null) {
            return [];
        }
        $poste = $personnel->getTypePersonnel();
        $rappels = [];

        if (in_array($poste, [PersonnelSante::TYPE_SAGE_FEMME, PersonnelSante::TYPE_INFIRMIER, PersonnelSante::TYPE_AIDE_SOIGNANT], true)) {
            $grossesses = $this->em->getRepository(Grossesse::class)
                ->createQueryBuilder('g')
                ->andWhere('g.centre = :centre')
                ->andWhere('g.statut IN (:statuts)')
                ->setParameter('centre', $centre)
                ->setParameter('statuts', [Grossesse::STATUT_SUIVI, Grossesse::STATUT_ACCOUCHEE])
                ->orderBy('g.dpa', 'ASC')
                ->setMaxResults(150)
                ->getQuery()
                ->getResult();

            foreach ($grossesses as $grossesse) {
                if ($grossesse->getStatut() === Grossesse::STATUT_SUIVI) {
                    $rappels = array_merge($rappels, $this->rappelsPrenatals($grossesse, $today, $horizonDays, $retardDays, 'staff'));
                    $dpa = $this->rappelDpa($grossesse, $today, 'staff');
                    if ($dpa['joursAvant'] <= $horizonDays) {
                        $rappels[] = $dpa;
                    }
                }

                if ($grossesse->getStatut() === Grossesse::STATUT_ACCOUCHEE && $grossesse->getDateAccouchement()) {
                    $rappels = array_merge($rappels, $this->rappelsPostnatals($grossesse, $today, $horizonDays, $retardDays, 'staff'));
                    $rappels = array_merge($rappels, $this->rappelsVaccins($grossesse, $today, $horizonDays, $retardDays, 'staff'));
                }
            }
        }

        if ($poste === PersonnelSante::TYPE_PHARMACIEN) {
            $rappels = array_merge($rappels, $this->rappelsPharmacieDuCentre($centre, $today, $horizonDays, $retardDays));
        }

        // Tri par date croissante.
        usort($rappels, static function (array $a, array $b): int {
            if ($a['dateDay'] === $b['dateDay']) {
                return $a['referenceId'] <=> $b['referenceId'];
            }

            return $a['dateDay'] <=> $b['dateDay'];
        });

        return array_slice($rappels, 0, 250);
    }

    /**
     * Envoie les rappels dont le palier correspond à aujourd'hui (ou les
     * relances quotidiennes de retard). Retourne les compteurs par canal.
     *
     * @return array{a_envoyer:int, in_app:int, email:int, push:int, deja_envoyes:int}
     */
    /**
     * Relance manuelle déclenchée par un soignant depuis le tableau de bord.
     *
     * Un seul envoi manuel par (type, référence) et par jour, tous canaux
     * confondus : le soignant peut rappeler le patient sans jamais pouvoir
     * bombarder sa boîte de notifications. Retourne les compteurs par canal
     * et `deja_envoye` lorsque tous les canaux avaient déjà été journalisés
     * avec succès aujourd'hui.
     *
     * @return array{a_envoyer:int, in_app:int, email:int, push:int, deja_envoyes:int, deja_envoye:bool}
     */
    public function sendManualReminder(Patient $patient, array $rappel): array
    {
        $today = self::doualaToday();
        $leadTime = 'MANUEL-'.$today->format('Y-m-d');
        $stats = ['a_envoyer' => 1, 'in_app' => 0, 'email' => 0, 'push' => 0, 'deja_envoyes' => 0];
        $stats = $this->envoyerRappel($patient, $rappel, $leadTime, $today, $stats);
        $this->em->flush();

        $stats['deja_envoye'] = $stats['deja_envoyes'] > 0 && $stats['in_app'] === 0 && $stats['email'] === 0 && $stats['push'] === 0;

        return $stats;
    }

    /**
     * Retrouve un rappel précis (par grossesse, type et référence) pour la
     * patiente. Utilisé par la relance manuelle soignant : refuse toute
     * relance sur une échéance qui n'est plus d'actualité.
     */
    public function findReminderFor(Patient $patient, int $grossesseId, string $type, int $referenceId): ?array
    {
        $rappels = $this->computeForPatient($patient, null, 400, 400);
        foreach ($rappels as $rappel) {
            if ((int) $rappel['grossesseId'] === $grossesseId
                && $rappel['type'] === $type
                && (int) $rappel['referenceId'] === $referenceId) {
                return $rappel;
            }
        }

        return null;
    }

    /**
     * Calcule les rappels d'un patient limités à une grossesse donnée.
     *
     * @return array<int, array<string, mixed>>
     */
    public function computeForGrossesse(Patient $patient, int $grossesseId, ?\DateTimeImmutable $today = null, int $horizonDays = 21, int $retardDays = 120): array
    {
        return array_values(array_filter(
            $this->computeForPatient($patient, $today, $horizonDays, $retardDays),
            static fn (array $rappel): bool => (int) $rappel['grossesseId'] === $grossesseId,
        ));
    }

    public function sendRappelsForPatient(Patient $patient, ?\DateTimeImmutable $today = null): array
    {
        $today = self::doualaToday($today);
        $rappels = $this->computeForPatient($patient, $today);
        $stats = ['a_envoyer' => 0, 'in_app' => 0, 'email' => 0, 'push' => 0, 'deja_envoyes' => 0];

        foreach ($rappels as $rappel) {
            $paliers = $this->paliersPour($rappel);
            $joursAvant = $rappel['joursAvant'];
            $leads = [];
            foreach ($paliers as $palier) {
                if ($joursAvant === $palier) {
                    $leads[] = 'J-' . $palier;
                }
            }
            if ($joursAvant < 0) {
                $leads[] = 'RETARD-' . $today->format('Y-m-d');
            }
            if ($leads === []) {
                continue;
            }

            foreach ($leads as $leadTime) {
                $stats['a_envoyer']++;
                $stats = $this->envoyerRappel($patient, $rappel, $leadTime, $today, $stats);
            }
        }

        $this->em->flush();

        return $stats;
    }

    // ------------------------------------------------------------------
    // Construction des rappels
    // ------------------------------------------------------------------

    /** @return array<int, array<string, mixed>> */
    private function rappelsPrenatals(Grossesse $grossesse, \DateTimeImmutable $today, int $horizonDays, int $retardDays, string $actor = 'patient'): array
    {
        $cpns = (int) $this->em->getRepository(\App\Entity\ConsultationPrenatale::class)
            ->createQueryBuilder('c')
            ->select('COUNT(c.id)')
            ->andWhere('c.grossesse = :g')
            ->setParameter('g', $grossesse)
            ->getQuery()
            ->getSingleScalarResult();

        $centre = $grossesse->getCentre();
        $location = $centre?->getNom();
        $patient = $grossesse->getPatient();
        $nom = trim(((string) $patient?->getPrenom()) . ' ' . ((string) $patient?->getNom()));
        $staff = $actor === 'staff';
        $rappels = [];

        foreach (CalendrierPrenatal::contacts($grossesse->getDdr()) as $contact) {
            $numero = $contact['numero'];
            if ($cpns >= $numero) {
                continue; // CPN déjà honorée
            }
            $jour = $contact['dateAttendue'];
            $joursAvant = (int) $today->diff($jour)->format('%r%a');
            // Uniquement les échéances pertinentes : à venir dans l'horizon, retards raisonnables.
            if ($joursAvant > $horizonDays || $joursAvant < -$retardDays) {
                continue;
            }
            $titre = $staff
                ? sprintf('CPN n°%d : %s (%d SA)', $numero, $nom, $contact['sa'])
                : sprintf('CPN n°%d : consultation prénatale', $numero);
            $detail = $staff
                ? sprintf(
                    'Contact prénatal n°%d (%d semaines d’aménorrhée) attendu le %s pour la patiente %s. Vérifier le carnet (VAT, IPTp-SP, fer+folique).',
                    $numero,
                    $contact['sa'],
                    $jour->format('d/m/Y'),
                    $nom
                )
                : sprintf(
                    'Votre consultation prénatale n°%d (%d semaines d’aménorrhée) est prévue le %s. Présentez-vous à votre établissement avec votre carnet de maternité.',
                    $numero,
                    $contact['sa'],
                    $jour->format('d/m/Y')
                );
            $rappels[] = $this->baseRappel($grossesse, [
                'type' => self::TYPE_ANC,
                'referenceId' => $contact['sa'],
                'titre' => $titre,
                'detail' => $detail,
                'jour' => $jour,
                'joursAvant' => $joursAvant,
                'linkPath' => $staff ? '/personnel/maternite' : '/patient/maternite',
                'location' => $location,
                'enRetard' => $joursAvant < 0,
                'actor' => $actor,
            ]);
        }

        return $rappels;
    }

    /** @return array<string, mixed> */
    private function rappelDpa(Grossesse $grossesse, \DateTimeImmutable $today, string $actor = 'patient'): array
    {
        $jour = $grossesse->getDpa();
        $joursAvant = (int) $today->diff($jour)->format('%r%a');
        $centre = $grossesse->getCentre();

        $patient = $grossesse->getPatient();
        $nom = trim(((string) $patient?->getPrenom()) . ' ' . ((string) $patient?->getNom()));
        $staff = $actor === 'staff';

        return $this->baseRappel($grossesse, [
            'type' => self::TYPE_DPA,
            'referenceId' => 0,
            'titre' => $staff ? sprintf('DPA attendue : %s', $nom) : 'Date prévue d’accouchement',
            'detail' => $staff
                ? sprintf('Accouchement prévu le %s pour la patiente %s. Prévoir la salle, le matériel de réanimation néonatale et l’équipe de garde.', $jour->format('d/m/Y'), $nom)
                : sprintf(
                    'Votre date prévue d’accouchement (DPA) est le %s. Préparez votre valise de maternité, votre carnet de maternité et les documents du père si possible, et restez joignable pour l’équipe soignante.',
                    $jour->format('d/m/Y')
                ),
            'jour' => $jour,
            'joursAvant' => $joursAvant,
            'linkPath' => $staff ? '/personnel/maternite' : '/patient/maternite',
            'location' => $centre?->getNom(),
            'enRetard' => $joursAvant < 0,
            'actor' => $actor,
        ]);
    }

    /** @return array<int, array<string, mixed>> */
    private function rappelsPostnatals(Grossesse $grossesse, \DateTimeImmutable $today, int $horizonDays, int $retardDays, string $actor = 'patient'): array
    {
        $naissance = $grossesse->getDateAccouchement();
        if (!$naissance) {
            return [];
        }

        $echeances = [
            ['type' => VisitePostnatale::TYPE_J2, 'jours' => 2, 'label' => '48h'],
            ['type' => VisitePostnatale::TYPE_J7, 'jours' => 7, 'label' => 'J7'],
            ['type' => VisitePostnatale::TYPE_J42, 'jours' => 42, 'label' => 'J42'],
            ['type' => VisitePostnatale::TYPE_J180, 'jours' => 180, 'label' => 'J180'],
        ];

        $realisees = $this->em->getRepository(VisitePostnatale::class)->findBy(['grossesse' => $grossesse]);
        $typesRealises = array_map(static fn (VisitePostnatale $v): string => $v->getTypeEcheance(), $realisees);

        $centre = $grossesse->getCentre();
        $patient = $grossesse->getPatient();
        $nom = trim(((string) $patient?->getPrenom()) . ' ' . ((string) $patient?->getNom()));
        $staff = $actor === 'staff';
        $rappels = [];

        foreach ($echeances as $echeance) {
            if (in_array($echeance['type'], $typesRealises, true)) {
                continue;
            }
            $jour = $naissance->setTime(0, 0, 0)->modify('+' . $echeance['jours'] . ' days');
            $joursAvant = (int) $today->diff($jour)->format('%r%a');
            if ($joursAvant > $horizonDays || $joursAvant < -$retardDays) {
                continue;
            }
            $titre = $staff
                ? sprintf('CPON %s : %s', $echeance['label'], $nom)
                : sprintf('Consultation postnatale (%s après accouchement)', $echeance['label']);
            $detail = $staff
                ? sprintf(
                    'Consultation postnatale %s attendue le %s pour la patiente %s (accouchement du %s). Contrôler rétablissement, allaitement, involution, pertes et état des seins.',
                    $echeance['label'],
                    $jour->format('d/m/Y'),
                    $nom,
                    $naissance->format('d/m/Y')
                )
                : sprintf(
                    'Votre consultation postnatale %s (à %d jours de votre accouchement du %s) est prévue le %s. Cette visite contrôle votre rétablissement, l’allaitement et la santé du nouveau-né.',
                    $echeance['label'],
                    $echeance['jours'],
                    $naissance->format('d/m/Y'),
                    $jour->format('d/m/Y')
                );
            $rappels[] = $this->baseRappel($grossesse, [
                'type' => self::TYPE_CPON,
                'referenceId' => $echeance['jours'],
                'titre' => $titre,
                'detail' => $detail,
                'jour' => $jour,
                'joursAvant' => $joursAvant,
                'linkPath' => $staff ? '/personnel/maternite' : '/patient/maternite',
                'location' => $centre?->getNom(),
                'enRetard' => $joursAvant < 0,
                'actor' => $actor,
            ]);
        }

        return $rappels;
    }

    /** @return array<int, array<string, mixed>> */
    private function rappelsVaccins(Grossesse $grossesse, \DateTimeImmutable $today, int $horizonDays, int $retardDays, string $actor = 'patient'): array
    {
        $doses = $this->em->getRepository(VaccinationEnfant::class)
            ->createQueryBuilder('v')
            ->andWhere('v.grossesse = :g')
            ->andWhere('v.statut != :administree')
            ->setParameter('g', $grossesse)
            ->setParameter('administree', VaccinationEnfant::STATUT_ADMINISTREE)
            ->orderBy('v.datePrevue', 'ASC')
            ->getQuery()
            ->getResult();

        $centre = $grossesse->getCentre();
        $patient = $grossesse->getPatient();
        $nom = trim(((string) $patient?->getPrenom()) . ' ' . ((string) $patient?->getNom()));
        $staff = $actor === 'staff';
        $nomEnfant = $this->nomEnfant($grossesse);
        $rappels = [];

        foreach ($doses as $dose) {
            $jour = $dose->getDatePrevue();
            $joursAvant = (int) $today->diff($jour)->format('%r%a');
            if ($joursAvant > $horizonDays || $joursAvant < -$retardDays) {
                continue;
            }
            $titre = $staff
                ? sprintf('Vaccin %s : %s', $dose->getVaccinCode(), $nom)
                : sprintf('Vaccin : %s', $dose->getVaccinLabel());
            $detail = $staff
                ? sprintf(
                    'Dose « %s » (%s) pour l’enfant de %s attendue le %s. Vérifier le carnet EPI (lot, site, date).',
                    $dose->getVaccinLabel(),
                    $dose->getAgeLabel(),
                    $nom,
                    $jour->format('d/m/Y')
                )
                : sprintf(
                    'Le vaccin « %s » pour %s est prévu le %s (%s). Présentez le carnet de vaccination de l’enfant à votre établissement.',
                    $dose->getVaccinLabel(),
                    $nomEnfant,
                    $jour->format('d/m/Y'),
                    $dose->getAgeLabel()
                );
            $rappels[] = $this->baseRappel($grossesse, [
                'type' => self::TYPE_VACCIN,
                'referenceId' => $dose->getId() ?? 0,
                'titre' => $titre,
                'detail' => $detail,
                'jour' => $jour,
                'joursAvant' => $joursAvant,
                'linkPath' => $staff ? '/personnel/vaccinations' : '/patient/vaccination-enfant',
                'location' => $centre?->getNom(),
                'enRetard' => $joursAvant < 0,
                'vaccinCode' => $dose->getVaccinCode(),
                'actor' => $actor,
            ]);
        }

        return $rappels;
    }

    /**
     * @param array{type:string, referenceId:int, titre:string, detail:string, jour:\DateTimeImmutable, joursAvant:int, linkPath:string, location?:?string, enRetard:bool, vaccinCode?:string, actor?:string} $input
     * @return array<string, mixed>
     */
    private function baseRappel(?Grossesse $grossesse, array $input): array
    {
        $jour = $input['jour'];
        $grossesseId = (int) ($grossesse?->getId() ?? 0);
        $prefix = ($input['actor'] ?? 'patient') === 'staff' ? 'medisecours-personnel' : 'medisecours';
        $uid = sprintf('%s-%s-%d-%d-%s@medisecours.cm', $prefix, $input['type'], $grossesseId, $input['referenceId'], $jour->format('Ymd'));

        return [
            'type' => $input['type'],
            'referenceId' => $input['referenceId'],
            'grossesseId' => $grossesseId,
            'code' => $input['vaccinCode'] ?? null,
            'titre' => $input['titre'],
            'detail' => $input['detail'],
            'date' => self::rappelDateTime($jour),
            'dateDay' => $jour->format('Y-m-d'),
            'joursAvant' => $input['joursAvant'],
            'enRetard' => $input['enRetard'],
            'linkPath' => $input['linkPath'],
            'location' => $input['location'] ?? null,
            'uid' => $uid,
            'googleCalendarUrl' => IcsService::googleCalendarUrl(
                $input['titre'],
                self::rappelDateTime($jour),
                self::rappelDateTime($jour)->modify('+1 hour'),
                $input['detail'] . "\n\nMediSecours+",
                $input['location'] ?? '',
            ),
        ];
    }

    /** @return int[] */
    private function paliersPour(array $rappel): array
    {
        return match ($rappel['type']) {
            self::TYPE_ANC => self::PALIERS_CPN,
            self::TYPE_DPA => self::PALIERS_DPA,
            self::TYPE_CPON => self::PALIERS_CPON,
            self::TYPE_VACCIN => self::PALIERS_VACCIN,
            self::TYPE_PHARMACIE => self::PALIERS_PHARMACIE,
            default => [7, 3, 1, 0],
        };
    }

    /** @return array<int, array<string, mixed>> */
    private function rappelsPharmacie(Patient $patient, \DateTimeImmutable $today, int $horizonDays, int $retardDays): array
    {
        $depuis = $today->modify('-'.max(1, $retardDays).' days');
        $ordonnances = $this->em->getRepository(\App\Entity\OrdonnancePharmacie::class)->createQueryBuilder('o')
            ->leftJoin('o.prescription', 'p')
            ->addSelect('p')
            ->andWhere('o.patient = :patient')
            ->andWhere('o.statut IN (:statuts)')
            ->andWhere('o.createdAt >= :depuis')
            ->setParameter('patient', $patient)
            ->setParameter('statuts', [
                \App\Entity\OrdonnancePharmacie::STATUT_RECUE,
                \App\Entity\OrdonnancePharmacie::STATUT_FACTUREE,
                \App\Entity\OrdonnancePharmacie::STATUT_PAYEE,
                \App\Entity\OrdonnancePharmacie::STATUT_A_ADMINISTRER,
            ])
            ->setParameter('depuis', $depuis)
            ->orderBy('o.createdAt', 'ASC')
            ->setMaxResults(25)
            ->getQuery()
            ->getResult();

        $rappels = [];
        foreach ($ordonnances as $ordonnance) {
            // Jour cible : J+3 après réception en pharmacie (relances J-3/J-1/J0
            // puis quotidiennes tant que l'ordonnance est en attente).
            $jour = $ordonnance->getCreatedAt()->setTime(0, 0, 0)->modify('+3 days');
            $joursAvant = (int) $today->diff($jour)->format('%r%a');
            if ($joursAvant > $horizonDays || $joursAvant < -$retardDays) {
                continue;
            }
            $reference = $ordonnance->getPrescription()?->getReference() ?? ('ORD-'.($ordonnance->getId() ?? 0));
            $centre = $ordonnance->getCentre();
            $rappels[] = $this->baseRappel(null, [
                'type' => self::TYPE_PHARMACIE,
                'referenceId' => (int) ($ordonnance->getId() ?? 0),
                'titre' => 'Ordonnance en attente à la pharmacie',
                'detail' => sprintf(
                    'Votre ordonnance %s est en attente de retrait ou d\'administration à la pharmacie de votre établissement. Présentez-vous avec votre carte d\'assuré ou votre téléphone pour la récupérer.',
                    $reference
                ),
                'jour' => $jour,
                'joursAvant' => $joursAvant,
                'linkPath' => '/patient/prescriptions',
                'location' => $centre?->getNom(),
                'enRetard' => $joursAvant < 0,
            ]);
        }

        return $rappels;
    }

    /** @return array<int, array<string, mixed>> */
    private function rappelsPharmacieDuCentre(\App\Entity\CentreDeSante $centre, \DateTimeImmutable $today, int $horizonDays, int $retardDays): array
    {
        $depuis = $today->modify('-'.max(1, $retardDays).' days');
        $ordonnances = $this->em->getRepository(\App\Entity\OrdonnancePharmacie::class)->createQueryBuilder('o')
            ->andWhere('o.centre = :centre')
            ->andWhere('o.statut IN (:statuts)')
            ->andWhere('o.createdAt >= :depuis')
            ->setParameter('centre', $centre)
            ->setParameter('statuts', [
                \App\Entity\OrdonnancePharmacie::STATUT_RECUE,
                \App\Entity\OrdonnancePharmacie::STATUT_FACTUREE,
                \App\Entity\OrdonnancePharmacie::STATUT_PAYEE,
                \App\Entity\OrdonnancePharmacie::STATUT_A_ADMINISTRER,
            ])
            ->setParameter('depuis', $depuis)
            ->orderBy('o.createdAt', 'ASC')
            ->setMaxResults(100)
            ->getQuery()
            ->getResult();

        $rappels = [];
        foreach ($ordonnances as $ordonnance) {
            $patient = $ordonnance->getPatient();
            if (!$patient instanceof Patient) {
                continue;
            }
            $nom = trim(((string) $patient->getPrenom()) . ' ' . ((string) $patient->getNom()));
            $jour = $ordonnance->getCreatedAt()->setTime(0, 0, 0)->modify('+3 days');
            $joursAvant = (int) $today->diff($jour)->format('%r%a');
            if ($joursAvant > $horizonDays || $joursAvant < -$retardDays) {
                continue;
            }
            $reference = $ordonnance->getPrescription()?->getReference() ?? ('ORD-'.($ordonnance->getId() ?? 0));
            $rappels[] = $this->baseRappel(null, [
                'type' => self::TYPE_PHARMACIE,
                'referenceId' => (int) ($ordonnance->getId() ?? 0),
                'titre' => sprintf('Ordonnance %s : %s', $reference, $nom),
                'detail' => sprintf(
                    'Ordonnance %s de %s en attente de retrait ou d’administration à la pharmacie. Vérifier le règlement et l’état de préparation.',
                    $reference,
                    $nom
                ),
                'jour' => $jour,
                'joursAvant' => $joursAvant,
                'linkPath' => '/personnel/pharmacie',
                'location' => $centre->getNom(),
                'enRetard' => $joursAvant < 0,
                'actor' => 'staff',
            ]);
        }

        return $rappels;
    }

    private function nomEnfant(Grossesse $grossesse): string
    {
        $sexe = $grossesse->getSexeNouveauNe();
        if ($sexe === 'M') {
            return 'votre garçon';
        }
        if ($sexe === 'F') {
            return 'votre fille';
        }

        return 'votre enfant';
    }

    // ------------------------------------------------------------------
    // Envoi multi-canal avec journal d'idempotence
    // ------------------------------------------------------------------

    /**
     * @param array<string, int> $stats
     * @return array<string, int>
     */
    private function envoyerRappel(User $patient, array $rappel, string $leadTime, \DateTimeImmutable $today, array $stats): array
    {
        foreach ([ReminderSendLog::CANAL_NOTIFICATION, ReminderSendLog::CANAL_EMAIL, ReminderSendLog::CANAL_PUSH] as $canal) {
            // La clé d'idempotence inclut le canal : un rappel peut réussir
            // sur un canal et échouer sur un autre (push refusée, SMTP coupé),
            // chacun doit avoir sa propre ligne dans reminder_send_log.
            $cle = sprintf('%s|%d|%s|%s|%s', $rappel['type'], $rappel['referenceId'], $leadTime, $today->format('Y-m-d'), $canal);
            // Pour les paliers datés (J-7...J-0), la clé ne doit pas inclure la date :
            // un seul envoi par cible, par palier et par canal.
            if (!str_starts_with($leadTime, 'RETARD-')) {
                $cle = sprintf('%s|%d|%s|%s', $rappel['type'], $rappel['referenceId'], $leadTime, $canal);
            }

            $existant = $this->em->getRepository(ReminderSendLog::class)->findOneBy(['cle' => $cle]);
            if ($existant !== null && $existant->isSuccess()) {
                $stats['deja_envoyes']++;

                continue;
            }

            $success = match ($canal) {
                ReminderSendLog::CANAL_NOTIFICATION => $this->envoyerInApp($patient, $rappel),
                ReminderSendLog::CANAL_EMAIL => $this->emailService->sendReminder($patient, $rappel),
                ReminderSendLog::CANAL_PUSH => $this->envoyerPush($patient, $rappel),
                default => false,
            };

            $log = $existant ?? new ReminderSendLog();
            if ($existant === null) {
                $log->setCle($cle)
                    ->setUser($patient)
                    ->setType($rappel['type'])
                    ->setReferenceId($rappel['referenceId'])
                    ->setLeadTime($leadTime)
                    ->setCanal($canal);
                $this->em->persist($log);
            }
            $log->setSuccess($success);

            if ($success) {
                $stats[$canal]++;
            }
        }

        return $stats;
    }

    private function envoyerInApp(User $patient, array $rappel): bool
    {
        $typeNotification = match ($rappel['type']) {
            self::TYPE_ANC => 'rappel_anc',
            self::TYPE_DPA => 'rappel_dpa',
            self::TYPE_CPON => 'rappel_cpon',
            self::TYPE_VACCIN => 'rappel_vaccin',
            self::TYPE_PHARMACIE => 'rappel_pharmacie',
            default => 'rappel_sante',
        };

        try {
            $this->notifications->create(
                $patient,
                $typeNotification,
                $rappel['titre'],
                $rappel['detail'],
                $rappel['linkPath'],
            );

            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    private function envoyerPush(User $patient, array $rappel): bool
    {
        $subscriptions = $this->em->getRepository(\App\Entity\PushSubscription::class)->findBy(['user' => $patient]);
        if ($subscriptions === []) {
            return false;
        }

        $payload = [
            'title' => 'MediSecours+ : rappel',
            'body' => $rappel['titre'],
            'detail' => $rappel['detail'],
            'url' => $rappel['linkPath'],
            'tag' => $rappel['uid'],
            'requireInteraction' => true,
            'renotify' => true,
        ];

        $auMoinsUnEnvoi = false;
        foreach ($subscriptions as $subscription) {
            $result = $this->pushService->send(
                $subscription->getEndpoint(),
                $subscription->getPublicKey(),
                $subscription->getAuthSecret(),
                $payload,
            );

            if ($result['ok']) {
                $auMoinsUnEnvoi = true;
                $subscription->setLastSuccessAt(new \DateTimeImmutable());
                continue;
            }
            if ($result['gone']) {
                $this->em->remove($subscription);
            }
        }

        return $auMoinsUnEnvoi;
    }
}
