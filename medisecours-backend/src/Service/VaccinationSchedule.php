<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Calendrier national de vaccination EPI Cameroun, aligné sur les
 * recommandations OMS.
 *
 * Sources : PEV Cameroun (MINSANTE), calendrier de vaccination du Centre
 * Pasteur du Cameroun, OMS/UNICEF WUENIC 2026, WHO routine immunization
 * schedule (table 2). Les âges sont exprimés en jours à partir de la
 * naissance :
 *
 *  - Naissance       : BCG (intradermique), OPV-0 (oral), hépatite B naissance
 *  - 6 semaines (42 j)  : pentavalent DTC-HepB-Hib 1, Pneumo 13-1, OPV-1, Rotavirus 1
 *  - 10 semaines (70 j) : pentavalent 2, Pneumo 13-2, OPV-2, Rotavirus 2
 *  - 14 semaines (98 j) : pentavalent 3, Pneumo 13-3, OPV-3, IPV
 *  - 6 mois (182 j)     : vitamine A (dose 1)
 *  - 9 mois (274 j)     : rougeole (VAR-1), fièvre jaune (VAA)
 *  - 12 mois (365 j)    : vitamine A (dose 2)
 *  - 18 mois (548 j)    : rougeole (VAR-2, rappel), vitamine A (dose 3)
 *
 * Ce service est pur : il calcule les dates prévues à partir de la date de
 * naissance, sans accéder à la base.
 */
final class VaccinationSchedule
{
    /** PEV EPI Cameroun : code, libellé, âge en jours, libellé d'âge. */
    public const CATALOGUE = [
        ['code' => 'BCG',     'label' => 'BCG (tuberculose)',                        'ageJours' => 0,   'ageLabel' => 'Naissance'],
        ['code' => 'OPV0',    'label' => 'Polio oral dose 0 (OPV-0)',                'ageJours' => 0,   'ageLabel' => 'Naissance'],
        ['code' => 'HEPB0',   'label' => 'Hépatite B (dose naissance)',              'ageJours' => 0,   'ageLabel' => 'Naissance'],

        ['code' => 'PENTA1',  'label' => 'DTC-HepB-Hib 1 (pentavalent)',             'ageJours' => 42,  'ageLabel' => '6 semaines'],
        ['code' => 'PCV1',    'label' => 'Pneumocoque 13 (dose 1)',                  'ageJours' => 42,  'ageLabel' => '6 semaines'],
        ['code' => 'OPV1',    'label' => 'Polio oral (OPV-1)',                       'ageJours' => 42,  'ageLabel' => '6 semaines'],
        ['code' => 'ROTA1',   'label' => 'Rotavirus (dose 1)',                       'ageJours' => 42,  'ageLabel' => '6 semaines'],

        ['code' => 'PENTA2',  'label' => 'DTC-HepB-Hib 2 (pentavalent)',             'ageJours' => 70,  'ageLabel' => '10 semaines'],
        ['code' => 'PCV2',    'label' => 'Pneumocoque 13 (dose 2)',                  'ageJours' => 70,  'ageLabel' => '10 semaines'],
        ['code' => 'OPV2',    'label' => 'Polio oral (OPV-2)',                       'ageJours' => 70,  'ageLabel' => '10 semaines'],
        ['code' => 'ROTA2',   'label' => 'Rotavirus (dose 2)',                       'ageJours' => 70,  'ageLabel' => '10 semaines'],

        ['code' => 'PENTA3',  'label' => 'DTC-HepB-Hib 3 (pentavalent)',             'ageJours' => 98,  'ageLabel' => '14 semaines'],
        ['code' => 'PCV3',    'label' => 'Pneumocoque 13 (dose 3)',                  'ageJours' => 98,  'ageLabel' => '14 semaines'],
        ['code' => 'OPV3',    'label' => 'Polio oral (OPV-3)',                       'ageJours' => 98,  'ageLabel' => '14 semaines'],
        ['code' => 'IPV1',    'label' => 'Polio injectable (IPV)',                   'ageJours' => 98,  'ageLabel' => '14 semaines'],

        ['code' => 'VIT_A1',  'label' => 'Vitamine A (dose 1)',                      'ageJours' => 182, 'ageLabel' => '6 mois'],
        ['code' => 'VAR1',    'label' => 'Rougeole (VAR-1)',                         'ageJours' => 274, 'ageLabel' => '9 mois'],
        ['code' => 'VAA1',    'label' => 'Fièvre jaune (VAA)',                       'ageJours' => 274, 'ageLabel' => '9 mois'],
        ['code' => 'VIT_A2',  'label' => 'Vitamine A (dose 2)',                      'ageJours' => 365, 'ageLabel' => '12 mois'],
        ['code' => 'VAR2',    'label' => 'Rougeole (VAR-2, rappel)',                 'ageJours' => 548, 'ageLabel' => '18 mois'],
        ['code' => 'VIT_A3',  'label' => 'Vitamine A (dose 3)',                      'ageJours' => 548, 'ageLabel' => '18 mois'],
    ];

    /**
     * Date prévue pour une dose, à partir de la date de naissance.
     */
    public static function datePrevue(\DateTimeImmutable $dateNaissance, int $ageJours): \DateTimeImmutable
    {
        return $dateNaissance->modify('+' . $ageJours . ' days');
    }
}
