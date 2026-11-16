<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Alertes cliniques du circuit de maternité (sage-femme).
 *
 * Les calculs sont extraits du contrôleur pour rester testables unitairement
 * (aucune dépendance à la base ni à Doctrine). Les seuils suivent les
 * recommandations OMS / MINSANTE :
 *
 *  - prééclampsie : TAS ≥ 140 ou TAD ≥ 90, gravité si TAS ≥ 160 ou TAD ≥ 110
 *    ou albuminurie positive (protéinurie) - référence immédiate ;
 *  - restriction de croissance intra-utérine (RCIU) : HU < SA - 4 après 20 SA ;
 *  - souffrance fœtale : BCF < 110 ou > 160 bpm, mouvements actifs absents
 *    après 24 SA ;
 *  - terme dépassé : SA ≥ 42 sans accouchement - décision de déclenchement ;
 *  - RDV non honoré : dernier prochain rendez-vous dépassé sans nouvelle CPN ;
 *  - postnatal : fièvre ≥ 38, pertes abondantes, atonie utérine.
 */
final class MaterniteAlerteService
{
    public const CODE_PREECLAMPSIE = 'PREECLAMPSIE';
    public const CODE_HTA = 'HTA';
    public const CODE_RCIU = 'RCIU';
    public const CODE_BCF = 'BCF';
    public const CODE_MAF = 'MAF';
    public const CODE_ALBUMINURIE = 'ALBUMINURIE';
    public const CODE_TERME_DEPASSE = 'TERME_DEPASSE';
    public const CODE_RDV_NON_HONORE = 'RDV_NON_HONORE';
    public const CODE_FIEVRE = 'FIEVRE';
    public const CODE_PERTES_ABONDANTES = 'PERTES_ABONDANTES';
    public const CODE_ATONIE_UTERINE = 'ATONIE_UTERINE';

    public const SEVERITE_ELEVE = 'ELEVE';
    public const SEVERITE_CRITIQUE = 'CRITIQUE';

    public const PERTES_ABONDANT = 'ABONDANT';
    public const INVOLUTION_MOLLE = 'MOLLE';
    public const ALBUMINURIE_POSITIVE = 'POSITIVE';

    /**
     * Alertes calculées à partir de la dernière consultation prénatale.
     *
     * @return list<array{code: string, label: string, severite: string}>
     */
    public function analyserConsultationPrenatale(
        int $sa,
        ?float $hauteurUterineCm,
        ?int $tensionSystolique,
        ?int $tensionDiastolique,
        ?int $bcfParMinute,
        ?bool $mouvementsActifs,
        ?string $albuminurie,
    ): array {
        $alertes = [];

        $sys = $tensionSystolique;
        $dia = $tensionDiastolique;
        if ($sys !== null && $dia !== null && ($sys >= 140 || $dia >= 90)) {
            if (($sys >= 160 || $dia >= 110) || $albuminurie === self::ALBUMINURIE_POSITIVE) {
                $alertes[] = [
                    'code' => self::CODE_PREECLAMPSIE,
                    'label' => 'Tension très élevée : recherche de prééclampsie (protéinurie, œdèmes, céphalées). Référence immédiate.',
                    'severite' => self::SEVERITE_CRITIQUE,
                ];
            } else {
                $alertes[] = [
                    'code' => self::CODE_HTA,
                    'label' => 'Tension artérielle ≥ 140/90 mmHg : surveillance rapprochée, contrôle de la protéinurie.',
                    'severite' => self::SEVERITE_ELEVE,
                ];
            }
        }

        if ($hauteurUterineCm !== null && $sa >= 20 && $hauteurUterineCm < $sa - 4) {
            $alertes[] = [
                'code' => self::CODE_RCIU,
                'label' => sprintf('Hauteur utérine inférieure au terme (%s cm pour SA %d) : rechercher un retard de croissance intra-utérin.', rtrim(rtrim(number_format($hauteurUterineCm, 1, '.', ''), '0'), '.'), $sa),
                'severite' => self::SEVERITE_ELEVE,
            ];
        }

        if ($bcfParMinute !== null && ($bcfParMinute < 110 || $bcfParMinute > 160)) {
            $alertes[] = [
                'code' => self::CODE_BCF,
                'label' => sprintf('Bruits du cœur fœtal à %d bpm (norme 110-160) : souffrance fœtale à écarter en urgence.', $bcfParMinute),
                'severite' => self::SEVERITE_CRITIQUE,
            ];
        }

        if ($mouvementsActifs === false && $sa >= 24) {
            $alertes[] = [
                'code' => self::CODE_MAF,
                'label' => sprintf('Mouvements actifs fœtaux absents à SA %d : surveillance immédiate (CTG, écho).', $sa),
                'severite' => self::SEVERITE_CRITIQUE,
            ];
        }

        if ($albuminurie === self::ALBUMINURIE_POSITIVE) {
            $alertes[] = [
                'code' => self::CODE_ALBUMINURIE,
                'label' => 'Albuminurie positive : bilan prééclampsie (protéinurie des 24h).',
                'severite' => self::SEVERITE_ELEVE,
            ];
        }

        return $alertes;
    }

