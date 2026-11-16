<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Consultation;
use App\Entity\ConsultationPrenatale;
use App\Entity\EtablissementManager;
use App\Entity\ExamenImagerie;
use App\Entity\ExamenLaboratoire;
use App\Entity\Grossesse;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Entity\VisitePostnatale;
use App\Repository\EtablissementEquipeRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Agrège TOUT ce qui a un horaire pour un utilisateur et qui mérite une
 * entrée de calendrier (flux ICS / Google Agenda) :
 *
 *  - rappels de suivi (ANC, DPA, CPON, vaccins EPI, pharmacie) via
 *    ReminderService — sans changement ;
 *  - rendez-vous (Consultation::dateConsultation, présentiel ou
 *    téléconsultation) avec la date et l'heure exactes ;
 *  - prochains rendez-vous prénatal (CPN) et postnatal (CPON) saisis par la
 *    sage-femme (prochainRdv) ;
 *  - examens d'imagerie programmés (ExamenImagerie::scheduledAt) ;
 *  - prélèvements de laboratoire programmés (ExamenLaboratoire::prelevementAt).
 *
 * Les identifiants sont stables (l'UID ne dépend pas de la date) : un
 * rendez-vous reprogrammé est mis à jour dans Google Agenda au lieu d'y
 * être dupliqué, et les événements retirés de la plateforme sont supprimés
 * à la synchronisation suivante.
 *
 * Chaque entrée porte la même forme que les rappels (type, referenceId,
 * titre, detail, date, dateDay, joursAvant, linkPath, location, uid), de
 * sorte que le flux ICS et la synchronisation Google les traitent de façon
 * identique.
 */
final class CalendarEventsService
{
    public const TYPE_RDV = 'RDV';
    public const TYPE_IMAGERIE = 'IMAGERIE';
    public const TYPE_LABO = 'LABO';
    public const TYPE_CPN_RDV = 'CPN_RDV';
    public const TYPE_CPON_RDV = 'CPON_RDV';

    /** Ancienneté maximale conservée pour les rendez-vous passés. */
    public const RETARD_DAYS = 7;

    /** Plafond d'événements « hors rappels » par utilisateur. */
    public const MAX_APPOINTMENTS = 120;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ReminderService $reminders,
        private readonly EtablissementEquipeRepository $equipes,
    ) {
    }

    /**
     * Événements calendrier de l'utilisateur sur [today - retardDays, today + horizonDays].
     *
     * @return list<array<string, mixed>>
     */
    public function collectForUser(User $user, ?\DateTimeImmutable $today = null, int $horizonDays = 400, int $retardDays = self::RETARD_DAYS): array
    {
        $today = ReminderService::doualaToday($today);
        $since = $today->modify(sprintf('-%d days', $retardDays));
        $until = $today->modify(sprintf('+%d days', $horizonDays));
        $events = [];

        // 1. Rappels de suivi (inchangés) : patients et soignants uniquement.
        if ($user instanceof Patient) {
            foreach ($this->reminders->computeForPatient($user, $today, $horizonDays, max($retardDays, 60)) as $rappel) {
                $events[$rappel['uid']] = $rappel;
            }
        } elseif ($user instanceof PersonnelSante) {
            foreach ($this->reminders->computeForPersonnel($user, $today, 180, 250) as $rappel) {
                $events[$rappel['uid']] = $rappel;
            }
        }

        // 2. Rendez-vous (date et heure précises).
        foreach ($this->rendezVousForUser($user, $since, $until) as $consultation) {
            $debut = $consultation->getDateConsultation();
            if ($debut === null) {
                continue;
            }
            $event = $this->appointmentEvent($consultation, $user, $today);
            $events[$event['uid']] = $event;
        }

        // 3. Prochains rendez-vous enregistrés par la sage-femme (suivi
        //    prénatal CPN et postnatal CPON) — heure 09:00 par défaut.
        foreach ($this->materniteRdvForUser($user, $since, $until, $today) as $event) {
            $events[$event['uid']] = $event;
        }

        // 4. Imagerie programmée.
        foreach ($this->examensImagerieForUser($user, $since, $until) as $examen) {
            $debut = $examen->getScheduledAt();
            if ($debut === null) {
                continue;
            }
            $event = $this->imagerieEvent($examen, $user, $today);
            $events[$event['uid']] = $event;
        }

        // 5. Prélèvements de laboratoire programmés.
        foreach ($this->examensLaboratoireForUser($user, $since, $until) as $examen) {
            $debut = $examen->getPrelevementAt();
            if ($debut === null) {
                continue;
            }
            $event = $this->laboratoireEvent($examen, $user, $today);
            $events[$event['uid']] = $event;
        }

        return array_values($events);
    }

    /**
     * Prochains rendez-vous saisis par la sage-femme : suivi prénatal (CPN)
     * et postnatal (CPON). Date seule en base → calage à 09:00 Douala.
     *
     * @return list<array<string, mixed>>
     */
    private function materniteRdvForUser(User $user, \DateTimeImmutable $since, \DateTimeImmutable $until, \DateTimeImmutable $today): array
    {
        $events = [];
        $isPatient = $user instanceof Patient;
        $centre = null;

        if ($user instanceof PersonnelSante) {
            $centre = $user->getEtablissement();
            if ($centre === null) {
                return [];
            }
        } elseif ($user instanceof EtablissementManager) {
            $centre = $this->equipes->findManagedCentre($user);
            if ($centre === null) {
                return [];
            }
        } elseif (!$isPatient) {
            // Médecins et autres rôles : hors périmètre du suivi maternité.
            return [];
        }

        // ── Suivi prénatal (CPN) ───────────────────────────────────────────
        $cpn = $this->em->getRepository(ConsultationPrenatale::class)->createQueryBuilder('c')
            ->leftJoin('c.grossesse', 'g')->addSelect('g')
            ->leftJoin('g.patient', 'p')->addSelect('p')
            ->leftJoin('c.centre', 'ce')->addSelect('ce')
            ->andWhere('c.prochainRdv IS NOT NULL')
            ->andWhere('c.prochainRdv >= :since AND c.prochainRdv <= :until')
            ->andWhere('g.statut IN (:statuts)')
            ->setParameter('since', $since)
            ->setParameter('until', $until->setTime(23, 59, 59))
            ->setParameter('statuts', [Grossesse::STATUT_SUIVI, Grossesse::STATUT_ACCOUCHEE])
            ->orderBy('c.prochainRdv', 'ASC')
            ->setMaxResults(20);

        if ($isPatient) {
            $cpn->andWhere('g.patient = :user')->setParameter('user', $user);
        } else {
            $cpn->andWhere('g.centre = :centre')->setParameter('centre', $centre);
        }

        /** @var list<ConsultationPrenatale> $cpnRows */
        $cpnRows = $cpn->getQuery()->getResult();
        foreach ($cpnRows as $consultation) {
            $jour = $this->asDoualaWall($consultation->getProchainRdv() ?? $since)->setTime(9, 0, 0);
            $centreNom = $consultation->getCentre()?->getNom();
            $patient = $consultation->getGrossesse()?->getPatient();

            $lignes = ['Prochain rendez-vous de suivi prénatal (CPN).'];
            if (!$isPatient && $patient instanceof Patient) {
                $patientNom = trim(sprintf('%s %s', (string) $patient->getPrenom(), (string) $patient->getNom()));
                if ($patientNom !== '') {
                    $lignes[] = sprintf('Patiente : %s', $patientNom);
                }
            }
            if ($centreNom !== null && $centreNom !== '') {
                $lignes[] = sprintf('Établissement : %s', $centreNom);
            }
            $lignes[] = sprintf('Date : %s à 09:00', $this->formatJour($jour));

            $events[] = $this->calendarEntry([
                'type' => self::TYPE_CPN_RDV,
                'referenceId' => (int) $consultation->getId(),
                'titre' => 'Prochain RDV prénatal (CPN)',
                'detail' => implode("\n", $lignes),
                'debut' => $jour,
                'dureeMinutes' => 30,
                'linkPath' => $isPatient ? '/patient/maternite' : '/personnel/maternite',
                'location' => $centreNom,
                'uid' => sprintf('medisecours-CPNRDV-%d@medisecours.cm', (int) $consultation->getId()),
                'today' => $today,
            ]);
        }

        // ── Suivi postnatal (CPON) ─────────────────────────────────────────
        $cpon = $this->em->getRepository(VisitePostnatale::class)->createQueryBuilder('v')
            ->leftJoin('v.patient', 'p')->addSelect('p')
            ->leftJoin('v.centre', 'ce')->addSelect('ce')
            ->andWhere('v.prochainRdv IS NOT NULL')
            ->andWhere('v.prochainRdv >= :since AND v.prochainRdv <= :until')
            ->setParameter('since', $since)
            ->setParameter('until', $until->setTime(23, 59, 59))
            ->orderBy('v.prochainRdv', 'ASC')
            ->setMaxResults(20);

        if ($isPatient) {
            $cpon->andWhere('v.patient = :user')->setParameter('user', $user);
        } else {
            $cpon->andWhere('v.centre = :centre')->setParameter('centre', $centre);
        }

        /** @var list<VisitePostnatale> $cponRows */
        $cponRows = $cpon->getQuery()->getResult();
        foreach ($cponRows as $visite) {
            $jour = $this->asDoualaWall($visite->getProchainRdv() ?? $since)->setTime(9, 0, 0);
            $centreNom = $visite->getCentre()?->getNom();
            $patient = $visite->getPatient();

            $lignes = ['Prochain rendez-vous de suivi postnatal (CPON).'];
            if (!$isPatient && $patient instanceof Patient) {
                $patientNom = trim(sprintf('%s %s', (string) $patient->getPrenom(), (string) $patient->getNom()));
                if ($patientNom !== '') {
                    $lignes[] = sprintf('Patiente : %s', $patientNom);
                }
            }
            if ($centreNom !== null && $centreNom !== '') {
                $lignes[] = sprintf('Établissement : %s', $centreNom);
            }
            $lignes[] = sprintf('Date : %s à 09:00', $this->formatJour($jour));

            $events[] = $this->calendarEntry([
                'type' => self::TYPE_CPON_RDV,
                'referenceId' => (int) $visite->getId(),
                'titre' => 'Prochain RDV postnatal (CPON)',
                'detail' => implode("\n", $lignes),
                'debut' => $jour,
                'dureeMinutes' => 30,
                'linkPath' => $isPatient ? '/patient/maternite' : '/personnel/maternite',
                'location' => $centreNom,
                'uid' => sprintf('medisecours-CPONRDV-%d@medisecours.cm', (int) $visite->getId()),
                'today' => $today,
            ]);
        }

        return $events;
    }

    /** @return list<Consultation> */
    private function rendezVousForUser(User $user, \DateTimeImmutable $since, \DateTimeImmutable $until): array
    {
        $qb = $this->em->getRepository(Consultation::class)->createQueryBuilder('c')
            ->leftJoin('c.medecin', 'm')->addSelect('m')
            ->leftJoin('c.etablissement', 'e')->addSelect('e')
            ->leftJoin('c.patient', 'p')->addSelect('p')
            ->andWhere('c.dateConsultation IS NOT NULL')
            ->andWhere('c.dateConsultation >= :since AND c.dateConsultation <= :until')
            ->andWhere('c.statut != :annulee')
            ->setParameter('since', $since)
            ->setParameter('until', $until->setTime(23, 59, 59))
            ->setParameter('annulee', Consultation::STATUT_ANNULEE)
            ->orderBy('c.dateConsultation', 'ASC')
            ->setMaxResults(self::MAX_APPOINTMENTS);

        if ($user instanceof Patient) {
            $qb->andWhere('c.patient = :user')->setParameter('user', $user);
        } elseif ($user instanceof Medecin) {
            $qb->andWhere('c.medecin = :user')->setParameter('user', $user);
        } elseif ($user instanceof PersonnelSante) {
            $centre = $user->getEtablissement();
            if ($centre === null) {
                return [];
            }
            $qb->andWhere('c.etablissement = :centre')->setParameter('centre', $centre);
        } elseif ($user instanceof EtablissementManager) {
            $centre = $this->equipes->findManagedCentre($user);
            if ($centre === null) {
                return [];
            }
            $qb->andWhere('c.etablissement = :centre')->setParameter('centre', $centre);
        } else {
            return [];
        }

        /** @var list<Consultation> $result */
        $result = $qb->getQuery()->getResult();

        return $result;
    }

    /** @return list<ExamenImagerie> */
    private function examensImagerieForUser(User $user, \DateTimeImmutable $since, \DateTimeImmutable $until): array
    {
        $qb = $this->em->getRepository(ExamenImagerie::class)->createQueryBuilder('x')
            ->leftJoin('x.patient', 'p')->addSelect('p')
            ->leftJoin('x.centre', 'ce')->addSelect('ce')
            // Un examen « programmé » est encore à venir (demandé ou planifié).
            ->andWhere('x.statut IN (:statuts)')
            ->andWhere('x.scheduledAt IS NOT NULL')
            ->andWhere('x.scheduledAt >= :since AND x.scheduledAt <= :until')
            ->setParameter('statuts', [ExamenImagerie::STATUT_DEMANDE, ExamenImagerie::STATUT_PROGRAMME])
            ->setParameter('since', $since)
            ->setParameter('until', $until->setTime(23, 59, 59))
            ->orderBy('x.scheduledAt', 'ASC')
            ->setMaxResults(60);

        if ($user instanceof Patient) {
            $qb->andWhere('x.patient = :user')->setParameter('user', $user);
        } elseif ($user instanceof PersonnelSante) {
            $centre = $user->getEtablissement();
            if ($centre === null) {
                return [];
            }
            $qb->andWhere('x.centre = :centre')->setParameter('centre', $centre);
        } elseif ($user instanceof EtablissementManager) {
            $centre = $this->equipes->findManagedCentre($user);
            if ($centre === null) {
                return [];
            }
            $qb->andWhere('x.centre = :centre')->setParameter('centre', $centre);
        } else {
            // Les médecins n'ont pas la file des examens dans leur agenda.
            return [];
        }

        /** @var list<ExamenImagerie> $result */
        $result = $qb->getQuery()->getResult();

        return $result;
    }

    /** @return list<ExamenLaboratoire> */
    private function examensLaboratoireForUser(User $user, \DateTimeImmutable $since, \DateTimeImmutable $until): array
    {
        $qb = $this->em->getRepository(ExamenLaboratoire::class)->createQueryBuilder('x')
            ->leftJoin('x.patient', 'p')->addSelect('p')
            ->leftJoin('x.centre', 'ce')->addSelect('ce')
            // Prélèvement pas encore effectué (statut DEMANDE) avec date planifiée.
            ->andWhere('x.statut = :statut')
            ->andWhere('x.prelevementAt IS NOT NULL')
            ->andWhere('x.prelevementAt >= :since AND x.prelevementAt <= :until')
            ->setParameter('statut', ExamenLaboratoire::STATUT_DEMANDE)
            ->setParameter('since', $since)
            ->setParameter('until', $until->setTime(23, 59, 59))
            ->orderBy('x.prelevementAt', 'ASC')
            ->setMaxResults(60);

        if ($user instanceof Patient) {
            $qb->andWhere('x.patient = :user')->setParameter('user', $user);
        } elseif ($user instanceof PersonnelSante) {
            $centre = $user->getEtablissement();
            if ($centre === null) {
                return [];
            }
            $qb->andWhere('x.centre = :centre')->setParameter('centre', $centre);
        } elseif ($user instanceof EtablissementManager) {
            $centre = $this->equipes->findManagedCentre($user);
            if ($centre === null) {
                return [];
            }
            $qb->andWhere('x.centre = :centre')->setParameter('centre', $centre);
        } else {
            return [];
        }

        /** @var list<ExamenLaboratoire> $result */
        $result = $qb->getQuery()->getResult();

        return $result;
    }

    /** @return array<string, mixed> */
    private function appointmentEvent(Consultation $consultation, User $syncUser, \DateTimeImmutable $today): array
    {
        $debut = $this->asDoualaWall($consultation->getDateConsultation() ?? $today);
        $isTele = $consultation->getMode() === Consultation::MODE_TELECONSULTATION;
        $titre = $isTele ? 'Téléconsultation' : 'Rendez-vous médical';
        $motif = trim((string) $consultation->getMotif());
        $etablissement = $consultation->getEtablissement();
        $centreNom = $etablissement?->getNom();
        $medecin = $consultation->getMedecin();
        $medecinNom = $medecin ? trim(sprintf('%s %s', (string) $medecin->getPrenom(), (string) $medecin->getNom())) : '';
        $patient = $consultation->getPatient();

        $local = $debut->setTimezone(new \DateTimeZone('Africa/Douala'));
        $lignes = [];
        if ($motif !== '') {
            $lignes[] = sprintf('Motif : %s', $motif);
        }
        if ($centreNom !== null && $centreNom !== '') {
            $lignes[] = sprintf('Établissement : %s', $centreNom);
        }
        if ($medecinNom !== '') {
            $lignes[] = sprintf('Praticien : Dr %s', $medecinNom);
        }
        // Les soignants voient de QUEL patient il s'agit ; le patient ne se voit pas lui-même.
        if (!$syncUser instanceof Patient && $patient instanceof Patient) {
            $patientNom = trim(sprintf('%s %s', (string) $patient->getPrenom(), (string) $patient->getNom()));
            if ($patientNom !== '') {
                $lignes[] = sprintf('Patient : %s', $patientNom);
            }
        }
        $lignes[] = sprintf('Date : %s à %s', $this->formatJour($debut), $local->format('H:i'));
        $lignes[] = $isTele ? 'Modalité : téléconsultation (visioconférence depuis l’application)' : 'Modalité : présentiel';

        return $this->calendarEntry([
            'type' => self::TYPE_RDV,
            'referenceId' => (int) $consultation->getId(),
            'titre' => $motif !== '' ? sprintf('%s — %s', $titre, $motif) : $titre,
            'detail' => implode("\n", $lignes),
            'debut' => $debut,
            'dureeMinutes' => 30,
            'linkPath' => $this->appointmentLinkFor($syncUser),
            'location' => $isTele ? null : $centreNom,
            'uid' => sprintf('medisecours-RDV-%d@medisecours.cm', (int) $consultation->getId()),
            'today' => $today,
        ]);
    }

    /** @return array<string, mixed> */
    private function imagerieEvent(ExamenImagerie $examen, User $syncUser, \DateTimeImmutable $today): array
    {
        $debut = $this->asDoualaWall($examen->getScheduledAt() ?? $today);
        $centreNom = $examen->getCentre()?->getNom();
        $salle = trim((string) $examen->getSalle());

        $lignes = [sprintf('Examen : %s (%s)', $examen->getLibelle(), $examen->getModalite())];
        if (trim($examen->getRegion()) !== '') {
            $lignes[] = sprintf('Région : %s', $examen->getRegion());
        }
        $patient = $examen->getPatient();
        if (!$syncUser instanceof Patient && $patient instanceof Patient) {
            $patientNom = trim(sprintf('%s %s', (string) $patient->getPrenom(), (string) $patient->getNom()));
            if ($patientNom !== '') {
                $lignes[] = sprintf('Patient : %s', $patientNom);
            }
        }
        if ($centreNom !== null && $centreNom !== '') {
            $lignes[] = sprintf('Établissement : %s', $centreNom);
        }
        if ($salle !== '') {
            $lignes[] = sprintf('Salle : %s', $salle);
        }
        $lignes[] = sprintf('Date : %s à %s', $this->formatJour($debut), $debut->setTimezone(new \DateTimeZone('Africa/Douala'))->format('H:i'));

        $location = $centreNom ?? '';
        if ($salle !== '') {
            $location = $location !== '' ? sprintf('%s — salle %s', $location, $salle) : sprintf('Salle %s', $salle);
        }

        return $this->calendarEntry([
            'type' => self::TYPE_IMAGERIE,
            'referenceId' => (int) $examen->getId(),
            'titre' => sprintf('Examen d’imagerie — %s', $examen->getLibelle()),
            'detail' => implode("\n", $lignes),
            'debut' => $debut,
            'dureeMinutes' => 60,
            'linkPath' => $syncUser instanceof Patient ? '/patient/dossier' : '/personnel/imagerie',
            'location' => $location !== '' ? $location : null,
            'uid' => sprintf('medisecours-IMAGERIE-%d@medisecours.cm', (int) $examen->getId()),
            'today' => $today,
        ]);
    }

    /** @return array<string, mixed> */
    private function laboratoireEvent(ExamenLaboratoire $examen, User $syncUser, \DateTimeImmutable $today): array
    {
        $debut = $this->asDoualaWall($examen->getPrelevementAt() ?? $today);
        $centreNom = $examen->getCentre()?->getNom();

        $lignes = [sprintf('Analyse : %s (%s)', $examen->getLibelle(), $examen->getTypeExamen())];
        $patient = $examen->getPatient();
        if (!$syncUser instanceof Patient && $patient instanceof Patient) {
            $patientNom = trim(sprintf('%s %s', (string) $patient->getPrenom(), (string) $patient->getNom()));
            if ($patientNom !== '') {
                $lignes[] = sprintf('Patient : %s', $patientNom);
            }
        }
        if ($centreNom !== null && $centreNom !== '') {
            $lignes[] = sprintf('Établissement : %s', $centreNom);
        }
        $lignes[] = sprintf('Date du prélèvement : %s à %s', $this->formatJour($debut), $debut->setTimezone(new \DateTimeZone('Africa/Douala'))->format('H:i'));

        return $this->calendarEntry([
            'type' => self::TYPE_LABO,
            'referenceId' => (int) $examen->getId(),
            'titre' => sprintf('Prélèvement laboratoire — %s', $examen->getLibelle()),
            'detail' => implode("\n", $lignes),
            'debut' => $debut,
            'dureeMinutes' => 30,
            'linkPath' => $syncUser instanceof Patient ? '/patient/dossier' : '/personnel/laboratoire',
            'location' => $centreNom,
            'uid' => sprintf('medisecours-LABO-%d@medisecours.cm', (int) $examen->getId()),
            'today' => $today,
        ]);
    }

    /** Lien « Ouvrir MediSecours » selon le rôle de celui qui synchronise. */
    private function appointmentLinkFor(User $syncUser): string
    {
        if ($syncUser instanceof Patient) {
            return '/patient/consultations';
        }
        if ($syncUser instanceof Medecin) {
            return '/medecin/consultations';
        }

        return '/personnel/accueil';
    }

    /**
     * @param array{type:string, referenceId:int, titre:string, detail:string, debut:\DateTimeImmutable, dureeMinutes:int, linkPath:string, location:?string, uid:string, today:\DateTimeImmutable} $input
     * @return array<string, mixed>
     */
    private function calendarEntry(array $input): array
    {
        $debut = $input['debut']->setTimezone(new \DateTimeZone('Africa/Douala'));
        $jour = $debut->setTime(0, 0, 0);
        $joursAvant = (int) $input['today']->diff($jour)->format('%r%a');

        return [
            'type' => $input['type'],
            'referenceId' => $input['referenceId'],
            'grossesseId' => 0,
            'code' => null,
            'titre' => $input['titre'],
            'detail' => $input['detail'],
            'date' => $debut,
            'dateDay' => $jour->format('Y-m-d'),
            'joursAvant' => $joursAvant,
            'enRetard' => $joursAvant < 0,
            'linkPath' => $input['linkPath'],
            'location' => $input['location'],
            'uid' => $input['uid'],
            'googleCalendarUrl' => IcsService::googleCalendarUrl(
                'MediSecours+ : ' . $input['titre'],
                $debut,
                $debut->modify(sprintf('+%d minutes', $input['dureeMinutes'])),
                $input['detail'] . "\n\nMediSecours+",
                (string) ($input['location'] ?? ''),
            ),
        ];
    }

    /**
     * Ré-étiquette un horodatage lu en base comme heure locale Douala.
     * La base stocke des heures « murales » sans fuseau ; Doctrine les
     * rend avec le fuseau par défaut de PHP (Africa/Douala en conteneur).
     * Ce réétiquetage reste correct même si le php.ini ne fixe pas le TZ.
     */
    private function asDoualaWall(\DateTimeImmutable $date): \DateTimeImmutable
    {
        return new \DateTimeImmutable($date->format('Y-m-d H:i:s'), new \DateTimeZone('Africa/Douala'));
    }

    private function formatJour(\DateTimeImmutable $date): string
    {
        static $jours = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
        static $mois = [1 => 'janvier', 2 => 'février', 3 => 'mars', 4 => 'avril', 5 => 'mai', 6 => 'juin', 7 => 'juillet', 8 => 'août', 9 => 'septembre', 10 => 'octobre', 11 => 'novembre', 12 => 'décembre'];

        $local = $date->setTimezone(new \DateTimeZone('Africa/Douala'));

        return sprintf(
            '%s %d %s %d',
            $jours[(int) $local->format('w')],
            (int) $local->format('j'),
            $mois[(int) $local->format('n')],
            (int) $local->format('Y'),
        );
    }
}
