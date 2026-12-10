<?php

declare(strict_types=1);

namespace App\Service;

use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psr\Log\LoggerInterface;

/**
 * Réparation de schéma à l'exécution (filet de sécurité des écritures).
 *
 * Contexte : le 11 octobre, une migration créant `signature_numerique` est
 * morte en chemin ; les écritures (signature, documents, dossiers) sont
 * parties en 500 SQLSTATE 23502/42703 jusqu'au boot suivant. `app:repair-schema`
 * rejoue le DDL au boot, mais une instance dégradée (repair en échec, boot
 * sans base) restait cassée jusqu'au prochain déploiement.
 *
 * Ce service rend chaque écriture auto-suffisante : avant de persister, on
 * sonde les objets que le mapping exige (colonnes d'identité + colonnes de
 * suivi). Si tout est là, le coût est de quelques requêtes catalogue. S'il
 * manque quelque chose, on rejoue la liste canonique `SchemaRepairStatements`
 * (idempotente) puis on re-sonde. Le boot reste protégé ; ici, la requête
 * elle-même se soigne.
 *
 * Jamais fatal : toute erreur de sonde ou de DDL est journalisée et le flux
 * applicatif continue (l'écriture réussit si le schéma est effectivement
 * exploitable ; sinon, l'exception réelle est loggée par l'appelant).
 */
final class SchemaSelfHeal
{
    /** Tables héritées susceptibles de ne pas être en `GENERATED ... AS IDENTITY`. */
    private const IDENTITY_TABLES = [
        'signature_numerique',
        'document_validation',
        'dossier_medical',
        'signe_vitaux',
        'dossier_evenement',
        'soin_administre',
        'ordonnance_pharmacie',
        'avis_personnel',
        'examen_laboratoire',
        'examen_imagerie',
        'grossesse',
        'consultation_prenatale',
        'archive_dossier',
        'archive_consultation',
        'visite_postnatale',
        'acte_nursing',
        'evenement_partage',
        'participation_evenement',
        'user_messaging_settings',
        'group_join_request',
        'view_once_grant',
    ];

    /** Colonnes sélectionnées par le mapping Doctrine : un SELECT complet doit passer. */
    private const COLUMN_PROBES = [
        'dossier_medical' => 'nombre_visites, derniere_visite_at, cloture_signature_hash, cloture_cachet',
        'dossier_evenement' => 'cachet_url',
        'signe_vitaux' => 'recorded_at',
        'examen_laboratoire' => 'signature_hash, cachet_url, valide_at, publie_at, resultats, ocr_texte',
        'examen_imagerie' => 'consentement, grossesse_ecartee, compte_rendu, signature_hash, cachet_url, valide_at, publie_at, scheduled_at, salle',
        'grossesse' => 'antecedents, derniere_visite_at, risque, voie_accouchement, poids_nouveau_ne_grams, apgar_cinq, apgar_un, apgar_dix, sexe_nouveau_ne, taille_nouveau_ne_cm, perimetre_cranien_cm, allaitement_immediat, episiotomie, vaccin_bcg, vaccin_polio_zero, vaccin_hepatite_b',
        'consultation_prenatale' => 'hauteur_uterine_cm, bcf_par_minute, mouvements_actifs, oedemes, albuminurie, prochain_rdv, vat_number, sp_dose, fer_folate',
        'archive_dossier' => 'completude_verifiee, conservation_jusqu_a, nombre_pieces, rayon, etage, boite, elimination_motif',
        'archive_consultation' => 'motif, sortie_at, retour_at',
        'visite_postnatale' => 'type_echeance, allaitement, involution_uterine, temperature_c, pertes_sang, prochain_rdv',
        'acte_nursing' => 'type, valeur, cible, actions',
        'conversation' => 'group_icon, group_description, approval_required, share_token, type, ephemeral_seconds, ephemeral_since, members_can_edit_settings, members_can_send, members_can_add_members, link_invite_enabled, share_history_new_members, community_id',
        'conversation_participant' => 'lock_pin_hash, hidden_at, member_tag',
        'evenement_partage' => 'lien_appel_url, share_token, lieu',
        'user_messaging_settings' => 'call_favorites, chat_theme, blocked_user_ids, chat_lists',
        'group_join_request' => 'statut, created_at',
        'view_once_grant' => 'token, message_id, recipient_id, sender_id, statut, expires_at, consumed_at, started_at',
    ];

    public function __construct(
        private readonly Connection $connection,
        private readonly LoggerInterface $logger,
    ) {
    }

    /**
     * Vérifie (et répare si nécessaire) le schéma des chemins d'écriture.
     *
     * @return bool true si le schéma est sain après coup (peut être false).
     */
    public function ensureWriteSchema(string $context): bool
    {
        try {
            if ($this->isHealthy()) {
                return true;
            }
        } catch (\Throwable $e) {
            $this->logger->warning('SchemaSelfHeal: sonde en échec, rejeu du DDL', [
                'context' => $context,
                'error' => $e->getMessage(),
            ]);
        }

        foreach (SchemaRepairStatements::all() as $index => $sql) {
            try {
                $this->connection->executeStatement($sql);
            } catch (\Throwable $e) {
                $this->logger->warning('SchemaSelfHeal: ordre DDL en échec', [
                    'context' => $context,
                    'index' => $index,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        try {
            $healthy = $this->isHealthy();
        } catch (\Throwable $e) {
            $this->logger->error('SchemaSelfHeal: re-sonde en échec', [
                'context' => $context,
                'error' => $e->getMessage(),
            ]);
            $healthy = false;
        }
        $this->logger->info('SchemaSelfHeal: rejeu terminé', ['context' => $context, 'healthy' => $healthy]);

        return $healthy;
    }

    /** Garantit la table des jetons de vue unique avant une écriture. */
    public function ensureViewOnceTable(): bool
    {
        try {
            $this->connection->executeQuery('SELECT token, message_id, recipient_id, sender_id, statut, expires_at, consumed_at, started_at FROM view_once_grant LIMIT 0');
            return true;
        } catch (\Throwable) {
            return $this->ensureWriteSchema('view_once');
        }
    }

    private function isHealthy(): bool
    {
        $tablesFound = (int) $this->connection->executeQuery(
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN (?)",
            [self::IDENTITY_TABLES],
            [ArrayParameterType::STRING],
        )->fetchOne();
        if ($tablesFound < \count(self::IDENTITY_TABLES)) {
            return false;
        }

        $legacyCount = (int) $this->connection->executeQuery(
            "SELECT COUNT(*) FROM information_schema.columns WHERE column_name = 'id' AND is_identity = 'NO' AND table_name IN (?)",
            [self::IDENTITY_TABLES],
            [ArrayParameterType::STRING],
        )->fetchOne();
        if ($legacyCount > 0) {
            return false;
        }

        foreach (self::COLUMN_PROBES as $table => $columns) {
            try {
                $this->connection->executeQuery(sprintf('SELECT %s FROM %s LIMIT 0', $columns, $table));
            } catch (\Throwable) {
                return false;
            }
        }

        return true;
    }
}
