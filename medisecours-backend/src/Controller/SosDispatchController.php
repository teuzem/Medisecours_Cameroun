<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\DemandeSos;
use App\Entity\SosTrace;
use App\Entity\User;
use App\Repository\DemandeSosRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Service\SosClinicalTriageService;
use App\Service\SosEmergencyService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Extension temps réel du circuit SOS : preuves, itinéraires Google Maps,
 * relais vers les centres les plus proches et admission finale du patient.
 */
class SosDispatchController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly DemandeSosRepository $sosRepository,
        private readonly SosEmergencyService $emergency,
        private readonly SosClinicalTriageService $triage,
        private readonly EtablissementEquipeRepository $equipeRepository,
    ) {
    }

    #[Route('/api/sos/{id}/etablissements-proches', name: 'api_sos_etablissements_proches', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function nearby(int $id, Request $request): JsonResponse
    {
        $this->requireUser();
        $sos = $this->findSos($id);
        $limit = max(1, min(12, (int) $request->query->get('limit', 6)));
        $rayon = max(1.0, min(200.0, (float) $request->query->get('rayon', 50)));

        return new JsonResponse([
            'sosId' => $sos->getId(),
            'latitude' => $sos->getLatitude(),
            'longitude' => $sos->getLongitude(),
            'etablissements' => $this->emergency->nearby($sos, $limit, $rayon),
        ]);
    }

    #[Route('/api/sos/{id}/envoyer-itineraire', name: 'api_sos_envoyer_itineraire', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function sendItinerary(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $sos = $this->findSos($id);
        $this->assertCanInteract($user, $sos);
        $result = $this->emergency->sendItinerary($sos, $user);

        return new JsonResponse(['ok' => true, ...$result]);
    }

    #[Route('/api/sos/{id}/preuve', name: 'api_sos_ajouter_preuve', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function addProof(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $sos = $this->findSos($id);
        if (!in_array($sos->getStatut(), ['EN_COURS', 'VERIFIEE', 'EN_PRISE_EN_CHARGE'], true)) {
            throw new BadRequestHttpException('Alerte terminée : preuve refusée.');
        }
        $data = $request->toArray();
        $preuve = (string) ($data['preuvePhoto'] ?? '');
        $type = strtoupper(trim((string) ($data['preuveType'] ?? DemandeSos::PREUVE_PHOTO)));
        if (!in_array($type, [DemandeSos::PREUVE_PHOTO, DemandeSos::PREUVE_VIDEO], true)) {
            $type = DemandeSos::PREUVE_PHOTO;
        }
        if (!preg_match('#^data:(image/[a-z0-9.+-]+|video/(mp4|webm|quicktime|x-m4v|3gpp|ogg));base64,(.+)$#i', $preuve, $matches)) {
            throw new BadRequestHttpException('Preuve invalide (image ou vidéo attendue).');
        }
        $bytes = base64_decode($matches[3], true);
        if ($bytes === false || strlen($bytes) === 0 || strlen($bytes) > ($type === DemandeSos::PREUVE_VIDEO ? 20 * 1024 * 1024 : 1_500_000)) {
            throw new BadRequestHttpException('Preuve vide ou trop volumineuse.');
        }

        $duree = max(0, min(25, (int) ($data['preuveDureeSec'] ?? 0)));
        if ($type === DemandeSos::PREUVE_VIDEO && $duree > 25) {
            throw new BadRequestHttpException('Vidéo trop longue : 25 secondes maximum.');
        }
        $qualite = $type === DemandeSos::PREUVE_VIDEO
            ? (strlen($bytes) >= 500_000 && $duree >= 3 ? DemandeSos::PREUVE_SUFFISANTE : DemandeSos::PREUVE_FAIBLE)
            : (strlen($bytes) >= 60_000 ? DemandeSos::PREUVE_SUFFISANTE : DemandeSos::PREUVE_FAIBLE);
        $sos->setPreuvePhoto($preuve)
            ->setPreuveType($type)
            ->setPreuveDureeSec($duree)
            ->setPreuveQualite($qualite);
        $this->em->persist((new SosTrace())
            ->setSos($sos)
            ->setAction(SosTrace::ACTION_PREUVE)
            ->setAuteur($user)
            ->setDetails(['type' => $type, 'taille' => strlen($bytes)]));
        $this->em->flush();
        $this->emergency->notifyProof($sos, $user);

        return new JsonResponse(['sos' => $this->serialize($sos)]);
    }

    #[Route('/api/sos/{id}/relayer-proches', name: 'api_sos_relayer_proches', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function relayNearest(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $sos = $this->findSos($id);
        $this->assertCanInteract($user, $sos);
        if (!in_array($sos->getStatut(), ['EN_COURS', 'VERIFIEE'], true) || $sos->getPrisEnChargePar()) {
            throw new BadRequestHttpException('Seule une alerte en attente peut être relayée.');
        }
        $cibleId = (int) ($request->toArray()['etablissementId'] ?? 0);
        $proches = $this->emergency->nearby($sos, 6, 50);
        if ($cibleId === 0) {
            $current = $sos->getEtablissement()?->getId();
            foreach ($proches as $proche) {
                if ((int) $proche['id'] !== $current) {
                    $cibleId = (int) $proche['id'];
                    break;
                }
            }
        }
        if ($cibleId === 0) {
            throw new BadRequestHttpException('Aucun établissement proche disponible.');
        }
        $centre = $this->em->getRepository(CentreDeSante::class)->find($cibleId);
        if (!$centre instanceof CentreDeSante) {
            throw new NotFoundHttpException('Établissement cible introuvable.');
        }

        $ancien = $sos->getEtablissement();
        $sos->setEtablissement($centre);
        $this->em->persist((new SosTrace())
            ->setSos($sos)
            ->setAction(SosTrace::ACTION_RELAYE)
            ->setAuteur($user)
            ->setDetails([
                'ancienEtablissementId' => $ancien?->getId(),
                'nouvelEtablissementId' => $centre->getId(),
                'distanceKm' => $this->distanceOf($proches, $cibleId),
            ]));
        $this->em->flush();
        $this->emergency->notifyRelayed($sos, $user, $centre, $ancien);
        $this->emergency->sendItinerary($sos, $user);

        return new JsonResponse(['sos' => $this->serialize($sos), 'etablissement' => [
            'id' => $centre->getId(), 'nom' => $centre->getNom(),
        ]]);
    }

    #[Route('/api/sos/{id}/admettre', name: 'api_sos_admettre', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function admit(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $sos = $this->findSos($id);
        if (!in_array($sos->getStatut(), ['VERIFIEE', 'EN_PRISE_EN_CHARGE'], true)) {
            throw new BadRequestHttpException('Seule une alerte vérifiée ou en cours peut être admise.');
        }
        $data = $request->toArray();
        $hospitalisation = $this->emergency->admit(
            $sos,
            $user,
            (int) ($data['etablissementId'] ?? 0) ?: null,
            isset($data['motif']) && is_string($data['motif']) ? trim($data['motif']) : null,
        );

        return new JsonResponse([
            'sos' => $this->serialize($sos),
            'hospitalisation' => [
                'id' => $hospitalisation->getId(),
                'numero' => $hospitalisation->getNumero(),
                'statut' => $hospitalisation->getStatut(),
                'etablissementId' => $hospitalisation->getCentre()?->getId(),
            ],
        ], 201);
    }

    #[Route('/api/sos/{id}/triage', name: 'api_sos_triage_lire', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function readTriage(int $id): JsonResponse
    {
        $this->requireUser();
        $sos = $this->findSos($id);

        return new JsonResponse([
            'sosId' => $sos->getId(),
            'niveau' => $sos->getTriageNiveau(),
            'source' => $sos->getTriageSource(),
            'triageAt' => $sos->getTriageAt()?->format('c'),
            'signesVitaux' => $sos->getSignesVitaux(),
            'recommandations' => $sos->getRecommandations(),
            'besoinEquipeSpecialisee' => $sos->isBesoinEquipeSpecialisee(),
            'specialiteRequise' => $sos->getSpecialiteRequise(),
            'motifSpecialisation' => $sos->getMotifSpecialisation(),
            'equipeSpecialiseeDemandeeAt' => $sos->getEquipeSpecialiseeDemandeeAt()?->format('c'),
            'equipeSpecialiseeSurPlaceAt' => $sos->getEquipeSpecialiseeSurPlaceAt()?->format('c'),
            'remiseAmbulanceAt' => $sos->getRemiseAmbulanceAt()?->format('c'),
            'deterioration' => $sos->getDeterioration(),
            'preuveQualite' => $sos->getPreuveQualite(),
            'preuveDureeSec' => $sos->getPreuveDureeSec(),
            'evaluation' => $this->triage->evaluate($sos, $sos->getSignesVitaux() ?? []),
        ]);
    }

    #[Route('/api/sos/{id}/triage-clinique', name: 'api_sos_triage_enregistrer', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function recordTriage(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $sos = $this->findSos($id);
        $data = $request->toArray();
        $signes = [];
        foreach (['conscience', 'respiration', 'saignement', 'douleur', 'mobilisation'] as $key) {
            $value = trim((string) ($data[$key] ?? ''));
            if ($value !== '') {
                $signes[$key] = mb_substr($value, 0, 40);
            }
        }
        if ($signes === []) {
            throw new BadRequestHttpException('Renseignez au moins un signe clinique.');
        }

        $resultat = $this->triage->recordTriage($sos, $user, $signes);

        return new JsonResponse(['ok' => true, 'triage' => $resultat, 'sos' => $this->serialize($sos)]);
    }

    #[Route('/api/sos/{id}/equipe-specialisee', name: 'api_sos_equipe_specialisee', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function requestSpecializedTeam(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $sos = $this->findSos($id);
        $data = $request->toArray();
        $this->triage->requestSpecializedTeam(
            $sos, $user,
            (string) ($data['specialite'] ?? DemandeSos::SPECIALITE_REANIMATION),
            (string) ($data['motif'] ?? 'Geste technique urgent avant transport'),
        );

        return new JsonResponse(['ok' => true, 'sos' => $this->serialize($sos)]);
    }

    #[Route('/api/sos/{id}/equipe-specialisee/sur-place', name: 'api_sos_equipe_sur_place', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function teamOnSite(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $sos = $this->findSos($id);
        $this->triage->markTeamOnSite($sos, $user);

        return new JsonResponse(['ok' => true, 'sos' => $this->serialize($sos)]);
    }

    #[Route('/api/sos/{id}/deterioration', name: 'api_sos_deterioration', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function deterioration(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $sos = $this->findSos($id);
        $data = $request->toArray();
        $signes = is_array($data['signes'] ?? null) ? $data['signes'] : [];
        $note = (string) ($data['note'] ?? 'Détérioration observée pendant le transport');
        $this->triage->reportDeterioration($sos, $user, $signes, $note);

        return new JsonResponse(['ok' => true, 'sos' => $this->serialize($sos)]);
    }

    #[Route('/api/sos/{id}/remise-ambulance', name: 'api_sos_remise_ambulance', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function handover(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $sos = $this->findSos($id);
        $this->triage->handoverToAmbulance($sos, $user, (string) ($request->toArray()['note'] ?? ''));

        return new JsonResponse(['ok' => true, 'sos' => $this->serialize($sos)]);
    }

    /**
     * Alertes avec sirène active visibles par l'utilisateur courant.
     * Utilisée au montage du frontend pour réhydrater le bandeau et le son
     * après un rechargement de page ou une reconnexion WebSocket.
     */
    #[Route('/api/sos/actives', name: 'api_sos_actives', methods: ['GET'])]
    public function activeAlerts(): JsonResponse
    {
        $user = $this->requireUser();
        $rows = $this->sosRepository->findBy(['sireneActive' => true], ['createdAt' => 'DESC'], 50);
        $mine = array_values(array_filter($rows, function (DemandeSos $sos) use ($user): bool {
            if (in_array('ROLE_ADMIN', $user->getRoles(), true)) {
                return true;
            }
            if ($sos->getPrisEnChargePar()?->getId() === $user->getId()) {
                return true;
            }
            $centre = $sos->getEtablissement();

            return $centre !== null && $this->equipeRepository->canManage($user, $centre);
        }));

        return new JsonResponse(['alertes' => array_map(static fn (DemandeSos $sos): array => [
            'id' => $sos->getId(),
            'statut' => $sos->getStatut(),
            'description' => $sos->getDescription(),
            'latitude' => $sos->getLatitude(),
            'longitude' => $sos->getLongitude(),
            'sireneActive' => $sos->isSireneActive(),
            'etablissement' => $sos->getEtablissement() ? [
                'id' => $sos->getEtablissement()->getId(),
                'nom' => $sos->getEtablissement()->getNom(),
            ] : null,
        ], $mine)]);
    }

    #[Route('/api/sos/mes-alertes', name: 'api_sos_mes_alertes', methods: ['GET'])]
    public function myAlerts(): JsonResponse
    {
        $user = $this->requireUser();
        $rows = $this->em->getRepository(DemandeSos::class)->findBy(
            ['user' => $user], ['createdAt' => 'DESC'], 50
        );

        return new JsonResponse([
            'alertes' => array_map(fn (DemandeSos $sos): array => $this->serialize($sos), $rows),
        ]);
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }
        return $user;
    }

    /** Les actions de terrain sont réservées aux managers, répondants et admins. */
    private function assertCanInteract(User $user, DemandeSos $sos): void
    {
        if (in_array('ROLE_ADMIN', $user->getRoles(), true)
            || $user->getId() === $sos->getPrisEnChargePar()?->getId()) {
            return;
        }
        $centre = $sos->getEtablissement();
        if ($centre !== null && $this->equipeRepository->canManage($user, $centre)) {
            return;
        }

        throw new AccessDeniedHttpException('Action réservée à l’équipe de cet établissement ou au répondant.');
    }

    private function findSos(int $id): DemandeSos
    {
        $sos = $this->sosRepository->find($id);
        if (!$sos instanceof DemandeSos) {
            throw new NotFoundHttpException('Alerte SOS introuvable.');
        }
        return $sos;
    }

    private function serialize(DemandeSos $sos): array
    {
        return [
            'id' => $sos->getId(),
            'statut' => $sos->getStatut(),
            'gravite' => $sos->getGravite(),
            'nom' => $sos->getNom(),
            'telephone' => $sos->getTelephone(),
            'description' => $sos->getDescription(),
            'latitude' => $sos->getLatitude(),
            'longitude' => $sos->getLongitude(),
            'sireneActive' => $sos->isSireneActive(),
            'preuveType' => $sos->getPreuveType(),
            'preuveQualite' => $sos->getPreuveQualite(),
            'preuveDureeSec' => $sos->getPreuveDureeSec(),
            'triageNiveau' => $sos->getTriageNiveau(),
            'triageSource' => $sos->getTriageSource(),
            'signesVitaux' => $sos->getSignesVitaux(),
            'recommandations' => $sos->getRecommandations(),
            'besoinEquipeSpecialisee' => $sos->isBesoinEquipeSpecialisee(),
            'specialiteRequise' => $sos->getSpecialiteRequise(),
            'deterioration' => $sos->getDeterioration(),
            'equipeSpecialiseeDemandeeAt' => $sos->getEquipeSpecialiseeDemandeeAt()?->format('c'),
            'equipeSpecialiseeSurPlaceAt' => $sos->getEquipeSpecialiseeSurPlaceAt()?->format('c'),
            'remiseAmbulanceAt' => $sos->getRemiseAmbulanceAt()?->format('c'),
            'etablissement' => $sos->getEtablissement() ? [
                'id' => $sos->getEtablissement()->getId(), 'nom' => $sos->getEtablissement()->getNom(),
            ] : null,
            'prisEnChargePar' => $sos->getPrisEnChargePar() ? trim($sos->getPrisEnChargePar()->getPrenom() . ' ' . $sos->getPrisEnChargePar()->getNom()) : null,
            'createdAt' => $sos->getCreatedAt()?->format('c'),
            'resoluAt' => $sos->getResoluAt()?->format('c'),
        ];
    }

    /** @param list<array<string, mixed>> $proches */
    private function distanceOf(array $proches, int $centreId): ?float
    {
        foreach ($proches as $proche) {
            if ((int) ($proche['id'] ?? 0) === $centreId) {
                return isset($proche['distanceKm']) ? (float) $proche['distanceKm'] : null;
            }
        }
        return null;
    }
}
