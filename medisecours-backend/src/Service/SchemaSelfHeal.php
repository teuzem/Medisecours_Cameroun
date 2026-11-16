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
    ];

    /** Colonnes sélectionnées par le mapping Doctrine : un SELECT complet doit passer. */
    private const COLUMN_PROBES = [
        'dossier_medical' => 'nombre_visites, derniere_visite_at, cloture_signature_hash, cloture_cachet',
        'dossier_evenement' => 'cachet_url',
        'signe_vitaux' => 'recorded_at',
        'examen_laboratoire' => 'signature_hash, cachet_url, valide_at, publie_at, resultats, ocr_texte',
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
