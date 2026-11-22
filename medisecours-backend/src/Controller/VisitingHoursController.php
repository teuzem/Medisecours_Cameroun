<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Entity\VisiteHoraire;
use App\Repository\EtablissementEquipeRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Horaires de visite des proches, par service et par établissement.
 *
 * Un responsable d'établissement (ou l'archiviste responsable des archives)
 * publie les créneaux ; les patients les consultent en public ; l'admin centralise.
 */
#[Route('/api', name: 'api_visiting_hours_')]
final class VisitingHoursController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipeRepository,
    ) {
    }

    /**
     * Lecture publique : tous les établissements ayant publié des horaires.
     * Aucune donnée personnelle n'est exposée.
     */
    #[Route('/public/horaires-visite', name: 'public_list', methods: ['GET'])]
    public function publicList(): JsonResponse
    {
        $rows = $this->em->createQueryBuilder()
            ->select('v', 'c.id AS centreId', 'c.nom AS centreNom', 'c.ville AS ville', 'c.region AS region', 'c.type AS type', 'c.logoUrl AS logoUrl')
            ->from(VisiteHoraire::class, 'v')
            ->join('v.centre', 'c')
            ->where('c.estActif = true')
            ->andWhere("c.verificationStatut = 'VERIFIE'")
            ->orderBy('c.nom', 'ASC')
            ->addOrderBy('v.service', 'ASC')
            ->getQuery()
            ->getResult();

        $byCentre = [];
        foreach ($rows as $row) {
            /** @var VisiteHoraire $schedule */
            $schedule = $row[0];
            $id = (int) $row['centreId'];
            if (!isset($byCentre[$id])) {
                $byCentre[$id] = [
                    'centreId' => $id,
                    'centreNom' => (string) $row['centreNom'],
                    'ville' => $row['ville'],
                    'region' => $row['region'],
                    'type' => $row['type'],
                    'logoUrl' => $row['logoUrl'],
                    'services' => [],
                ];
            }
            $byCentre[$id]['services'][] = $this->serializeSchedule($schedule);
        }

        return new JsonResponse([
            'total' => count($byCentre),
            'centres' => array_values($byCentre),
        ]);
    }

    /** Vue du responsable ou de l'archiviste : établissement + services + créneaux. */
    #[Route('/carte/horaires-visite', name: 'manager_list', methods: ['GET'])]
    public function managerList(Request $request): JsonResponse
    {
        $centre = $this->resolveCentre($request, true);

        return new JsonResponse([
            'centre' => [
                'id' => $centre->getId(),
                'nom' => $centre->getNom(),
                'ville' => $centre->getVille(),
            ],
            'services' => $this->serviceNames($centre),
            'horaires' => $this->schedulesFor($centre),
        ]);
    }

    /**
     * Publication des horaires : remplace la totalité des fiches du centre.
     * Corps : {"centre": 12, "services": [{"service":"Urgences","note":"…","creneaux":[...]}]}
     */
    #[Route('/carte/horaires-visite', name: 'manager_save', methods: ['PUT'])]
    public function save(Request $request): JsonResponse
    {
        $centre = $this->resolveCentre($request, true);
        $user = $this->requireUser();
        $payload = $request->toArray();
        $services = $payload['services'] ?? null;
        if (!is_array($services) || count($services) > 40) {
            throw new BadRequestHttpException('Liste de services invalide.');
        }

        $existing = [];
        foreach ($this->schedulesFor($centre) as $item) {
            $existing[$item['service']] = $this->em->getRepository(VisiteHoraire::class)->find($item['id']);
        }

        $seen = [];
        foreach ($services as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $service = is_string($entry['service'] ?? null) ? trim($entry['service']) : '';
            if ($service === '' || mb_strlen($service) > 120) {
                throw new BadRequestHttpException('Nom de service invalide.');
            }
            $key = mb_strtolower($service);
            if (isset($seen[$key])) {
                continue; // doublon ignoré : un seul horaire par service
            }
            $seen[$key] = true;

            $schedule = $existing[$service] ?? $existing[$key] ?? null;
            if ($schedule === null) {
                $schedule = (new VisiteHoraire())->setCentre($centre)->setService($service);
                $this->em->persist($schedule);
            }
            $schedule->setService($service);
            $schedule->setNote(is_string($entry['note'] ?? null) ? $entry['note'] : null);
            $schedule->setCreneaux($entry['creneaux'] ?? []);
            $schedule->touch()->setUpdatedBy($user);
        }

        foreach ($existing as $service => $schedule) {
            if ($schedule instanceof VisiteHoraire && !isset($seen[mb_strtolower($service)]) && !isset($seen[$service])) {
                $this->em->remove($schedule);
            }
        }

        $this->em->flush();

        return new JsonResponse([
            'status' => 'saved',
            'horaires' => $this->schedulesFor($centre),
        ]);
    }

    /** Vue centrale : tous les établissements, toutes les fiches. */
    #[Route('/admin/horaires-visite', name: 'admin_list', methods: ['GET'])]
    public function adminList(): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $rows = $this->em->createQueryBuilder()
            ->select('v', 'c.id AS centreId', 'c.nom AS centreNom', 'c.ville AS ville', 'c.region AS region')
            ->from(VisiteHoraire::class, 'v')
            ->join('v.centre', 'c')
            ->where("c.verificationStatut = 'VERIFIE'")
            ->orderBy('c.nom', 'ASC')
            ->addOrderBy('v.service', 'ASC')
            ->getQuery()
            ->getResult();

        $byCentre = [];
        foreach ($rows as $row) {
            /** @var VisiteHoraire $schedule */
            $schedule = $row[0];
            $id = (int) $row['centreId'];
            if (!isset($byCentre[$id])) {
                $byCentre[$id] = [
                    'centreId' => $id,
                    'centreNom' => (string) $row['centreNom'],
                    'ville' => $row['ville'],
                    'region' => $row['region'],
                    'services' => [],
                ];
            }
            $byCentre[$id]['services'][] = $this->serializeSchedule($schedule);
        }

        return new JsonResponse([
            'total' => count($byCentre),
            'centres' => array_values($byCentre),
        ]);
    }

    private function serializeSchedule(VisiteHoraire $schedule): array
    {
        return [
            'id' => $schedule->getId(),
            'service' => $schedule->getService(),
            'note' => $schedule->getNote(),
            'creneaux' => $schedule->getCreneaux(),
            'updatedAt' => $schedule->getUpdatedAt()->format('c'),
        ];
    }

    /** @return list<array{id: int|null, service: string, note: string|null, creneaux: array, updatedAt: string}> */
    private function schedulesFor(CentreDeSante $centre): array
    {
        $items = $this->em->getRepository(VisiteHoraire::class)->findBy(
            ['centre' => $centre],
            ['service' => 'ASC'],
        );

        return array_map(fn (VisiteHoraire $item): array => $this->serializeSchedule($item), $items);
    }

    /** @return list<string> */
    private function serviceNames(CentreDeSante $centre): array
    {
        return array_values(array_filter(array_map('strval', $centre->getServices() ?? [])));
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        return $user;
    }

    private function isAdmin(User $user): bool
    {
        return in_array('ROLE_ADMIN', $user->getRoles(), true);
    }

    /** Responsable du centre, archiviste validé de ce centre, ou admin. */
    private function resolveCentre(Request $request, bool $write): CentreDeSante
    {
        $user = $this->requireUser();
        $centreId = $request->query->getInt('centre') ?: null;
        if ($centreId === null && $request->getContentTypeFormat() === 'json') {
            $data = $request->toArray();
            $centreId = isset($data['centre']) ? (int) $data['centre'] : null;
        }

        if ($this->isAdmin($user)) {
            if ($centreId === null) {
                throw new BadRequestHttpException('Centre requis.');
            }
            $centre = $this->em->getRepository(CentreDeSante::class)->find($centreId);
            if (!$centre instanceof CentreDeSante) {
                throw new BadRequestHttpException('Centre introuvable.');
            }

            return $centre;
        }

        if ($user instanceof PersonnelSante) {
            if ($user->getTypePersonnel() !== PersonnelSante::TYPE_ARCHIVISTE || !$user->estValide()) {
                throw new AccessDeniedHttpException('Accès réservé à l’archiviste responsable des archives.');
            }
            $centre = $user->getEtablissement();
            if (!$centre instanceof CentreDeSante) {
                throw new AccessDeniedHttpException('Aucun établissement rattaché à votre compte.');
            }
            if ($this->equipeRepository->findActiveMember($user, $centre) === null) {
                throw new AccessDeniedHttpException('Votre adhésion à l’équipe n’est plus active.');
            }
            if ($centreId !== null && $centreId !== $centre->getId()) {
                throw new AccessDeniedHttpException('Accès limité à votre établissement.');
            }

            return $centre;
        }

        $centre = $centreId !== null
            ? $this->em->getRepository(CentreDeSante::class)->find($centreId)
            : $this->equipeRepository->findManagedCentre($user);
        if (!$centre instanceof CentreDeSante) {
            throw new AccessDeniedHttpException('Aucun établissement géré trouvé.');
        }
        if (!$this->equipeRepository->canManage($user, $centre)) {
            throw new AccessDeniedHttpException('Accès réservé aux responsables de cet établissement.');
        }
        if ($write && !$centre->isEstActif()) {
            throw new AccessDeniedHttpException('Établissement inactif.');
        }

        return $centre;
    }
}
