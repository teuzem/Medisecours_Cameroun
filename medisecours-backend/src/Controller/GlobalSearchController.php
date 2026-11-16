<?php

declare(strict_types=1);

namespace App\Controller;

use App\Repository\MaladieRepository;
use App\Repository\ProtocolePremiersGestesRepository;
use App\Service\CameroonFirstAidPriorityService;
use App\Service\ContentLocalizer;
use App\Service\FirstAidProtocolSearchService;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Recherche globale publique de la plateforme.
 *
 * Agrège, en une seule requête, les entités publiques affichables dans la
 * palette de recherche du header : médecins validés, personnels de santé
 * validés, établissements, catalogue de maladies patient, protocoles de
 * premiers soins et catégories médicales.
 *
 * - Aucun compte n'est requis (mêmes règles d'exposition que les endpoints
 *   publics existants).
 * - Aucune donnée privée n'est exposée : ni email, ni téléphone personnel,
 *   ni adresse de patients.
 * - Chaque section est isolée : une panne sur une source renvoie [] au lieu
 *   de casser la recherche entière.
 * - L'insensibilité aux accents est obtenue sans extension via la fonction
 *   native translate() de PostgreSQL.
 * - Les entités ci-dessous passent par du SQL brut (comme MaladieRepository)
 *   car DQL ne connaît pas translate().
 */
final class GlobalSearchController extends AbstractController
{
    /** Replis accentués → ASCII, appliqué aux colonnes via translate() et au texte en PHP. */
    private const ACCENT_FROM = 'àâäéèêëîïôöùûüç';
    private const ACCENT_TO = 'aaaeeeeiioouuuc';

