<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Calendrier des consultations prénatales (CPN) selon le modèle OMS 2016
 * des 8 contacts.
 *
 * Chaque contact est exprimé en semaines d'aménorrhée (SA) : 12, 20, 26,
 * 30, 34, 36, 38 et 40 SA. La date attendue de chaque contact est dérivée
 * de la DDR (date des dernières règles) : DDR + 7 * SA jours. La 1re
 * consultation intervient avant 12 SA, les 5 derniers contacts au
 * troisième trimestre. Ce service est pur : aucune dépendance Doctrine.
 */
final class CalendrierPrenatal
{
    /** SA des 8 contacts OMS 2016, dans l'ordre. */
    public const CONTACTS_SA = [12, 20, 26, 30, 34, 36, 38, 40];

    /**
     * @return array<int, array{numero: int, sa: int, dateAttendue: \DateTimeImmutable}>
     */
    public static function contacts(\DateTimeImmutable $ddr): array
    {
        $contacts = [];
        foreach (self::CONTACTS_SA as $index => $sa) {
            $contacts[] = [
                'numero' => $index + 1,
                'sa' => $sa,
                'dateAttendue' => $ddr->modify('+' . ($sa * 7) . ' days'),
            ];
        }

        return $contacts;
    }
}
