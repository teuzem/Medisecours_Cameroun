<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use App\Entity\CentreDeSante;
use App\Entity\Hospitalisation;
use App\Repository\HospitalisationRepository;
use App\Service\HospitalisationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Annotation\Route;

/** Pilotage global des hospitalisations, tous établissements confondus. */
class AdminHospitalisationController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly HospitalisationRepository $stays,
        private readonly HospitalisationService $domain,
    ) {
    }

    #[Route('/api/admin/hospitalisations/tableau', name: 'api_admin_hospitalisations_tableau', methods: ['GET'])]
    public function tableau(): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        $global = $this->stays->counters(null);
        $centres = $this->em->getRepository(CentreDeSante::class)->findBy([], ['nom' => 'ASC']);
        $byCentre = [];
        foreach ($centres as $centre) {
            $counters = $this->stays->counters($centre);
            if ($counters['total'] === 0) {
                continue;
            }
            $byCentre[] = [
                'centreId' => $centre->getId(),
                'centreNom' => $centre->getNom(),
                'ville' => $centre->getVille(),
                'region' => $centre->getRegion(),
            ] + $counters;
        }

        $services = $this->em->createQueryBuilder()
            ->select('s.type', 'COUNT(h.id) AS total')
            ->from(Hospitalisation::class, 'h')
            ->leftJoin('h.service', 's')
            ->groupBy('s.type')
            ->getQuery()
            ->getArrayResult();

        return new JsonResponse([
            'global' => $global,
            'etablissements' => $byCentre,
            'services' => $services,
            'generatedAt' => (new \DateTimeImmutable())->format('c'),
        ]);
    }

    #[Route('/api/admin/hospitalisations/sejours', name: 'api_admin_hospitalisations_stays', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $filters = array_intersect_key($request->query->all(), array_flip([
            'q', 'centre', 'statut', 'service', 'modeEntree', 'typeSortie',
            'archiveStatut', 'gardeMalade', 'soldeOuvert', 'dateFrom', 'dateTo', 'chambre',
        ]));
        $page = max(1, (int) $request->query->get('page', 1));
        $limit = min(100, max(1, (int) $request->query->get('itemsPerPage', 25)));
        $result = $this->stays->search(null, $filters, $page, $limit);

        return new JsonResponse([
            'items' => array_map(fn (Hospitalisation $h) => $this->domain->serialize($h), $result['items']),
            'totalItems' => $result['total'],
            'page' => $page,
            'itemsPerPage' => $limit,
            'totalPages' => (int) ceil($result['total'] / $limit),
        ]);
    }

    #[Route('/api/admin/hospitalisations/recherche', name: 'api_admin_hospitalisations_search', methods: ['GET'])]
    public function quickSearch(Request $request): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $query = trim((string) $request->query->get('q', ''));
        if (mb_strlen($query) < 2) {
            return new JsonResponse(['items' => []]);
        }

        $items = $this->stays->quickSearch(null, $query, min(30, max(1, (int) $request->query->get('limit', 15))));

        return new JsonResponse([
            'items' => array_map(fn (Hospitalisation $h) => $this->domain->serialize($h), $items),
        ]);
    }

    #[Route('/api/admin/hospitalisations/etablissements', name: 'api_admin_hospitalisations_centres', methods: ['GET'])]
    public function centres(): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        $rows = $this->em->createQueryBuilder()
            ->select('c.id', 'c.nom', 'c.ville', 'COUNT(h.id) AS total')
            ->from(CentreDeSante::class, 'c')
            ->leftJoin(Hospitalisation::class, 'h', 'WITH', 'h.centre = c')
            ->groupBy('c.id')
            ->orderBy('c.nom', 'ASC')
            ->getQuery()
            ->getArrayResult();

        return new JsonResponse(['items' => $rows]);
    }
}
