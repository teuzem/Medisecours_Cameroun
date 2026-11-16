<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\Grossesse;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Message\WebSocketNotification;
use App\Repository\EtablissementEquipeRepository;
use App\Repository\DossierMedicalRepository;
use App\Service\ReminderService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Rappels patient vus depuis le tableau de bord du personnel.
 *
 * Le moteur ReminderService calcule déjà, pour chaque patient, les échéances
 * ANC (CPN), DPA, CPON et VACCIN (calendrier EPI Cameroun). Ces endpoints
 * agrègent ces rappels à l'échelle de l'établissement et permettent à un
 * soignant habilité (sage-femme, infirmier, aide-soignant) de relancer un
 * patient manuellement - sans jamais pouvoir contourner l'idempotence
 * (une relance manuelle maximum par patient, type et jour).
 *
 * Accès : GROUP_VACCINATION uniquement. Un membre ne voit que les rappels
 * des patients ayant un suivi (grossesse ouverte ou accouchée) rattaché à
 * SON établissement - jamais ceux d'un autre centre.
 */
#[Route('/api/personnel/rappels', name: 'api_personnel_rappels_')]
final class StaffRappelsController extends AbstractController
{
    use PersonnelAccessTrait;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly DossierMedicalRepository $dossiers,
        private readonly ReminderService $reminders,
        private readonly MessageBusInterface $messageBus,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    /**
     * GET /api/personnel/rappels?type=ANC|DPA|CPON|VACCIN&horizon=90&retards=120&q=
     *
     * Liste plate des rappels (à venir et en retard) des patients suivis
     * dans l'établissement, du plus urgent au plus lointain.
     */
    #[Route('', name: 'list', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $isPharmacien = $personnel->getTypePersonnel() === PersonnelSante::TYPE_PHARMACIEN;
        if (!$isPharmacien) {
            $this->requirePersonnelTypes($personnel, self::GROUP_VACCINATION, 'Les rappels patient sont réservés à la sage-femme, aux infirmiers, aux aides-soignants et au pharmacien.');
        }

        $centre = $personnel->getEtablissement();
        $type = strtoupper(trim((string) $request->query->get('type', '')));
        if ($type !== '' && !in_array($type, [ReminderService::TYPE_ANC, ReminderService::TYPE_DPA, ReminderService::TYPE_CPON, ReminderService::TYPE_VACCIN, ReminderService::TYPE_PHARMACIE], true)) {
            throw new BadRequestHttpException('Type de rappel invalide.');
        }
        if ($isPharmacien) {
            $type = ReminderService::TYPE_PHARMACIE; // le pharmacien ne voit que ses rappels d'ordonnances
        }
        $horizon = max(1, min(400, (int) $request->query->get('horizon', 90)));
        $retards = max(0, min(400, (int) $request->query->get('retards', 120)));
        $q = mb_strtolower(mb_substr(trim((string) $request->query->get('q', '')), 0, 80));

        $grossesses = $this->em->getRepository(Grossesse::class)->createQueryBuilder('g')
            ->leftJoin('g.patient', 'p')
            ->addSelect('p')
            ->andWhere('g.centre = :centre')
            ->andWhere('g.statut IN (:statuts)')
            ->setParameter('centre', $centre)
            ->setParameter('statuts', [Grossesse::STATUT_SUIVI, Grossesse::STATUT_ACCOUCHEE])
            ->orderBy('g.dpa', 'ASC')
            ->setMaxResults(150)
            ->getQuery()
            ->getResult();

        // Patients distincts (ils peuvent avoir plusieurs grossesses et
        // plusieurs ordonnances).
        $patients = [];
        $grossesseIds = [];
        foreach ($grossesses as $grossesse) {
            $patient = $grossesse->getPatient();
            if ($patient instanceof Patient) {
                $patients[(string) $patient->getId()] = $patient;
                $grossesseIds[(int) $grossesse->getId()] = true;
            }
        }

        // Ordonnances en attente dans CET établissement : leurs patientes
        // doivent figurer au suivi, et seuls leurs rappels sont montrés.
        $depuisOrdonnance = (new \DateTimeImmutable('today'))->modify('-120 days');
        $ordonnances = $this->em->getRepository(\App\Entity\OrdonnancePharmacie::class)->createQueryBuilder('o')
            ->leftJoin('o.patient', 'op')
            ->addSelect('op')
            ->andWhere('o.centre = :centre')
            ->andWhere('o.statut IN (:pstatuts)')
            ->andWhere('o.createdAt >= :depuis')
            ->setParameter('centre', $centre)
            ->setParameter('pstatuts', [
                \App\Entity\OrdonnancePharmacie::STATUT_RECUE,
                \App\Entity\OrdonnancePharmacie::STATUT_FACTUREE,
                \App\Entity\OrdonnancePharmacie::STATUT_PAYEE,
                \App\Entity\OrdonnancePharmacie::STATUT_A_ADMINISTRER,
            ])
            ->setParameter('depuis', $depuisOrdonnance)
            ->setMaxResults(150)
            ->getQuery()
            ->getResult();
        $ordonnanceIds = [];
        foreach ($ordonnances as $ordonnance) {
            $ordonnanceIds[(int) $ordonnance->getId()] = true;
            $patient = $ordonnance->getPatient();
            if ($patient instanceof Patient) {
                $patients[(string) $patient->getId()] = $patient;
            }
        }

