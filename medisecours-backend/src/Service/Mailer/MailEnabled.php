<?php

declare(strict_types=1);

namespace App\Service\Mailer;

/**
 * Règle commune d'activation de l'envoi d'emails.
 *
 * - MAIL_ENABLED=1 (true/yes/on) → forcé actif.
 * - MAIL_ENABLED=0 (false/no/off) → forcé inactif.
 * - Sinon → auto-détection : actif si une clé Brevo ou Resend est présente,
 *   sinon inactif.
 */
final class MailEnabled
{
    public static function isEnabled(string $mailEnabledFlag, string $brevoApiKey, string $resendApiKey): bool
    {
        $flag = strtolower(trim($mailEnabledFlag));
        if (in_array($flag, ['1', 'true', 'yes', 'on'], true)) {
            return true;
        }
        if (in_array($flag, ['0', 'false', 'no', 'off'], true)) {
            return false;
        }

        return self::usable($brevoApiKey) || self::usable($resendApiKey);
    }

    private static function usable(string $key): bool
    {
        $candidate = strtolower(trim($key));
        if ($candidate === '' || strlen($candidate) < 16) {
            return false;
        }
        foreach (['<', '>', 'your-', 'changeme', 'example', 'placeholder'] as $needle) {
            if (str_contains($candidate, $needle)) {
                return false;
            }
        }

        return true;
    }
}
