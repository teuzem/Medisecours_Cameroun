<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\DocumentValidation;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Repository\EtablissementEquipeRepository;
use App\Service\PersonnelVerificationService;
use App\Service\SecureDocumentMime;
use App\Service\VerificationNotificationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Circuit complet de vérification des personnels de santé.
 *
 * Le manager de l'établissement valide définitivement ses collaborateurs.
 * Les administrateurs disposent du même circuit pour centraliser l'activité
 * et reprendre la main sur n'importe quel dossier.
 */
class PersonnelVerificationController extends AbstractController
{
    private const MAX_FILE_BYTES = 3_145_728;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipeRepository,
        private readonly PersonnelVerificationService $verification,
        private readonly VerificationNotificationService $alerts,
        private readonly SecureDocumentMime $secureMime,
    ) {
    }

    // ---------- Établissement ----------

    #[Route('/api/etablissement/verification-personnel', name: 'api_etab_verif_personnel_list', methods: ['GET'])]
    public function establishmentList(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);

        $qb = $this->em->getRepository(PersonnelSante::class)->createQueryBuilder('p')
            ->where('p.etablissement = :centre')->setParameter('centre', $centre->getId())
            ->orderBy('p.createdAt', 'DESC')->setMaxResults(300);
        $this->applyFilters($qb, $request);

        $rows = $qb->getQuery()->getResult();
        $items = array_map(fn (PersonnelSante $p) => $this->listItem($p, $centre), $rows);

        return new JsonResponse([
            'centreId' => $centre->getId(), 'centreNom' => $centre->getNom(),
            'total' => count($items), 'comptes' => $this->counts($rows),
            'personnel' => $items,
        ]);
    }

    #[Route('/api/etablissement/verification-personnel/{id}', name: 'api_etab_verif_personnel_detail', methods: ['GET'], requirements: ['id' => '[^/]+'])]
    public function establishmentDetail(string $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);
        $personnel = $this->findPersonnel($id, $centre, $user);

        return new JsonResponse([
            'personnel' => $this->verification->serialize($personnel),
            'centre' => ['id' => $centre->getId(), 'nom' => $centre->getNom()],
        ]);
    }

    #[Route('/api/etablissement/verification-personnel/{id}/onmc', name: 'api_etab_verif_personnel_onmc', methods: ['POST'], requirements: ['id' => '[^/]+'])]
    public function establishmentOrderCheck(string $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);
        $personnel = $this->findPersonnel($id, $centre, $user);
        $data = $request->toArray();
        $this->verification->recordOrderCheck($personnel, (string) ($data['resultat'] ?? ''),
            isset($data['reference']) && is_string($data['reference']) ? $data['reference'] : null, $user);

        return new JsonResponse(['personnel' => $this->verification->serialize($personnel)]);
    }

    #[Route('/api/etablissement/verification-personnel/{id}/decision', name: 'api_etab_verif_personnel_decision', methods: ['POST'], requirements: ['id' => '[^/]+'])]
    public function establishmentDecision(string $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);
        $personnel = $this->findPersonnel($id, $centre, $user);

        return new JsonResponse($this->applyDecision($personnel, $request, $user));
    }

    #[Route('/api/etablissement/verification-personnel/{id}/documents', name: 'api_etab_verif_personnel_documents', methods: ['POST'], requirements: ['id' => '[^/]+'])]
    public function establishmentUpload(string $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $centre = $this->resolveManagedCentre($user, $request);
        $this->assertCanManage($user, $centre);
        $personnel = $this->findPersonnel($id, $centre, $user);

        return $this->uploadDocument($personnel, $request, $user);
    }

    // ---------- Administration ----------

    #[Route('/api/admin/verification-personnel', name: 'api_admin_verif_personnel_list', methods: ['GET'])]
    public function adminList(Request $request): JsonResponse
    {
        $this->requireAdmin();
        $qb = $this->em->getRepository(PersonnelSante::class)->createQueryBuilder('p')
            ->orderBy('p.createdAt', 'DESC')->setMaxResults(300);
        $this->applyFilters($qb, $request);
        $rows = $qb->getQuery()->getResult();

        return new JsonResponse([
            'total' => count($rows), 'comptes' => $this->counts($rows),
            'personnel' => array_map(fn (PersonnelSante $p) => $this->listItem($p, null), $rows),
        ]);
    }

    #[Route('/api/admin/verification-personnel/{id}', name: 'api_admin_verif_personnel_detail', methods: ['GET'], requirements: ['id' => '[^/]+'])]
    public function adminDetail(string $id): JsonResponse
    {
        $this->requireAdmin();
        $personnel = $this->findAnyPersonnel($id);

        return new JsonResponse(['personnel' => $this->verification->serialize($personnel)]);
    }

    #[Route('/api/admin/verification-personnel/{id}/onmc', name: 'api_admin_verif_personnel_onmc', methods: ['POST'], requirements: ['id' => '[^/]+'])]
    public function adminOrderCheck(string $id, Request $request): JsonResponse
    {
        $admin = $this->requireAdmin();
        $personnel = $this->findAnyPersonnel($id);
        $data = $request->toArray();
        $this->verification->recordOrderCheck($personnel, (string) ($data['resultat'] ?? ''),
            isset($data['reference']) && is_string($data['reference']) ? $data['reference'] : null, $admin);

        return new JsonResponse(['personnel' => $this->verification->serialize($personnel)]);
    }

    #[Route('/api/admin/verification-personnel/{id}/decision', name: 'api_admin_verif_personnel_decision', methods: ['POST'], requirements: ['id' => '[^/]+'])]
    public function adminDecision(string $id, Request $request): JsonResponse
    {
        $admin = $this->requireAdmin();
        $personnel = $this->findAnyPersonnel($id);

        return new JsonResponse($this->applyDecision($personnel, $request, $admin));
    }

    // ---------- Personnel ----------

    #[Route('/api/personnel/verification', name: 'api_personnel_verification', methods: ['GET'])]
    public function myDossier(): JsonResponse
    {
        $personnel = $this->requirePersonnel();

        return new JsonResponse(['personnel' => $this->verification->serialize($personnel)]);
    }

    #[Route('/api/personnel/verification/documents', name: 'api_personnel_verification_documents', methods: ['POST'])]
    public function myUpload(Request $request): JsonResponse
    {
        $personnel = $this->requirePersonnel();
        if ($personnel->getStatutValidation() === PersonnelSante::VALIDATION_VALIDE) {
            throw new BadRequestHttpException('Un dossier validé ne peut plus recevoir de pièce.');
        }

        return $this->uploadDocument($personnel, $request, $personnel);
    }

    #[Route('/api/personnel/verification/documents/{id}', name: 'api_personnel_verification_document_delete', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function myDeleteDocument(int $id): JsonResponse
    {
        $personnel = $this->requirePersonnel();
        $document = $this->findDocument($id);
        if ($document->getPersonnel()?->getId() !== $personnel->getId()) {
            throw new AccessDeniedHttpException('Cette pièce ne vous appartient pas.');
        }
        if ($document->getStatut() === DocumentValidation::STATUT_VALIDE) {
            throw new BadRequestHttpException('Une pièce validée ne peut pas être retirée.');
        }
        $type = $document->getTypeDocument();
        $this->em->remove($document);
        $this->verification->log($personnel, 'DOCUMENT_RETIRE', 'Pièce retirée : ' . $type . '.', $personnel);
        $this->em->flush();
        $this->alerts->personnelDocumentRemoved($personnel, $type, $personnel);

        return new JsonResponse(['deleted' => true]);
    }

    #[Route('/api/personnel/verification/submit', name: 'api_personnel_verification_submit', methods: ['POST'])]
    public function mySubmit(): JsonResponse
    {
        $personnel = $this->requirePersonnel();
        $checks = $this->verification->checks($personnel);
        if (!$checks['ok']) {
            throw new BadRequestHttpException('Dossier incomplet : ' . implode(', ', array_merge($checks['missing'], $checks['errors'])));
        }
        $personnel->setSoumisAt(new \DateTimeImmutable())
            ->setStatutValidation(PersonnelSante::VALIDATION_EN_ATTENTE)
            ->setValidationMotif(null);
        $this->verification->log($personnel, 'SOUMISSION', 'Dossier transmis pour vérification.', $personnel, $checks);
        $this->em->flush();
        $this->alerts->personnelSubmitted($personnel, $personnel);

        return new JsonResponse(['personnel' => $this->verification->serialize($personnel)]);
    }

    // ---------- Partagé ----------

    #[Route('/api/personnel/documents/{id}/decision', name: 'api_personnel_document_decision', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function documentDecision(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $document = $this->findDocument($id);
        $personnel = $document->getPersonnel();
        if (!$personnel instanceof PersonnelSante) {
            throw new NotFoundHttpException('Pièce introuvable.');
        }
        $centre = $personnel->getEtablissement();
        if (!$this->isAdmin($user) && ($centre === null || !$this->equipeRepository->canManage($user, $centre))) {
            throw new AccessDeniedHttpException('Décision réservée au manager de l’établissement.');
        }
        $data = $request->toArray();
        $decision = strtoupper(trim((string) ($data['decision'] ?? '')));
        if (!in_array($decision, ['VALIDE', 'REJETE'], true)) {
            throw new BadRequestHttpException('Décision de pièce inconnue.');
        }
        $motif = isset($data['motif']) && is_string($data['motif']) ? trim($data['motif']) : null;
        if ($decision === 'REJETE' && ($motif === null || $motif === '')) {
            throw new BadRequestHttpException('Le motif du refus est obligatoire.');
        }
        $document->setStatut($decision === 'VALIDE' ? DocumentValidation::STATUT_VALIDE : DocumentValidation::STATUT_REJETE)
            ->setMotif($decision === 'REJETE' ? $motif : null)
            ->setValidatedBy($user)
            ->setValidatedAt(new \DateTimeImmutable());
        $this->verification->log($personnel, 'DOCUMENT_DECISION', 'Pièce ' . $document->getTypeDocument() . ' : ' . $decision . '.', $user, ['motif' => $motif]);
        $this->em->flush();
        $this->alerts->personnelDocumentDecided($personnel, $document->getTypeDocument(), $decision, $motif, $user);

        return new JsonResponse(['personnel' => $this->verification->serialize($personnel)]);
    }

    #[Route('/api/personnel/documents/{id}/file', name: 'api_personnel_document_file', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function documentFile(int $id): Response
    {
        $user = $this->requireUser();
        $document = $this->findDocument($id);
        $personnel = $document->getPersonnel();
        if (!$personnel instanceof PersonnelSante) {
            throw new NotFoundHttpException('Pièce introuvable.');
        }
        $centre = $personnel->getEtablissement();
        $allowed = $this->isAdmin($user)
            || $personnel->getId() === $user->getId()
            || ($centre !== null && $this->equipeRepository->canManage($user, $centre));
        if (!$allowed) {
            throw new AccessDeniedHttpException('Accès à cette pièce refusé.');
        }
        $data = (string) $document->getFichierData();
        if (!preg_match('#^data:([^;,]+);base64,(.+)$#s', $data, $matches)) {
            throw new NotFoundHttpException('Fichier illisible.');
        }
        $bytes = base64_decode($matches[2], true);
        if ($bytes === false) {
            throw new NotFoundHttpException('Fichier illisible.');
        }
        $mime = $this->secureMime->detect($bytes);
        if ($mime === null) {
            throw new NotFoundHttpException('Format de pièce non autorisé.');
        }
        $safeName = preg_replace('/[^A-Za-z0-9._-]/', '_', $document->getTitre() ?: $document->getTypeDocument());

        return new Response($bytes, Response::HTTP_OK, [
            'Content-Type' => $mime,
            // Pièce d'identité : jamais rendue dans l'origine de l'API.
            'Content-Disposition' => 'attachment; filename="' . substr($safeName, 0, 120) . '"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    // ---------- Helpers ----------

    private function applyDecision(PersonnelSante $personnel, Request $request, User $user): array
    {
        $data = $request->toArray();
        $motif = isset($data['motif']) && is_string($data['motif']) ? trim($data['motif']) : null;
        $commentaire = isset($data['commentaire']) && is_string($data['commentaire']) ? trim($data['commentaire']) : null;
        $this->verification->decide($personnel, (string) ($data['decision'] ?? ''), $motif, $user, $commentaire);

        return ['personnel' => $this->verification->serialize($personnel)];
    }

    private function uploadDocument(PersonnelSante $personnel, Request $request, User $user): JsonResponse
    {
        /** @var \Symfony\Component\HttpFoundation\File\UploadedFile|null $file */
        $file = $request->files->get('file');
        if (!$file || !$file->isValid()) {
            throw new BadRequestHttpException('Aucun fichier reçu.');
        }
        if ($file->getSize() > self::MAX_FILE_BYTES || $file->getSize() === 0) {
            throw new BadRequestHttpException('Le fichier doit faire moins de 3 Mo et ne pas être vide.');
        }
        $bytes = file_get_contents($file->getPathname());
        if ($bytes === false) {
            throw new BadRequestHttpException('Lecture du fichier impossible.');
        }
        $mime = $this->detectMime($bytes, $file->getClientMimeType(), $file->getClientOriginalExtension());
        if ($mime === null) {
            throw new BadRequestHttpException('Format non accepté : PDF, JPEG, PNG ou WebP.');
        }
        $type = strtoupper(trim((string) $request->request->get('type', 'AUTRE')));
        if (!in_array($type, DocumentValidation::TYPES, true)) {
            $type = DocumentValidation::TYPE_AUTRE;
        }
        $document = (new DocumentValidation())
            ->setPersonnel($personnel)
            ->setTypeDocument($type)
            ->setTitre(trim((string) $request->request->get('titre', '')) ?: $file->getClientOriginalName())
            ->setOriginalName($file->getClientOriginalName())
            ->setFichierData('data:' . $mime . ';base64,' . base64_encode($bytes))
            ->setStatut(DocumentValidation::STATUT_EN_ATTENTE);
        $this->em->persist($document);
        $this->verification->log($personnel, 'DOCUMENT_AJOUTE', 'Pièce ajoutée : ' . $type . '.', $user);
        $this->em->flush();
        $this->alerts->personnelDocumentAdded($personnel, $type, $document->getTitre(), $user);

        return new JsonResponse(['personnel' => $this->verification->serialize($personnel)], Response::HTTP_CREATED);
    }

    private function detectMime(string $bytes, string $declared, string $extension): ?string
    {
        if (str_starts_with($bytes, '%PDF')) return 'application/pdf';
        if (str_starts_with($bytes, "\xFF\xD8\xFF")) return 'image/jpeg';
        if (str_starts_with($bytes, "\x89PNG\r\n\x1a\n")) return 'image/png';
        if (str_starts_with($bytes, 'RIFF') && substr($bytes, 8, 4) === 'WEBP') return 'image/webp';
        return null;
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }
        return $user;
    }

    private function requireAdmin(): User
    {
        $user = $this->requireUser();
        if (!$this->isAdmin($user)) {
            throw new AccessDeniedHttpException('Accès réservé aux administrateurs.');
        }
        return $user;
    }

    private function requirePersonnel(): PersonnelSante
    {
        $user = $this->requireUser();
        if (!$user instanceof PersonnelSante) {
            throw new AccessDeniedHttpException('Accès réservé au personnel de santé.');
        }
        return $user;
    }

    private function isAdmin(User $user): bool
    {
        return in_array('ROLE_ADMIN', $user->getRoles(), true);
    }

    private function resolveManagedCentre(User $user, Request $request): CentreDeSante
    {
        if ($this->isAdmin($user) && $request->query->get('centre')) {
            $centre = $this->em->getRepository(CentreDeSante::class)->find((int) $request->query->get('centre'));
            if ($centre instanceof CentreDeSante) {
                return $centre;
            }
        }
        $centre = $this->equipeRepository->findManagedCentre($user);
        if (!$centre instanceof CentreDeSante) {
            throw new AccessDeniedHttpException('Vous devez gérer un établissement.');
        }
        return $centre;
    }

    private function assertCanManage(User $user, CentreDeSante $centre): void
    {
        if (!$this->isAdmin($user) && !$this->equipeRepository->canManage($user, $centre)) {
            throw new AccessDeniedHttpException('Accès réservé aux managers de cet établissement.');
        }
    }

    private function findPersonnel(string $id, CentreDeSante $centre, User $user): PersonnelSante
    {
        $personnel = $this->findAnyPersonnel($id);
        if (!$this->isAdmin($user) && $personnel->getEtablissement()?->getId() !== $centre->getId()) {
            throw new AccessDeniedHttpException('Ce personnel n’appartient pas à votre établissement.');
        }
        return $personnel;
    }

    private function findAnyPersonnel(string $id): PersonnelSante
    {
        $personnel = $this->em->getRepository(PersonnelSante::class)->find($id);
        if (!$personnel instanceof PersonnelSante) {
            throw new NotFoundHttpException('Personnel introuvable.');
        }
        return $personnel;
    }

    private function findDocument(int $id): DocumentValidation
    {
        $document = $this->em->getRepository(DocumentValidation::class)->find($id);
        if (!$document instanceof DocumentValidation) {
            throw new NotFoundHttpException('Pièce introuvable.');
        }
        return $document;
    }

    private function applyFilters(\Doctrine\ORM\QueryBuilder $qb, Request $request): void
    {
        $statut = strtoupper(trim((string) $request->query->get('statut', '')));
        if ($statut !== '' && in_array($statut, PersonnelSante::VALIDATIONS, true)) {
            $qb->andWhere('p.statutValidation = :statut')->setParameter('statut', $statut);
        }
        $q = trim((string) $request->query->get('q', ''));
        if ($q !== '') {
            $qb->andWhere('p.nom LIKE :q OR p.prenom LIKE :q OR p.email LIKE :q OR p.numeroOrdre LIKE :q')
                ->setParameter('q', '%' . $q . '%');
        }
    }

    /** @param PersonnelSante[] $rows */
    private function counts(array $rows): array
    {
        $comptes = array_fill_keys(PersonnelSante::VALIDATIONS, 0);
        foreach ($rows as $personnel) {
            $statut = $personnel->getStatutValidation();
            $comptes[$statut] = ($comptes[$statut] ?? 0) + 1;
        }
        return $comptes;
    }

    private function listItem(PersonnelSante $p, ?CentreDeSante $centre): array
    {
        $documents = $this->em->getRepository(DocumentValidation::class)->findBy(['personnel' => $p]);

        return [
            'id' => (string) $p->getId(),
            'nom' => trim($p->getPrenom() . ' ' . $p->getNom()),
            'email' => $p->getEmail(),
            'telephone' => $p->getTelephone(),
            'typePersonnel' => $p->getTypePersonnel(),
            'fonction' => $p->getFonction(),
            'numeroOrdre' => $p->getNumeroOrdre(),
            'statutValidation' => $p->getStatutValidation(),
            'verificationOrdreStatut' => $p->getVerificationOrdreStatut(),
            'validationMotif' => $p->getValidationMotif(),
            'soumisAt' => $p->getSoumisAt()?->format('c'),
            'validatedAt' => $p->getValidatedAt()?->format('c'),
            'createdAt' => $p->getCreatedAt()?->format('c'),
            'documents' => count($documents),
            'etablissement' => $p->getEtablissement() ? [
                'id' => $p->getEtablissement()->getId(), 'nom' => $p->getEtablissement()->getNom(),
            ] : ($centre ? ['id' => $centre->getId(), 'nom' => $centre->getNom()] : null),
        ];
    }
}
