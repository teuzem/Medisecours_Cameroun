<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\ConsultationPrenatale;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\Grossesse;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Entity\VisitePostnatale;
use App\Message\WebSocketNotification;
use App\Repository\DossierMedicalRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Service\ClinicalMailerService;
use App\Service\MaterniteAlerteService;
use App\Service\NotificationService;
use App\Service\SchemaSelfHeal;
use App\Service\VaccinationScheduleService;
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
 * Circuit de maternité (sage-femme) : suivi de grossesse et CPN.
 *
 * La sage-femme rattache une grossesse au dossier médical de la patiente
 * (date des dernières règles -> DPA calculée automatiquement, terme en
 * semaines d'aménorrhée), enregistre chaque consultation prénatale
 * (constantes : poids, tension, hauteur utérine, bruits du cœur fœtal,
 * mouvements actifs, œdèmes, albuminurie) et pilote la file d'attente :
 * naissances imminentes, grossesses à risque, patientes perdues de vue.
 *
 * Chaque CPN écrit un événement MATERNITE dans le dossier et calcule les
 * alertes cliniques à la lecture (prééclampsie, retard de croissance,
 * souffrance fœtale). L'accouchement clôture le suivi et notifie le
 * dossier.
 */
class MaterniteController extends AbstractController
{
    use PersonnelAccessTrait;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly DossierMedicalRepository $dossiers,
        private readonly NotificationService $notifications,
        private readonly MessageBusInterface $messageBus,
        private readonly ClinicalMailerService $clinicalMailer,
        private readonly SchemaSelfHeal $schemaSelfHeal,
        private readonly MaterniteAlerteService $alertes,
        private readonly VaccinationScheduleService $vaccinations,
    ) {
    }

    protected function equipeRepository(): EtablissementEquipeRepository
    {
        return $this->equipe;
    }

    /**
     * GET /api/personnel/maternite/grossesses?statut=&risque=&q=&imminentes=1
     */
    #[Route('/api/personnel/maternite/grossesses', name: 'api_personnel_maternite_grossesses', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireMaterniteAccess($personnel);

        $qb = $this->em->getRepository(Grossesse::class)->createQueryBuilder('g')
            ->join('g.patient', 'p')
            ->addSelect('p')
            ->join('g.dossier', 'd')
            ->addSelect('d')
            ->andWhere('g.centre = :centre')
            ->setParameter('centre', $personnel->getEtablissement())
            ->orderBy('g.dpa', 'ASC')
            ->setMaxResults(150);

        $statut = strtoupper(trim((string) $request->query->get('statut', '')));
        if ($statut !== '' && in_array($statut, Grossesse::STATUTS, true)) {
            $qb->andWhere('g.statut = :statut')->setParameter('statut', $statut);
        }

        $risque = strtoupper(trim((string) $request->query->get('risque', '')));
        if ($risque !== '' && in_array($risque, Grossesse::RISQUES, true)) {
            $qb->andWhere('g.risque = :risque')->setParameter('risque', $risque);
        }

        if ($request->query->get('imminentes') === '1') {
            $limit = (new \DateTimeImmutable('today'))->modify('+14 days');
            $qb->andWhere('g.statut = :suivi AND g.dpa <= :limit')
                ->setParameter('suivi', Grossesse::STATUT_SUIVI)
                ->setParameter('limit', $limit);
        }

        $q = trim((string) $request->query->get('q', ''));
        if ($q !== '') {
            $qb->andWhere('(LOWER(p.nom) LIKE :q OR LOWER(p.prenom) LIKE :q OR LOWER(g.numero) LIKE :q OR LOWER(d.numero) LIKE :q)')
                ->setParameter('q', '%'.mb_strtolower(mb_substr($q, 0, 80)).'%');
        }

        $grossesses = $qb->getQuery()->getResult();

        return new JsonResponse([
            'grossesses' => array_map(fn (Grossesse $g): array => $this->serialize($g), $grossesses),
        ]);
    }

    /**
     * GET /api/personnel/maternite/tableau
     */
    #[Route('/api/personnel/maternite/tableau', name: 'api_personnel_maternite_tableau', methods: ['GET'])]
    public function tableau(): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireMaterniteAccess($personnel);

        $centre = $personnel->getEtablissement();
        $repo = $this->em->getRepository(Grossesse::class);

        $suivies = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut')
            ->setParameter('centre', $centre)
            ->setParameter('statut', Grossesse::STATUT_SUIVI)
            ->getQuery()
            ->getSingleScalarResult();

        $today = new \DateTimeImmutable('today');
        $imminentes = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut AND g.dpa <= :limit')
            ->setParameter('centre', $centre)
            ->setParameter('statut', Grossesse::STATUT_SUIVI)
            ->setParameter('limit', $today->modify('+14 days'))
            ->getQuery()
            ->getSingleScalarResult();

        $risqueEleve = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut AND g.risque = :risque')
            ->setParameter('centre', $centre)
            ->setParameter('statut', Grossesse::STATUT_SUIVI)
            ->setParameter('risque', Grossesse::RISQUE_ELEVE)
            ->getQuery()
            ->getSingleScalarResult();

        $cpnJour = (int) $this->em->getRepository(ConsultationPrenatale::class)->createQueryBuilder('c')
            ->select('COUNT(c.id)')
            ->andWhere('c.centre = :centre AND c.date >= :today AND c.date < :tomorrow')
            ->setParameter('centre', $centre)
            ->setParameter('today', $today)
            ->setParameter('tomorrow', $today->modify('+1 day'))
            ->getQuery()
            ->getSingleScalarResult();

        $mois = new \DateTimeImmutable('first day of this month');
        $accouchementMois = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut AND g.dateAccouchement >= :mois')
            ->setParameter('centre', $centre)
            ->setParameter('statut', Grossesse::STATUT_ACCOUCHEE)
            ->setParameter('mois', $mois)
            ->getQuery()
            ->getSingleScalarResult();

        // Perdues de vue : aucune CPN (ni création) depuis 60 jours.
        $perduesDeVue = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut')
            ->andWhere('g.derniereVisiteAt IS NULL OR g.derniereVisiteAt < :limite')
            ->setParameter('centre', $centre)
            ->setParameter('statut', Grossesse::STATUT_SUIVI)
            ->setParameter('limite', $today->modify('-60 days'))
            ->getQuery()
            ->getSingleScalarResult();

        $postnatalesMois = (int) $this->em->getRepository(VisitePostnatale::class)->createQueryBuilder('v')
            ->select('COUNT(v.id)')
            ->andWhere('v.centre = :centre AND v.date >= :mois')
            ->setParameter('centre', $centre)
            ->setParameter('mois', $mois)
            ->getQuery()
            ->getSingleScalarResult();

        $apgarBas = (int) $repo->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->andWhere('g.centre = :centre AND g.statut = :statut AND g.dateAccouchement >= :mois AND g.apgarCinq IS NOT NULL AND g.apgarCinq < 7')
            ->setParameter('centre', $centre)
            ->setParameter('statut', Grossesse::STATUT_ACCOUCHEE)
            ->setParameter('mois', $mois)
            ->getQuery()
            ->getSingleScalarResult();

        return new JsonResponse([
            'suivies' => $suivies,
            'imminentes' => $imminentes,
            'risqueEleve' => $risqueEleve,
            'cpnJour' => $cpnJour,
            'accouchementMois' => $accouchementMois,
            'perduesDeVue' => $perduesDeVue,
            'postnatalesMois' => $postnatalesMois,
            'apgarBas' => $apgarBas,
        ]);
    }

    /**
     * GET /api/personnel/maternite/grossesses/{id}
     */
    #[Route('/api/personnel/maternite/grossesses/{id}', name: 'api_personnel_maternite_grossesse', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function show(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireMaterniteAccess($personnel);

        $grossesse = $this->resolveOwnGrossesse($id, $personnel);
        $cpn = $this->em->getRepository(ConsultationPrenatale::class)->createQueryBuilder('c')
            ->andWhere('c.grossesse = :grossesse')
            ->setParameter('grossesse', $grossesse)
            ->orderBy('c.date', 'DESC')
            ->setMaxResults(50)
            ->getQuery()
            ->getResult();

        $postnatales = $this->em->getRepository(VisitePostnatale::class)->createQueryBuilder('v')
            ->andWhere('v.grossesse = :grossesse')
            ->setParameter('grossesse', $grossesse)
            ->orderBy('v.date', 'DESC')
            ->setMaxResults(20)
            ->getQuery()
            ->getResult();

        // Numérotation chronologique (1re = CPN n°1), l'affichage étant DESC.
        $total = \count($cpn);
        $withNumbers = [];
        foreach ($cpn as $index => $consultation) {
            $withNumbers[] = ['consultation' => $consultation, 'numeroCPN' => $total - $index];
        }

        $alertes = $this->alertsFor($grossesse, $cpn);
        $derniere = $cpn[0] ?? null;
        if ($derniere instanceof ConsultationPrenatale) {
            $alertes = [...$alertes, ...$this->alertes->rendezVousNonHonore($derniere->getProchainRdv(), new \DateTimeImmutable('today'))];
        }
        $alertes = [...$alertes, ...$this->alertes->termeDepasse($grossesse->getStatut(), $grossesse->saAt())];

        $dernierePostnatale = $postnatales[0] ?? null;
        $alertesPostnatales = $dernierePostnatale instanceof VisitePostnatale
            ? $this->alertes->analyserPostnatale($dernierePostnatale->getTemperatureC(), $dernierePostnatale->getPertesSang(), $dernierePostnatale->getInvolutionUterine())
            : [];

        return new JsonResponse([
            'grossesse' => $this->serialize($grossesse),
            'alertes' => $alertes,
            'alertesPostnatales' => $alertesPostnatales,
            'consultations' => array_map(
                fn (array $entry): array => self::serializeConsultation($entry['consultation'], $entry['numeroCPN']),
                $withNumbers,
            ),
            'postnatales' => array_map(static fn (VisitePostnatale $v): array => self::serializePostnatale($v), $postnatales),
        ]);
    }

    /**
     * POST /api/personnel/maternite/grossesses
     *
     * body: { dossierId, ddr, parite?, risque?, antecedents?, notes? }
     *
     * La DPA est calculée à la création : DDR + 280 jours. Une seule
     * grossesse SUIVI est autorisée par dossier.
     */
    #[Route('/api/personnel/maternite/grossesses', name: 'api_personnel_maternite_grossesse_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_SAGE_FEMME], 'L\'ouverture d\'un suivi de grossesse est réservée à la sage-femme.');

        $this->schemaSelfHeal->ensureWriteSchema('maternite_grossesse_create');

        $data = $request->toArray();
        $ddr = $this->parseDate($data['ddr'] ?? null);
        if ($ddr === null) {
            throw new BadRequestHttpException('La date des dernières règles est obligatoire (AAAA-MM-JJ).');
        }
        $today = new \DateTimeImmutable('today');
        if ($ddr > $today) {
            throw new BadRequestHttpException('La DDR ne peut pas être dans le futur.');
        }
        if ($ddr < $today->modify('-300 days')) {
            throw new BadRequestHttpException('La DDR est trop ancienne pour un suivi obstétrical (> 300 jours).');
        }

        $dossier = $this->resolveOwnDossier((int) ($data['dossierId'] ?? 0), $personnel);

        $existante = $this->em->getRepository(Grossesse::class)->findOneBy([
            'dossier' => $dossier,
            'statut' => Grossesse::STATUT_SUIVI,
        ]);
        if ($existante instanceof Grossesse) {
            return new JsonResponse(
                ['error' => 'Un suivi de grossesse est déjà ouvert pour ce dossier.', 'grossesse' => $this->serialize($existante)],
                Response::HTTP_CONFLICT,
            );
        }

        $antecedents = [];
        if (isset($data['antecedents']) && is_array($data['antecedents'])) {
            $antecedents = array_values(array_filter(array_map(
                static fn (mixed $item): string => mb_substr(trim((string) $item), 0, 80),
                $data['antecedents'],
            ), static fn (string $item): bool => $item !== ''));
            $antecedents = array_slice($antecedents, 0, 30);
        }

        $grossesse = (new Grossesse())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setSaisiePar($personnel)
            ->setDdr($ddr)
            ->setParite(self::toInt($data['parite'] ?? 0) ?? 0)
            ->setAntecedents($antecedents)
            ->setRisque(strtoupper(trim((string) ($data['risque'] ?? Grossesse::RISQUE_AUCUN))))
            ->setNotes(isset($data['notes']) ? mb_substr(trim((string) $data['notes']), 0, 5000) : null);

        $this->em->persist($grossesse);
        $this->em->flush();

        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($dossier->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setType(DossierEvenement::TYPE_MATERNITE)
            ->setTitre('Suivi de grossesse ouvert (DPA '.$grossesse->getDpa()->format('d/m/Y').')')
            ->setDetails([
                'grossesseId' => $grossesse->getId(),
                'numero' => $grossesse->getNumero(),
                'ddr' => $grossesse->getDdr()->format('Y-m-d'),
                'dpa' => $grossesse->getDpa()->format('Y-m-d'),
                'phase' => 'OUVERTURE',
            ])
            ->setAuteur($personnel));
        $this->em->flush();

        $this->publishDossier($personnel, $grossesse, 'OUVERTURE', null);

        return new JsonResponse(['grossesse' => $this->serialize($grossesse)], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/maternite/grossesses/{id}/consultations
     *
     * body: { date?, poidsKg?, tensionSystolique?, tensionDiastolique?,
     *         hauteurUterineCm?, bcfParMinute?, mouvementsActifs?, oedemes?,
     *         albuminurie?, vatNumber?, spDose?, ferFolate?, examen?,
     *         observations?, examensDemandes?, prochainRdv? }
     *
     * Calcule et renvoie les alertes cliniques à partir des constantes.
     */
    #[Route('/api/personnel/maternite/grossesses/{id}/consultations', name: 'api_personnel_maternite_cpn_create', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function addConsultation(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_SAGE_FEMME], 'La CPN est réservée à la sage-femme.');

        $grossesse = $this->resolveOwnGrossesse($id, $personnel);
        if ($grossesse->getStatut() !== Grossesse::STATUT_SUIVI) {
            throw new BadRequestHttpException('Ce suivi de grossesse est clôturé.');
        }

        $this->schemaSelfHeal->ensureWriteSchema('maternite_cpn_create');

        $data = $request->toArray();
        $date = isset($data['date']) && is_string($data['date']) && trim($data['date']) !== ''
            ? $this->parseDateTime($data['date'])
            : new \DateTimeImmutable();
        if ($date === null) {
            throw new BadRequestHttpException('La date de la consultation est invalide.');
        }

        $albuminurie = isset($data['albuminurie']) ? strtoupper(trim((string) $data['albuminurie'])) : null;
        if ($albuminurie !== null && !in_array($albuminurie, ConsultationPrenatale::ALBUMINURIES, true)) {
            $albuminurie = null;
        }

        $vatNumber = self::toInt($data['vatNumber'] ?? 0) ?? 0;
        $spDose = self::toInt($data['spDose'] ?? 0) ?? 0;
        $ferFolate = isset($data['ferFolate']) ? $this->toBool($data['ferFolate']) : false;

        $prochainRdv = null;
        if (isset($data['prochainRdv']) && is_string($data['prochainRdv']) && trim($data['prochainRdv']) !== '') {
            $prochainRdv = $this->parseDate($data['prochainRdv']);
            if ($prochainRdv === null) {
                throw new BadRequestHttpException('La date du prochain rendez-vous est invalide (AAAA-MM-JJ).');
            }
        }

        $cpn = (new ConsultationPrenatale())
            ->setGrossesse($grossesse)
            ->setCentre($personnel->getEtablissement())
            ->setSaisiePar($personnel)
            ->setDate($date)
            ->setPoidsKg(self::toFloat($data['poidsKg'] ?? null))
            ->setTensionSystolique(self::toInt($data['tensionSystolique'] ?? null))
            ->setTensionDiastolique(self::toInt($data['tensionDiastolique'] ?? null))
            ->setHauteurUterineCm(self::toFloat($data['hauteurUterineCm'] ?? null))
            ->setBcfParMinute(self::toInt($data['bcfParMinute'] ?? null))
            ->setMouvementsActifs(isset($data['mouvementsActifs']) ? $this->toBool($data['mouvementsActifs']) : null)
            ->setOedemes($this->toBool($data['oedemes'] ?? false))
            ->setAlbuminurie($albuminurie)
            ->setVatNumber($vatNumber)
            ->setSpDose($spDose)
            ->setFerFolate($ferFolate)
            ->setExamen(isset($data['examen']) ? mb_substr(trim((string) $data['examen']), 0, 5000) : null)
            ->setObservations(isset($data['observations']) ? mb_substr(trim((string) $data['observations']), 0, 5000) : null)
            ->setExamensDemandes(isset($data['examensDemandes']) ? mb_substr(trim((string) $data['examensDemandes']), 0, 5000) : null)
            ->setProchainRdv($prochainRdv);

        $grossesse->setDerniereVisiteAt($cpn->getDate());

        // Numérotation AVANT insertion (sinon le COUNT inclut la nouvelle CPN).
        $numeroCPN = (int) $this->em->getRepository(ConsultationPrenatale::class)->createQueryBuilder('c')
            ->select('COUNT(c.id)')
            ->andWhere('c.grossesse = :grossesse')
            ->setParameter('grossesse', $grossesse)
            ->getQuery()
            ->getSingleScalarResult() + 1;

        $this->em->persist($cpn);

        $alertes = [...$this->alertsFor($grossesse, [$cpn]), ...$this->alertes->termeDepasse($grossesse->getStatut(), $grossesse->saAt($cpn->getDate()))];
        $dossier = $grossesse->getDossier();
        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($grossesse->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setType(DossierEvenement::TYPE_MATERNITE)
            ->setTitre('Consultation prénatale (SA '.$grossesse->saAt($cpn->getDate()).')')
            ->setDetails([
                'grossesseId' => $grossesse->getId(),
                'numero' => $grossesse->getNumero(),
                'sa' => $grossesse->saAt($cpn->getDate()),
                'poidsKg' => $cpn->getPoidsKg(),
                'tensionSystolique' => $cpn->getTensionSystolique(),
                'tensionDiastolique' => $cpn->getTensionDiastolique(),
                'hauteurUterineCm' => $cpn->getHauteurUterineCm(),
                'bcfParMinute' => $cpn->getBcfParMinute(),
                'alertes' => $alertes,
                'phase' => 'CPN',
            ])
            ->setAuteur($personnel));

        $this->em->flush();
        $this->publishDossier($personnel, $grossesse, 'CPN', null);

        return new JsonResponse([
            'consultation' => self::serializeConsultation($cpn, $numeroCPN),
            'alertes' => $alertes,
            'grossesse' => $this->serialize($grossesse),
        ], Response::HTTP_CREATED);
    }

    /**
     * POST /api/personnel/maternite/grossesses/{id}/accouchement
     *
     * body: { date?, voieAccouchement, poidsNouveauNeGrams?, apgarUn?,
     *         apgarCinq?, apgarDix?, sexeNouveauNe?, tailleNouveauNeCm?,
     *         perimetreCranienCm?, allaitementImmediat?, episiotomie?,
     *         vaccinBcg?, vaccinPolioZero?, vaccinHepatiteB?, complications? }
     *
     * Clôture le suivi par l'accouchement et l'écrit au dossier.
     */
    #[Route('/api/personnel/maternite/grossesses/{id}/accouchement', name: 'api_personnel_maternite_accouchement', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function accouchement(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_SAGE_FEMME], 'L\'accouchement est réservé à la sage-femme.');

        $grossesse = $this->resolveOwnGrossesse($id, $personnel);
        if ($grossesse->getStatut() !== Grossesse::STATUT_SUIVI) {
            throw new BadRequestHttpException('Ce suivi de grossesse est déjà clôturé.');
        }

        $this->schemaSelfHeal->ensureWriteSchema('maternite_accouchement');

        $data = $request->toArray();
        $voie = strtoupper(trim((string) ($data['voieAccouchement'] ?? '')));
        if (!in_array($voie, Grossesse::VOIES_ACCOUCHEMENT, true)) {
            throw new BadRequestHttpException('La voie d\'accouchement est invalide.');
        }
        $date = isset($data['date']) && is_string($data['date']) && trim($data['date']) !== ''
            ? $this->parseDateTime($data['date'])
            : new \DateTimeImmutable();
        if ($date === null) {
            throw new BadRequestHttpException('La date d\'accouchement est invalide.');
        }

        $poids = self::toInt($data['poidsNouveauNeGrams'] ?? null);
        if ($poids !== null && ($poids < 300 || $poids > 7000)) {
            throw new BadRequestHttpException('Le poids du nouveau-né est incohérent (300-7000 g).');
        }

        $apgarUn = self::toInt($data['apgarUn'] ?? null);
        if ($apgarUn !== null && ($apgarUn < 0 || $apgarUn > 10)) {
            throw new BadRequestHttpException('L\'Apgar à 1 minute doit être entre 0 et 10.');
        }
        $apgar = self::toInt($data['apgarCinq'] ?? null);
        if ($apgar !== null && ($apgar < 0 || $apgar > 10)) {
            throw new BadRequestHttpException('L\'Apgar à 5 minutes doit être entre 0 et 10.');
        }
        $apgarDix = self::toInt($data['apgarDix'] ?? null);
        if ($apgarDix !== null && ($apgarDix < 0 || $apgarDix > 10)) {
            throw new BadRequestHttpException('L\'Apgar à 10 minutes doit être entre 0 et 10.');
        }

        $taille = self::toFloat($data['tailleNouveauNeCm'] ?? null);
        if ($taille !== null && ($taille < 25 || $taille > 65)) {
            throw new BadRequestHttpException('La taille du nouveau-né est incohérente (25-65 cm).');
        }
        $perimetre = self::toFloat($data['perimetreCranienCm'] ?? null);
        if ($perimetre !== null && ($perimetre < 20 || $perimetre > 45)) {
            throw new BadRequestHttpException('Le périmètre crânien est incohérent (20-45 cm).');
        }

        $grossesse
            ->setStatut(Grossesse::STATUT_ACCOUCHEE)
            ->setDateAccouchement($date)
            ->setVoieAccouchement($voie)
            ->setPoidsNouveauNeGrams($poids)
            ->setApgarUn($apgarUn)
            ->setApgarCinq($apgar)
            ->setApgarDix($apgarDix)
            ->setSexeNouveauNe(isset($data['sexeNouveauNe']) ? (string) $data['sexeNouveauNe'] : null)
            ->setTailleNouveauNeCm($taille)
            ->setPerimetreCranienCm($perimetre)
            ->setAllaitementImmediat(self::optionalBool($data['allaitementImmediat'] ?? null))
            ->setEpisiotomie(self::optionalBool($data['episiotomie'] ?? null))
            ->setVaccinBcg(self::optionalBool($data['vaccinBcg'] ?? null))
            ->setVaccinPolioZero(self::optionalBool($data['vaccinPolioZero'] ?? null))
            ->setVaccinHepatiteB(self::optionalBool($data['vaccinHepatiteB'] ?? null))
            ->setComplications(isset($data['complications']) ? mb_substr(trim((string) $data['complications']), 0, 5000) : null);

        // Calendrier vaccinal EPI Cameroun du nouveau-né : doses générées à
        // partir de la date de naissance, naissances administrées si cochées.
        $dosesCreees = $this->vaccinations->generateForGrossesse($grossesse);
        $this->vaccinations->markBirthDoses($grossesse, $date);

        $dossier = $grossesse->getDossier();
        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($grossesse->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setType(DossierEvenement::TYPE_MATERNITE)
            ->setTitre('Accouchement ('.$this->voieLabel($voie).')')
            ->setDetails([
                'grossesseId' => $grossesse->getId(),
                'numero' => $grossesse->getNumero(),
                'voieAccouchement' => $voie,
                'poidsNouveauNeGrams' => $poids,
                'apgarUn' => $apgarUn,
                'apgarCinq' => $apgar,
                'apgarDix' => $apgarDix,
                'sexeNouveauNe' => $grossesse->getSexeNouveauNe(),
                'tailleNouveauNeCm' => $taille,
                'perimetreCranienCm' => $perimetre,
                'allaitementImmediat' => $grossesse->isAllaitementImmediat(),
                'complications' => $grossesse->getComplications(),
                'phase' => 'ACCOUCHEMENT',
            ])
            ->setAuteur($personnel));

        $patient = $grossesse->getPatient();
        if ($patient instanceof Patient) {
            $this->notifications->create(
                $patient,
                'MATERNITE',
                'Accouchement enregistré',
                'Votre accouchement a été enregistré dans votre dossier médical.',
                '/patient/dossier',
            );
            try {
                $dateAccouchement = $grossesse->getDateAccouchement()?->format('d/m/Y') ?? (new \DateTimeImmutable())->format('d/m/Y');
                $this->clinicalMailer->sendBirthRegisteredEmail($patient, $dateAccouchement, $dosesCreees, $grossesse->getCentre());
            } catch (\Throwable) {
                // L'email ne bloque pas l'enregistrement.
            }
            if ($dosesCreees > 0) {
                $this->notifications->create(
                    $patient,
                    'VACCINATION',
                    'Calendrier de vaccination généré',
                    sprintf('Le calendrier vaccinal de votre enfant est prêt : %d doses prévues du carnet EPI. Vous serez rappelé à chaque échéance.', $dosesCreees),
                    '/patient/vaccination-enfant',
                );
            }
        }

        $this->em->flush();
        $this->publishDossier($personnel, $grossesse, 'ACCOUCHEMENT', null);

        return new JsonResponse(['grossesse' => $this->serialize($grossesse)]);
    }

    /**
     * POST /api/personnel/maternite/grossesses/{id}/cloture
     *
     * Clôture le suivi sans accouchement (fausse couche, MFIU, transfert).
     *
     * body: { motif }
     */
    #[Route('/api/personnel/maternite/grossesses/{id}/cloture', name: 'api_personnel_maternite_cloture', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function cloture(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [PersonnelSante::TYPE_SAGE_FEMME], 'La clôture du suivi est réservée à la sage-femme.');

        $grossesse = $this->resolveOwnGrossesse($id, $personnel);
        if ($grossesse->getStatut() !== Grossesse::STATUT_SUIVI) {
            throw new BadRequestHttpException('Ce suivi de grossesse est déjà clôturé.');
        }

        $data = $request->toArray();
        $motif = trim((string) ($data['motif'] ?? ''));
        if ($motif === '') {
            throw new BadRequestHttpException('Le motif de clôture est obligatoire.');
        }

        $grossesse
            ->setStatut(Grossesse::STATUT_CLOTUREE)
            ->setNotes(trim(($grossesse->getNotes() ?? '')."\nClôturée : ".$motif));

        $dossier = $grossesse->getDossier();
        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($grossesse->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setType(DossierEvenement::TYPE_MATERNITE)
            ->setTitre('Suivi de grossesse clôturé')
            ->setDetails([
                'grossesseId' => $grossesse->getId(),
                'numero' => $grossesse->getNumero(),
                'motif' => mb_substr($motif, 0, 2000),
                'phase' => 'CLOTURE',
            ])
            ->setAuteur($personnel));

        $this->em->flush();
        $this->publishDossier($personnel, $grossesse, 'CLOTURE', null);

        return new JsonResponse(['grossesse' => $this->serialize($grossesse)]);
    }

    /**
     * GET /api/personnel/maternite/grossesses/{id}/postnatales
     */
    #[Route('/api/personnel/maternite/grossesses/{id}/postnatales', name: 'api_personnel_maternite_postnatales', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function postnatales(int $id): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requireMaterniteAccess($personnel);

        $grossesse = $this->resolveOwnGrossesse($id, $personnel);
        $visites = $this->em->getRepository(VisitePostnatale::class)->createQueryBuilder('v')
            ->andWhere('v.grossesse = :grossesse')
            ->setParameter('grossesse', $grossesse)
            ->orderBy('v.date', 'DESC')
            ->setMaxResults(20)
            ->getQuery()
            ->getResult();

        $derniere = $visites[0] ?? null;
        $alertesPostnatales = $derniere instanceof VisitePostnatale
            ? $this->alertes->analyserPostnatale($derniere->getTemperatureC(), $derniere->getPertesSang(), $derniere->getInvolutionUterine())
            : [];

        return new JsonResponse([
            'postnatales' => array_map(static fn (VisitePostnatale $v): array => self::serializePostnatale($v), $visites),
            'alertesPostnatales' => $alertesPostnatales,
        ]);
    }

    /**
     * POST /api/personnel/maternite/grossesses/{id}/postnatales
     *
     * body: { date?, typeEcheance, allaitement?, involutionUterine?,
     *         temperatureC?, pertesSang?, seins?, observations?, prochainRdv? }
     *
     * Consultation postnatale (CPON) : la mère et le nouveau-né sont revus
     * à 48h (POST_J2), 7 jours (POST_J7), 28-42 jours (POST_J42) puis 6 mois
     * (POST_J180). Les alertes hémorragiques et infectieuses sont calculées.
     */
    #[Route('/api/personnel/maternite/grossesses/{id}/postnatales', name: 'api_personnel_maternite_postnatale_create', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function addPostnatale(int $id, Request $request): JsonResponse
    {
        $personnel = $this->requireActivePersonnel();
        $this->requirePersonnelTypes($personnel, [
            PersonnelSante::TYPE_SAGE_FEMME,
        ], 'La consultation postnatale est réservée à la sage-femme.');

        $grossesse = $this->resolveOwnGrossesse($id, $personnel);
        if ($grossesse->getStatut() !== Grossesse::STATUT_ACCOUCHEE) {
            throw new BadRequestHttpException('La CPON est enregistrée après l\'accouchement.');
        }

        $this->schemaSelfHeal->ensureWriteSchema('maternite_postnatale_create');

        $data = $request->toArray();
        $typeEcheance = strtoupper(trim((string) ($data['typeEcheance'] ?? '')));
        if (!in_array($typeEcheance, VisitePostnatale::TYPES, true)) {
            throw new BadRequestHttpException('L\'échéance postnatale est invalide (POST_J2, POST_J7, POST_J42, POST_J180).');
        }

        $date = isset($data['date']) && is_string($data['date']) && trim($data['date']) !== ''
            ? $this->parseDateTime($data['date'])
            : new \DateTimeImmutable();
        if ($date === null) {
            throw new BadRequestHttpException('La date de la CPON est invalide.');
        }

        $temperature = self::toFloat($data['temperatureC'] ?? null);
        if ($temperature !== null && ($temperature < 34 || $temperature > 42)) {
            throw new BadRequestHttpException('La température est incohérente (34-42 °C).');
        }

        $prochainRdv = null;
        if (isset($data['prochainRdv']) && is_string($data['prochainRdv']) && trim($data['prochainRdv']) !== '') {
            $prochainRdv = $this->parseDate($data['prochainRdv']);
            if ($prochainRdv === null) {
                throw new BadRequestHttpException('La date du prochain rendez-vous est invalide (AAAA-MM-JJ).');
            }
        }

        $visite = (new VisitePostnatale())
            ->setGrossesse($grossesse)
            ->setCentre($personnel->getEtablissement())
            ->setPatient($grossesse->getPatient())
            ->setSaisiePar($personnel)
            ->setDate($date)
            ->setTypeEcheance($typeEcheance)
            ->setAllaitement(isset($data['allaitement']) ? (string) $data['allaitement'] : null)
            ->setInvolutionUterine(isset($data['involutionUterine']) ? (string) $data['involutionUterine'] : null)
            ->setTemperatureC($temperature)
            ->setPertesSang(isset($data['pertesSang']) ? (string) $data['pertesSang'] : null)
            ->setSeins(isset($data['seins']) ? mb_substr(trim((string) $data['seins']), 0, 2000) : null)
            ->setObservations(isset($data['observations']) ? mb_substr(trim((string) $data['observations']), 0, 5000) : null)
            ->setProchainRdv($prochainRdv);

        $this->em->persist($visite);

        $alertes = $this->alertes->analyserPostnatale($temperature, $visite->getPertesSang(), $visite->getInvolutionUterine());

        $dossier = $grossesse->getDossier();
        $this->em->persist((new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($grossesse->getPatient())
            ->setCentre($personnel->getEtablissement())
            ->setType(DossierEvenement::TYPE_MATERNITE)
            ->setTitre('Consultation postnatale ('.$typeEcheance.')')
            ->setDetails([
                'grossesseId' => $grossesse->getId(),
                'numero' => $grossesse->getNumero(),
                'typeEcheance' => $typeEcheance,
                'allaitement' => $visite->getAllaitement(),
                'temperatureC' => $temperature,
                'pertesSang' => $visite->getPertesSang(),
                'alertes' => $alertes,
                'phase' => 'POSTNATALE',
            ])
            ->setAuteur($personnel));

        $this->em->flush();
        $this->publishDossier($personnel, $grossesse, 'POSTNATALE', null);

        return new JsonResponse([
            'postnatale' => self::serializePostnatale($visite),
            'alertesPostnatales' => $alertes,
        ], Response::HTTP_CREATED);
    }

    private function requireMaterniteAccess(PersonnelSante $personnel): void
    {
        if (in_array($personnel->getTypePersonnel(), [
            PersonnelSante::TYPE_SAGE_FEMME,
        ], true)) {
            return;
        }

        throw new AccessDeniedHttpException('Le circuit de maternité est réservé à la sage-femme.');
    }

    private function resolveOwnGrossesse(int $id, PersonnelSante $personnel): Grossesse
    {
        $grossesse = $this->em->getRepository(Grossesse::class)->find($id);
        if (!$grossesse instanceof Grossesse
            || $grossesse->getCentre()?->getId() !== $personnel->getEtablissement()?->getId()) {
            throw new NotFoundHttpException('Suivi de grossesse introuvable dans votre établissement.');
        }

        return $grossesse;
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

    /**
     * Alertes cliniques calculées à partir de la dernière CPN : prééclampsie,
     * retard de croissance, souffrance fœtale, albuminurie positive.
     * La logique de seuils vit dans MaterniteAlerteService (testé unitairement).
     *
     * @param array<int, ConsultationPrenatale> $cpns
     * @return list<array{code: string, label: string, severite: string}>
     */
    private function alertsFor(Grossesse $grossesse, array $cpns): array
    {
        $derniere = $cpns[0] ?? null;
        if (!$derniere instanceof ConsultationPrenatale) {
            return [];
        }

        return $this->alertes->analyserConsultationPrenatale(
            $grossesse->saAt($derniere->getDate()),
            $derniere->getHauteurUterineCm(),
            $derniere->getTensionSystolique(),
            $derniere->getTensionDiastolique(),
            $derniere->getBcfParMinute(),
            $derniere->getMouvementsActifs(),
            $derniere->getAlbuminurie(),
        );
    }

    /**
     * Diffuse la mise à jour du suivi au dossier vers l'équipe et la patiente.
     */
    private function publishDossier(PersonnelSante $personnel, Grossesse $grossesse, string $phase, ?int $evenementId): void
    {
        $dossier = $grossesse->getDossier();
        $centre = $grossesse->getCentre();
        if (!$dossier instanceof DossierMedical || !$centre instanceof CentreDeSante) {
            return;
        }

        $targets = [];
        foreach ($this->equipe->findActiveByCentre((int) $centre->getId()) as $membre) {
            if ($membre->getUser()) {
                $targets[] = (string) $membre->getUser()->getId();
            }
        }
        if ($grossesse->getPatient()) {
            $targets[] = (string) $grossesse->getPatient()->getId();
        }
        $targets = array_values(array_unique($targets));
        if ($targets === []) {
            return;
        }

        $payload = [
            'etablissementId' => $centre->getId(),
            'dossierId' => $dossier->getId(),
            'numero' => $dossier->getNumero(),
            'type' => DossierEvenement::TYPE_MATERNITE,
            'grossesseId' => $grossesse->getId(),
            'phase' => $phase,
            'auteur' => trim(($personnel->getNom() ?? '').' '.($personnel->getPrenom() ?? '')),
            'at' => (new \DateTimeImmutable())->format('c'),
        ];
        if ($evenementId !== null && $evenementId > 0) {
            $payload['evenementId'] = $evenementId;
        }

        $this->messageBus->dispatch(new WebSocketNotification('dossier_mis_a_jour', $payload, $targets));
    }

    /** @return array<string, mixed> */
    private function serialize(Grossesse $grossesse): array
    {
        $patient = $grossesse->getPatient();
        $dossier = $grossesse->getDossier();
        $today = new \DateTimeImmutable('today');

        $jours = $grossesse->joursAvantDpa($today);

        return [
            'id' => $grossesse->getId(),
            'numero' => $grossesse->getNumero(),
            'statut' => $grossesse->getStatut(),
            'ddr' => $grossesse->getDdr()->format('Y-m-d'),
            'dpa' => $grossesse->getDpa()->format('Y-m-d'),
            'sa' => $grossesse->saAt($today),
            'joursAvantDpa' => $jours,
            'parite' => $grossesse->getParite(),
            'antecedents' => $grossesse->getAntecedents(),
            'risque' => $grossesse->getRisque(),
            'notes' => $grossesse->getNotes(),
            'dateAccouchement' => $grossesse->getDateAccouchement()?->format('c'),
            'voieAccouchement' => $grossesse->getVoieAccouchement(),
            'complications' => $grossesse->getComplications(),
            'poidsNouveauNeGrams' => $grossesse->getPoidsNouveauNeGrams(),
            'apgarCinq' => $grossesse->getApgarCinq(),
            'apgarUn' => $grossesse->getApgarUn(),
            'apgarDix' => $grossesse->getApgarDix(),
            'sexeNouveauNe' => $grossesse->getSexeNouveauNe(),
            'tailleNouveauNeCm' => $grossesse->getTailleNouveauNeCm(),
            'perimetreCranienCm' => $grossesse->getPerimetreCranienCm(),
            'allaitementImmediat' => $grossesse->isAllaitementImmediat(),
            'episiotomie' => $grossesse->isEpisiotomie(),
            'vaccinBcg' => $grossesse->isVaccinBcg(),
            'vaccinPolioZero' => $grossesse->isVaccinPolioZero(),
            'vaccinHepatiteB' => $grossesse->isVaccinHepatiteB(),
            'derniereVisiteAt' => $grossesse->getDerniereVisiteAt()?->format('c'),
            'createdAt' => $grossesse->getCreatedAt()->format('c'),
            'updatedAt' => $grossesse->getUpdatedAt()->format('c'),
            'patient' => $patient ? [
                'id' => (string) $patient->getId(),
                'nom' => $patient->getNom(),
                'prenom' => $patient->getPrenom(),
                'telephone' => $patient->getTelephone(),
                'email' => $patient->getEmail(),
            ] : null,
            'dossier' => $dossier ? ['id' => $dossier->getId(), 'numero' => $dossier->getNumero()] : null,
        ];
    }

    /** @return array<string, mixed> */
    private static function serializeConsultation(ConsultationPrenatale $cpn, ?int $numeroCPN = null): array
    {
        return [
            'id' => $cpn->getId(),
            'grossesseId' => $cpn->getGrossesse()?->getId(),
            'numeroCPN' => $numeroCPN,
            'date' => $cpn->getDate()->format('c'),
            'poidsKg' => $cpn->getPoidsKg(),
            'tensionSystolique' => $cpn->getTensionSystolique(),
            'tensionDiastolique' => $cpn->getTensionDiastolique(),
            'hauteurUterineCm' => $cpn->getHauteurUterineCm(),
            'bcfParMinute' => $cpn->getBcfParMinute(),
            'mouvementsActifs' => $cpn->getMouvementsActifs(),
            'oedemes' => $cpn->isOedemes(),
            'albuminurie' => $cpn->getAlbuminurie(),
            'vatNumber' => $cpn->getVatNumber(),
            'spDose' => $cpn->getSpDose(),
            'ferFolate' => $cpn->isFerFolate(),
            'examen' => $cpn->getExamen(),
            'observations' => $cpn->getObservations(),
            'examensDemandes' => $cpn->getExamensDemandes(),
            'prochainRdv' => $cpn->getProchainRdv()?->format('Y-m-d'),
            'createdAt' => $cpn->getCreatedAt()->format('c'),
        ];
    }

    /** @return array<string, mixed> */
    private static function serializePostnatale(VisitePostnatale $visite): array
    {
        return [
            'id' => $visite->getId(),
            'grossesseId' => $visite->getGrossesse()?->getId(),
            'date' => $visite->getDate()->format('c'),
            'typeEcheance' => $visite->getTypeEcheance(),
            'allaitement' => $visite->getAllaitement(),
            'involutionUterine' => $visite->getInvolutionUterine(),
            'temperatureC' => $visite->getTemperatureC(),
            'pertesSang' => $visite->getPertesSang(),
            'seins' => $visite->getSeins(),
            'observations' => $visite->getObservations(),
            'prochainRdv' => $visite->getProchainRdv()?->format('Y-m-d'),
            'createdAt' => $visite->getCreatedAt()->format('c'),
        ];
    }

    private function voieLabel(string $voie): string
    {
        return match ($voie) {
            Grossesse::VOIE_VOIE_BASSE => 'voie basse',
            Grossesse::VOIE_CESARIENNE => 'césarienne',
            Grossesse::VOIE_INSTRUMENTALE => 'instrumentale',
            default => $voie,
        };
    }

    private function parseDate(mixed $value): ?\DateTimeImmutable
    {
        if (!is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return new \DateTimeImmutable(trim($value).' 00:00:00');
        } catch (\Throwable) {
            return null;
        }
    }

    private function parseDateTime(mixed $value): ?\DateTimeImmutable
    {
        if (!is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return new \DateTimeImmutable(trim($value));
        } catch (\Throwable) {
            return null;
        }
    }

    private function toBool(mixed $value): bool
    {
        if (is_bool($value)) {
            return $value;
        }
        if (is_string($value)) {
            return in_array(strtolower(trim($value)), ['1', 'true', 'oui', 'yes'], true);
        }

        return (bool) $value;
    }

    private function optionalBool(mixed $value): ?bool
    {
        if ($value === null || $value === '') {
            return null;
        }

        return $this->toBool($value);
    }

    private static function toInt(mixed $value): ?int
    {
        if ($value === null || $value === '') {
            return null;
        }

        return is_numeric($value) ? (int) $value : null;
    }

    private static function toFloat(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }

        return is_numeric($value) ? (float) $value : null;
    }
}