    private const MIN_QUERY = 2;
    private const MAX_QUERY = 100;
    private const DEFAULT_SECTION_LIMIT = 5;
    private const MAX_SECTION_LIMIT = 8;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MaladieRepository $maladieRepository,
        private readonly ProtocolePremiersGestesRepository $protocolRepository,
        private readonly CameroonFirstAidPriorityService $priorityService,
        private readonly FirstAidProtocolSearchService $protocolSearch,
        private readonly ContentLocalizer $localizer,
        private readonly LoggerInterface $logger,
        #[Autowire(service: 'limiter.api_public')]
        private readonly RateLimiterFactory $publicApiLimiter,
    ) {
    }

    #[Route('/api/public/global-search', name: 'api_public_global_search', methods: ['GET'])]
    public function search(Request $request): JsonResponse
    {
        if (!$this->publicApiLimiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return $this->json(
                ['message' => 'Trop de recherches. Réessayez dans une minute.'],
                Response::HTTP_TOO_MANY_REQUESTS
            );
        }

        $start = microtime(true);

        $q = trim((string) $request->query->get('q', ''));
        if (mb_strlen($q) < self::MIN_QUERY) {
            return $this->emptyResponse($q, 0);
        }
        if (mb_strlen($q) > self::MAX_QUERY) {
            return $this->json(['message' => 'La recherche ne peut pas dépasser 100 caractères.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $limit = max(1, min(self::MAX_SECTION_LIMIT, $request->query->getInt('limit', self::DEFAULT_SECTION_LIMIT)));

        // Chaque section est isolée : une source en échec renvoie [] au lieu de casser toute la recherche.
        $results = [
            'medecins' => $this->guard('medecins', fn () => $this->searchMedecins($q, $limit)),
            'personnels' => $this->guard('personnels', fn () => $this->searchPersonnels($q, $limit)),
            'etablissements' => $this->guard('etablissements', fn () => $this->searchEtablissements($q, $limit)),
            'maladies' => $this->guard('maladies', fn () => $this->searchMaladies($q, $limit)),
            'premiersSoins' => $this->guard('premiersSoins', fn () => $this->searchProtocoles($q, $limit)),
            'categories' => $this->guard('categories', fn () => $this->searchCategories($q, min(4, $limit))),
        ];

        $response = $this->json([
            'query' => $q,
            'tookMs' => (int) round((microtime(true) - $start) * 1000),
            'results' => $results,
        ]);
        // Données publiques, peu volatiles : 60 s de cache privé navigateur.
        $response->setPrivate();
        $response->setMaxAge(60);

        return $response;
    }

    private function emptyResponse(string $q, int $tookMs): JsonResponse
    {
        return $this->json([
            'query' => $q,
            'tookMs' => $tookMs,
            'results' => [
                'medecins' => [],
                'personnels' => [],
                'etablissements' => [],
                'maladies' => [],
                'premiersSoins' => [],
                'categories' => [],
            ],
        ]);
    }

    /**
     * Expression SQL repliante accents + casse, ex. translate(lower(col), 'àâ…', 'aaa…').
     */
    private function foldSql(string $column): string
    {
        return sprintf("translate(lower(COALESCE(%s, '')), '%s', '%s')", $column, self::ACCENT_FROM, self::ACCENT_TO);
    }

    /**
     * Version PHP de foldSql : minuscules + replis ASCII.
     */
    private function foldText(string $text): string
    {
        return strtr(mb_strtolower($text, 'UTF-8'), self::ACCENT_FROM, self::ACCENT_TO);
    }

    /** @return array<int, array<string, mixed>> */
    private function searchMedecins(string $q, int $limit): array
    {
        $like = '%' . $this->foldText($q) . '%';

        $rows = $this->em->getConnection()->executeQuery(
            sprintf(
                'SELECT id::text AS id, nom, prenom, specialite, photo_profil AS "photoProfil", disponibilites_texte AS "disponibilitesTexte"
                 FROM "user"
                 WHERE type = \'medecin\'
                   AND est_valide = TRUE AND actif = TRUE AND banni = FALSE
                   AND (
                     %1$s LIKE :q OR %2$s LIKE :q
                     OR translate(lower(COALESCE(prenom, \'\') || \' \' || COALESCE(nom, \'\')), \'%4$s\', \'%5$s\') LIKE :q
                     OR translate(lower(COALESCE(nom, \'\') || \' \' || COALESCE(prenom, \'\')), \'%4$s\', \'%5$s\') LIKE :q
                     OR %3$s LIKE :q
                   )
                 ORDER BY nom ASC, prenom ASC
                 LIMIT %6$d',
                $this->foldSql('nom'),
                $this->foldSql('prenom'),
                $this->foldSql('specialite'),
                self::ACCENT_FROM,
                self::ACCENT_TO,
                $limit
            ),
            ['q' => $like]
        )->fetchAllAssociative();

        return array_map(static fn (array $m): array => [
            'id' => (string) $m['id'],
            'nom' => $m['nom'],
            'prenom' => $m['prenom'],
            'specialite' => $m['specialite'],
            'photoProfil' => $m['photoProfil'],
            'disponibilitesTexte' => $m['disponibilitesTexte'],
            'url' => '/medecins/' . $m['id'],
        ], $rows);
    }

    /** @return array<int, array<string, mixed>> */
    private function searchPersonnels(string $q, int $limit): array
    {
        $like = '%' . $this->foldText($q) . '%';

        $rows = $this->em->getConnection()->executeQuery(
            sprintf(
                'SELECT u.id::text AS id, u.nom, u.prenom, u.type_personnel AS "typePersonnel", u.fonction,
                        u.photo_profil AS "photoProfil", u.note_moyenne AS "noteMoyenne", u.total_avis AS "totalAvis",
                        e.nom AS "etablissementNom", e.ville AS "etablissementVille"
                 FROM "user" u
                 LEFT JOIN centre_de_sante e ON e.id = u.etablissement_id
                 WHERE u.type = \'personnel\'
                   AND u.banni = FALSE AND u.actif = TRUE AND u.statut_validation = :valide
                   AND (
                     %1$s LIKE :q OR %2$s LIKE :q
                     OR translate(lower(COALESCE(u.prenom, \'\') || \' \' || COALESCE(u.nom, \'\')), \'%6$s\', \'%7$s\') LIKE :q
                     OR translate(lower(COALESCE(u.nom, \'\') || \' \' || COALESCE(u.prenom, \'\')), \'%6$s\', \'%7$s\') LIKE :q
                     OR %3$s LIKE :q OR %4$s LIKE :q OR %5$s LIKE :q
                   )
                 ORDER BY u.note_moyenne DESC NULLS LAST, u.nom ASC
                 LIMIT %8$d',
                $this->foldSql('u.nom'),
                $this->foldSql('u.prenom'),
                $this->foldSql('u.fonction'),
                $this->foldSql('u.type_personnel'),
                $this->foldSql('e.nom'),
                self::ACCENT_FROM,
                self::ACCENT_TO,
                $limit
            ),
            ['q' => $like, 'valide' => 'VALIDE']
        )->fetchAllAssociative();

        return array_map(static fn (array $p): array => [
            'id' => (string) $p['id'],
            'nom' => $p['nom'],
            'prenom' => $p['prenom'],
            'typePersonnel' => $p['typePersonnel'],
            'fonction' => $p['fonction'],
            'photoProfil' => $p['photoProfil'],
            'noteMoyenne' => (float) $p['noteMoyenne'],
            'totalAvis' => (int) $p['totalAvis'],
            'etablissement' => $p['etablissementNom']
                ? ['nom' => $p['etablissementNom'], 'ville' => $p['etablissementVille']]
                : null,
            'url' => '/personnels/' . $p['id'],
        ], $rows);
    }

    /** @return array<int, array<string, mixed>> */
    private function searchEtablissements(string $q, int $limit): array
    {
        $like = '%' . $this->foldText($q) . '%';

        $rows = $this->em->getConnection()->executeQuery(
            sprintf(
                'SELECT id, nom, type, ville, quartier, urgences24h AS "urgences24h",
                        note_moyenne AS "noteMoyenne", total_avis AS "totalAvis"
                 FROM centre_de_sante
                 WHERE est_actif = TRUE
                   AND (
                     %1$s LIKE :q OR %2$s LIKE :q OR %3$s LIKE :q OR %4$s LIKE :q OR %5$s LIKE :q
                   )
                 ORDER BY note_moyenne DESC, total_avis DESC, nom ASC
                 LIMIT %6$d',
                $this->foldSql('nom'),
                $this->foldSql('adresse'),
                $this->foldSql('ville'),
                $this->foldSql('quartier'),
                $this->foldSql('region'),
                $limit
            ),
            ['q' => $like]
        )->fetchAllAssociative();

        return array_map(static fn (array $c): array => [
            'id' => (int) $c['id'],
            'nom' => $c['nom'],
            'type' => $c['type'],
            'ville' => $c['ville'],
            'quartier' => $c['quartier'],
            'urgences24h' => (bool) $c['urgences24h'],
            'noteMoyenne' => (float) $c['noteMoyenne'],
            'totalAvis' => (int) $c['totalAvis'],
            'url' => '/etablissements/' . $c['id'],
        ], $rows);
    }

    /** @return array<int, array<string, mixed>> */
    private function searchMaladies(string $q, int $limit): array
    {
        $items = $this->maladieRepository->searchFullText($q, $limit, 0, null, null, null, true);

        return array_map(fn ($m): array => [
            'id' => $m->getId(),
            'nom' => $this->localizer->pick($m->getNom() ?? '', $m->getNomEn()),
            'niveauGravite' => $m->getNiveauGravite(),
            'urgence' => $m->isUrgence(),
            'categorie' => $m->getCategorie()
                ? ['id' => $m->getCategorie()->getId(), 'nom' => $this->localizer->pick($m->getCategorie()->getNom() ?? '', $m->getCategorie()->getNomEn())]
                : null,
            'url' => '/maladies/' . $m->getId(),
        ], $items);
    }

    /** @return array<int, array<string, mixed>> */
    private function searchProtocoles(string $q, int $limit): array
    {
        $protocols = $this->protocolRepository->findAllPublic();
        $result = $this->protocolSearch->search($protocols, $q);
        $ranked = array_slice(array_column($result['results'], 'protocol'), 0, $limit);
        $ordered = $this->priorityService->sort($ranked);

        return array_map(fn ($p): array => [
            'slug' => $p->getSlug(),
            'titre' => $this->localizer->pick($p->getTitre() ?? '', $p->getTitreEn()),
            'categorie' => $p->getCategorie(),
            'niveauUrgence' => $p->getNiveauUrgence(),
            'url' => '/premiers-soins/' . $p->getSlug(),
        ], $ordered);
    }

    /** @return array<int, array<string, mixed>> */
    private function searchCategories(string $q, int $limit): array
    {
        $like = '%' . $this->foldText($q) . '%';

        $rows = $this->em->getConnection()->executeQuery(
            sprintf(
                'SELECT id, nom, nom_en AS "nomEn"
                 FROM categorie
                 WHERE %1$s LIKE :q OR %2$s LIKE :q
                 ORDER BY nom ASC
                 LIMIT %3$d',
                $this->foldSql('nom'),
                $this->foldSql('nom_en'),
                $limit
            ),
            ['q' => $like]
        )->fetchAllAssociative();

        return array_map(fn (array $c): array => [
            'id' => (int) $c['id'],
            'nom' => $this->localizer->pick((string) $c['nom'], $c['nomEn']),
            'url' => '/categories/' . $c['id'],
        ], $rows);
    }

    /**
     * Isole les pannes de chaque section : journalise et renvoie [].
     *
     * @param callable(): array<int, array<string, mixed>> $section
     * @return array<int, array<string, mixed>>
     */
    private function guard(string $name, callable $section): array
    {
        try {
            return $section();
        } catch (\Throwable $e) {
            $this->logger->warning('Global search section failed.', ['section' => $name, 'error' => $e->getMessage()]);

            return [];
        }
    }
}
