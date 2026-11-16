<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Entity\ActeNursing;
use App\Entity\Grossesse;
use App\Entity\VisitePostnatale;
use PHPUnit\Framework\TestCase;

/**
 * Entités du approfondissement maternité / nursing : constantes typées et
 * bornes de saisie ( Apgar, VAT, SP, types de CPON et de nursing ).
 */
final class NursingAndPostnatalTest extends TestCase
{
    public function testActeNursingAccepteLesTypesConnus(): void
    {
        $acte = new ActeNursing();
        $acte->setType(ActeNursing::TYPE_TOILETTE_COMPLETE);
        self::assertSame(ActeNursing::TYPE_TOILETTE_COMPLETE, $acte->getType());

        $acte->setType('NIMPORTQUOI');
        self::assertSame(ActeNursing::TYPE_TRANSMISSION, $acte->getType(), 'un type inconnu retombe sur TRANSMISSION');
    }

    public function testTypesDeNursingSontComplets(): void
    {
        self::assertContains(ActeNursing::TYPE_TOILETTE_COMPLETE, ActeNursing::TYPES);
        self::assertContains(ActeNursing::TYPE_AIDE_ALIMENTATION, ActeNursing::TYPES);
        self::assertContains(ActeNursing::TYPE_AIDE_HYDRATATION, ActeNursing::TYPES);
        self::assertContains(ActeNursing::TYPE_MOBILISATION, ActeNursing::TYPES);
        self::assertContains(ActeNursing::TYPE_PREVENTION_ESCARRE, ActeNursing::TYPES);
        self::assertContains(ActeNursing::TYPE_SURVEILLANCE_ELIMINATION, ActeNursing::TYPES);
        self::assertContains(ActeNursing::TYPE_TRANSMISSION, ActeNursing::TYPES);
    }

    public function testVisitePostnataleEcheancesOms(): void
    {
        self::assertSame(['POST_J2', 'POST_J7', 'POST_J42', 'POST_J180'], VisitePostnatale::TYPES);

        $visite = new VisitePostnatale();
        $visite->setTypeEcheance('POST_J42');
        self::assertSame('POST_J42', $visite->getTypeEcheance());

        $visite->setTypeEcheance('POST_J4000');
        self::assertSame(VisitePostnatale::TYPE_J2, $visite->getTypeEcheance());
    }

    public function testGrossesseBorneLesSaisiesNouveauNe(): void
    {
        $grossesse = new Grossesse();
        $grossesse->setApgarUn(12);
        self::assertSame(10, $grossesse->getApgarUn());
        $grossesse->setApgarUn(-3);
        self::assertSame(0, $grossesse->getApgarUn());

        $grossesse->setSexeNouveauNe('m');
        self::assertSame('M', $grossesse->getSexeNouveauNe());
        $grossesse->setSexeNouveauNe('X');
        self::assertNull($grossesse->getSexeNouveauNe());
    }
}
