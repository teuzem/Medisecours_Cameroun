<?php

declare(strict_types=1);

namespace App\Service\Mailer;

use App\Entity\User;

/**
 * Salutation polie adaptée au moment de la journée au Cameroun
 * (fuseau horaire Africa/Douala) et au profil de la personne
 * (civilité si elle est renseignée un jour sur son compte) :
 *
 *   05:00–11:59 → Bonjour       (matin)
 *   12:00–17:59 → Bon après-midi (midi / après-midi)
 *   18:00–04:59 → Bonsoir       (soir et nuit)
 *
 * suivi de « Madame » ou « Monsieur » et du nom si disponible.
 *
 * Exemples : « Bonjour Madame Aïssatou Bello », « Bon après-midi Madame »,
 * « Bonsoir Aïssatou », « Bonjour ».
 */
final class Greeting
{
    /** Salutation complète en HTML (nom en gras), prête à insérer dans un gabarit. */
    public static function html(?User $user, ?\DateTimeImmutable $now = null): string
    {
        return EmailBrand::strong(EmailBrand::escape(self::for($user, $now)));
    }

    /** Salutation complète, sans virgule finale (le gabarit l'ajoute). */
    public static function for(?User $user, ?\DateTimeImmutable $now = null): string
    {
        $salutation = self::salutation($now);
        $civility = self::civilityOf($user);
        $name = self::nameOf($user);

        if ($civility !== null && $name !== null) {
            return $salutation . ' ' . $civility . ' ' . $name;
        }
        if ($civility !== null) {
            return $salutation . ' ' . $civility;
        }
        if ($name !== null) {
            return $salutation . ' ' . $name;
        }

        return $salutation;
    }

    /**
     * Salutation selon l'heure locale à Douala.
     * Matin 05:00–11:59, midi/après-midi 12:00–17:59, soir 18:00–04:59.
     */
    public static function salutation(?\DateTimeImmutable $now = null): string
    {
        $now = $now ?? new \DateTimeImmutable('now', new \DateTimeZone('Africa/Douala'));
        $hour = (int) $now->format('G');

        if ($hour >= 5 && $hour < 12) {
            return 'Bonjour';
        }
        if ($hour >= 12 && $hour < 18) {
            return 'Bon après-midi';
        }

        return 'Bonsoir';
    }

    /** Civilité déduite du profil si un champ de sexe/genre est disponible. */
    private static function civilityOf(?User $user): ?string
    {
        if (!$user instanceof User) {
            return null;
        }
        foreach (['getCivilite', 'getCivility', 'getGenre', 'getSexe', 'getGender'] as $method) {
            if (!method_exists($user, $method)) {
                continue;
            }
            try {
                $value = strtolower(trim((string) $user->{$method}()));
            } catch (\Throwable) {
                continue;
            }
            if ($value === '') {
                continue;
            }
            if (in_array($value, ['f', 'femme', 'female', 'féminin', 'feminin', 'mme', 'madame', 'mrs', 'ms'], true)) {
                return 'Madame';
            }
            if (in_array($value, ['m', 'h', 'homme', 'male', 'masculin', 'mr', 'monsieur'], true)) {
                return 'Monsieur';
            }
        }

        return null;
    }

    private static function nameOf(?User $user): ?string
    {
        if (!$user instanceof User) {
            return null;
        }
        $prenom = self::cleanName($user->getPrenom());
        $nom = self::cleanName($user->getNom());

        if ($prenom !== null && $nom !== null) {
            return $prenom . ' ' . $nom;
        }
        // Sans nom de famille, on interpelle uniquement par le prénom : jamais
        // de « Inconnu » dans une salutation.
        return $prenom ?? $nom;
    }

    /** Nettoie un champ de nom et ignore les valeurs génériques « Inconnu ». */
    private static function cleanName(mixed $value): ?string
    {
        $name = trim((string) ($value ?? ''));
        if ($name === '') {
            return null;
        }
        $normalized = mb_strtolower($name);
        if (in_array($normalized, ['inconnu', 'inconnue', 'unknown', 'n/a', 'na', '-', '--', 'null'], true)) {
            return null;
        }
        // « Cammermarket Inconnu » : on retire le suffixe générique.
        $name = trim((string) preg_replace('~\s+(?:inconnu|inconnue|unknown)$~iu', '', $name));

        return $name !== '' ? $name : null;
    }
}
