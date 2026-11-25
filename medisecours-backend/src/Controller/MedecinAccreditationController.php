<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\AccreditationDocument;
use App\Entity\AccreditationMedecin;
use App\Entity\AffiliationMedecin;
use App\Entity\CentreDeSante;
use App\Entity\Medecin;
use App\Entity\User;
use App\Repository\AffiliationMedecinRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Service\MedecinVerificationService;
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
 * Circuit d'accréditation côté médecin.
 *
 * Un médecin conserve un seul profil, quelle que soit sa spécialité ou son
 * établissement. Chaque spécialité fait l'objet d'une fiche autonome avec ses
 * propres pièces et sa propre décision. Les établissements multiples sont
 * représentés par les affiliations existantes ; le médecin choisit simplement
 * celle qui constitue son contexte de travail courant.
 */
class MedecinAccreditationController extends AbstractController
{
    private const EDITABLE_STATUSES = [
        AccreditationMedecin::STATUT_BROUILLON,
        AccreditationMedecin::STATUT_REJETE,
        AccreditationMedecin::STATUT_EN_REVUE,
    ];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MedecinVerificationService $verification,
        private readonly AffiliationMedecinRepository $affiliations,
        private readonly EtablissementEquipeRepository $equipeRepository,
        private readonly VerificationNotificationService $alerts,
    ) {
    }

    /** GET /api/medecin/accreditations */
    #[Route('/api/medecin/accreditations', name: 'api_medecin_accreditations', methods: ['GET'])]
    public function list(): JsonResponse
    {
        $medecin = $this->requireMedecin();
        $rows = $this->em->getRepository(AccreditationMedecin::class)->findBy(
            ['medecin' => $medecin],
            ['createdAt' => 'DESC'],
        );

        return new JsonResponse([
            'specialites' => $medecin->getSpecialites(),
            'accreditations' => array_map(
                fn (AccreditationMedecin $a): array => $this->verification->serialize($a),
                $rows,
            ),
        ]);
    }

    /** POST /api/medecin/accreditations */
    #[Route('/api/medecin/accreditations', name: 'api_medecin_accreditations_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $medecin = $this->requireMedecin();
        $data = $request->toArray();
        $specialite = trim((string) ($data['specialite'] ?? ''));
        if ($specialite === '') {
            throw new BadRequestHttpException('La spécialité est obligatoire.');
        }

        $existing = $this->em->getRepository(AccreditationMedecin::class)->findOneBy([
            'medecin' => $medecin,
            'specialite' => $specialite,
        ]);
        if ($existing instanceof AccreditationMedecin) {
            throw new BadRequestHttpException('Une fiche existe déjà pour cette spécialité.');
        }

        $accreditation = (new AccreditationMedecin())->setMedecin($medecin)->setSpecialite($specialite);
        $this->applyFields($accreditation, $data);
        $this->em->persist($accreditation);
        $this->verification->log($accreditation, 'CREATION', 'Fiche de spécialité créée.', $medecin);
        $this->em->flush();
        $this->alerts->doctorCreated($accreditation, $medecin);

        return new JsonResponse(['accreditation' => $this->verification->serialize($accreditation)], Response::HTTP_CREATED);
    }

    /** PATCH /api/medecin/accreditations/{id} */
    #[Route('/api/medecin/accreditations/{id}', name: 'api_medecin_accreditations_update', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function update(int $id, Request $request): JsonResponse
    {
        $medecin = $this->requireMedecin();
        $accreditation = $this->findOwned($id, $medecin);
        $this->assertEditable($accreditation);

        $this->applyFields($accreditation, $request->toArray());
        $accreditation->touch();
        $this->verification->log($accreditation, 'MODIFICATION', 'Informations de la fiche mises à jour.', $medecin);
        $this->em->flush();
        $this->alerts->doctorUpdated($accreditation, $medecin);

        return new JsonResponse(['accreditation' => $this->verification->serialize($accreditation)]);
    }

    /** DELETE /api/medecin/accreditations/{id} */
    #[Route('/api/medecin/accreditations/{id}', name: 'api_medecin_accreditations_delete', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function delete(int $id): JsonResponse
    {
        $medecin = $this->requireMedecin();
        $accreditation = $this->findOwned($id, $medecin);
        $this->assertEditable($accreditation);

        $this->em->remove($accreditation);
        $this->em->flush();
        $this->alerts->doctorDeleted($accreditation, $medecin);
        $this->verification->syncMedecin($medecin);

        return new JsonResponse(['deleted' => true]);
    }

    /**
     * POST /api/medecin/accreditations/{id}/documents
     * multipart/form-data : `type` (voir AccreditationDocument::TYPES) et `file`.
     */
    #[Route('/api/medecin/accreditations/{id}/documents', name: 'api_medecin_accreditation_document_upload', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function uploadDocument(int $id, Request $request): JsonResponse
    {
        $medecin = $this->requireMedecin();
        $accreditation = $this->findOwned($id, $medecin);
        $this->assertEditable($accreditation);

        /** @var \Symfony\Component\HttpFoundation\File\UploadedFile|null $file */
        $file = $request->files->get('file');
        if ($file === null || !$file->isValid()) {
            throw new BadRequestHttpException('Aucun fichier valide reçu.');
        }
        $type = strtoupper(trim((string) $request->request->get('type', '')));
        if (!in_array($type, AccreditationDocument::TYPES, true)) {
            throw new BadRequestHttpException('Type de pièce inconnu.');
        }

        $contenu = (string) file_get_contents($file->getPathname());
        $taille = strlen($contenu);
        $mime = (string) ($file->getClientMimeType() ?: 'application/octet-stream');
        $note = null;
        $statutControle = 'VALIDE';

        if ($taille === 0) {
            $statutControle = 'REJETE';
            $note = 'Le fichier est vide.';
        } elseif ($taille > MedecinVerificationService::MAX_FILE_BYTES) {
            $statutControle = 'REJETE';
            $note = 'Le fichier dépasse la limite de 5 Mo.';
        } elseif (!$this->mimeMatchesContent($mime, $contenu)) {
            $statutControle = 'REJETE';
            $note = 'Le format réel du fichier ne correspond pas à son type déclaré.';
        }

        $document = (new AccreditationDocument())
            ->setAccreditation($accreditation)
            ->setType($type)
            ->setNomOriginal($file->getClientOriginalName() ?: 'piece.pdf')
            ->setMimeType($mime)
            ->setTaille($taille)
            ->setHashSha256(hash('sha256', $contenu))
            ->setContenu(base64_encode($contenu))
            ->setStatutControle($statutControle)
            ->setNoteControle($note);
        $this->em->persist($document);
        $accreditation->touch();
        $this->verification->log($accreditation, 'DOCUMENT_AJOUTE',
            'Pièce ajoutée : ' . $type . ' (' . $document->getNomOriginal() . ').', $medecin);
        $this->em->flush();
        $this->alerts->doctorDocumentAdded($accreditation, $document, $medecin);

        return new JsonResponse([
            'document' => [
                'id' => $document->getId(),
                'type' => $document->getType(),
                'nom' => $document->getNomOriginal(),
                'mime' => $document->getMimeType(),
                'taille' => $document->getTaille(),
                'statut' => $document->getStatutControle(),
                'note' => $document->getNoteControle(),
                'url' => '/api/accreditations/documents/' . $document->getId(),
            ],
            'controles' => $this->verification->automaticChecks($accreditation),
        ], Response::HTTP_CREATED);
    }

    /** DELETE /api/medecin/accreditations/documents/{id} */
    #[Route('/api/medecin/accreditations/documents/{id}', name: 'api_medecin_accreditation_document_delete', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function deleteDocument(int $id): JsonResponse
    {
        $medecin = $this->requireMedecin();
        $document = $this->em->getRepository(AccreditationDocument::class)->find($id);
        if (!$document instanceof AccreditationDocument) {
            throw new NotFoundHttpException('Pièce introuvable.');
        }
        $accreditation = $document->getAccreditation();
        if (!$accreditation instanceof AccreditationMedecin || $accreditation->getMedecin()?->getId() !== $medecin->getId()) {
            throw new AccessDeniedHttpException('Cette pièce n’appartient pas à votre dossier.');
        }
        $this->assertEditable($accreditation);

        $this->verification->log($accreditation, 'DOCUMENT_RETIRE', 'Pièce retirée : ' . $document->getType() . '.', $medecin);
        $this->em->remove($document);
        $accreditation->touch();
        $this->em->flush();
        $this->alerts->doctorDocumentRemoved($accreditation, $document, $medecin);

        return new JsonResponse(['deleted' => true]);
    }

    /** Téléchargement d'une pièce : médecin propriétaire, admin ou manager affilié. */
    #[Route('/api/accreditations/documents/{id}', name: 'api_accreditation_document_download', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function downloadDocument(int $id): Response
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }
        $document = $this->em->getRepository(AccreditationDocument::class)->find($id);
        if (!$document instanceof AccreditationDocument) {
            throw new NotFoundHttpException('Pièce introuvable.');
        }
        $accreditation = $document->getAccreditation();
        if (!$accreditation instanceof AccreditationMedecin) {
            throw new NotFoundHttpException('Dossier introuvable.');
        }

        $isAdmin = in_array('ROLE_ADMIN', $user->getRoles(), true);
        $isOwner = $user instanceof Medecin && $accreditation->getMedecin()?->getId() === $user->getId();
        $isManager = false;
        if (!$isAdmin && !$isOwner) {
            $medecin = $accreditation->getMedecin();
            if ($medecin instanceof Medecin) {
                foreach ($this->affiliations->findByMedecin($medecin) as $affiliation) {
                    if ($affiliation->getStatut() !== 'ACCEPTEE') {
                        continue;
                    }
                    $centre = $affiliation->getEtablissement();
                    if ($centre instanceof CentreDeSante && $this->equipeRepository->canManage($user, $centre)) {
                        $isManager = true;
                        break;
                    }
                }
            }
        }
        if (!$isAdmin && !$isOwner && !$isManager) {
            throw new AccessDeniedHttpException('Accès à cette pièce refusé.');
        }

        $contenu = base64_decode($document->getContenu(), true);
        if ($contenu === false) {
            throw new NotFoundHttpException('Contenu illisible.');
        }

        return new Response($contenu, Response::HTTP_OK, [
            'Content-Type' => $document->getMimeType(),
            'Content-Disposition' => 'inline; filename="' . $this->safeFileName($document->getNomOriginal()) . '"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** POST /api/medecin/accreditations/{id}/submit */
    #[Route('/api/medecin/accreditations/{id}/submit', name: 'api_medecin_accreditation_submit', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function submit(int $id): JsonResponse
    {
        $medecin = $this->requireMedecin();
        $accreditation = $this->findOwned($id, $medecin);
        $this->assertEditable($accreditation);

        $checks = $this->verification->submit($accreditation);

        return new JsonResponse([
            'accreditation' => $this->verification->serialize($accreditation),
            'controles' => $checks,
        ]);
    }

    /** GET /api/medecin/contexte : établissement courant et établissements acceptés. */
    #[Route('/api/medecin/contexte', name: 'api_medecin_contexte', methods: ['GET'])]
    public function contexte(): JsonResponse
    {
        $medecin = $this->requireMedecin();
        $acceptees = [];
        foreach ($this->affiliations->findByMedecin($medecin) as $affiliation) {
            if ($affiliation->getStatut() !== 'ACCEPTEE' || !$affiliation->getEtablissement()) {
                continue;
            }
            $centre = $affiliation->getEtablissement();
            $acceptees[] = [
                'id' => $affiliation->getId(),
                'etablissementId' => $centre->getId(),
                'nom' => $centre->getNom(),
                'ville' => $centre->getVille(),
                'fonction' => $affiliation->getFonction(),
                'serviceMedical' => $affiliation->getServiceMedical(),
            ];
        }

        $actif = $medecin->getEtablissementActif();
        $actifId = $actif?->getId();
        if ($actifId === null && $acceptees !== []) {
            $actifId = $acceptees[0]['etablissementId'];
        }

        $services = [];
        if ($actifId !== null) {
            foreach ($this->em->getRepository(\App\Entity\HospitalService::class)->findBy([
                'actif' => true,
            ], ['ordre' => 'ASC']) as $service) {
                if (!$service instanceof \App\Entity\HospitalService) continue;
                $config = $service->getConfig();
                if (!$config || $config->getCentre()?->getId() !== $actifId) continue;
                $services[] = ['id' => $service->getId(), 'code' => $service->getCode(), 'nom' => $service->getNom(), 'type' => $service->getType()];
            }
        }

        return new JsonResponse([
            'etablissementActifId' => $actifId,
            'etablissementActifNom' => $actif?->getNom() ?? ($acceptees[0]['nom'] ?? null),
            'serviceActif' => $medecin->getServiceActif(),
            'services' => $services,
            'etablissements' => $acceptees,
            'specialites' => $medecin->getSpecialites(),
        ]);
    }

    /** PATCH /api/medecin/affiliations/{id}/actif */
    #[Route('/api/medecin/affiliations/{id}/actif', name: 'api_medecin_affiliation_actif', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function setActiveEstablishment(int $id, Request $request): JsonResponse
    {
        $medecin = $this->requireMedecin();
        $affiliation = $this->affiliations->find($id);
        if (!$affiliation instanceof AffiliationMedecin
            || $affiliation->getMedecin()?->getId() !== $medecin->getId()) {
            throw new NotFoundHttpException('Affiliation introuvable.');
        }
        if ($affiliation->getStatut() !== 'ACCEPTEE') {
            throw new BadRequestHttpException('Seule une affiliation acceptée peut devenir le contexte courant.');
        }
        $centre = $affiliation->getEtablissement();
        if (!$centre instanceof CentreDeSante) {
            throw new BadRequestHttpException('Établissement introuvable.');
        }

        $data = $request->toArray();
        $service = isset($data['service']) && is_string($data['service']) ? trim($data['service']) : null;
        if ($service !== null) {
            $service = mb_substr($service, 0, 120) ?: null;
            $affiliation->setServiceMedical($service);
            $medecin->setServiceActif($service);
        } else {
            $medecin->setServiceActif($affiliation->getServiceMedical());
        }
        $medecin->setEtablissementActif($centre);
        $this->em->flush();

        return new JsonResponse([
            'etablissementActifId' => $centre->getId(),
            'etablissementActifNom' => $centre->getNom(),
            'serviceActif' => $medecin->getServiceActif(),
        ]);
    }

    private function requireMedecin(): Medecin
    {
        $user = $this->getUser();
        if (!$user instanceof Medecin) {
            throw new AccessDeniedHttpException('Accès réservé aux médecins.');
        }

        return $user;
    }

    private function findOwned(int $id, Medecin $medecin): AccreditationMedecin
    {
        $accreditation = $this->em->getRepository(AccreditationMedecin::class)->find($id);
        if (!$accreditation instanceof AccreditationMedecin || $accreditation->getMedecin()?->getId() !== $medecin->getId()) {
            throw new NotFoundHttpException('Dossier d’accréditation introuvable.');
        }

        return $accreditation;
    }

    private function assertEditable(AccreditationMedecin $accreditation): void
    {
        if (!in_array($accreditation->getStatut(), self::EDITABLE_STATUSES, true)) {
            throw new BadRequestHttpException('Ce dossier est en cours d’examen et ne peut plus être modifié.');
        }
    }

    /** @param array<string, mixed> $data */
    private function applyFields(AccreditationMedecin $accreditation, array $data): void
    {
        if (array_key_exists('numeroOrdre', $data)) {
            $accreditation->setNumeroOrdre(is_string($data['numeroOrdre']) ? $data['numeroOrdre'] : null);
        }
        if (array_key_exists('typeAttestation', $data)) {
            $accreditation->setTypeAttestation(is_string($data['typeAttestation']) ? $data['typeAttestation'] : 'DEFINITIVE');
        }
        foreach (['dateDelivrance' => 'setDateDelivrance', 'dateExpiration' => 'setDateExpiration'] as $key => $setter) {
            if (array_key_exists($key, $data)) {
                $date = null;
                if (is_string($data[$key]) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $data[$key])) {
                    $parsed = \DateTimeImmutable::createFromFormat('Y-m-d', $data[$key]);
                    $date = $parsed instanceof \DateTimeImmutable ? $parsed : null;
                }
                $accreditation->$setter($date);
            }
        }
    }

    private function safeFileName(string $name): string
    {
        $clean = preg_replace('/[^A-Za-z0-9._-]/', '_', $name) ?: 'piece.pdf';

        return substr($clean, 0, 120);
    }

    private function mimeMatchesContent(string $mime, string $contenu): bool
    {
        return match ($mime) {
            'application/pdf' => str_starts_with($contenu, '%PDF'),
            'image/jpeg' => str_starts_with($contenu, "\xFF\xD8\xFF"),
            'image/png' => str_starts_with($contenu, "\x89PNG\r\n\x1a\n"),
            'image/webp' => str_starts_with($contenu, 'RIFF') && str_contains(substr($contenu, 0, 16), 'WEBP'),
            default => false,
        };
    }
}
