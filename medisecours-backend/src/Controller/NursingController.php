<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\ActeNursing;
use App\Entity\CentreDeSante;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Message\WebSocketNotification;
use App\Repository\DossierMedicalRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Service\NotificationService;
use App\Service\SchemaSelfHeal;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Feuille de nursing et transmissions ciblées (aide-soignant).
 *
 * L'aide-soignant exerce sous le rôle propre de l'infirmier : soins d'hygiène
 * et de confort, aide à l'alimentation et à l'hydratation, mobilisation,
 * prévention des escarres, surveillance de l'élimination, du comportement, de
 * la douleur et du sommeil. Quand une situation significative est observée,
 * il rédige une transmission ciblée (cible → actions → résultat), jamais un
 * jugement de valeur. Chaque acte est horodaté, rattaché au dossier et tracé
 * en événement du dossier.
 */
#[Route('/api/personnel/nursing')]
class NursingController extends AbstractController
{
    use PersonnelAccessTrait;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly DossierMedicalRepository $dossiers,
        private readonly NotificationService $notifications,
        private readonly MessageBusInterface $messageBus,
        private readonly SchemaSelfHeal $schemaSelfHeal,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    /**
     * GET /api/personnel/nursing/actes?dossierId=&type=&q=&depuis=AAAA-MM-JJ
     */
    #[Route('/actes', name: 'api_personnel_nursing_actes', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireNursingAccess($personnel);

        $qb = $this->em->getRepository(ActeNursing::class)->createQueryBuilder('a')
            ->join('a.patient', 'p')
            ->addSelect('p')
            ->join('a.dossier', 'd')
            ->addSelect('d')
            ->andWhere('a.centre = :centre')
            ->setParameter('centre', $personnel->getEtablissement())
            ->orderBy('a.createdAt', 'DESC')
            ->setMaxResults(150);

        $type = strtoupper(trim((string) $request->query->get('type', '')));
        if ($type !== '' && in_array($type, ActeNursing::TYPES, true)) {
            $qb->andWhere('a.type = :type')->setParameter('type', $type);
        }

        $dossierId = filter_var($request->query->get('dossierId'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($dossierId !== false && $dossierId !== null) {
            $qb->andWhere('d.id = :dossierId')->setParameter('dossierId', $dossierId);
        }

        $depuis = trim((string) $request->query->get('depuis', ''));
        if ($depuis !== '') {
            try {
                $qb->andWhere('a.createdAt >= :depuis')->setParameter('depuis', new \DateTimeImmutable($depuis.' 00:00:00'));
            } catch (\Throwable) {
                // date invalide : ignorée
            }
        }

        $q = trim((string) $request->query->get('q', ''));
        if ($q !== '') {
            $qb->andWhere('(LOWER(p.nom) LIKE :q OR LOWER(p.prenom) LIKE :q OR LOWER(d.numero) LIKE :q OR LOWER(a.cible) LIKE :q OR LOWER(a.valeur) LIKE :q)')
                ->setParameter('q', '%'.mb_strtolower(mb_substr($q, 0, 80)).'%');
        }

        $actes = $qb->getQuery()->getResult();

        return new JsonResponse([
            'actes' => array_map(static fn (ActeNursing $acte): array => self::serialize($acte, $personnel), $actes),
        ]);
    }

    /**
     * GET /api/personnel/nursing/tableau
     */
    #[Route('/tableau', name: 'api_personnel_nursing_tableau', methods: ['GET'])]
    public function tableau(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireNursingAccess($personnel);

        $centre = $personnel->getEtablissement();
        $repo = $this->em->getRepository(ActeNursing::class);
        $today = new \DateTimeImmutable('today');
        $tomorrow = $today->modify('+1 day');
        $weekStart = $today->modify('-6 days');

        $actesJour = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.createdAt >= :today AND a.createdAt < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $tomorrow)
            ->getQuery()
            ->getSingleScalarResult();

        $transmissionsJour = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.type = :type AND a.createdAt >= :today AND a.createdAt < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('type', ActeNursing::TYPE_TRANSMISSION)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $tomorrow)
            ->getQuery()
            ->getSingleScalarResult();

