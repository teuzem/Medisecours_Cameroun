<?php

declare(strict_types=1);

namespace App\Controller;

use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Recherche et import de visuels de couverture pour les fiches établissement.
 *
 * Les clés Pexels et Pixabay restent côté serveur : le navigateur ne reçoit
 * jamais les secrets fournisseurs. Sans clé configurée, la recherche renvoie
 * un état `configurationRequired` explicite au lieu d'échouer silencieusement.
 *
 * L'import est volontairement limité aux domaines d'images des deux
 * fournisseurs afin d'éviter toute requête serveur arbitraire (SSRF).
 */
#[Route('/api/cover-search')]
#[IsGranted('ROLE_ETABLISSEMENT')]
final class CoverSearchController extends AbstractController
{
    private const ALLOWED_PROVIDERS = ['pexels', 'pixabay'];

    /** Hôtes d'images autorisés pour l'import. */
    private const ALLOWED_IMAGE_HOSTS = [
        'images.pexels.com',
        'cdn.pixabay.com',
    ];

    private const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

    public function __construct(
        private readonly HttpClientInterface $httpClient,
        private readonly string $pexelsApiKey = '',
        private readonly string $pixabayApiKey = '',
    ) {
    }

    #[Route('', name: 'api_cover_search', methods: ['GET'], priority: 20)]
    public function search(Request $request): JsonResponse
    {
        $query = trim((string) $request->query->get('q', ''));
        if (mb_strlen($query) < 2) {
            throw new BadRequestHttpException('La recherche doit contenir au moins deux caractères.');
        }

        $provider = strtolower(trim((string) $request->query->get('provider', 'pexels')));
        if (!in_array($provider, self::ALLOWED_PROVIDERS, true)) {
            throw new BadRequestHttpException('Fournisseur de couverture inconnu.');
        }

        $apiKey = $provider === 'pexels' ? trim($this->pexelsApiKey) : trim($this->pixabayApiKey);
        if ($apiKey === '') {
            return new JsonResponse([
                'items' => [],
                'configurationRequired' => true,
                'provider' => $provider,
            ]);
        }

        try {
            $items = $provider === 'pexels'
                ? $this->searchPexels($query, $apiKey)
                : $this->searchPixabay($query, $apiKey);
        } catch (TransportExceptionInterface) {
            return new JsonResponse(['error' => 'provider_timeout'], Response::HTTP_GATEWAY_TIMEOUT);
        } catch (\Throwable) {
            return new JsonResponse(['error' => 'provider_error'], Response::HTTP_BAD_GATEWAY);
        }

        return new JsonResponse([
            'items' => $items,
            'provider' => $provider,
        ]);
    }

