<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\CentreDeSante;
use App\Entity\Medecin;
use App\Entity\PersonnelSante;
use App\Entity\SignatureNumerique;
use App\Entity\User;
use App\Repository\AffiliationMedecinRepository;
use App\Repository\CentreDeSanteRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Repository\SignatureNumeriqueRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Sceaux officiels des documents administratifs.
 *
 * Regroupe, pour un établissement (ou pour tous ceux du médecin connecté) :
 * logo, cachet officiel (data URI détouré), nom/grade du dirigeant et la
 * signature numérique de ce dirigeant - à injecter dans les ordonnances,
 * rapports de consultation et tout document généré.
 *
 * - GET /api/documents/seaux?centre={id} : sceaux d'un établissement.
 * - GET /api/documents/seaux             : sceaux de toutes les affiliations
 *   acceptées du médecin (ou de l'établissement géré par le manager).
 */
#[Route('/api/documents', name: 'api_documents_seaux_')]
#[IsGranted('ROLE_USER')]
class DocumentSealsController extends AbstractController
{
    public function __construct(
        private readonly CentreDeSanteRepository $centreRepository,
        private readonly AffiliationMedecinRepository $affiliationRepository,
        private readonly EtablissementEquipeRepository $equipeRepository,
        private readonly SignatureNumeriqueRepository $signatureRepository,
        private readonly RequestStack $requestStack,
    ) {
    }

    #[Route('/seaux', name: 'show', methods: ['GET'])]
    public function show(): JsonResponse
    {
        $user = $this->requireUser();
        $centreId = $this->requestStack->getCurrentRequest()?->query->get('centre');

        if ($centreId) {
            $centre = $this->centreRepository->find((int) $centreId);
            if (!$centre instanceof CentreDeSante) {
                throw new NotFoundHttpException('Établissement introuvable.');
            }

            return new JsonResponse(['seaux' => [$this->serializeSeal($centre, $this->canAccessCentre($user, $centre))]]);
        }

        return new JsonResponse(['seaux' => $this->collectUserSeals($user)]);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function collectUserSeals(User $user): array
    {
        $centres = [];

        if ($user instanceof Medecin) {
            foreach ($this->affiliationRepository->findByMedecin($user) as $affiliation) {
                if ($affiliation->getStatut() === 'ACCEPTEE' && $affiliation->getEtablissement()) {
                    $centres[] = $affiliation->getEtablissement();
                }
            }
        }

        // Le personnel d'établissement (infirmier, pharmacien, sage-femme,
        // techniciens, accueil, archiviste, ambulancier) utilise le cachet et
        // la signature officielle de son établissement sur ses documents.
        if ($user instanceof PersonnelSante && $user->getEtablissement() instanceof CentreDeSante) {
            $centres[] = $user->getEtablissement();
        }

        if ($centres === []) {
            $managed = $this->equipeRepository->findManagedCentre($user);
            if ($managed instanceof CentreDeSante) {
                $centres[] = $managed;
            }
        }

        $out = [];
        foreach ($centres as $centre) {
            $out[] = $this->serializeSeal($centre, true);
        }

        return $out;
    }

    /**
     * Le personnel (équipe managériale, établissement d'exercice, affiliations
     * médecin acceptées) voit le sceau complet (cachet + signature du
     * dirigeant). Tout autre utilisateur authentifié n'obtient que le
     * sous-ensemble public : nom, type, adresse, contacts, logo, identifiants
     * administratifs — jamais le cachet ni la signature du dirigeant, réservés
     * aux documents officiels émis par l'établissement.
     */
    private function canAccessCentre(User $user, CentreDeSante $centre): bool
    {
        if (in_array('ROLE_ADMIN', $user->getRoles(), true)) {
            return true;
        }

        if ($user instanceof PersonnelSante && $user->getEtablissement()?->getId() === $centre->getId()) {
            return true;
        }

        if ($user instanceof Medecin) {
            foreach ($this->affiliationRepository->findByMedecin($user) as $affiliation) {
                if ($affiliation->getStatut() === 'ACCEPTEE' && $affiliation->getEtablissement()?->getId() === $centre->getId()) {
                    return true;
                }
            }
        }

        return $this->equipeRepository->canManage($user, $centre);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeSeal(CentreDeSante $centre, bool $withSecrets = true): array
    {
        $dirigeant = $centre->getDirigeant();
        $signature = $withSecrets && $dirigeant ? $this->signatureRepository->findOneActiveByUser($dirigeant) : null;

        return [
            'centreId' => $centre->getId(),
            'nom' => $centre->getNom(),
            'type' => $centre->getType(),
            'adresse' => $centre->getAdresse(),
            'quartier' => $centre->getQuartier(),
            'ville' => $centre->getVille(),
            'region' => $centre->getRegion(),
            'departement' => $centre->getDepartement(),
            'telephone' => $centre->getTelephone(),
            'email' => $centre->getEmail(),
            'siteWeb' => $centre->getSiteWeb(),
            'statut' => $centre->getStatut(),
            'verificationStatut' => $centre->getVerificationStatut(),
            'rccm' => $centre->getRccm(),
            'niu' => $centre->getNiu(),
            'agrement' => $centre->getAgrement(),
            'logoUrl' => $centre->getLogoUrl(),
            // Cachet officiel + signature du dirigeant : uniquement pour les
            // personnels autorisés (cf. canAccessCentre).
            'cachetUrl' => $withSecrets ? $centre->getCachetUrl() : null,
            'dirigeantNom' => $centre->getDirigeantNom(),
            'dirigeantGrade' => $centre->getDirigeantGrade(),
            'dirigeantSignature' => $signature instanceof SignatureNumerique ? [
                'imageData' => $signature->getImageData(),
                'hashShort' => substr($signature->getHashSha256(), 0, 12),
                'signedAt' => $signature->getSignedAt()->format(\DateTimeInterface::RFC3339),
            ] : null,
        ];
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        return $user;
    }
}
