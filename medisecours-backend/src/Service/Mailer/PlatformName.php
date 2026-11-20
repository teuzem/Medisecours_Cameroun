<?php

declare(strict_types=1);

namespace App\Service\Mailer;

/**
 * Évite les « MediSecours+ : MediSecours+ : » dans les objets d'emails et les
 * titres de notifications quand plusieurs couches ajoutent la marque.
 */
final class PlatformName
{
    /** Retire les occurrences de la marque en tête et en fin de chaîne. */
    public static function strip(string $text): string
    {
        $trimmed = trim($text);
        $cleaned = (string) preg_replace('/^(?:M[ée]diSecours\+?\s*:?\s*)+/iu', '', $trimmed);
        $cleaned = (string) preg_replace('/\s*[-·:]\s*M[ée]diSecours\+?\s*$/iu', '', $cleaned);
        $cleaned = (string) preg_replace('/\s+M[ée]diSecours\+?\s*$/iu', '', $cleaned);

        return trim($cleaned);
    }

    /** Garantit exactement une occurence de la marque en tête de chaîne. */
    public static function single(string $text): string
    {
        $cleaned = self::strip($text);

        return $cleaned !== '' ? 'MediSecours+ : ' . $cleaned : 'MediSecours+';
    }
}
