<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Génération de fichiers iCalendar (RFC 5545) : événement unique et flux
 * d'abonnement (VCALENDAR).
 *
 * Les rappels MediSecours (CPN, CPON, vaccinations) sont insérables dans
 * Google Agenda en un clic depuis la plateforme (lien render?action=TEMPLATE)
 * ou visibles en permanence via le flux /api/agenda/feed.ics souscrit depuis
 * Google Agenda, Apple Calendar ou Outlook ("Autres calendriers > À partir de
 * l'URL"). Les alarmes (VALARM) déclenchent une alerte 1 jour avant et 2
 * heures avant chaque rendez-vous.
 */
final class IcsService
{
    private const PRODID = '-//MediSecours//Rappels sante//FR';

    /** Construit une DATE-TIME UTC au format iCalendar (YYYYMMDDTHHMMSSZ). */
    public static function utc(\DateTimeImmutable $date): string
    {
        return $date->setTimezone(new \DateTimeZone('UTC'))->format('Ymd\THis\Z');
    }

    /** Échappe un texte selon RFC 5545 §3.3.11. */
    public static function escapeText(string $text): string
    {
        $text = str_replace('\\', '\\\\', $text);
        $text = str_replace([';', ','], ['\\;', '\\,'], $text);
        $text = str_replace(["\r\n", "\r", "\n"], '\\n', $text);

        return $text;
    }

    /** Découpe une ligne en lignes de 75 octets max (RFC 5545 §3.1). */
    public static function foldLine(string $line): string
    {
        $bytes = $line;
        if (strlen($bytes) <= 75) {
            return $line;
        }
        $result = '';
        while (strlen($bytes) > 75) {
            // Ne pas couper au milieu d'une séquence UTF-8.
            $cut = 75;
            while ($cut > 0 && (ord($bytes[$cut]) & 0xC0) === 0x80) {
                $cut--;
            }
            $result .= substr($bytes, 0, $cut) . "\r\n ";
            $bytes = substr($bytes, $cut);
        }
        $result .= $bytes;

        return $result;
    }

    /**
     * @param array{uid:string, summary:string, description:string, start:\DateTimeImmutable, end:\DateTimeImmutable, location?:?string, url?:?string} $event
     */
    public static function vevent(array $event, string $now): string
    {
        $lines = ['BEGIN:VEVENT'];
        $lines[] = 'UID:' . self::escapeText($event['uid']);
        $lines[] = 'DTSTAMP:' . $now;
        $lines[] = 'DTSTART:' . self::utc($event['start']);
        $lines[] = 'DTEND:' . self::utc($event['end']);
        $lines[] = 'SUMMARY:' . self::escapeText($event['summary']);
        $lines[] = 'DESCRIPTION:' . self::escapeText($event['description']);
        if (!empty($event['location'])) {
            $lines[] = 'LOCATION:' . self::escapeText((string) $event['location']);
        }
        if (!empty($event['url'])) {
            $lines[] = 'URL:' . self::escapeText((string) $event['url']);
        }
        $lines[] = 'STATUS:CONFIRMED';
        $lines[] = 'BEGIN:VALARM';
        $lines[] = 'ACTION:DISPLAY';
        $lines[] = 'DESCRIPTION:' . self::escapeText($event['summary']);
        $lines[] = 'TRIGGER:-P1D';
        $lines[] = 'END:VALARM';
        $lines[] = 'BEGIN:VALARM';
        $lines[] = 'ACTION:DISPLAY';
        $lines[] = 'DESCRIPTION:' . self::escapeText($event['summary']);
        $lines[] = 'TRIGGER:-PT2H';
        $lines[] = 'END:VALARM';
        $lines[] = 'END:VEVENT';

        return implode("\r\n", array_map([self::class, 'foldLine'], $lines)) . "\r\n";
    }

    /**
     * @param array<int, array{uid:string, summary:string, description:string, start:\DateTimeImmutable, end:\DateTimeImmutable, location?:?string, url?:?string}> $events
     */
    public static function calendar(array $events, string $calendarName, string $timezone = 'Africa/Douala'): string
    {
        $now = gmdate('Ymd\THis\Z');
        $out = "BEGIN:VCALENDAR\r\n"
            . "VERSION:2.0\r\n"
            . "PRODID:" . self::PRODID . "\r\n"
            . "CALSCALE:GREGORIAN\r\n"
            . "METHOD:PUBLISH\r\n"
            . "X-WR-CALNAME:" . self::escapeText($calendarName) . "\r\n"
            . "X-WR-TIMEZONE:" . $timezone . "\r\n"
            . "REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n"
            . "X-PUBLISHED-TTL:PT1H\r\n";
        foreach ($events as $event) {
            $out .= self::vevent($event, $now);
        }
        $out .= "END:VCALENDAR\r\n";

        return $out;
    }

    /**
     * Lien "Ajouter à Google Agenda" (pré-remplit le brouillon d'événement).
     *
     * @param \DateTimeImmutable $start début en heure locale de Douala
     * @param \DateTimeImmutable $end fin (par défaut +1h)
     */
    public static function googleCalendarUrl(
        string $summary,
        \DateTimeImmutable $start,
        \DateTimeImmutable $end,
        string $description = '',
        string $location = '',
    ): string {
        $douala = new \DateTimeZone('Africa/Douala');
        $startLocal = $start->setTimezone($douala);
        $endLocal = $end->setTimezone($douala);

        $params = [
            'action' => 'TEMPLATE',
            'text' => $summary,
            'dates' => $startLocal->format('Ymd\THis') . '/' . $endLocal->format('Ymd\THis'),
            'ctz' => 'Africa/Douala',
            'details' => $description,
            'location' => $location,
        ];

        return 'https://calendar.google.com/calendar/render?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
    }
}
