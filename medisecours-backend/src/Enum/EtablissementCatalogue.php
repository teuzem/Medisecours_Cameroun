<?php

declare(strict_types=1);

namespace App\Enum;

/**
 * Catalogue de référence des établissements de santé.
 *
 * Source unique pour la validation Doctrine, le moteur de recherche de la
 * carte et les formulaires frontend (GET /api/carte/catalogue). Les libellés
 * suivent la nomenclature utilisée par les cartes sanitaires nationales et
 * les recommandations OMS (hôpitaux, centres médicaux, centres de santé,
 * dispensaires, structures spécialisées).
 */
final class EtablissementCatalogue
{
    /** @var array<string, array{label: string, groupe: string}> */
    public const TYPES = [
        'hopital_general' => ['label' => 'Hôpital général', 'groupe' => 'hospitalier'],
        'hopital_central' => ['label' => 'Hôpital central', 'groupe' => 'hospitalier'],
        'hopital_regional' => ['label' => 'Hôpital régional', 'groupe' => 'hospitalier'],
        'hopital_de_district' => ['label' => 'Hôpital de district', 'groupe' => 'hospitalier'],
        'hopital' => ['label' => 'Hôpital', 'groupe' => 'hospitalier'],
        'chu' => ['label' => 'Centre hospitalier universitaire', 'groupe' => 'hospitalier'],
        'cma' => ['label' => 'Centre médical d’arrondissement', 'groupe' => 'ambulatoire'],
        'csi' => ['label' => 'Centre de santé intégré', 'groupe' => 'ambulatoire'],
        'dispensaire' => ['label' => 'Dispensaire', 'groupe' => 'ambulatoire'],
        'centre_de_sante' => ['label' => 'Centre de santé', 'groupe' => 'ambulatoire'],
        'poste_de_sante' => ['label' => 'Poste de santé', 'groupe' => 'ambulatoire'],
        'clinique_privee' => ['label' => 'Clinique privée', 'groupe' => 'prive'],
        'polyclinique' => ['label' => 'Polyclinique', 'groupe' => 'prive'],
        'cabinet_medical' => ['label' => 'Cabinet médical', 'groupe' => 'prive'],
        'centre_specialise' => ['label' => 'Centre spécialisé', 'groupe' => 'specialise'],
        'laboratoire' => ['label' => 'Laboratoire', 'groupe' => 'specialise'],
        'pharmacie' => ['label' => 'Pharmacie', 'groupe' => 'specialise'],
        'clinique_mobile' => ['label' => 'Clinique mobile', 'groupe' => 'specialise'],
        'autre' => ['label' => 'Autre structure de santé', 'groupe' => 'specialise'],
    ];

    /** Valeurs acceptées par le validateur Doctrine (constante, utilisable en attribut). */
    public const TYPES_VALUES = [
        'hopital_general', 'hopital_central', 'hopital_regional', 'hopital_de_district',
        'hopital', 'chu', 'cma', 'csi', 'dispensaire', 'centre_de_sante', 'poste_de_sante',
        'clinique_privee', 'polyclinique', 'cabinet_medical', 'centre_specialise',
        'laboratoire', 'pharmacie', 'clinique_mobile', 'autre',
    ];

    public const REGIONS = [
        'Adamaoua', 'Centre', 'Est', 'Extrême-Nord', 'Littoral',
        'Nord', 'Nord-Ouest', 'Ouest', 'Sud', 'Sud-Ouest',
    ];

    public const STATUTS = ['public', 'prive', 'associatif'];

    public const VERIFICATION = ['NON_VERIFIE', 'EN_COURS', 'VERIFIE'];

    /** @return array<string, array{label: string, groupe: string}> */
    public static function types(): array
    {
        return self::TYPES;
    }

    /** @return list<array{value: string, label: string, groupe: string}> */
    public static function typesAsList(): array
    {
        $list = [];
        foreach (self::TYPES as $value => $data) {
            $list[] = ['value' => $value, 'label' => $data['label'], 'groupe' => $data['groupe']];
        }

        return $list;
    }
}
