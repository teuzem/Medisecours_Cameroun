<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\AccreditationMedecin;
use App\Entity\Medecin;
use App\Entity\User;
use App\Repository\AccreditationMedecinRepository;
use App\Service\MedecinVerificationService;
use App\Service\VerificationContextService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Instruction administrative des accréditations médicales.
 *
 * La consultation du registre public de l'Ordre reste une action humaine
 * tracée : l'administrateur consigne la référence de sa recherche et le
 * résultat observé. Aucun appel à une API inexistante n'est simulé.
 */
class AdminAccreditationController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MedecinVerificationService $verification,
        private readonly AccreditationMedecinRepository $repository,
        private readonly VerificationContextService $context,
    ) {
    }

    /** GET /api/admin/accreditations */
    #[Route('/api/admin/accreditations', name: 'api_admin_accreditations', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        $statut = strtoupper(trim((string) $request->query->get('statut', '')));
        if ($statut !== '' && !in_array($statut, AccreditationMedecin::STATUTS, true)) {
            throw new BadRequestHttpException('Statut inconnu.');
        }
        $q = trim((string) $request->query->get('q', ''));

        $qb = $this->repository->createQueryBuilder('a')
            ->innerJoin('a.medecin', 'm')
            ->orderBy('a.createdAt', 'DESC')
            ->setMaxResults(300);
        if ($statut !== '') {
            $qb->andWhere('a.statut = :statut')->setParameter('statut', $statut);
        }
        if ($q !== '') {
            $qb->andWhere('m.nom LIKE :q OR m.prenom LIKE :q OR a.specialite LIKE :q OR a.numeroOrdre LIKE :q')
                ->setParameter('q', '%' . $q . '%');
        }

        $rows = $qb->getQuery()->getResult();
        $items = array_map(fn (AccreditationMedecin $a): array => $this->serializeListItem($a), $rows);

        $comptes = array_fill_keys(AccreditationMedecin::STATUTS, 0);
        foreach ($items as $item) {
            $comptes[$item['statut']]++;
        }

        return new JsonResponse(['total' => count($items), 'comptes' => $comptes, 'accreditations' => $items]);
    }

    /** GET /api/admin/accreditations/{id} */
    #[Route('/api/admin/accreditations/{id}', name: 'api_admin_accreditation_detail', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function detail(int $id): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $accreditation = $this->find($id);

        return new JsonResponse([
            'accreditation' => $this->verification->serialize($accreditation),
            'medecin' => $this->serializeMedecin($accreditation->getMedecin()),
            'contexte' => $this->context->forMedecin($accreditation->getMedecin()),
        ]);
    }

    /** POST /api/admin/accreditations/{id}/onmc — trace de la vérification manuelle. */
    #[Route('/api/admin/accreditations/{id}/onmc', name: 'api_admin_accreditation_onmc', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function recordOrderCheck(int $id, Request $request): JsonResponse
    {
        $admin = $this->requireAdmin();
        $accreditation = $this->find($id);
        $data = $request->toArray();

        $resultat = strtoupper(trim((string) ($data['resultat'] ?? '')));
        $reference = isset($data['reference']) && is_string($data['reference']) ? trim($data['reference']) : null;

        $this->verification->recordOrderCheck($accreditation, $resultat, $reference, $admin);

        return new JsonResponse(['accreditation' => $this->verification->serialize($accreditation)]);
    }

    /** POST /api/admin/accreditations/{id}/decision */
    #[Route('/api/admin/accreditations/{id}/decision', name: 'api_admin_accreditation_decision', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function decision(int $id, Request $request): JsonResponse
    {
        $admin = $this->requireAdmin();
        $accreditation = $this->find($id);
        $data = $request->toArray();

        $decision = strtoupper(trim((string) ($data['decision'] ?? '')));
        $motif = isset($data['motif']) && is_string($data['motif']) ? trim($data['motif']) : null;
        $commentaire = isset($data['commentaire']) && is_string($data['commentaire']) ? trim($data['commentaire']) : null;

        $this->verification->decide($accreditation, $decision, $motif, $admin, $commentaire);

        return new JsonResponse([
            'accreditation' => $this->verification->serialize($accreditation),
            'medecin' => $this->serializeMedecin($accreditation->getMedecin()),
            'contexte' => $this->context->forMedecin($accreditation->getMedecin()),
        ]);
    }

    private function requireAdmin(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User || !in_array('ROLE_ADMIN', $user->getRoles(), true)) {
            $this->denyAccessUnlessGranted('ROLE_ADMIN');
            throw new BadRequestHttpException('Accès réservé aux administrateurs.');
        }

        return $user;
    }

    private function find(int $id): AccreditationMedecin
    {
        $accreditation = $this->repository->find($id);
        if (!$accreditation instanceof AccreditationMedecin) {
            throw new NotFoundHttpException('Dossier d’accréditation introuvable.');
        }

        return $accreditation;
    }

    /** @return array<string, mixed> */
    private function serializeListItem(AccreditationMedecin $a): array
    {
        $medecin = $a->getMedecin();

        return [
            'id' => $a->getId(),
            'specialite' => $a->getSpecialite(),
            'numeroOrdre' => $a->getNumeroOrdre(),
            'statut' => $a->getStatut(),
            'verificationOrdreStatut' => $a->getVerificationOrdreStatut(),
            'soumisAt' => $a->getSoumisAt()?->format('c'),
            'createdAt' => $a->getCreatedAt()->format('c'),
            'medecin' => $medecin instanceof Medecin ? [
                'id' => (string) $medecin->getId(),
                'nom' => trim($medecin->getPrenom() . ' ' . $medecin->getNom()),
                'email' => $medecin->getEmail(),
                'telephone' => $medecin->getTelephone(),
                'specialites' => $medecin->getSpecialites(),
            ] : null,
        ];
    }

    /** @return array<string, mixed> */
    private function serializeMedecin(?Medecin $medecin): array
    {
        if (!$medecin instanceof Medecin) {
            return [];
        }

        return [
            'id' => (string) $medecin->getId(),
            'nom' => trim($medecin->getPrenom() . ' ' . $medecin->getNom()),
            'email' => $medecin->getEmail(),
            'telephone' => $medecin->getTelephone(),
            'specialite' => $medecin->getSpecialite(),
            'specialites' => $medecin->getSpecialites(),
            'numeroOrdre' => $medecin->getNumeroOrdre(),
            'estValide' => $medecin->isEstValide(),
            'verificationIdentiteComplete' => $medecin->hasCompleteIdentityVerificationFile(),
        ];
    }
}
