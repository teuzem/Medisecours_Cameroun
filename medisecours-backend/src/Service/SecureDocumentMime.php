<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Détection et normalisation du type des pièces justificatives.
 *
 * Le type déclaré par le navigateur n'est jamais une preuve : un SVG ou un
 * HTML peut être déclaré `image/png` puis exécuté s'il est servi en `inline`.
 * On s'appuie sur les octets réels et on renvoie toujours un MIME d'allowlist.
 */
final class SecureDocumentMime
{
    /** @var array<string, string> */
    private const ALLOWED = [
        'image/jpeg' => 'image/jpeg',
        'image/png' => 'image/png',
        'image/webp' => 'image/webp',
        'application/pdf' => 'application/pdf',
    ];

    /** Détecte le MIME réel à partir des octets. */
    public function detect(string $bytes): ?string
    {
        if ($bytes === '') {
            return null;
        }
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = strtolower(trim((string) $finfo->buffer($bytes)));
        if (isset(self::ALLOWED[$mime])) {
            return self::ALLOWED[$mime];
        }

        // Certains finfo renvoient `application/octet-stream` pour des WebP.
        if (str_starts_with($bytes, 'RIFF') && substr($bytes, 8, 4) === 'WEBP') {
            return 'image/webp';
        }
        if (str_starts_with($bytes, "\x89PNG\r\n\x1a\n")) {
            return 'image/png';
        }
        if (str_starts_with($bytes, "\xFF\xD8\xFF")) {
            return 'image/jpeg';
        }
        if (str_starts_with($bytes, '%PDF-')) {
            return 'application/pdf';
        }

        return null;
    }

    /**
     * Valide une data-URL et renvoie [octets, MIME canonique], ou null.
     *
     * @return array{0: string, 1: string}|null
     */
    public function decodeDataUrl(string $dataUrl): ?array
    {
        if (!preg_match('#^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$#s', trim($dataUrl), $m)) {
            return null;
        }
        $bytes = base64_decode($m[2], true);
        if ($bytes === false) {
            return null;
        }
        $detected = $this->detect($bytes);
        if ($detected === null) {
            return null;
        }

        return [$bytes, $detected];
    }

    /** Réécrit la data-URL avec le MIME canonique détecté. */
    public function normalizeDataUrl(string $dataUrl): ?string
    {
        $decoded = $this->decodeDataUrl($dataUrl);
        if ($decoded === null) {
            return null;
        }

        return 'data:' . $decoded[1] . ';base64,' . base64_encode($decoded[0]);
    }
}
