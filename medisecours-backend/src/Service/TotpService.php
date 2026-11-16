<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Implémentation autonome de RFC 6238 (TOTP, SHA-1, 6 chiffres, pas de 30s),
 * compatible avec Google Authenticator, Microsoft Authenticator et Authy.
 * Aucun code n'est conservé en mémoire au-delà de la vérification.
 */
final class TotpService
{
    private const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    public function generateSecret(int $bytes = 20): string
    {
        return $this->base32Encode(random_bytes($bytes));
    }

    public function provisioningUri(string $issuer, string $accountName, string $secret): string
    {
        $label = rawurlencode($issuer . ':' . $accountName);

        return sprintf(
            'otpauth://totp/%s?secret=%s&issuer=%s&algorithm=SHA1&digits=6&period=30',
            $label,
            $secret,
            rawurlencode($issuer)
        );
    }

    /**
     * Vérifie un code à 6 chiffres. Retourne le compteur consommé, ou null.
     * $afterCounter empêche la réutilisation d'une tranche déjà validée.
     */
    public function verify(string $secret, string $code, int $window = 1, ?int $afterCounter = null): ?int
    {
        $code = preg_replace('/\s+/', '', $code) ?? '';
        if (!preg_match('/^\d{6}$/', $code)) {
            return null;
        }

        try {
            $key = $this->base32Decode($secret);
        } catch (\InvalidArgumentException) {
            return null;
        }

        $counter = intdiv(time(), 30);
        for ($offset = -$window; $offset <= $window; $offset++) {
            $slot = $counter + $offset;
            if ($slot < 0) {
                continue;
            }
            if ($afterCounter !== null && $slot <= $afterCounter) {
                continue;
            }
            if (hash_equals($this->hotp($key, $slot), $code)) {
                return $slot;
            }
        }

        return null;
    }

    private function hotp(string $key, int $counter): string
    {
        $binaryCounter = pack('N*', 0) . pack('N*', $counter);
        $hash = hash_hmac('sha1', $binaryCounter, $key, true);
        $offset = ord($hash[19]) & 0x0F;
        $value = (
            ((ord($hash[$offset]) & 0x7F) << 24)
            | ((ord($hash[$offset + 1]) & 0xFF) << 16)
            | ((ord($hash[$offset + 2]) & 0xFF) << 8)
            | (ord($hash[$offset + 3]) & 0xFF)
        ) % 1_000_000;

        return str_pad((string) $value, 6, '0', STR_PAD_LEFT);
    }

    private function base32Encode(string $binary): string
    {
        $output = '';
        $buffer = 0;
        $bitsLeft = 0;
        foreach (str_split($binary) as $char) {
            $buffer = ($buffer << 8) | ord($char);
            $bitsLeft += 8;
            while ($bitsLeft >= 5) {
                $output .= self::BASE32_ALPHABET[($buffer >> ($bitsLeft - 5)) & 31];
                $bitsLeft -= 5;
            }
        }
        if ($bitsLeft > 0) {
            $output .= self::BASE32_ALPHABET[($buffer << (5 - $bitsLeft)) & 31];
        }

        return $output;
    }

    private function base32Decode(string $base32): string
    {
        $base32 = strtoupper(preg_replace('/[\s=-]+/', '', $base32) ?? '');
        if ($base32 === '' || preg_match('/[^A-Z2-7]/', $base32)) {
            throw new \InvalidArgumentException('Secret base32 invalide.');
        }

        $buffer = 0;
        $bitsLeft = 0;
        $output = '';
        foreach (str_split($base32) as $char) {
            $bits = strpos(self::BASE32_ALPHABET, $char);
            if ($bits === false) {
                throw new \InvalidArgumentException('Secret base32 invalide.');
            }
            $buffer = ($buffer << 5) | $bits;
            $bitsLeft += 5;
            if ($bitsLeft >= 8) {
                $output .= chr(($buffer >> ($bitsLeft - 8)) & 0xFF);
                $bitsLeft -= 8;
            }
        }

        return $output;
    }
}
