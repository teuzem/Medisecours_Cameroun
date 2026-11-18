<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\DossierEvenement;
use App\Entity\OrdonnancePharmacie;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Repository\EtablissementEquipeRepository;
use App\Repository\OrdonnancePharmacieRepository;
use App\Service\ClinicalMailerService;
use App\Service\EmailVerificationService;
use App\Service\NotificationService;
use App\Service\PdfGeneratorService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Circuit pharmacie de l'établissement.
 *
 * Pharmacie (pharmacien connecté) :
 *  - GET  /api/personnel/pharmacie/ordonnances         : file d'attente,
 *  - POST /api/personnel/pharmacie/ordonnances/{id}/facturer : monter la facture,
 *  - POST /api/personnel/pharmacie/ordonnances/{id}/payer    : confirmer le paiement (caisse),
 *  - POST /api/personnel/pharmacie/ordonnances/{id}/administrer : préparer pour l'infirmier,
 *  - POST /api/personnel/pharmacie/ordonnances/{id}/annuler  : annuler (motif).
 *
 * Patient :
 *  - GET  /api/patient/ordonnances-pharmacie                 : ses ordonnances,
 *  - POST /api/patient/ordonnances-pharmacie/{id}/demander-administration.
 *
 * Aucune transaction financière n'est traitée ici : le paiement se fait
 * en caisse physique ; le pharmacien ne fait que confirmer le statut.
 */
class PharmacieController extends AbstractController
{
    use PersonnelAccessTrait;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly OrdonnancePharmacieRepository $ordonnances,
        private readonly NotificationService $notifications,
        private readonly MessageBusInterface $messageBus,
        private readonly PdfGeneratorService $pdfGenerator,
        private readonly ClinicalMailerService $clinicalMailer,
        private readonly EmailVerificationService $emailVerificationService,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    // Pharmacien

    /**
     * GET /api/personnel/pharmacie/ordonnances?statut=
     */
    #[Route('/api/personnel/pharmacie/ordonnances', name: 'api_personnel_pharmacie_ordonnances', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePharmacien($personnel);

        $qb = $this->ordonnances->createQueryBuilder('o')
            ->where('o.centre = :centre')
            ->setParameter('centre', $personnel->getEtablissement())
            ->orderBy('o.createdAt', 'DESC')
            ->setMaxResults(100);

        $statut = trim((string) $request->query->get('statut', ''));
        if ($statut !== '' && in_array($statut, OrdonnancePharmacie::STATUTS, true)) {
            $qb->andWhere('o.statut = :statut')->setParameter('statut', $statut);
        }

