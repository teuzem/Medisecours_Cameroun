<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Consultation;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\EtablissementEquipe;
use App\Entity\EtablissementManager;
use App\Entity\Hospitalisation;
use App\Entity\HospitalService;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Service\ConsultationClosureService;
use App\Service\ConsultationNotificationService;
use App\Repository\EtablissementEquipeRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Annotation\Route;

/** Parcours consultation présentielle, du dossier de soins à la consultation. */
class ConsultationFlowController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ConsultationNotificationService $alerts,
        private readonly ConsultationClosureService $closure,
        private readonly MessageBusInterface $bus,
        private readonly EtablissementEquipeRepository $equipeRepository,
    ) {
    }

    #[Route('/api/personnel/dossiers/{id}/orienter-consultation', name: 'api_personnel_orienter_consultation', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function refer(int $id, Request $request): JsonResponse
    {
        $actor = $this->activePersonnel();
        $dossier = $this->em->getRepository(DossierMedical::class)->find($id);
        if (!$dossier instanceof DossierMedical) {
            throw new NotFoundHttpException('Dossier introuvable.');
        }
        $centre = $dossier->getCentre();
        if (!$centre || $centre->getId() !== $actor->getEtablissement()?->getId()) {
            throw new AccessDeniedHttpException('Ce dossier ne relève pas de votre établissement.');
        }
        $patient = $dossier->getPatient();
        if (!$patient instanceof Patient) {
            throw new BadRequestHttpException('Dossier sans patient exploitable.');
        }

        $data = $request->toArray();
        $specialite = trim((string) ($data['specialite'] ?? 'Médecine générale'));
        $motif = trim((string) ($data['motif'] ?? 'Orientation depuis le dossier de soins'));
        $priorite = strtoupper(trim((string) ($data['priorite'] ?? 'NORMALE')));
        if (!in_array($priorite, ['NORMALE', 'URGENTE', 'CRITIQUE'], true)) {
            $priorite = 'NORMALE';
        }

        $consultation = (new Consultation())
            ->setPatient($patient)
            ->setEtablissement($centre)
            ->setDossier($dossier)
            ->setSpecialite(mb_substr($specialite, 0, 120))
            ->setMotif(mb_substr($motif, 0, 2000))
            ->setPriorite($priorite)
            ->setStatut('OUVERTE')
            ->setMode('PRESENTIEL')
            ->setServiceMedical(mb_substr(trim((string) ($data['service'] ?? $actor->getFonction() ?? '')), 0, 120) ?: null)
            ->setSourceOrientation($actor instanceof \App\Entity\PersonnelSante && $actor->getTypePersonnel() === \App\Entity\PersonnelSante::TYPE_RECEPTIONNISTE ? 'ACCUEIL' : 'SOINS');
        $this->em->persist($consultation);
        $event = (new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($patient)
            ->setType(DossierEvenement::TYPE_CONSULTATION)
            ->setTitre('Orientation vers une consultation ' . $specialite)
            ->setDetails([
                'motif' => $motif,
                'priorite' => $priorite,
                'specialite' => $specialite,
                'service' => $consultation->getServiceMedical(),
                'source' => $consultation->getSourceOrientation(),
            ])
            ->setAuteur($actor);
        $this->em->persist($event);
        $this->em->flush();
        $event->setDetails(array_merge($event->getDetails() ?? [], ['consultationId' => $consultation->getId()]));
        $this->em->flush();

        $this->alerts->referral($consultation, $actor);
        $this->publish('consultation_created', $consultation, $this->targets($consultation));

        return new JsonResponse(['consultation' => $this->serialize($consultation)], 201);
    }

    #[Route('/api/consultations-presentielles', name: 'api_consultations_presentielles_liste', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $qb = $this->em->getRepository(Consultation::class)->createQueryBuilder('c')
            ->where('c.mode = :mode')->setParameter('mode', 'PRESENTIEL')
            ->orderBy('c.createdAt', 'DESC')->setMaxResults(200);

        if ($dossierId = (int) $request->query->get('dossier')) {
            $qb->andWhere('c.dossier = :dossier')->setParameter('dossier', $dossierId);
        }
        if ($statut = (string) $request->query->get('statut')) {
            $qb->andWhere('c.statut = :statut')->setParameter('statut', $statut);
        }
        if ($user instanceof Patient) {
            $qb->andWhere('c.patient = :user')->setParameter('user', $user);
        } elseif ($user instanceof Medecin) {
            $qb->andWhere('c.etablissement = :centre')->setParameter('centre', $user->getEtablissementActif());
        } elseif ($user instanceof PersonnelSante) {
            $qb->andWhere('c.etablissement = :centre')->setParameter('centre', $user->getEtablissement());
        } elseif ($user instanceof EtablissementManager) {
            $centre = $this->equipeRepository->findManagedCentre($user);
            if (!$centre) {
                return new JsonResponse(['consultations' => [], 'comptes' => $this->counts([])]);
            }
            $qb->andWhere('c.etablissement = :centre')->setParameter('centre', $centre);
        }

        $rows = $qb->getQuery()->getResult();

        return new JsonResponse([
            'consultations' => array_map(fn (Consultation $c): array => $this->serialize($c), $rows),
            'comptes' => $this->counts($rows),
        ]);
    }

    #[Route('/api/consultations-presentielles/{id}', name: 'api_consultations_presentielles_detail', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function detail(int $id): JsonResponse
    {
        $c = $this->find($id);
        $dossier = $c->getDossier();
        $events = [];
        if ($dossier instanceof DossierMedical) {
            foreach ($this->em->getRepository(DossierEvenement::class)->findBy(
                ['dossier' => $dossier], ['createdAt' => 'DESC'], 100
            ) as $event) {
                if (!$event instanceof DossierEvenement) continue;
                $events[] = [
                    'id' => $event->getId(), 'type' => $event->getType(), 'titre' => $event->getTitre(),
                    'details' => $event->getDetails(),
                    'auteur' => $event->getAuteur() ? trim($event->getAuteur()->getPrenom() . ' ' . $event->getAuteur()->getNom()) : 'Système',
                    'date' => $event->getCreatedAt()->format('c'),
                ];
            }
        }

        return new JsonResponse([
            'consultation' => $this->serialize($c),
            'dossier' => $dossier ? [
                'id' => $dossier->getId(), 'numero' => $dossier->getNumero(), 'statut' => $dossier->getStatut(),
                'nombreVisites' => $dossier->getNombreVisites(),
            ] : null,
            'evenements' => $events,
        ]);
    }

    #[Route('/api/consultations-presentielles/{id}/prendre', name: 'api_consultations_presentielles_prendre', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function take(int $id): JsonResponse
    {
        $doctor = $this->requireDoctor();
        $c = $this->find($id);
        if ($c->getStatut() !== 'OUVERTE' || $c->getMedecin() !== null) {
            throw new BadRequestHttpException('Cette consultation n’est plus disponible.');
        }
        if ($c->getEtablissement()?->getId() !== $doctor->getEtablissementActif()?->getId()) {
            throw new AccessDeniedHttpException('Cette consultation ne relève pas de votre établissement actif.');
        }
        $c->setMedecin($doctor)->setStatut('EN_COURS');
        $this->em->flush();
        $this->alerts->accepted($c, $doctor);
        $this->publish('consultation_accepted', $c, $this->targets($c));

        return new JsonResponse(['consultation' => $this->serialize($c)]);
    }

    #[Route('/api/consultations-presentielles/{id}/terminer', name: 'api_consultations_presentielles_terminer', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function finish(int $id, Request $request): JsonResponse
    {
        $doctor = $this->requireDoctor();
        $c = $this->find($id);
        if ($c->getMedecin()?->getId() !== $doctor->getId() || $c->getStatut() !== 'EN_COURS') {
            throw new AccessDeniedHttpException('Seul le médecin en charge peut terminer cette consultation.');
        }
        $data = $request->toArray();
        $compteRendu = trim((string) ($data['compteRendu'] ?? ''));
        if ($compteRendu === '') {
            throw new BadRequestHttpException('Le compte rendu est obligatoire.');
        }
        $c->setCompteRendu(mb_substr($compteRendu, 0, 20000));
        $c->setStatut('TERMINEE');
        $this->em->flush();
        $this->closure->finalize($c);
        $this->alerts->closed($c, $doctor);
        $this->publish('consultation_closed', $c, $this->targets($c));

        return new JsonResponse(['consultation' => $this->serialize($c)]);
    }

    #[Route('/api/consultations-presentielles/{id}/arrivee', name: 'api_consultations_presentielles_arrivee', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function arrival(int $id): JsonResponse
    {
        $actor = $this->requireUser();
        $c = $this->find($id);
        if (!in_array($c->getStatut(), ['OUVERTE', 'EN_COURS'], true)) {
            throw new BadRequestHttpException('Cette consultation n’est plus recevable.');
        }
        $c->setDateConsultation($c->getDateConsultation() ?? new \DateTimeImmutable());
        $dossier = $c->getDossier();
        if ($dossier instanceof DossierMedical) {
            $this->em->persist((new DossierEvenement())
                ->setDossier($dossier)
                ->setPatient($c->getPatient())
                ->setType(DossierEvenement::TYPE_CONSULTATION)
                ->setTitre('Arrivée du patient en consultation ' . ($c->getSpecialite() ?? ''))
                ->setDetails(['consultationId' => $c->getId(), 'service' => $c->getServiceMedical()])
                ->setAuteur($actor));
        }
        $this->em->flush();
        $this->alerts->arrived($c, $actor);
        $this->publish('consultation_arrived', $c, $this->targets($c));

        return new JsonResponse(['consultation' => $this->serialize($c)]);
    }

    #[Route('/api/consultations-presentielles/{id}/hospitaliser', name: 'api_consultations_presentielles_hospitaliser', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function hospitalize(int $id, Request $request): JsonResponse
    {
        $actor = $this->requireUser();
        $c = $this->find($id);
        if (!in_array($c->getStatut(), ['EN_COURS', 'TERMINEE'], true)) {
            throw new BadRequestHttpException('Une consultation doit être en cours ou terminée pour donner lieu à une admission.');
        }
        if ($c->getHospitalisationNumero() !== null) {
            throw new BadRequestHttpException('Cette consultation a déjà donné lieu à une admission.');
        }
        $centre = $c->getEtablissement();
        $patient = $c->getPatient();
        if (!$centre instanceof \App\Entity\CentreDeSante || !$patient instanceof Patient) {
            throw new BadRequestHttpException('Consultation incomplète pour une admission.');
        }
        $data = $request->toArray();
        $service = null;
        if (!empty($data['serviceId'])) {
            $service = $this->em->getRepository(HospitalService::class)->find((int) $data['serviceId']);
            if (!$service instanceof HospitalService) {
                throw new BadRequestHttpException('Service introuvable.');
            }
        }
        $motif = trim((string) ($data['motif'] ?? 'Admission après consultation'));
        $hospitalisation = (new Hospitalisation())
            ->setCentre($centre)
            ->setNumero('HOSP-' . (new \DateTimeImmutable())->format('Ymd') . '-' . random_int(1000, 9999))
            ->setPatient($patient)
            ->setDossier($c->getDossier())
            ->setService($service)
            ->setStatut(Hospitalisation::STATUT_ADMIS)
            ->setModeEntree(Hospitalisation::MODE_CONSULTATION)
            ->setMotif(mb_substr($motif, 0, 2000))
            ->setDiagnosticEntree(mb_substr((string) ($data['diagnostic'] ?? $c->getCompteRendu() ?? ''), 0, 2000))
            ->setDateAdmission(new \DateTimeImmutable());
        $this->em->persist($hospitalisation);
        $c->setHospitalisationNumero($hospitalisation->getNumero());
        $dossier = $c->getDossier();
        if ($dossier instanceof DossierMedical) {
            $this->em->persist((new DossierEvenement())
                ->setDossier($dossier)
                ->setPatient($patient)
                ->setType(DossierEvenement::TYPE_CONSULTATION)
                ->setTitre('Admission en établissement : ' . $hospitalisation->getNumero())
                ->setDetails(['consultationId' => $c->getId(), 'hospitalisationId' => $hospitalisation->getId()])
                ->setAuteur($actor));
        }
        $this->em->flush();
        $this->alerts->hospitalized($c, $hospitalisation, $actor);
        $this->publish('consultation_hospitalisee', $c, $this->targets($c), [
            'hospitalisationNumero' => $hospitalisation->getNumero(),
        ]);

        return new JsonResponse([
            'consultation' => $this->serialize($c),
            'hospitalisation' => [
                'id' => $hospitalisation->getId(),
                'numero' => $hospitalisation->getNumero(),
                'statut' => $hospitalisation->getStatut(),
            ],
        ], 201);
    }

    #[Route('/api/consultations-presentielles/{id}/absent', name: 'api_consultations_presentielles_absent', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function absent(int $id, Request $request): JsonResponse
    {
        $actor = $this->requireUser();
        $c = $this->find($id);
        if (!in_array($c->getStatut(), ['OUVERTE', 'EN_COURS'], true)) {
            throw new BadRequestHttpException('Statut incompatible.');
        }
        $motif = trim((string) ($request->toArray()['motif'] ?? 'Patient absent au rendez-vous'));
        $c->setStatut('ANNULEE')->setMotifAbsence(mb_substr($motif, 0, 2000));
        if ($c->getDossier() instanceof DossierMedical && $c->getPatient() instanceof Patient) {
            $this->em->persist((new DossierEvenement())
                ->setDossier($c->getDossier())
                ->setPatient($c->getPatient())
                ->setCentre($c->getEtablissement())
                ->setType(DossierEvenement::TYPE_NOTE)
                ->setTitre('Patient absent : ' . mb_substr($motif, 0, 120))
                ->setDetails(['consultationId' => $c->getId(), 'motif' => $motif])
                ->setAuteur($actor));
        }
        $this->em->flush();
        $this->alerts->noShow($c, $actor);
        $this->publish('consultation_cancelled', $c, $this->targets($c));

        return new JsonResponse(['consultation' => $this->serialize($c)]);
    }

    // ---------- Helpers ----------

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) throw new AccessDeniedHttpException('Authentification requise.');
        return $user;
    }

    private function requireDoctor(): Medecin
    {
        $user = $this->requireUser();
        if (!$user instanceof Medecin || !$user->isEstValide()) {
            throw new AccessDeniedHttpException('Réservé aux médecins validés.');
        }
        return $user;
    }

    private function activePersonnel(): PersonnelSante
    {
        $user = $this->requireUser();
        if (!$user instanceof PersonnelSante || !$user->estValide() || !$user->getEtablissement()) {
            throw new AccessDeniedHttpException('Personnel de santé actif requis.');
        }
        $member = $this->em->getRepository(EtablissementEquipe::class)->findOneBy([
            'user' => $user, 'etablissement' => $user->getEtablissement(), 'statut' => 'ACTIF',
        ]);
        if (!$member instanceof EtablissementEquipe) {
            throw new AccessDeniedHttpException('Vous n’êtes pas en service dans cet établissement.');
        }
        return $user;
    }

    private function find(int $id): Consultation
    {
        $c = $this->em->getRepository(Consultation::class)->find($id);
        if (!$c instanceof Consultation) throw new NotFoundHttpException('Consultation introuvable.');

        $user = $this->getUser();
        if ($user instanceof User && !$user->isPlatformAdmin()) {
            $centre = $c->getEtablissement();
            $allowed = (string) $user->getId() === (string) ($c->getPatient()?->getId() ?? '')
                || (string) $user->getId() === (string) ($c->getMedecin()?->getId() ?? '')
                || ($user instanceof EtablissementManager && $centre !== null && $this->equipeRepository->canManage($user, $centre))
                || ($user instanceof PersonnelSante && $centre !== null && $user->getEtablissement()?->getId() === $centre->getId());
            if (!$allowed) {
                throw new AccessDeniedHttpException('Accès à cette consultation refusé.');
            }
        }

        return $c;
    }

    /** @return list<string> */
    private function targets(Consultation $c): array
    {
        $ids = [];
        $patient = $c->getPatient();
        if ($patient instanceof User) $ids[] = (string) $patient->getId();
        $doctor = $c->getMedecin();
        if ($doctor instanceof User) $ids[] = (string) $doctor->getId();

        $centre = $c->getEtablissement();
        if ($centre !== null) {
            foreach ($this->em->getRepository(EtablissementEquipe::class)->findBy([
                'etablissement' => $centre, 'statut' => 'ACTIF',
            ]) as $member) {
                if ($member instanceof EtablissementEquipe && $member->getUser() !== null) {
                    $ids[] = (string) $member->getUser()->getId();
                }
            }
            // Administrateurs plateforme par requête ciblée (jamais findAll()) :
            // les rôles sont stockés en JSON, recherche textuelle bornée.
            try {
                $adminIds = $this->em->getConnection()->fetchFirstColumn(
                    'SELECT id::text FROM "user" WHERE roles::text LIKE ? OR roles::text LIKE ?',
                    ['%"ROLE_ADMIN"%', '%"ROLE_SUPER_ADMIN"%'],
                );
                foreach ($adminIds as $adminId) $ids[] = (string) $adminId;
            } catch (\Throwable) {
                // La notification temps réel reste best-effort.
            }
        }

        return array_values(array_unique($ids));
    }

    private function publish(string $event, Consultation $c, array $targets, array $extra = []): void
    {
        if ($targets === []) return;
        $this->bus->dispatch(new WebSocketNotification(
            event: $event,
            payload: array_merge(
                ['id' => $c->getId(), 'statut' => $c->getStatut(), 'motif' => $c->getMotif(), 'specialite' => $c->getSpecialite()],
                $extra,
            ),
            targetUserIds: $targets,
        ));
    }

    /** @param Consultation[] $rows */
    private function counts(array $rows): array
    {
        $out = ['OUVERTE' => 0, 'EN_COURS' => 0, 'TERMINEE' => 0, 'ANNULEE' => 0];
        foreach ($rows as $c) {
            $statut = $c->getStatut();
            $out[$statut] = ($out[$statut] ?? 0) + 1;
        }
        return $out;
    }

    private function serialize(Consultation $c): array
    {
        $patient = $c->getPatient();
        $doctor = $c->getMedecin();
        return [
            'id' => $c->getId(),
            'statut' => $c->getStatut(),
            'motif' => $c->getMotif(),
            'specialite' => $c->getSpecialite(),
            'serviceMedical' => $c->getServiceMedical(),
            'sourceOrientation' => $c->getSourceOrientation(),
            'hospitalisationNumero' => $c->getHospitalisationNumero(),
            'motifAbsence' => $c->getMotifAbsence(),
            'priorite' => $c->getPriorite(),
            'mode' => $c->getMode(),
            'compteRendu' => $c->getCompteRendu(),
            'createdAt' => $c->getCreatedAt()?->format('c'),
            'closedAt' => $c->getClosedAt()?->format('c'),
            'dossierId' => $c->getDossier()?->getId(),
            'etablissementId' => $c->getEtablissement()?->getId(),
            'patient' => $patient ? [
                'id' => (string) $patient->getId(),
                'nom' => trim($patient->getPrenom() . ' ' . $patient->getNom()),
                'telephone' => $patient->getTelephone(),
            ] : null,
            'medecin' => $doctor ? [
                'id' => (string) $doctor->getId(),
                'nom' => trim($doctor->getPrenom() . ' ' . $doctor->getNom()),
            ] : null,
        ];
    }
}