    #[Route('/import', name: 'api_cover_search_import', methods: ['POST'], priority: 20)]
    public function import(Request $request): Response
    {
        $payload = json_decode($request->getContent(), true);
        if (!is_array($payload)) {
            throw new BadRequestHttpException('Requête d\'import invalide.');
        }

        $provider = strtolower(trim((string) ($payload['provider'] ?? '')));
        if (!in_array($provider, self::ALLOWED_PROVIDERS, true)) {
            throw new BadRequestHttpException('Fournisseur de couverture inconnu.');
        }

        $url = trim((string) ($payload['url'] ?? ''));
        $parts = parse_url($url);
        if (!is_array($parts)
            || strtolower((string) ($parts['scheme'] ?? '')) !== 'https'
            || !in_array(strtolower((string) ($parts['host'] ?? '')), self::ALLOWED_IMAGE_HOSTS, true)
        ) {
            throw new BadRequestHttpException('URL d\'image non autorisée.');
        }

        try {
            $response = $this->httpClient->request('GET', $url, [
                'timeout' => 15,
                'max_duration' => 20,
                'headers' => [
                    'Accept' => 'image/jpeg,image/png,image/webp,image/gif',
                    'User-Agent' => 'MediSecours/1.0 (+https://medisecours.batirlepays.com)',
                ],
            ]);

            if ($response->getStatusCode() >= 400) {
                return new JsonResponse(['error' => 'image_unavailable'], Response::HTTP_BAD_GATEWAY);
            }

            $contentLength = (int) ($response->getHeaders(false)['content-length'][0] ?? 0);
            if ($contentLength > self::MAX_IMPORT_BYTES) {
                return new JsonResponse(['error' => 'image_too_large'], Response::HTTP_REQUEST_ENTITY_TOO_LARGE);
            }

            $content = $response->getContent(false);
        } catch (TransportExceptionInterface) {
            return new JsonResponse(['error' => 'provider_timeout'], Response::HTTP_GATEWAY_TIMEOUT);
        }

        if (strlen($content) > self::MAX_IMPORT_BYTES) {
            return new JsonResponse(['error' => 'image_too_large'], Response::HTTP_REQUEST_ENTITY_TOO_LARGE);
        }

        $mimeType = strtolower(trim(explode(';', (string) ($response->getHeaders(false)['content-type'][0] ?? ''))[0]));
        if (!str_starts_with($mimeType, 'image/')) {
            $detected = (new \finfo(FILEINFO_MIME_TYPE))->buffer($content);
            $mimeType = is_string($detected) && str_starts_with($detected, 'image/') ? $detected : '';
        }
        if ($mimeType === '') {
            return new JsonResponse(['error' => 'invalid_image'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return new Response($content, Response::HTTP_OK, [
            'Content-Type' => $mimeType,
            'Content-Length' => (string) strlen($content),
            'Cache-Control' => 'no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /**
     * @return list<array{id: string, url: string, previewUrl: string, sourceUrl: string, author: string}>
     */
    private function searchPexels(string $query, string $apiKey): array
    {
        $response = $this->httpClient->request('GET', 'https://api.pexels.com/v1/search', [
            'timeout' => 10,
            'max_duration' => 15,
            'query' => [
                'query' => $query,
                'per_page' => 12,
                'orientation' => 'landscape',
                'locale' => 'fr-FR',
            ],
            'headers' => [
                'Authorization' => $apiKey,
                'Accept' => 'application/json',
            ],
        ]);

        if ($response->getStatusCode() >= 400) {
            throw new \RuntimeException('Pexels a refusé la requête.');
        }

        $data = $response->toArray(false);
        $items = [];
        foreach (($data['photos'] ?? []) as $photo) {
            if (!is_array($photo)) {
                continue;
            }
            $source = (string) ($photo['src']['large2x'] ?? $photo['src']['large'] ?? $photo['src']['original'] ?? '');
            if ($source === '') {
                continue;
            }
            $items[] = [
                'id' => (string) ($photo['id'] ?? ''),
                'url' => $source,
                'previewUrl' => (string) ($photo['src']['medium'] ?? $source),
                'sourceUrl' => (string) ($photo['url'] ?? ''),
                'author' => (string) ($photo['photographer'] ?? ''),
            ];
        }

        return $items;
    }

    /**
     * @return list<array{id: string, url: string, previewUrl: string, sourceUrl: string, author: string}>
     */
    private function searchPixabay(string $query, string $apiKey): array
    {
        $response = $this->httpClient->request('GET', 'https://pixabay.com/api/', [
            'timeout' => 10,
            'max_duration' => 15,
            'query' => [
                'key' => $apiKey,
                'q' => $query,
                'image_type' => 'photo',
                'orientation' => 'horizontal',
                'per_page' => 12,
                'safesearch' => 'true',
            ],
            'headers' => ['Accept' => 'application/json'],
        ]);

        if ($response->getStatusCode() >= 400) {
            throw new \RuntimeException('Pixabay a refusé la requête.');
        }

        $data = $response->toArray(false);
        $items = [];
        foreach (($data['hits'] ?? []) as $hit) {
            if (!is_array($hit)) {
                continue;
            }
            $source = (string) ($hit['largeImageURL'] ?? $hit['webformatURL'] ?? '');
            if ($source === '') {
                continue;
            }
            $items[] = [
                'id' => (string) ($hit['id'] ?? ''),
                'url' => $source,
                'previewUrl' => (string) ($hit['webformatURL'] ?? $source),
                'sourceUrl' => (string) ($hit['pageURL'] ?? ''),
                'author' => (string) ($hit['user'] ?? ''),
            ];
        }

        return $items;
    }
}
