<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Analyse minimale d'un user agent : navigateur, système d'exploitation,
 * type d'appareil. Aucune dépendance externe, aucun enrichissement distant.
 */
final class DeviceParser
{
    /** @return array{browser: string, os: string, deviceType: string, label: string} */
    public function parse(?string $userAgent): array
    {
        $ua = (string) $userAgent;
        $browser = $this->browser($ua);
        $os = $this->os($ua);
        $deviceType = $this->deviceType($ua);

        return [
            'browser' => $browser,
            'os' => $os,
            'deviceType' => $deviceType,
            'label' => trim($browser . ' · ' . $os),
        ];
    }

    private function browser(string $ua): string
    {
        return match (true) {
            $ua === '' => 'Inconnu',
            str_contains($ua, 'Edg/') || str_contains($ua, 'EdgA/') || str_contains($ua, 'EdgiOS/') => 'Edge',
            str_contains($ua, 'OPR/') || str_contains($ua, 'Opera') => 'Opera',
            str_contains($ua, 'SamsungBrowser/') => 'Samsung Internet',
            str_contains($ua, 'Firefox/') => 'Firefox',
            str_contains($ua, 'Chrome/') => 'Chrome',
            str_contains($ua, 'Safari/') => 'Safari',
            default => 'Inconnu',
        };
    }

    private function os(string $ua): string
    {
        return match (true) {
            $ua === '' => 'Inconnu',
            str_contains($ua, 'Windows NT') => 'Windows',
            str_contains($ua, 'Android') => 'Android',
            str_contains($ua, 'iPhone') || str_contains($ua, 'iPad') || str_contains($ua, 'iPod') => 'iOS',
            str_contains($ua, 'Mac OS X') || str_contains($ua, 'Macintosh') => 'macOS',
            str_contains($ua, 'CrOS') => 'ChromeOS',
            str_contains($ua, 'Linux') => 'Linux',
            default => 'Inconnu',
        };
    }

    private function deviceType(string $ua): string
    {
        if ($ua === '') {
            return 'unknown';
        }
        if (str_contains($ua, 'iPad') || str_contains($ua, 'Tablet')) {
            return 'tablet';
        }
        if (str_contains($ua, 'Mobile') || str_contains($ua, 'Android') || str_contains($ua, 'iPhone') || str_contains($ua, 'iPod')) {
            return 'mobile';
        }

        return 'desktop';
    }
}