        $patientsVusJour = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(DISTINCT a.dossier)')
            ->andWhere('a.centre = :centre AND a.createdAt >= :today AND a.createdAt < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $tomorrow)
            ->getQuery()
            ->getSingleScalarResult();

        $actesSemaine = (int) $repo->createQueryBuilder('a')
            ->select('COUNT(a.id)')
            ->andWhere('a.centre = :centre AND a.createdAt >= :weekStart')
            ->setParameter('centre', $centre)
            ->setParameter('weekStart', $weekStart)
            ->getQuery()
            ->getSingleScalarResult();

        $rows = $repo->createQueryBuilder('a')
            ->select('a.type', 'COUNT(a.id) AS total')
            ->andWhere('a.centre = :centre AND a.createdAt >= :today AND a.createdAt < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $tomorrow)
            ->groupBy('a.type')
            ->getQuery()
            ->getArrayResult();

        $repartition = array_fill_keys(ActeNursing::TYPES, 0);
        foreach ($rows as $row) {
            $repartition[(string) $row['type']] = (int) $row['total'];
        }

        return new JsonResponse([
            'actesJour' => $actesJour,
            'transmissionsJour' => $transmissionsJour,
            'patientsVusJour' => $patientsVusJour,
            'actesSemaine' => $actesSemaine,
            'repartition' => $repartition,
        ]);
    }

    /**
     * POST /api/personnel/nursing/actes
     *
     * body: { dossierId, type, valeur?, cible?, actions?, resultat?, details? }
     *
     * Pour type=TRANSMISSION (transmission ciblée), `cible` et `actions` sont
     * obligatoires : elles décrivent la donnée observée et ce qui a été fait.
     */
    #[Route('/actes', name: 'api_personnel_nursing_acte_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [
            PersonnelSante::TYPE_AIDE_SOIGNANT,
            PersonnelSante::TYPE_INFIRMIER,

        ], 'Les actes de nursing sont réservés aux soignants.');

        $this->schemaSelfHeal->ensureWriteSchema('nursing_acte_create');

        $data = $request->toArray();
        $type = strtoupper(trim((string) ($data['type'] ?? '')));
        if (!in_array($type, ActeNursing::TYPES, true)) {
            throw new BadRequestHttpException('Type d\'acte de nursing invalide.');
        }

        $cible = isset($data['cible']) ? mb_substr(trim((string) $data['cible']), 0, 255) : null;
        $actions = isset($data['actions']) ? mb_substr(trim((string) $data['actions']), 0, 5000) : null;
        $resultat = isset($data['resultat']) ? mb_substr(trim((string) $data['resultat']), 0, 5000) : null;
        $details = isset($data['details']) ? mb_substr(trim((string) $data['details']), 0, 5000) : null;
        $valeur = isset($data['valeur']) ? mb_substr(trim((string) $data['valeur']), 0, 120) : null;

        if ($type === ActeNursing::TYPE_TRANSMISSION) {
            if ($cible === null || $cible === '') {
                throw new BadRequestHttpException('La cible est obligatoire pour une transmission ciblée.');
            }
            if ($actions === null || $actions === '') {
                throw new BadRequestHttpException('Les actions réalisées sont obligatoires pour une transmission ciblée.');
            }
        } elseif ($valeur === null || $valeur === '') {
            if ($details === null || $details === '') {
                throw new BadRequestHttpException('Renseignez une quantification (valeur) ou des détails pour cet acte.');
            }
        }

        $dossierId = filter_var($data['dossierId'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($dossierId === false || $dossierId === null) {
            throw new BadRequestHttpException('Le dossier patient est obligatoire.');
        }
        $dossier = $this->resolveOwnDossier($dossierId, $personnel);

        $acte = (new ActeNursing())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setSaisiePar($personnel)
            ->setType($type)
            ->setValeur($valeur !== '' ? $valeur : null)
            ->setCible($cible !== '' ? $cible : null)
            ->setActions($actions !== '' ? $actions : null)
            ->setResultat($resultat !== '' ? $resultat : null)
            ->setDetails($details !== '' ? $details : null);

        // Transaction explicite : l'acte et l'événement du dossier sont
        // écrits ensemble ; `acteId` doit être connu avant d'écrire
        // l'événement (il est généré au premier flush).
        $conn = $this->em->getConnection();
        $conn->beginTransaction();
        try {
            $this->em->persist($acte);
            $this->em->flush();

            $evenement = (new DossierEvenement())
                ->setDossier($dossier)
                ->setPatient($acte->getPatient())
                ->setCentre($acte->getCentre())
                ->setType(DossierEvenement::TYPE_NURSING)
                ->setTitre($type === ActeNursing::TYPE_TRANSMISSION
                    ? 'Transmission ciblée : '.$cible
                    : 'Acte de nursing : '.$type)
                ->setDetails([
                    'acteId' => $acte->getId(),
                    'acte' => $type,
                    'valeur' => $acte->getValeur(),
                    'cible' => $acte->getCible(),
                    'actions' => $acte->getActions(),
                    'resultat' => $acte->getResultat(),
                    'phase' => 'NURSING',
                ])
                ->setAuteur($personnel);
            $this->em->persist($evenement);
            $this->em->flush();
            $conn->commit();
        } catch (\Throwable $e) {
            $conn->rollBack();

            throw $e;
        }

        $this->publishDossier($personnel, $acte, $dossier, 'NURSING');

        return new JsonResponse(['acte' => self::serialize($acte, $personnel)], Response::HTTP_CREATED);
    }

    /**
     * DELETE /api/personnel/nursing/actes/{id}
     *
     * Annule une saisie erronée : réservé à l'auteur, pendant 15 minutes.
     */
    #[Route('/actes/{id}', name: 'api_personnel_nursing_acte_delete', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function delete(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireNursingAccess($personnel);

        $acte = $this->em->getRepository(ActeNursing::class)->find($id);
        if (!$acte instanceof ActeNursing
            || $acte->getCentre()?->getId() !== $personnel->getEtablissement()?->getId()) {
            throw new NotFoundHttpException('Acte introuvable dans votre établissement.');
        }

        if ($acte->getSaisiePar()?->getId() !== $personnel->getId()) {
            throw new AccessDeniedHttpException('Seul l\'auteur de la saisie peut l\'annuler.');
        }

        if ($acte->getCreatedAt() < (new \DateTimeImmutable())->modify('-15 minutes')) {
            throw new BadRequestHttpException('Le délai d\'annulation (15 minutes) est dépassé : la saisie est définitive.');
        }

        $conn = $this->em->getConnection();
        $conn->beginTransaction();
        try {
            // L'annulation efface aussi l'événement NURSING du dossier : il
            // décrivait un acte erroné saisi à l'instant, on ne laisse pas
            // de « fantôme » dans la chronologie du dossier.
            $dossier = $acte->getDossier();
            if ($dossier !== null) {
                $evenements = $this->em->getRepository(DossierEvenement::class)->findBy([
                    'dossier' => $dossier,
                    'type' => DossierEvenement::TYPE_NURSING,
                ]);
                foreach ($evenements as $evenement) {
                    $details = $evenement->getDetails() ?? [];
                    if ((int) ($details['acteId'] ?? 0) === $acte->getId()) {
                        $this->em->remove($evenement);
                    }
                }
            }

            $this->em->remove($acte);
            $this->em->flush();
            $conn->commit();
        } catch (\Throwable $e) {
            $conn->rollBack();

            throw $e;
        }

        return new JsonResponse(['deleted' => true]);
    }

    private function requireNursingAccess(PersonnelSante $personnel): void
    {
        if (in_array($personnel->getTypePersonnel(), [
            PersonnelSante::TYPE_AIDE_SOIGNANT,
            PersonnelSante::TYPE_INFIRMIER,

        ], true)) {
            return;
        }

        throw new AccessDeniedHttpException('La feuille de nursing est réservée aux soignants.');
    }

    private function resolveOwnDossier(int $id, PersonnelSante $personnel): DossierMedical
    {
        $dossier = $this->dossiers->find($id);
        if (!$dossier instanceof DossierMedical
            || $dossier->getCentre()?->getId() !== $personnel->getEtablissement()?->getId()) {
            throw new NotFoundHttpException('Dossier introuvable dans votre établissement.');
        }

        return $dossier;
    }

    private function publishDossier(PersonnelSante $personnel, ActeNursing $acte, ?DossierMedical $dossier, string $phase): void
    {
        $centre = $acte->getCentre();
        if (!$dossier instanceof DossierMedical || !$centre instanceof CentreDeSante) {
            return;
        }

        $targets = [];
        foreach ($this->equipe->findActiveByCentre((int) $centre->getId()) as $membre) {
            if ($membre->getUser()) {
                $targets[] = (string) $membre->getUser()->getId();
            }
        }
        if ($acte->getPatient()) {
            $targets[] = (string) $acte->getPatient()->getId();
        }
        $targets = array_values(array_unique($targets));
        if ($targets === []) {
            return;
        }

        $payload = [
            'etablissementId' => $centre->getId(),
            'dossierId' => $dossier->getId(),
            'numero' => $dossier->getNumero(),
            'type' => DossierEvenement::TYPE_NURSING,
            'acteId' => $acte->getId(),
            'acte' => $acte->getType(),
            'phase' => $phase,
            'auteur' => trim(($personnel->getNom() ?? '').' '.($personnel->getPrenom() ?? '')),
            'at' => (new \DateTimeImmutable())->format('c'),
        ];

        $this->messageBus->dispatch(new WebSocketNotification('dossier_mis_a_jour', $payload, $targets));
    }

    /** @return array<string, mixed> */
    private static function serialize(ActeNursing $acte, PersonnelSante $personnel): array
    {
        $patient = $acte->getPatient();
        $dossier = $acte->getDossier();
        $auteur = $acte->getSaisiePar();

        return [
            'id' => $acte->getId(),
            'type' => $acte->getType(),
            'valeur' => $acte->getValeur(),
            'cible' => $acte->getCible(),
            'actions' => $acte->getActions(),
            'resultat' => $acte->getResultat(),
            'details' => $acte->getDetails(),
            'createdAt' => $acte->getCreatedAt()->format('c'),
            'patient' => $patient ? [
                'id' => (string) $patient->getId(),
                'nom' => $patient->getNom(),
                'prenom' => $patient->getPrenom(),
                'telephone' => $patient->getTelephone(),
            ] : null,
            'dossier' => $dossier ? ['id' => $dossier->getId(), 'numero' => $dossier->getNumero()] : null,
            'auteur' => $auteur ? trim(($auteur->getNom() ?? '').' '.($auteur->getPrenom() ?? '')) : null,
            'modifiable' => $auteur !== null
                && $auteur->getId() === $personnel->getId()
                && $acte->getCreatedAt() >= (new \DateTimeImmutable())->modify('-15 minutes'),
        ];
    }
}
