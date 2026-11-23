<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Service\EmailVerificationService;
use App\Service\MedecinVerificationService;
use App\Service\NotificationService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/** Les contrôles de format d'un numéro à l'Ordre sont déterministes et testés seuls. */
final class MedecinVerificationNumberTest extends TestCase
{
    private static function service(): MedecinVerificationService
    {
        $em = self::createStub(EntityManagerInterface::class);

        return new MedecinVerificationService(
            $em,
            new NotificationService($em),
            self::createStub(EmailVerificationService::class),
        );
    }

    public static function donneesNumero(): array
    {
        return [
            'numéro définitif' => ['1234/2024', true, '1234/2024', false, false],
            'numéro à trois chiffres' => ['123/2019', true, '123/2019', false, false],
            'numéro provisoire' => ['P4567/2023', true, 'P4567/2023', true, false],
            'numéro avec tirets' => ['12-34/2020', true, '1234/2020', false, true],
            'espace après le séparateur' => ['1 234 / 2020', false, null, false, false],
            'année 1950 acceptée par le format' => ['1234/1950', true, '1234/1950', false, false],
            'année trop éloignée' => ['1234/2099', false, null, false, false],
            'séparateur absent' => ['1234 2024', false, null, false, false],
            'lettres dans la racine' => ['ABCD/2024', false, null, false, false],
            'racine trop longue' => ['123456789/2024', false, null, false, false],
        ];
    }

    /**
     * @dataProvider donneesNumero
     */
    public function testControleFormat(
        string $saisie,
        bool $valideAttendu,
        ?string $normaliseAttendu,
        bool $avertissementProvisoire,
        bool $avertissementTiret,
    ): void {
        $resultat = self::service()->checkNumber($saisie);

        self::assertSame($valideAttendu, $resultat['valid']);
        self::assertSame($normaliseAttendu, $resultat['normalized']);
        self::assertSame($avertissementProvisoire, in_array('Numéro provisoire : confirmation humaine obligatoire.', $resultat['warnings'], true));
        self::assertSame($avertissementTiret, in_array('Numéro comportant des tirets : confirmation humaine obligatoire.', $resultat['warnings'], true));
    }
}
