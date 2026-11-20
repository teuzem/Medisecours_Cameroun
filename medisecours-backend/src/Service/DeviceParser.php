<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Analyse avancée d'un User-Agent : navigateur et version, système et version,
 * type et modèle d'appareil, moteur de rendu et empreinte stable.
 *
 * L'empreinte volontairement ignore les numéros de version et l'adresse IP :
 * une mise à jour mineure du navigateur ou un changement de réseau ne doit
 * pas déclencher de fausse alerte « nouvel appareil ». Le modèle et la version
 * sont en revanche conservés et affichés à l'utilisateur pour qu'il puisse
 * reconnaître précisément chaque appareil connecté à son compte.
 */
final class DeviceParser
{
    /** @return array{browser: string, browserVersion: string|null, os: string, osVersion: string|null, deviceType: string, deviceModel: string|null, engine: string|null, label: string, detailedLabel: string, fingerprint: string|null} */
    public function parse(?string $userAgent, ?string $deviceSignal = null): array
    {
        $ua = (string) $userAgent;
        $browser = $this->browser($ua);
        $browserVersion = $this->version($ua, $this->browserPattern($browser));
        $os = $this->os($ua);
        $osVersion = $this->osVersion($ua, $os);
        $deviceType = $this->deviceType($ua);
        $deviceModel = $this->deviceModel($ua, $os);
        $engine = $this->engine($ua);

        $label = trim($browser . ' · ' . $os);
        $parts = [$browser . ($browserVersion !== null && $browserVersion !== '' ? ' ' . $browserVersion : '')];
        $parts[] = $os . ($osVersion !== null && $osVersion !== '' ? ' ' . $osVersion : '');
        if ($deviceModel !== null && $deviceModel !== '') {
            $parts[] = $deviceModel;
        }

        return [
            'browser' => $browser,
            'browserVersion' => $browserVersion,
            'os' => $os,
            'osVersion' => $osVersion,
            'deviceType' => $deviceType,
            'deviceModel' => $deviceModel,
            'engine' => $engine,
            'label' => $label,
            'detailedLabel' => trim(implode(' · ', $parts)),
            'fingerprint' => $this->fingerprint($ua, $browser, $os, $deviceType, $deviceModel, $deviceSignal),
        ];
    }

    private function browser(string $ua): string
    {
        return match (true) {
            $ua === '' => 'Inconnu',
            str_contains($ua, 'Edg/') || str_contains($ua, 'EdgA/') || str_contains($ua, 'EdgiOS/') => 'Edge',
            str_contains($ua, 'OPR/') || str_contains($ua, 'Opera') => 'Opera',
            str_contains($ua, 'SamsungBrowser/') => 'Samsung Internet',
            str_contains($ua, 'Firefox/') || str_contains($ua, 'FxiOS/') => 'Firefox',
            str_contains($ua, 'Chrome/') || str_contains($ua, 'CriOS/') => 'Chrome',
            str_contains($ua, 'Safari/') => 'Safari',
            default => 'Inconnu',
        };
    }

    private function browserPattern(string $browser): string
    {
        return match ($browser) {
            'Edge' => '~Edg(?:e|A|iOS)?/([\d.]+)~i',
            'Opera' => '~(?:OPR|Opera)/([\d.]+)~i',
            'Samsung Internet' => '~SamsungBrowser/([\d.]+)~i',
            'Firefox' => '~(?:Firefox|FxiOS)/([\d.]+)~i',
            'Chrome' => '~(?:Chrome|CriOS)/([\d.]+)~i',
            'Safari' => '~Version/([\d.]+)~i',
            default => '',
        };
    }

    private function version(string $ua, string $pattern): ?string
    {
        if ($pattern === '' || preg_match($pattern, $ua, $match) !== 1) {
            return null;
        }

        return mb_substr($match[1], 0, 30);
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

    private function osVersion(string $ua, string $os): ?string
    {
        $pattern = match ($os) {
            'Windows' => '~Windows NT ([\d.]+)~',
            'Android' => '~Android[ /]([\d.]+)~',
            'iOS' => '~(?:OS |iPhone OS )(\d+[._]\d+(?:[._]\d+)?)~',
            'macOS' => '~Mac OS X (\d+[._]\d+(?:[._]\d+)?)~',
            default => '',
        };
        $version = $this->version($ua, $pattern);
        if ($version === null) {
            return null;
        }
        if ($os === 'Windows') {
            return match ($version) {
                '10.0' => '10/11',
                '6.3' => '8.1',
                '6.2' => '8',
                '6.1' => '7',
                default => $version,
            };
        }

        return str_replace('_', '.', $version);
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

    private function deviceModel(string $ua, string $os): ?string
    {
        // Android : le modèle est le segment qui suit "Android x; ".
        if ($os === 'Android' && preg_match('~Android[^;)]*;\s*([^;)]{2,60})~i', $ua, $match) === 1) {
            $model = trim($match[1]);
            if ($model !== '' && !str_starts_with(strtolower($model), 'wv')) {
                return mb_substr($model, 0, 120);
            }
        }
        foreach (['SM-' => 'Samsung ', 'Pixel ' => 'Pixel ', 'Redmi ' => 'Redmi ', 'OnePlus ' => 'OnePlus '] as $needle => $prefix) {
            $position = stripos($ua, $needle);
            if ($position !== false && preg_match('~' . preg_quote($needle, '~') . '([A-Za-z0-9 _-]{2,30})~i', substr($ua, $position), $match) === 1) {
                return mb_substr($prefix . trim($match[1]), 0, 120);
            }
        }
        if (str_contains($ua, 'iPhone')) {
            return 'iPhone';
        }
        if (str_contains($ua, 'iPad')) {
            return 'iPad';
        }
        if (str_contains($ua, 'iPod')) {
            return 'iPod';
        }

        return null;
    }

    private function engine(string $ua): ?string
    {
        return match (true) {
            str_contains($ua, 'Gecko/') && !str_contains($ua, 'like Gecko') => 'Gecko',
            str_contains($ua, 'AppleWebKit/') => 'WebKit',
            default => null,
        };
    }

    private function fingerprint(string $ua, string $browser, string $os, string $deviceType, ?string $model, ?string $deviceSignal): ?string
    {
        if ($ua === '') {
            return null;
        }
        // On normalise TOUJOURS le UA (versions retirées) pour qu'une mise à
        // jour du navigateur ne change pas l'empreinte. Le signal local apporte
        // l'entropie nécessaire pour distinguer deux machines au UA identique.
        $normalized = (string) preg_replace('~[\d.]+~', '', $ua);
        $normalized = strtolower((string) preg_replace('~\s+~', ' ', $normalized));

        return hash('sha256', implode('|', [
            trim($normalized),
            strtolower($browser),
            strtolower($os),
            $deviceType,
            strtolower((string) $model),
            $deviceSignal ?? '',
        ]));
    }
}