        $rappels = [];
        foreach ($patients as $patient) {
            $nom = trim(($patient->getPrenom() ?? '').' '.($patient->getNom() ?? ''));
            if ($q !== '' && !str_contains(mb_strtolower($nom), $q) && !str_contains(mb_strtolower((string) $patient->getTelephone()), $q)) {
                continue;
            }

            foreach ($this->reminders->computeForPatient($patient, null, $horizon, $retards) as $rappel) {
                $rappelGrossesseId = (int) $rappel['grossesseId'];
                if ($rappelGrossesseId !== 0 && !isset($grossesseIds[$rappelGrossesseId])) {
                    continue; // grossesse suivie dans un autre centre : hors périmètre
                }
                if ($rappel['type'] === ReminderService::TYPE_PHARMACIE && !isset($ordonnanceIds[(int) $rappel['referenceId']])) {
                    continue; // ordonnance d'un autre établissement : hors périmètre
                }
                if ($type !== '' && $rappel['type'] !== $type) {
                    continue;
                }

                $rappels[] = [
                    'type' => $rappel['type'],
                    'referenceId' => $rappel['referenceId'],
                    'grossesseId' => $rappelGrossesseId,
                    'titre' => $rappel['titre'],
                    'detail' => $rappel['detail'],
                    'date' => $rappel['date']->format('c'),
                    'dateDay' => $rappel['dateDay'],
                    'joursAvant' => $rappel['joursAvant'],
                    'enRetard' => $rappel['enRetard'],
                    'patient' => [
                        'id' => (string) $patient->getId(),
                        'nom' => $patient->getNom(),
                        'prenom' => $patient->getPrenom(),
                        'telephone' => $patient->getTelephone(),
                    ],
                    'dose' => $rappel['code'] ?? null,
                ];
            }
        }

        usort($rappels, static fn (array $a, array $b): int => [$a['joursAvant'], $a['dateDay']] <=> [$b['joursAvant'], $b['dateDay']]);

        return new JsonResponse([
            'rappels' => array_slice($rappels, 0, 300),
            'total' => count($rappels),
        ]);
    }

    /**
     * POST /api/personnel/rappels/relancer
     * body: { grossesseId, type, referenceId }
     *
     * Relance immédiate du patient (notification in-app + email + push),
     * idempotente : une seule relance manuelle par jour et par échéance.
     */
    #[Route('/relancer', name: 'relancer', methods: ['POST'])]
    public function relancer(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $isPharmacien = $personnel->getTypePersonnel() === PersonnelSante::TYPE_PHARMACIEN;
        if (!$isPharmacien) {
            $this->requirePersonnelTypes($personnel, self::GROUP_VACCINATION, 'La relance patient est réservée à la sage-femme, aux infirmiers, aux aides-soignants et au pharmacien.');
        }

        $data = $request->toArray();
        $grossesseId = (int) ($data['grossesseId'] ?? 0);
        $type = strtoupper(trim((string) ($data['type'] ?? '')));
        $referenceId = (int) ($data['referenceId'] ?? -1);

        if (!in_array($type, [ReminderService::TYPE_ANC, ReminderService::TYPE_DPA, ReminderService::TYPE_CPON, ReminderService::TYPE_VACCIN, ReminderService::TYPE_PHARMACIE], true) || $referenceId < 0) {
            throw new BadRequestHttpException('Type ou référence de rappel invalide.');
        }
        if ($isPharmacien && $type !== ReminderService::TYPE_PHARMACIE) {
            throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Le pharmacien ne peut relancer que ses rappels d\'ordonnances.');
        }

        if ($type === ReminderService::TYPE_PHARMACIE) {
            // Le rappel est porté par l'ordonnance, pas par une grossesse.
            $ordonnance = $this->em->getRepository(\App\Entity\OrdonnancePharmacie::class)->find((int) $referenceId);
            if (!$ordonnance instanceof \App\Entity\OrdonnancePharmacie
                || $ordonnance->getCentre()?->getId() !== $personnel->getEtablissement()?->getId()) {
                throw new NotFoundHttpException('Ordonnance introuvable dans votre établissement.');
            }
            $patient = $ordonnance->getPatient();
            if (!$patient instanceof Patient) {
                throw new NotFoundHttpException('Patient introuvable pour cette ordonnance.');
            }
            $rappelGrossesseId = 0;
        } else {
            $grossesse = $this->em->getRepository(Grossesse::class)->find($grossesseId);
            if (!$grossesse instanceof Grossesse
                || $grossesse->getCentre()?->getId() !== $personnel->getEtablissement()?->getId()) {
                throw new NotFoundHttpException('Suivi introuvable dans votre établissement.');
            }
            $patient = $grossesse->getPatient();
            if (!$patient instanceof Patient) {
                throw new NotFoundHttpException('Patiente introuvable pour ce suivi.');
            }
            $rappelGrossesseId = (int) $grossesse->getId();
        }

        $rappel = $this->reminders->findReminderFor($patient, $rappelGrossesseId, $type, $referenceId);
        if ($rappel === null) {
            throw new NotFoundHttpException('Cette échéance n\'est plus d\'actualité (rappels échus masqués ou action déjà réalisée).');
        }

        $stats = $this->reminders->sendManualReminder($patient, $rappel);

        // Le client patient se resynchronise sur ses rappels (temps réel).
        try {
            $this->messageBus->dispatch(new WebSocketNotification('rappel_sante', [
                'count' => 1,
                'type' => $type,
                'at' => (new \DateTimeImmutable())->format('c'),
            ], [(string) $patient->getId()]));
        } catch (\Throwable) {
            // Le canal temps réel est un confort ; l'envoi in-app a déjà eu lieu.
        }

        return new JsonResponse([
            'envoye' => !$stats['deja_envoye'],
            'dejaEnvoyeAujourdhui' => $stats['deja_envoye'],
            'canaux' => [
                'notification' => $stats['in_app'] > 0,
                'email' => $stats['email'] > 0,
                'push' => $stats['push'] > 0,
            ],
        ]);
    }
}
