<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Entity\ConsultationPrenatale;
use App\Service\MaterniteAlerteService;
use PHPUnit\Framework\TestCase;

/**
 * Seuils cliniques du circuit de maternité (prééclampsie, RCIU, souffrance
 * fœtale, terme dépassé, RDV non honoré, CPON).
 */
final class MaterniteAlerteServiceTest extends TestCase
{
    private MaterniteAlerteService $service;

    protected function setUp(): void
    {
        $this->service = new MaterniteAlerteService();
    }

    /** @return list<string> */
    private static function codes(array $alertes): array
    {
        return array_map(static fn (array $alerte): string => $alerte['code'], $alertes);
    }

    public function testTensionNormaleSansAlerte(): void
    {
        $alertes = $this->service->analyserConsultationPrenatale(30, 30.0, 120, 80, null, null, null);
        self::assertSame([], $alertes);
    }

    public function testHtaIsoleeEstUneAlerteModeree(): void
    {
        $alertes = $this->service->analyserConsultationPrenatale(30, 30.0, 145, 92, null, null, null);
        self::assertContains(MaterniteAlerteService::CODE_HTA, self::codes($alertes));
        self::assertSame(MaterniteAlerteService::SEVERITE_ELEVE, $alertes[0]['severite']);
    }

    public function testPreeclampsieSiTensionSevere(): void
    {
        $alertes = $this->service->analyserConsultationPrenatale(32, 30.0, 165, 105, null, null, null);
        self::assertContains(MaterniteAlerteService::CODE_PREECLAMPSIE, self::codes($alertes));
        self::assertSame(MaterniteAlerteService::SEVERITE_CRITIQUE, $alertes[0]['severite']);
    }

    public function testPreeclampsieSiAlbuminuriePositive(): void
    {
        $alertes = $this->service->analyserConsultationPrenatale(30, 30.0, 145, 95, null, null, ConsultationPrenatale::ALBUMINURIE_POSITIVE);
        self::assertContains(MaterniteAlerteService::CODE_PREECLAMPSIE, self::codes($alertes));
    }

    public function testRciuDetecteApresVingtSa(): void
    {
        $alertes = $this->service->analyserConsultationPrenatale(30, 24.0, null, null, null, null, null);
        self::assertContains(MaterniteAlerteService::CODE_RCIU, self::codes($alertes));
    }

    public function testRciuIgnoreAvantVingtSa(): void
    {
        $alertes = $this->service->analyserConsultationPrenatale(18, 10.0, null, null, null, null, null);
        self::assertSame([], self::codes($alertes));
    }

    public function testBcfAnormalDeclencheUneAlerteCritique(): void
    {
        $bas = $this->service->analyserConsultationPrenatale(30, null, null, null, 95, null, null);
        $haut = $this->service->analyserConsultationPrenatale(30, null, null, null, 175, null, null);
        self::assertContains(MaterniteAlerteService::CODE_BCF, self::codes($bas));
        self::assertContains(MaterniteAlerteService::CODE_BCF, self::codes($haut));
        self::assertSame(MaterniteAlerteService::SEVERITE_CRITIQUE, $bas[0]['severite']);
    }

    public function testMouvementsActifsAbsentsApres24Sa(): void
    {
        $alertes = $this->service->analyserConsultationPrenatale(28, null, null, null, null, false, null);
        self::assertContains(MaterniteAlerteService::CODE_MAF, self::codes($alertes));

        $avant = $this->service->analyserConsultationPrenatale(22, null, null, null, null, false, null);
        self::assertSame([], self::codes($avant));
    }

    public function testTermeDepasse(): void
    {
        self::assertNotEmpty($this->service->termeDepasse('SUIVI', 42));
        self::assertSame([], $this->service->termeDepasse('SUIVI', 41));
        self::assertSame([], $this->service->termeDepasse('ACCOUCHEE', 43));
    }

    public function testRendezVousNonHonore(): void
    {
        $today = new \DateTimeImmutable('2026-11-20 00:00:00');
        $passes = new \DateTimeImmutable('2026-11-10 00:00:00');
        $futur = new \DateTimeImmutable('2026-11-30 00:00:00');

        self::assertNotEmpty($this->service->rendezVousNonHonore($passes, $today));
        self::assertSame([], $this->service->rendezVousNonHonore($futur, $today));
        self::assertSame([], $this->service->rendezVousNonHonore(null, $today));
    }

    public function testPostnatalPertesAbondantesSontCritiques(): void
    {
        $alertes = $this->service->analyserPostnatale(37.2, 'ABONDANT', 'BONNE');
        self::assertContains(MaterniteAlerteService::CODE_PERTES_ABONDANTES, self::codes($alertes));
        self::assertSame(MaterniteAlerteService::SEVERITE_CRITIQUE, $alertes[0]['severite']);
    }

    public function testPostnatalFievreEtAtonie(): void
    {
        $alertes = $this->service->analyserPostnatale(38.5, 'NORMAL', 'MOLLE');
        self::assertContains(MaterniteAlerteService::CODE_FIEVRE, self::codes($alertes));
        self::assertContains(MaterniteAlerteService::CODE_ATONIE_UTERINE, self::codes($alertes));

        $severe = $this->service->analyserPostnatale(39.3, null, null);
        $severite = $severe[0]['severite'];
        self::assertSame(MaterniteAlerteService::SEVERITE_CRITIQUE, $severite);
    }

    public function testPostnatalRas(): void
    {
        self::assertSame([], $this->service->analyserPostnatale(36.8, 'NORMAL', 'BONNE'));
    }
}
