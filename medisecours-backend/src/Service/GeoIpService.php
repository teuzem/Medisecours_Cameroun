<?php

declare(strict_types=1);

namespace App\Service;

use Psr\Cache\CacheItemPoolInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Géolocalisation « best effort » d'une adresse IP publique pour l'historique
 * des appareils connectés. Aucune donnée n'est bloquante : si le service est
 * indisponible, les champs restent vides et la connexion continue.
 *
 * Les résultats sont mis en cache 30 jours (une adresse IP change rarement de
 * localisation) et aucune information n'est envoyée pour les IP privées.
 */
final class GeoIpService
{
    private const CACHE_PREFIX = 'medisecours.geoip.';
    private const CACHE_TTL = 30 * 24 * 3600;

    public function __construct(
        private readonly HttpClientInterface $httpClient,
        private readonly CacheItemPoolInterface $cache,
    ) {
    }

    /**
     * @return array{city: ?string, country: ?string, countryCode: ?string}
     */
    public function locate(?string $ip): array
    {
        $empty = ['city' => null, 'country' => null, 'countryCode' => null];
        if ($ip === null || trim($ip) === '' || filter_var($ip, FILTER_VALIDATE_IP) === false) {
            return $empty;
        }
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return $empty;
        }

        $cacheKey = self::CACHE_PREFIX . md5($ip);
        $item = $this->cache->getItem($cacheKey);
        if ($item->isHit() && is_array($item->get())) {
            $cached = $item->get();

            return [
                'city' => is_string($cached['city'] ?? null) ? $cached['city'] : null,
                'country' => is_string($cached['country'] ?? null) ? $cached['country'] : null,
                'countryCode' => is_string($cached['countryCode'] ?? null) ? $cached['countryCode'] : null,
            ];
        }

        $result = $this->lookup($ip);
        $item->set($result)->expiresAfter(self::CACHE_TTL);
        $this->cache->save($item);

        return $result;
    }

    /** @return array{city: ?string, country: ?string, countryCode: ?string} */
    private function lookup(string $ip): array
    {
        $empty = ['city' => null, 'country' => null, 'countryCode' => null];
        $providers = [
            'https://ipapi.co/' . rawurlencode($ip) . '/json/',
            'http://ip-api.com/json/' . rawurlencode($ip) . '?fields=status,city,country,countryCode&lang=fr',
        ];

        foreach ($providers as $url) {
            try {
                $response = $this->httpClient->request('GET', $url, [
                    'timeout' => 1.2,
                    'max_duration' => 2.0,
                    'headers' => ['Accept' => 'application/json', 'User-Agent' => 'MediSecours-Security/1.0'],
                ]);
                if ($response->getStatusCode() !== 200) {
                    continue;
                }
                $data = $response->toArray(false);
                if (!is_array($data) || ($data['error'] ?? false) === true || ($data['status'] ?? 'success') === 'fail') {
                    continue;
                }
                $city = $this->clean($data['city'] ?? $data['region'] ?? null);
                $country = $this->clean($data['country_name'] ?? $data['country'] ?? null);
                $code = $this->clean($data['country_code'] ?? $data['countryCode'] ?? null);
                if ($city === null && $country === null) {
                    continue;
                }

                return ['city' => $city, 'country' => $country, 'countryCode' => $code !== null ? strtoupper(mb_substr($code, 0, 3)) : null];
            } catch (\Throwable) {
                continue;
            }
        }

        return $empty;
    }

    private function clean(mixed $value): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $trimmed = trim($value);

        return $trimmed === '' ? null : mb_substr($trimmed, 0, 120);
    }
}
