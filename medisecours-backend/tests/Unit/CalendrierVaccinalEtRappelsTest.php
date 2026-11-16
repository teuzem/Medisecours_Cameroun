<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Service\CalendrierPrenatal;
use App\Service\IcsService;
use App\Service\VaccinationSchedule;
use PHPUnit\Framework\TestCase;

/**
 * Calendriers EPI Cameroun et ANC OMS 2016 : bornes de génération, dates
 * attendues, format iCalendar et liens Google Agenda.
 */
final class CalendrierVaccinalEtRappelsTest extends TestCase
{
    public function testCatalogueEpiCamerounCouvreLesContactsClés(): void
    {
        $codes = array_column(VaccinationSchedule::CATALOGUE, 'code');

        // Naissance : BCG, OPV-0, hépatite B (dose naissance).
        self::assertContains('BCG', $codes);
        self::assertContains('OPV0', $codes);
        self::assertContains('HEPB0', $codes);

        // 6, 10, 14 semaines : pentavalent, pneumocoque, polio, rotavirus, IPV.
        self::assertContains('PENTA1', $codes);
        self::assertContains('PENTA2', $codes);
        self::assertContains('PENTA3', $codes);
        self::assertContains('PCV1', $codes);
        self::assertContains('OPV1', $codes);
        self::assertContains('ROTA1', $codes);
        self::assertContains('IPV1', $codes);

        // 9 mois : rougeole + fièvre jaune.
        self::assertContains('VAR1', $codes);
        self::assertContains('VAA1', $codes);
    }

    public function testChaqueDoseAUneDatePrévueCohérente(): void
    {
        $naissance = new \DateTimeImmutable('2026-09-10 00:00:00');

        foreach (VaccinationSchedule::CATALOGUE as $entree) {
            $datePrevue = VaccinationSchedule::datePrevue($naissance, $entree['ageJours']);
            $attendue = $naissance->modify('+' . $entree['ageJours'] . ' days');
            self::assertSame($attendue->format('Y-m-d'), $datePrevue->format('Y-m-d'), 'Date prévue incohérente pour ' . $entree['code']);
            self::assertGreaterThanOrEqual($naissance, $datePrevue);
        }
    }

    public function testDatesPrevuesNaissanceEtNineMonths(): void
    {
        $naissance = new \DateTimeImmutable('2026-01-01 00:00:00');

        $bcg = VaccinationSchedule::datePrevue($naissance, 0);
        self::assertSame('2026-01-01', $bcg->format('Y-m-d'));

        $var1 = VaccinationSchedule::datePrevue($naissance, 274);
        self::assertSame('2026-10-02', $var1->format('Y-m-d'));
    }

    public function testContactsAncOms2016(): void
    {
        $ddr = new \DateTimeImmutable('2026-01-01 00:00:00');
        $contacts = CalendrierPrenatal::contacts($ddr);

        self::assertCount(8, $contacts);
        self::assertSame([12, 20, 26, 30, 34, 36, 38, 40], array_column($contacts, 'sa'));

        // 1er contact attendu : DDR + 84 jours (12 SA).
        self::assertSame('2026-03-26', $contacts[0]['dateAttendue']->format('Y-m-d'));
        // 8e contact : DDR + 280 jours (40 SA).
        self::assertSame('2026-10-08', $contacts[7]['dateAttendue']->format('Y-m-d'));
        // Numérotation 1 à 8.
        self::assertSame(range(1, 8), array_column($contacts, 'numero'));
    }

    public function testIcsCalendarStructureEtAlarmes(): void
    {
        $start = new \DateTimeImmutable('2026-12-01 09:00:00', new \DateTimeZone('Africa/Douala'));
        $ics = IcsService::calendar([[
            'uid' => 'test-uid-1@medisecours.cm',
            'summary' => 'Vaccin : Test',
            'description' => 'Dose de test',
            'start' => $start,
            'end' => $start->modify('+1 hour'),
            'location' => 'Centre de santé',
            'url' => 'https://example.test/patient/vaccination-enfant',
        ]], 'MediSecours - Rappels santé');

        self::assertStringContainsString('BEGIN:VCALENDAR', $ics);
        self::assertStringContainsString('BEGIN:VEVENT', $ics);
        self::assertStringContainsString('SUMMARY:Vaccin : Test', $ics);
        self::assertStringContainsString('TRIGGER:-P1D', $ics);
        self::assertStringContainsString('END:VCALENDAR', $ics);
        // CRLF requis par la RFC 5545.
        self::assertStringContainsString("\r\n", $ics);
    }

    public function testIcsEscapeText(): void
    {
        self::assertSame('a\\,b', IcsService::escapeText('a,b'));
        self::assertSame('a\\;b', IcsService::escapeText('a;b'));
        self::assertSame('ligne1\\nligne2', IcsService::escapeText("ligne1\nligne2"));
    }

    public function testGoogleCalendarUrlContientDatesEtCtz(): void
    {
        $start = new \DateTimeImmutable('2026-12-01 09:00:00', new \DateTimeZone('Africa/Douala'));
        $url = IcsService::googleCalendarUrl('Rappel test', $start, $start->modify('+1 hour'), 'Détails', 'Centre');

        self::assertStringStartsWith('https://calendar.google.com/calendar/render?', $url);
        self::assertStringContainsString('action=TEMPLATE', $url);
        self::assertStringContainsString('dates=20261201T090000%2F20261201T100000', $url);
        self::assertStringContainsString('ctz=Africa%2FDouala', $url);
    }
}