    /**
     * Terme dépassé : grossesse toujours suivie à SA ≥ 42.
     *
     * @return list<array{code: string, label: string, severite: string}>
     */
    public function termeDepasse(string $statut, int $sa): array
    {
        if ($statut === 'SUIVI' && $sa >= 42) {
            return [
                [
                    'code' => self::CODE_TERME_DEPASSE,
                    'label' => sprintf('Terme largement dépassé (SA %d) : décision de déclenchement ou de césarienne en équipe.', $sa),
                    'severite' => self::SEVERITE_CRITIQUE,
                ],
            ];
        }

        return [];
    }

    /**
     * Rendez-vous non honoré : le dernier "prochain rendez-vous" enregistré
     * est dépassé et aucune nouvelle consultation n'a été saisie depuis.
     *
     * @return list<array{code: string, label: string, severite: string}>
     */
    public function rendezVousNonHonore(?\DateTimeImmutable $dernierProchainRdv, \DateTimeImmutable $today): array
    {
        if ($dernierProchainRdv !== null && $dernierProchainRdv < $today->setTime(0, 0)) {
            return [
                [
                    'code' => self::CODE_RDV_NON_HONORE,
                    'label' => sprintf('La patiente n\'est pas venue au rendez-vous du %s : reprogrammer et vérifier les signes d\'alerte.', $dernierProchainRdv->format('d/m/Y')),
                    'severite' => self::SEVERITE_ELEVE,
                ],
            ];
        }

        return [];
    }

    /**
     * Alertes de la consultation postnatale (CPON).
     *
     * @return list<array{code: string, label: string, severite: string}>
     */
    public function analyserPostnatale(?float $temperatureC, ?string $pertesSang, ?string $involutionUterine): array
    {
        $alertes = [];

        if ($temperatureC !== null && $temperatureC >= 38.0) {
            $alertes[] = [
                'code' => self::CODE_FIEVRE,
                'label' => sprintf('Température à %.1f °C : rechercher une endométrite ou une infection du sein.', $temperatureC),
                'severite' => $temperatureC >= 39.0 ? self::SEVERITE_CRITIQUE : self::SEVERITE_ELEVE,
            ];
        }

        if ($pertesSang === self::PERTES_ABONDANT) {
            $alertes[] = [
                'code' => self::CODE_PERTES_ABONDANTES,
                'label' => 'Pertes sanguines abondantes en postnatal : hémorragie du post-partum à écarter en urgence.',
                'severite' => self::SEVERITE_CRITIQUE,
            ];
        }

        if ($involutionUterine === self::INVOLUTION_MOLLE) {
            $alertes[] = [
                'code' => self::CODE_ATONIE_UTERINE,
                'label' => 'Utérus mou (atonie utérine) : massage utérin, oxytociques selon protocole, surveillance des pertes.',
                'severite' => self::SEVERITE_ELEVE,
            ];
        }

        return $alertes;
    }
}
