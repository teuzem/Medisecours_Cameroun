<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\CentreDeSante;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\Routing\Annotation\Route;

final class EtablissementSocialController extends AbstractController
{
    public function __construct(private readonly EntityManagerInterface $em) {}

    #[Route('/api/etablissements/{id}/suivi', name: 'api_etablissement_suivi', methods: ['GET', 'PUT', 'DELETE'], requirements: ['id' => '\d+'])]
    public function suivi(int $id, Request $request): JsonResponse
    {
        if (!$this->em->find(CentreDeSante::class, $id)) {
            throw $this->createNotFoundException('Établissement introuvable.');
        }
        $user = $this->getUser();
        $active = $user instanceof User && $user->isActif() && !$user->isBanni();
        $connection = $this->em->getConnection();
        if (!$request->isMethod('GET')) {
            if (!$active) throw new AccessDeniedHttpException('Un compte actif est nécessaire.');
            $params = ['centre' => $id, 'user' => (string) $user->getId()];
            if ($request->isMethod('PUT')) {
                $connection->executeStatement('INSERT INTO etablissement_suivi (centre_id, user_id, created_at) VALUES (:centre, :user, CURRENT_TIMESTAMP) ON CONFLICT (centre_id, user_id) DO NOTHING', $params);
            } else {
                $connection->executeStatement('DELETE FROM etablissement_suivi WHERE centre_id = :centre AND user_id = :user', $params);
            }
        }
        return $this->privateResponse([
            'suis' => $active && (bool) $connection->fetchOne('SELECT 1 FROM etablissement_suivi WHERE centre_id = :centre AND user_id = :user', ['centre' => $id, 'user' => (string) $user->getId()]),
            'abonnes' => (int) $connection->fetchOne('SELECT COUNT(*) FROM etablissement_suivi WHERE centre_id = :centre', ['centre' => $id]),
        ]);
    }

    #[Route('/api/etablissements/recommandations', name: 'api_etablissements_recommandations', methods: ['GET'], priority: 10)]
    public function recommandations(Request $request): JsonResponse
    {
        $user = $this->getUser();
        $active = $user instanceof User && $user->isActif() && !$user->isBanni();
        $personalized = $active && $request->query->getBoolean('personnalise', true);
        $viewer = $active ? (string) $user->getId() : '00000000-0000-0000-0000-000000000000';
        $interestViewer = $personalized ? $viewer : '00000000-0000-0000-0000-000000000000';
        $rows = $this->em->getConnection()->fetchAllAssociative(<<<'SQL'
            WITH suivis AS (
                SELECT c.type, c.ville FROM etablissement_suivi s
                JOIN centre_de_sante c ON c.id = s.centre_id WHERE s.user_id = :interestViewer
            ), formats AS (
                SELECT DISTINCT p.type FROM personnel_publication p
                JOIN personnel_publication_jaime j ON j.publication_id = p.id
                WHERE j.user_id = :interestViewer AND j.created_at > CURRENT_TIMESTAMP - INTERVAL '180 days'
            ), candidats AS (
                SELECT c.id, c.nom, c.ville, c.type, c.logo_url,
                    CASE WHEN EXISTS (SELECT 1 FROM suivis s WHERE s.type = c.type) THEN 1 ELSE 0 END AS meme_type,
                    CASE WHEN EXISTS (SELECT 1 FROM suivis s WHERE s.ville = c.ville AND c.ville <> '') THEN 1 ELSE 0 END AS meme_ville,
                    CASE WHEN EXISTS (SELECT 1 FROM personnel_publication p WHERE p.etablissement_id = c.id AND p.type IN (SELECT type FROM formats)) THEN 1 ELSE 0 END AS meme_format,
                    (SELECT COUNT(*) FROM etablissement_suivi s WHERE s.centre_id = c.id) AS abonnes
                FROM centre_de_sante c
                WHERE c.id <> :exclude
                  AND NOT EXISTS (SELECT 1 FROM etablissement_suivi s WHERE s.centre_id = c.id AND s.user_id = :viewer)
            )
            SELECT * FROM candidats
            ORDER BY (meme_type * 4 + meme_ville * 2 + meme_format * 3) DESC, abonnes DESC, id DESC
            LIMIT 4
            SQL, ['viewer' => $viewer, 'interestViewer' => $interestViewer, 'exclude' => max(0, $request->query->getInt('exclude'))]);

        return $this->privateResponse(['personnalise' => $personalized, 'items' => array_map(static fn (array $row): array => [
            'id' => (int) $row['id'], 'nom' => $row['nom'], 'ville' => $row['ville'], 'type' => $row['type'],
            'logoUrl' => $row['logo_url'], 'abonnes' => (int) $row['abonnes'],
            'raison' => (int) $row['meme_type'] ? 'type' : ((int) $row['meme_format'] ? 'format' : ((int) $row['meme_ville'] ? 'ville' : 'decouverte')),
        ], $rows)]);
    }

    private function privateResponse(array $data): JsonResponse
    {
        return new JsonResponse($data, headers: ['Cache-Control' => 'private, no-store', 'Vary' => 'Authorization']);
    }
}