        return new JsonResponse([
            'ordonnances' => array_map(
                static fn (OrdonnancePharmacie $o): array => self::serializeOrdonnance($o),
                $qb->getQuery()->getResult()
            ),
        ]);
    }

    /**
     * GET /api/personnel/pharmacie/ordonnances/{id}
     *
     * Fiche détaillée : médicaments (nom, posologie, durée, voie, fréquence,
     * quantités) et l'acteur de chaque étape du circuit.
     */
    #[Route('/api/personnel/pharmacie/ordonnances/{id}', name: 'api_personnel_pharmacie_ordonnance_show', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function show(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePharmacien($personnel);

        $ordonnance = $this->resolveOwnOrdonnance($id, $personnel);
        $prescription = $ordonnance->getPrescription();

        $medicaments = [];
        if ($prescription) {
            foreach ($prescription->getMedicaments() as $item) {
                $medicaments[] = [
                    'id' => $item->getId(),
                    'nom' => $item->getNom(),
                    'posologie' => $item->getPosologie(),
                    'duree' => $item->getDuree(),
                    'forme' => $item->getForme(),
                    'dosage' => $item->getDosage(),
                    'unite' => $item->getUnite(),
                    'voieAdministration' => $item->getVoieAdministration(),
                    'frequence' => $item->getFrequence(),
                    'momentPrise' => $item->getMomentPrise(),
                    'quantite' => $item->getQuantite(),
                    'instructions' => $item->getInstructions(),
                ];
            }
        }

        $payload = self::serializeOrdonnance($ordonnance);
        $payload['medicaments'] = $medicaments;
        $payload['facturePar'] = $ordonnance->getFacturePar() ? trim(($ordonnance->getFacturePar()->getNom() ?? '').' '.($ordonnance->getFacturePar()->getPrenom() ?? '')) : null;
        $payload['payePar'] = $ordonnance->getPayePar() ? trim(($ordonnance->getPayePar()->getNom() ?? '').' '.($ordonnance->getPayePar()->getPrenom() ?? '')) : null;

        return new JsonResponse(['ordonnance' => $payload]);
    }

    /**
     * POST /api/personnel/pharmacie/ordonnances/{id}/facturer
     * body: { montantTotal }
     */
    #[Route('/api/personnel/pharmacie/ordonnances/{id}/facturer', name: 'api_personnel_pharmacie_facturer', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function facturer(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePharmacien($personnel);

        $ordonnance = $this->resolveOwnOrdonnance($id, $personnel);
        if ($ordonnance->getStatut() !== OrdonnancePharmacie::STATUT_RECUE) {
            throw new BadRequestHttpException('Seule une ordonnance reçue peut être facturée.');
        }

        $montant = $request->toArray()['montantTotal'] ?? null;
        if ($montant === null || !is_numeric($montant) || (float) $montant < 0) {
            throw new BadRequestHttpException('Le montant total est obligatoire et doit être positif.');
        }

        $ordonnance
            ->setStatut(OrdonnancePharmacie::STATUT_FACTUREE)
            ->setMontantTotal(round((float) $montant, 2))
            ->setFacturePar($personnel)
            ->setFactureLe(new \DateTimeImmutable());

        $this->logPharmacie($ordonnance, $personnel, 'Ordonnance facturée', ['montantTotal' => $ordonnance->getMontantTotal()]);
        $this->em->flush();
        $this->publishPharmacie($ordonnance, $personnel);

        return new JsonResponse(['ordonnance' => self::serializeOrdonnance($ordonnance)]);
    }

    /**
     * POST /api/personnel/pharmacie/ordonnances/{id}/payer
     * Confirmation hors-ligne du paiement en caisse.
     */
    #[Route('/api/personnel/pharmacie/ordonnances/{id}/payer', name: 'api_personnel_pharmacie_payer', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function payer(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePharmacien($personnel);

        $ordonnance = $this->resolveOwnOrdonnance($id, $personnel);
        if ($ordonnance->getStatut() !== OrdonnancePharmacie::STATUT_FACTUREE) {
            throw new BadRequestHttpException('Seule une ordonnance facturée peut être marquée payée.');
        }

        $ordonnance
            ->setStatut(OrdonnancePharmacie::STATUT_PAYEE)
            ->setPayePar($personnel)
            ->setPayeLe(new \DateTimeImmutable());

        $this->logPharmacie($ordonnance, $personnel, 'Paiement confirmé en caisse', [
            'montantTotal' => $ordonnance->getMontantTotal(),
        ]);

        $patient = $ordonnance->getPatient();
        if ($patient) {
            $this->notifications->create(
                $patient,
                'PHARMACIE',
                'Ordonnance payée',
                'Votre ordonnance au '.$ordonnance->getCentre()?->getNom().' est réglée. Vous pouvez demander l\'administration.',
                '/patient/prescriptions'
            );
            try {
                $this->clinicalMailer->sendOrdonnanceReadyEmail(
                    $patient,
                    (string) ($ordonnance->getPrescription()?->getReference() ?? ('ORD-' . $ordonnance->getId())),
                    (string) $ordonnance->getCentre()?->getNom(),
                    'Payée',
                    $ordonnance->getCentre(),
                );
            } catch (\Throwable) {
                // L'email ne bloque pas la confirmation de paiement.
            }
        }
        $this->notifyManagers($ordonnance, 'Ordonnance payée', sprintf(
            'Ordonnance #%d payée (%s %s).',
            $ordonnance->getId(),
            (string) $ordonnance->getMontantTotal(),
            'FCFA'
        ));
        $this->em->flush();
        $this->publishPharmacie($ordonnance, $personnel);

        return new JsonResponse(['ordonnance' => self::serializeOrdonnance($ordonnance)]);
    }

    /**
     * POST /api/personnel/pharmacie/ordonnances/{id}/administrer
     * Passe l'ordonnance en attente d'administration par un infirmier.
     */
    #[Route('/api/personnel/pharmacie/ordonnances/{id}/administrer', name: 'api_personnel_pharmacie_administrer', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function marquerAdministrer(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePharmacien($personnel);

        $ordonnance = $this->resolveOwnOrdonnance($id, $personnel);
        if ($ordonnance->getStatut() !== OrdonnancePharmacie::STATUT_PAYEE) {
            throw new BadRequestHttpException('Seule une ordonnance payée peut être préparée pour administration.');
        }

        $ordonnance->setStatut(OrdonnancePharmacie::STATUT_A_ADMINISTRER);
        $this->logPharmacie($ordonnance, $personnel, 'Ordonnance prête pour administration', null);
        $this->em->flush();
        $this->publishPharmacie($ordonnance, $personnel);

        return new JsonResponse(['ordonnance' => self::serializeOrdonnance($ordonnance)]);
    }

    /**
     * POST /api/personnel/pharmacie/ordonnances/{id}/annuler
     * body: { motif }
     */
    #[Route('/api/personnel/pharmacie/ordonnances/{id}/annuler', name: 'api_personnel_pharmacie_annuler', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function annuler(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePharmacien($personnel);

        $ordonnance = $this->resolveOwnOrdonnance($id, $personnel);
        if ($ordonnance->getStatut() === OrdonnancePharmacie::STATUT_ADMINISTREE) {
            throw new BadRequestHttpException('Une ordonnance déjà administrée ne peut pas être annulée.');
        }

        $motif = trim((string) ($request->toArray()['motif'] ?? ''));
        if ($motif === '') {
            throw new BadRequestHttpException('Le motif d\'annulation est obligatoire.');
        }

        $ordonnance
            ->setStatut(OrdonnancePharmacie::STATUT_ANNULEE)
            ->setCancelMotif($motif);

        $this->logPharmacie($ordonnance, $personnel, 'Ordonnance annulée', ['motif' => $motif]);
        $patient = $ordonnance->getPatient();
        if ($patient) {
            $this->notifications->create(
                $patient,
                'PHARMACIE',
                'Ordonnance annulée',
                'Votre ordonnance a été annulée. Motif : '.$motif,
                '/patient/prescriptions'
            );
        }
        $this->em->flush();
        $this->publishPharmacie($ordonnance, $personnel);

        return new JsonResponse(['ordonnance' => self::serializeOrdonnance($ordonnance)]);
    }

    // Patient

    /**
     * GET /api/patient/ordonnances-pharmacie
     */
    #[Route('/api/patient/ordonnances-pharmacie', name: 'api_patient_ordonnances_pharmacie', methods: ['GET'])]
    public function mesOrdonnances(): JsonResponse
    {
        $user = $this->requireUser();
        if (!$user instanceof \App\Entity\Patient && !$this->isAdmin($user)) {
            throw new AccessDeniedHttpException('Accès réservé aux patients.');
        }

        $rows = $this->ordonnances->createQueryBuilder('o')
            ->leftJoin('o.prescription', 'p')
            ->addSelect('p')
            ->where('o.patient = :patient')
            ->setParameter('patient', $user)
            ->orderBy('o.createdAt', 'DESC')
            ->setMaxResults(50)
            ->getQuery()
            ->getResult();

        return new JsonResponse([
            'ordonnances' => array_map(
                static fn (OrdonnancePharmacie $o): array => self::serializeOrdonnance($o),
                $rows
            ),
        ]);
    }

    /**
     * POST /api/patient/ordonnances-pharmacie/{id}/demander-administration
     */
    #[Route('/api/patient/ordonnances-pharmacie/{id}/demander-administration', name: 'api_patient_demander_administration', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function demanderAdministration(int $id): JsonResponse
    {
        $user = $this->requireUser();
        if (!$user instanceof \App\Entity\Patient) {
            throw new AccessDeniedHttpException('Accès réservé aux patients.');
        }

        $ordonnance = $this->ordonnances->find($id);
        if (!$ordonnance instanceof OrdonnancePharmacie || $ordonnance->getPatient()?->getId() !== $user->getId()) {
            throw new NotFoundHttpException('Ordonnance introuvable.');
        }
        if ($ordonnance->getStatut() !== OrdonnancePharmacie::STATUT_PAYEE) {
            throw new BadRequestHttpException(
                'Cette ordonnance n\'est pas encore prête pour l\'administration (statut : '.$ordonnance->getStatut().').'
            );
        }

        $ordonnance->setStatut(OrdonnancePharmacie::STATUT_A_ADMINISTRER);
        $this->logPharmacie($ordonnance, $user, 'Patient : demande d\'administration', null);
        $this->notifyManagers($ordonnance, 'Administration demandée', sprintf(
            'Le patient %s %s demande l\'administration de son ordonnance.',
            $user->getNom() ?? '',
            $user->getPrenom() ?? ''
        ));
        $this->em->flush();

        return new JsonResponse(['ordonnance' => self::serializeOrdonnance($ordonnance)]);
    }

    // Reçus PDF (facture en caisse)

    /**
     * GET /api/personnel/pharmacie/ordonnances/{id}/recu
     *
     * Reçu de paiement émis par la pharmacie : montant arrêté, articles
     * délivrés, règlement. Disponible dès que la facture est émise
     * (statut FACTUREE ou ultérieur).
     */
    #[Route('/api/personnel/pharmacie/ordonnances/{id}/recu', name: 'api_personnel_pharmacie_recu', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function recu(int $id): StreamedResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePharmacien($personnel);

        return $this->renderRecu($this->resolveOwnOrdonnance($id, $personnel));
    }

    /**
     * GET /api/patient/ordonnances-pharmacie/{id}/recu
     *
     * Le patient télécharge son reçu (sa propre ordonnance, une fois facturée).
     */
    #[Route('/api/patient/ordonnances-pharmacie/{id}/recu', name: 'api_patient_ordonnance_recu', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function recuPatient(int $id): StreamedResponse
    {
        $user = $this->requireUser();
        if (!$user instanceof \App\Entity\Patient && !$this->isAdmin($user)) {
            throw new AccessDeniedHttpException('Accès réservé aux patients.');
        }

        $ordonnance = $this->ordonnances->find($id);
        if (!$ordonnance instanceof OrdonnancePharmacie
            || $ordonnance->getPatient()?->getId() !== $user->getId()) {
            throw new NotFoundHttpException('Ordonnance introuvable.');
        }

        return $this->renderRecu($ordonnance);
    }

    private function renderRecu(OrdonnancePharmacie $ordonnance): StreamedResponse
    {
        if ($ordonnance->getFactureLe() === null) {
            throw new BadRequestHttpException('Le reçu ne peut être édité qu’une fois la facture émise.');
        }

        $pdf = $this->pdfGenerator->generateRecuPdf(self::buildRecuData($ordonnance));

        return new StreamedResponse(function () use ($pdf): void {
            echo $pdf;
        }, Response::HTTP_OK, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="recu-pharmacie-' . $ordonnance->getId() . '.pdf"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private static function buildRecuData(OrdonnancePharmacie $ordonnance): array
    {
        $centre = $ordonnance->getCentre();
        $patient = $ordonnance->getPatient();
        $prescription = $ordonnance->getPrescription();
        $facturePar = $ordonnance->getFacturePar();
        $fullName = static fn ($p): ?string => $p ? trim(($p->getNom() ?? '') . ' ' . ($p->getPrenom() ?? '')) : null;

        $medicaments = [];
        if ($prescription) {
            foreach ($prescription->getMedicaments() as $item) {
                $medicaments[] = [
                    'nom' => $item->getNom(),
                    'posologie' => $item->getPosologie(),
                    'forme' => $item->getForme(),
                    'quantite' => $item->getQuantite(),
                ];
            }
        }

        return [
            'titre' => 'REÇU DE PAIEMENT',
            'patientPrenom' => $patient?->getPrenom() ?? '',
            'patientNom' => $patient?->getNom() ?? '',
            'date' => ($ordonnance->getFactureLe() ?? $ordonnance->getCreatedAt())->format('d/m/Y'),
            'reference' => 'RECU-' . str_pad((string) $ordonnance->getId(), 6, '0', STR_PAD_LEFT),
            'medicaments' => $medicaments,
            'montantTotal' => $ordonnance->getMontantTotal() ?? 0,
            'factureLe' => $ordonnance->getFactureLe()?->format('d/m/Y H:i'),
            'payeLe' => $ordonnance->getPayeLe()?->format('d/m/Y H:i'),
            'facturePar' => $fullName($facturePar),
            'centreNom' => $centre?->getNom(),
            // Identité établissement (papier à en-tête)
            'etablissementNom' => $centre?->getNom() ?? '',
            'etablissementId' => $centre?->getId(),
            'etablissementType' => $centre?->getType(),
            'etablissementVille' => $centre?->getVille() ?? '',
            'etablissementRegion' => $centre?->getRegion(),
            'etablissementDepartement' => $centre?->getDepartement(),
            'etablissementAdresse' => $centre?->getAdresse(),
            'etablissementQuartier' => $centre?->getQuartier(),
            'etablissementTelephone' => $centre?->getTelephone() ?? '',
            'etablissementEmail' => $centre?->getEmail(),
            'etablissementSiteWeb' => $centre?->getSiteWeb(),
            'etablissementRccm' => $centre?->getRccm(),
            'etablissementNiu' => $centre?->getNiu(),
            'etablissementAgrement' => $centre?->getAgrement(),
            'etablissementStatut' => $centre?->getStatut() === 'prive' ? 'Établissement privé' : 'Établissement public',
            'dirigeantNom' => $centre?->getDirigeantNom(),
            'dirigeantGrade' => $centre?->getDirigeantGrade(),
            'logoDataUri' => $centre?->getLogoUrl(),
            'cachetDataUri' => $centre?->getCachetUrl(),
        ];
    }

    // Helpers

    private function requirePharmacien(PersonnelSante $personnel): void
    {
        if ($personnel->getTypePersonnel() !== PersonnelSante::TYPE_PHARMACIEN) {
            throw new AccessDeniedHttpException(
                'Accès réservé aux pharmaciens de l\'établissement.'
            );
        }
    }

    private function resolveOwnOrdonnance(int $id, PersonnelSante $personnel): OrdonnancePharmacie
    {
        $ordonnance = $this->ordonnances->find($id);
        if (!$ordonnance instanceof OrdonnancePharmacie
            || $ordonnance->getCentre()?->getId() !== $personnel->getEtablissement()->getId()) {
            throw new NotFoundHttpException('Ordonnance introuvable dans votre établissement.');
        }

        return $ordonnance;
    }

    private function publishPharmacie(OrdonnancePharmacie $o, \App\Entity\User $auteur): void
    {
        $centre = $o->getCentre();
        if (!$centre) {
            return;
        }

        $targets = [];
        foreach ($this->equipe->findActiveByCentre($centre->getId()) as $membre) {
            if ($membre->getUser()) {
                $targets[] = (string) $membre->getUser()->getId();
            }
        }
        if ($o->getPatient()) {
            $targets[] = (string) $o->getPatient()->getId();
        }
        $targets = array_values(array_unique($targets));
        if ($targets === []) {
            return;
        }

        $this->messageBus->dispatch(new WebSocketNotification('pharmacie_mise_a_jour', [
            'etablissementId' => $centre->getId(),
            'ordonnanceId' => $o->getId(),
            'statut' => $o->getStatut(),
            'auteur' => trim(($auteur->getNom() ?? '').' '.($auteur->getPrenom() ?? '')),
            'at' => (new \DateTimeImmutable())->format('c'),
        ], $targets));
    }

    private function logPharmacie(OrdonnancePharmacie $o, \App\Entity\User $auteur, string $titre, ?array $details): void
    {
        $dossier = null;
        if ($o->getPatient() && $o->getCentre()) {
            $dossier = $this->em->getRepository(\App\Entity\DossierMedical::class)
                ->findOneByCentrePatient($o->getCentre(), $o->getPatient());
        }

        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($o->getPatient())
            ->setCentre($o->getCentre())
            ->setType(DossierEvenement::TYPE_PHARMACIE)
            ->setTitre($titre)
            ->setDetails(array_merge($details ?? [], ['statut' => $o->getStatut(), 'ordonnanceId' => $o->getId()]))
            ->setAuteur($auteur));
    }

    private function notifyManagers(OrdonnancePharmacie $o, string $title, string $body): void
    {
        $centre = $o->getCentre();
        if (!$centre) {
            return;
        }

        $managers = $this->equipe->createQueryBuilder('e')
            ->join('e.user', 'u')
            ->addSelect('u')
            ->where('e.etablissement = :centre')
            ->setParameter('centre', $centre)
            ->andWhere('e.statut = :statut')
            ->setParameter('statut', 'ACTIF')
            ->andWhere('e.role IN (:roles)')
            ->setParameter('roles', ['DIRECTEUR', 'GESTIONNAIRE'])
            ->setMaxResults(20)
            ->getQuery()
            ->getResult();

        foreach ($managers as $membership) {
            $manager = $membership->getUser();
            if ($manager instanceof User) {
                $this->notifications->create($manager, 'PHARMACIE', $title, $body, '/espace-etablissement');
                try {
                    $this->emailVerificationService->sendManagerNotificationEmail($manager, $title, $body, '/espace-etablissement', 'Examiner la demande', $centre);
                } catch (\Throwable) {
                    // L'email ne bloque pas la notification.
                }
            }
        }
    }

    /** @return array<string, mixed> */
    private static function serializeOrdonnance(OrdonnancePharmacie $o): array
    {
        $prescription = $o->getPrescription();
        $patient = $o->getPatient();

        return [
            'id' => $o->getId(),
            'statut' => $o->getStatut(),
            'montantTotal' => $o->getMontantTotal(),
            'cancelMotif' => $o->getCancelMotif(),
            'prescription' => $prescription ? [
                'id' => $prescription->getId(),
                'diagnostic' => $prescription->getDiagnostic(),
                'recommandations' => $prescription->getRecommandations(),
                'medecin' => $prescription->getMedecin() ? [
                    'nom' => $prescription->getMedecin()->getNom(),
                    'prenom' => $prescription->getMedecin()->getPrenom(),
                    'specialite' => $prescription->getMedecin()->getSpecialite(),
                ] : null,
            ] : null,
            'patient' => $patient ? [
                'id' => (string) $patient->getId(),
                'nom' => $patient->getNom(),
                'prenom' => $patient->getPrenom(),
                'telephone' => $patient->getTelephone(),
            ] : null,
            'factureLe' => $o->getFactureLe()?->format('c'),
            'payeLe' => $o->getPayeLe()?->format('c'),
            'createdAt' => $o->getCreatedAt()->format('c'),
            'updatedAt' => $o->getUpdatedAt()->format('c'),
        ];
    }
}
