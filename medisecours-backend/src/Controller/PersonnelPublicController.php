<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Repository\AvisPersonnelRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Repository\PersonnelSuiviRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Profils publics des personnels de santé.
 *
 * Page de profil professionnelle (esprit LinkedIn) : couverture, identité,
 * établissement, notation par les patients et avis publiés.
 *
 * Lecture publique et sans authentification : la page doit être indexable et
 * partageable. Seules les informations professionnelles sont exposées (aucun
 * email, aucun téléphone).
 */
class PersonnelPublicController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly AvisPersonnelRepository $avis,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly PersonnelSuiviRepository $suivis,
    ) {
    }

    #[Route('/api/personnels-publics', name: 'api_personnels_publics_liste', methods: ['GET'])]
    public function liste(Request $request): JsonResponse
    {
        $centreId = $request->query->get('centre');
        $type = $request->query->get('type');
        $recherche = trim((string) $request->query->get('q', ''));
        $ville = trim((string) $request->query->get('ville', ''));
        $page = max(1, (int) $request->query->get('page', '1'));
        $limite = min(100, max(1, (int) $request->query->get('limit', '40')));

        // `from(PersonnelSante::class)` restreint déjà la requête au
        // discriminateur `personnel` de l'héritage SINGLE_TABLE. Filtrer en
        // plus sur `p.type` produisait une erreur DQL (le discriminateur n'est
        // pas un champ mappé) et cassait tout l'annuaire public.
        $qb = $this->em->createQueryBuilder()
            ->select('p')
            ->from(PersonnelSante::class, 'p')
            ->where('p.banni = false')
            ->andWhere('p.actif = true')
            ->andWhere('p.statutValidation = :valide')
            ->setParameter('valide', PersonnelSante::VALIDATION_VALIDE)
            ->orderBy('p.noteMoyenne', 'DESC')
            ->addOrderBy('p.nom', 'ASC')
            ->setFirstResult(($page - 1) * $limite)
            ->setMaxResults($limite);

        if ($centreId !== null && $centreId !== '') {
            $qb
                ->andWhere('p.etablissement = :centre')
                ->setParameter('centre', (int) $centreId);
        }
        if ($type !== null && $type !== '' && in_array($type, PersonnelSante::TYPES, true)) {
            $qb
                ->andWhere('p.typePersonnel = :type')
                ->setParameter('type', $type);
        }
        if ($recherche !== '') {
            $qb
                ->andWhere(
                    'LOWER(p.nom) LIKE :q
                     OR LOWER(p.prenom) LIKE :q
                     OR LOWER(COALESCE(p.fonction, \'\')) LIKE :q
                     OR LOWER(p.typePersonnel) LIKE :q'
                )
                ->setParameter('q', '%'.mb_strtolower($recherche).'%');
        }
        if ($ville !== '') {
            $qb
                ->innerJoin('p.etablissement', 'etab')
                ->andWhere("LOWER(COALESCE(etab.ville, '')) LIKE :ville")
                ->setParameter('ville', '%'.mb_strtolower($ville).'%');
        }

        // Total réel avant pagination : permet à l'annuaire d'afficher un
        // compteur exact sans charger toutes les lignes.
        $countQb = clone $qb;
        $total = (int) $countQb
            ->select('COUNT(p.id)')
            ->resetDQLPart('orderBy')
            ->setFirstResult(0)
            ->setMaxResults(null)
            ->getQuery()
            ->getSingleScalarResult();

        $items = array_map(
            fn (PersonnelSante $p): array => $this->serializeProfile($p, false),
            $qb->getQuery()->getResult()
        );

        return new JsonResponse([
            'items' => $items,
            'total' => $total,
            'page' => $page,
            'limit' => $limite,
        ]);
    }

    #[Route('/api/personnels-publics/{id}', name: 'api_personnels_publics_detail', methods: ['GET'], requirements: ['id' => '[0-9a-fA-F-]{36}'])]
    public function detail(string $id): JsonResponse
    {
        $personnel = $this->em->getRepository(PersonnelSante::class)->find($id);
        if (!$personnel || $personnel->isBanni() || !$personnel->estValide() || !$personnel->isActif()) {
            throw new NotFoundHttpException('Personnel introuvable.');
        }

        $payload = $this->serializeProfile($personnel, true);
        $viewer = $this->getUser();
        $viewer = $viewer instanceof User ? $viewer : null;
        $payload['abonnes'] = $this->suivis->countForPersonnel($personnel);
        $payload['suis'] = $viewer !== null
            && $this->suivis->findOneByPersonnelAndUser($personnel, $viewer) !== null;
        // Les avis sont publics, pas l'identité civile des patients : on ne
        // renvoie qu'un pseudonyme, sans UUID ni photo de profil.
        $payload['avis'] = array_map(
            fn ($avis): array => [
                'id' => $avis->getId(),
                'note' => $avis->getNote(),
                'commentaire' => $avis->getCommentaire(),
                'createdAt' => $avis->getCreatedAt()->format('c'),
                'auteurNom' => $this->pseudonym($avis->getPatient()?->getPrenom(), $avis->getPatient()?->getNom()),
            ],
            $this->avis->findPublishedByPersonnel($personnel)
        );

        return new JsonResponse($payload);
    }

    private function serializeProfile(PersonnelSante $p, bool $detail): array
    {
        $centre = $p->getEtablissement();

        $payload = [
            'id' => (string) $p->getId(),
            'nom' => $p->getNom(),
            'prenom' => $p->getPrenom(),
            'photoProfil' => $p->getPhotoProfil(),
            'photoCouverture' => $p->getPhotoCouverture(),
            'typePersonnel' => $p->getTypePersonnel(),
            'fonction' => $p->getFonction(),
            'numeroOrdre' => $p->getNumeroOrdre(),
            'noteMoyenne' => $p->getNoteMoyenne(),
            'totalAvis' => $p->getTotalAvis(),
            'estValide' => $p->estValide(),
            'estEnLigne' => $p->isEstEnLigne(),
            'dernierePresence' => $p->getDernierePresence()?->format('c'),
            'siteWeb' => $p->getSiteWeb(),
            'linkedinUrl' => $p->getLinkedinUrl(),
            'facebookUrl' => $p->getFacebookUrl(),
            'instagramUrl' => $p->getInstagramUrl(),
            'xUrl' => $p->getXUrl(),
            'tiktokUrl' => $p->getTiktokUrl(),
            'youtubeUrl' => $p->getYoutubeUrl(),
            'etablissement' => $centre ? [
                'id' => $centre->getId(),
                'nom' => $centre->getNom(),
                'type' => $centre->getType(),
                'ville' => $centre->getVille(),
                'adresse' => $centre->getAdresse(),
                'telephone' => $centre->getTelephone(),
                'logoUrl' => $centre->getLogoUrl(),
                'imageUrl' => $centre->getImageUrl(),
            ] : null,
        ];

        if ($detail) {
            $payload['distribution'] = $this->avis->getNoteDistribution($p);
        }

        return $payload;
    }

    private function pseudonym(?string $prenom, ?string $nom): ?string
    {
        $prenom = trim((string) $prenom);
        if ($prenom === '') {
            return null;
        }

        return mb_substr($prenom, 0, 1) . '. ' . mb_substr(trim((string) $nom), 0, 1) . '.';
    }
}
