<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Chiffrement authentifié AES-256-GCM des secrets TOTP au repos.
 * Format du payload : base64( iv[12] || tag[16] || ciphertext ).
 * La clé vient de MFA_ENCRYPTION_KEY (64 caractères hex) ; à défaut elle est
 * dérivée de manière déterministe (APP_SECRET, sinon JWT_PASSPHRASE) pour que
 * les environnements minimal-setup restent fonctionnels sans nouvelle variable.
 */
final class SecurityCryptoService
{
    private string $key;

    public function __construct(
        string $mfaEncryptionKey = '',
        string $appSecret = '',
        string $jwtPassphrase = '',
    ) {
        $mfaEncryptionKey = (string) $mfaEncryptionKey;
        $appSecret = (string) $appSecret;
        $jwtPassphrase = (string) $jwtPassphrase;
        $candidate = trim($mfaEncryptionKey);
        if ($candidate !== '' && ctype_xdigit($candidate) && strlen($candidate) === 64) {
            $raw = hex2bin($candidate);
            if ($raw !== false) {
                $this->key = $raw;

                return;
            }
        }
        $material = $appSecret !== '' ? $appSecret : ($jwtPassphrase !== '' ? $jwtPassphrase : 'medisecours');
        $this->key = hash('sha256', 'medisecours-mfa|' . $material, true);
    }

    public function encrypt(string $plain): string
    {
        $iv = random_bytes(12);
        $tag = '';
        $ciphertext = openssl_encrypt($plain, 'aes-256-gcm', $this->key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($ciphertext === false) {
            throw new \RuntimeException('Le chiffrement du secret MFA a échoué.');
        }

        return base64_encode($iv . $tag . $ciphertext);
    }

    public function decrypt(string $payload): string
    {
        $raw = base64_decode($payload, true);
        if ($raw === false || strlen($raw) < 29) {
            throw new \RuntimeException('Le secret MFA stocké est illisible.');
        }
        $iv = substr($raw, 0, 12);
        $tag = substr($raw, 12, 16);
        $ciphertext = substr($raw, 28);
        $plain = openssl_decrypt($ciphertext, 'aes-256-gcm', $this->key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($plain === false) {
            throw new \RuntimeException('Le secret MFA stocké est illisible.');
        }

        return $plain;
    }
}
