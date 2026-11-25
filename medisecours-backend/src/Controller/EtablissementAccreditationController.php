<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\AccreditationMedecin;
use App\Entity\AffiliationMedecin;
use App\Entity\CentreDeSante;
use App\Entity\User;
use App\Repository\AccreditationMedecinRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Service\MedecinVerificationService;
use App\Service\VerificationContextService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Instruction des accréditations médicales par un établissement affilié.
 *
 * Un directeur/gestionnaire peut examiner les dossiers des médecins rattachés
 * à son établissement, consulter les pièces, tracer la vérification du registre
 * public et rendre une décision. Les administrateurs peuvent examiner tous les
 * dossiers en précisant `?centre=`.
 */
class EtablissementAccreditationController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly AccreditationMedecinRepository $repository,
        private readonly EtablissementEquipeRepository $equipeRepository,
        private readonly MedecinVerificationService $verification,
        private readonly VerificationContextService $context,
    ) {
    }

    /** GET /api/etablissement/accreditations?centre= */
    #[Route('/api/etablissement/accreditations', name: 'api_etablissement_accreditations', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        $statut = strtoupper(trim((string) $request->query->get('statut', '')));
        if ($statut !== '' && !in_array($statut, AccreditationMedecin::STATUTS, true)) {
            throw new BadRequestHttpException('Statut inconnu.');
        }
        $q = trim((string) $request->query->get('q', ''));

        $qb = $this->repository->createQueryBuilder('a')
            ->distinct()
            ->innerJoin('a.medecin', 'm')
            ->innerJoin(AffiliationMedecin::class, 'af', \Doctrine\ORM\Query\Expr\Join::WITH, 'af.medecin = m')
            ->where('af.etablissement = :centre')
            ->andWhere("af.statut = 'ACCEPTEE'")
            ->setParameter('centre', $centre->getId())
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
        $items = array_map(fn (AccreditationMedecin $a): array => $this->serializeListItem($a, $centre), $rows);

        $comptes = array_fill_keys(AccreditationMedecin::STATUTS, 0);
        foreach ($items as $item) {
            $comptes[$item['statut']]++;
        }

        return new JsonResponse([
            'centreId' => $centre->getId(),
            'centreNom' => $centre->getNom(),
            'total' => count($items),
            'comptes' => $comptes,
            'accreditations' => $items,
        ]);
    }

    /** GET /api/etablissement/accreditations/{id} */
    #[Route('/api/etablissement/accreditations/{id}', name: 'api_etablissement_accreditation_detail', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function detail(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);
        $accreditation = $this->find($id, $centre, $user);

        return new JsonResponse([
            'accreditation' => $this->verification->serialize($accreditation),
            'medecin' => $this->serializeMedecin($accreditation->getMedecin()),
            'contexte' => $this->context->forMedecin($accreditation->getMedecin()),
            'centre' => ['id' => $centre->getId(), 'nom' => $centre->getNom()],
        ]);
    }

    /** POST /api/etablissement/accreditations/{id}/onmc */
    #[Route('/api/etablissement/accreditations/{id}/onmc', name: 'api_etablissement_accreditation_onmc', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function recordOrderCheck(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);
        $accreditation = $this->find($id, $centre, $user);
        $data = $request->toArray();

        $resultat = strtoupper(trim((string) ($data['resultat'] ?? '')));
        $reference = isset($data['reference']) && is_string($data['reference']) ? trim($data['reference']) : null;

        $this->verification->recordOrderCheck($accreditation, $resultat, $reference, $user);

        return new JsonResponse(['accreditation' => $this->verification->serialize($accreditation)]);
    }

    /** POST /api/etablissement/accreditations/{id}/decision */
    #[Route('/api/etablissement/accreditations/{id}/decision', name: 'api_etablissement_accreditation_decision', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function decision(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);
        $accreditation = $this->find($id, $centre, $user);
        $data = $request->toArray();

        $decision = strtoupper(trim((string) ($data['decision'] ?? '')));
        $motif = isset($data['motif']) && is_string($data['motif']) ? trim($data['motif']) : null;
        $commentaire = isset($data['commentaire']) && is_string($data['commentaire']) ? trim($data['commentaire']) : null;

        $this->verification->decide($accreditation, $decision, $motif, $user, $commentaire);

        return new JsonResponse([
            'accreditation' => $this->verification->serialize($accreditation),
            'medecin' => $this->serializeMedecin($accreditation->getMedecin()),
            'contexte' => $this->context->forMedecin($accreditation->getMedecin()),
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

    private function isAdmin(User $user): bool
    {
        return in_array('ROLE_ADMIN', $user->getRoles(), true);
    }

    private function resolveManagedCentre(User $user, Request $request): CentreDeSante
    {
        if ($this->isAdmin($user)) {
            $centreId = $request->query->get('centre');
            if ($centreId) {
                $centre = $this->em->getRepository(CentreDeSante::class)->find((int) $centreId);
                if ($centre instanceof CentreDeSante) {
                    return $centre;
                }
            }
        }

        $centre = $this->equipeRepository->findManagedCentre($user);
        if (!$centre instanceof CentreDeSante) {
            throw new AccessDeniedHttpException(
                'Vous devez avoir un rôle managérial (DIRECTEUR / GESTIONNAIRE) sur un établissement.'
            );
        }

        return $centre;
    }

    private function assertCanManage(User $user, CentreDeSante $centre): void
    {
        if ($this->isAdmin($user) || $this->equipeRepository->canManage($user, $centre)) {
            return;
        }

        throw new AccessDeniedHttpException('Accès réservé aux managers de cet établissement.');
    }

    private function find(int $id, CentreDeSante $centre, User $user): AccreditationMedecin
    {
        $accreditation = $this->repository->find($id);
        if (!$accreditation instanceof AccreditationMedecin) {
            throw new NotFoundHttpException('Dossier d’accréditation introuvable.');
        }

        if (!$this->isAdmin($user)) {
            $linked = $this->em->getRepository(AffiliationMedecin::class)->findOneBy([
                'medecin' => $accreditation->getMedecin(),
                'etablissement' => $centre,
                'statut' => 'ACCEPTEE',
            ]);
            if (!$linked instanceof AffiliationMedecin) {
                throw new AccessDeniedHttpException('Ce médecin n’est pas affilié à votre établissement.');
            }
        }

        return $accreditation;
    }

    /** @return array<string, mixed> */
    private function serializeListItem(AccreditationMedecin $a, CentreDeSante $centre): array
    {
        $medecin = $a->getMedecin();
        $affiliation = $this->em->getRepository(AffiliationMedecin::class)->findOneBy([
            'medecin' => $medecin,
            'etablissement' => $centre,
        ]);

        return [
            'id' => $a->getId(),
            'specialite' => $a->getSpecialite(),
            'numeroOrdre' => $a->getNumeroOrdre(),
            'statut' => $a->getStatut(),
            'verificationOrdreStatut' => $a->getVerificationOrdreStatut(),
            'soumisAt' => $a->getSoumisAt()?->format('c'),
            'createdAt' => $a->getCreatedAt()->format('c'),
            'fonction' => $affiliation?->getFonction(),
            'affiliationStatut' => $affiliation?->getStatut(),
            'medecin' => [
                'id' => (string) $medecin->getId(),
                'nom' => trim($medecin->getPrenom() . ' ' . $medecin->getNom()),
                'email' => $medecin->getEmail(),
                'telephone' => $medecin->getTelephone(),
                'specialites' => $medecin->getSpecialites(),
            ],
        ];
    }

    /** @return array<string, mixed> */
    private function serializeMedecin($medecin): array
    {
        if (!$medecin instanceof \App\Entity\Medecin) {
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
