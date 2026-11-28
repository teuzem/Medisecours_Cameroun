<?php

declare(strict_types=1);

namespace App\Controller;

use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Endpoint de santé publique pour monitoring.
 *
 * Un simple `SELECT 1` ne prouve rien du schéma : la panne de production du
 * 11 octobre avait une base « joignable » pendant que chaque requête ORM
 * explosait sur des colonnes manquantes. Le health check sonde donc aussi
 * les objets de schéma que ce déploiement exige.
 *
 * Un schéma incomplet ne doit JAMAIS produire un 503 ici : Render utilise
 * cet endpoint comme healthCheckPath, et un 503 retire l'instance de la
 * pool - couplant la dispo de TOUTE l'API (login, chat, consultations) à
 * la complétude du schéma carte. La spirale du 12 octobre (schéma creux →
 * toutes les releases en 503 → « no available server ») en est l'exemple.
 * Le verrou de deploy est l'entrypoint (probe stricte avant boot) ; ici,
 * on ne 503 que si la base elle-même est injoignable, et le détail du
 * schéma reste exposé dans le corps de la réponse pour le diagnostic.
 */
class HealthController extends AbstractController
{
    /**
     * Durée de vie du cache de sondage (secondes). Render interroge ce
     * endpoint plusieurs fois par minute ; trois requêtes catalogues légères
     * valent largement la peine d'être évitées à chaque appel.
     */
    private const SCHEMA_PROBE_TTL = 30;

    private const REQUIRED_SCHEMA = [
        'user.type_personnel' => 'SELECT 1 FROM "user" WHERE type_personnel IS NULL LIMIT 0',
        'signature_numerique' => 'SELECT 1 FROM signature_numerique LIMIT 0',
        'centre_de_sante.dirigeant_id' => 'SELECT 1 FROM centre_de_sante WHERE dirigeant_id IS NULL LIMIT 0',
        'etablissement_equipe' => 'SELECT 1 FROM etablissement_equipe LIMIT 0',
        'dossier_medical' => 'SELECT 1 FROM dossier_medical LIMIT 0',
        'soin_administre' => 'SELECT 1 FROM soin_administre LIMIT 0',
        'ordonnance_pharmacie' => 'SELECT 1 FROM ordonnance_pharmacie LIMIT 0',
        // Table du compteur de « J'aime » sur les avis : sans elle, la lecture
        // des avis d'un établissement qui en possède renvoie 500.
        'avis_jaime' => 'SELECT 1 FROM avis_jaime LIMIT 0',
        // Suivi opérationnel des interventions SOS : sans ces colonnes, le
        // tableau de bord ambulance/médecin ne peut plus mesurer les délais.
        'demande_sos.suivi_intervention' => 'SELECT 1 FROM demande_sos WHERE prise_en_charge_type IS NULL AND depart_at IS NULL LIMIT 0',
        // Nature de la preuve : sans cette colonne, l'équipe de secours ne
        // peut pas distinguer une vidéo d'une photo avant de lancer la sirène.
        'demande_sos.preuve_type' => 'SELECT 1 FROM demande_sos WHERE preuve_type IS NULL AND preuve_photo IS NOT NULL LIMIT 0',
        // Notation des personnels, couverture de profil et bannissement :
        // sans ces colonnes, TOUTE lecture d'un utilisateur échoue (la
        // colonne est sélectionnée par le mapping) et la carte elle-même ne
        // charge plus - c'est ce qu'a provoqué la panne du 18 octobre.
        'user.note_moyenne' => 'SELECT note_moyenne, total_avis, photo_couverture, banni_motif, banni_at FROM "user" LIMIT 0',
        // Avis des patients sur les personnels de santé.
        'avis_personnel' => 'SELECT 1 FROM avis_personnel LIMIT 0',
        // Suivi des visites et cachets apposés sur les actes du dossier.
        'dossier_medical.suivi_visites' => 'SELECT nombre_visites, derniere_visite_at, cloture_signature_hash, cloture_cachet FROM dossier_medical LIMIT 0',
        'dossier_evenement.cachet_url' => 'SELECT cachet_url FROM dossier_evenement LIMIT 0',
        // Consultation rattachée au dossier médical.
        'consultation.dossier_id' => 'SELECT dossier_id FROM consultation LIMIT 0',
        // Circuit de laboratoire : demandes, prélèvements, résultats OCR,
        // validation signée et publication au dossier.
        'examen_laboratoire' => 'SELECT 1 FROM examen_laboratoire LIMIT 0',
        'examen_laboratoire.validation' => 'SELECT signature_hash, cachet_url, valide_at, publie_at, resultats, ocr_texte FROM examen_laboratoire LIMIT 0',
        // Circuits imagerie, maternité et archives (16 novembre 2026).
        'examen_imagerie' => 'SELECT consentement, grossesse_ecartee, compte_rendu, signature_hash, cachet_url, valide_at, publie_at, scheduled_at FROM examen_imagerie LIMIT 0',
        'grossesse' => 'SELECT antecedents, derniere_visite_at, risque, voie_accouchement FROM grossesse LIMIT 0',
        'consultation_prenatale' => 'SELECT hauteur_uterine_cm, bcf_par_minute, mouvements_actifs, oedemes, albuminurie, prochain_rdv FROM consultation_prenatale LIMIT 0',
        'archive_dossier' => 'SELECT completude_verifiee, conservation_jusqu_a, nombre_pieces FROM archive_dossier LIMIT 0',
        'archive_consultation' => 'SELECT motif, sortie_at, retour_at FROM archive_consultation LIMIT 0',
        // Déclaration de grossesse de la patiente (accès maternité / vaccinations).
        'user.grossesse_declaree' => 'SELECT grossesse_declaree, grossesse_declaree_ddr FROM "user" LIMIT 0',
        // Vaccinations EPI de l'enfant et rappels multi-canal (23 novembre 2026).
        'vaccination_enfant' => 'SELECT 1 FROM vaccination_enfant LIMIT 0',
        'reminder_send_log' => 'SELECT 1 FROM reminder_send_log LIMIT 0',
        'agenda_feed' => 'SELECT 1 FROM agenda_feed LIMIT 0',
        'push_subscription' => 'SELECT 1 FROM push_subscription LIMIT 0',
        // Protection avancée du compte et connexion Google Agenda (16 novembre 2026).
        'user_security_settings' => 'SELECT advanced_protection, recovery_email, recovery_email_verified FROM user_security_settings LIMIT 0',
        'google_calendar_connection' => 'SELECT 1 FROM google_calendar_connection LIMIT 0',
        'google_calendar_event' => 'SELECT 1 FROM google_calendar_event LIMIT 0',
    ];

    /** Tables héritées qui doivent être en GENERATED ... AS IDENTITY. */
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
        'vaccination_enfant',
        'reminder_send_log',
        'agenda_feed',
        'push_subscription',
        'google_calendar_event',
    ];

    /** @var array{checkedAt: float, problems: list<string>}|null */
    private static ?array $schemaCache = null;

    #[Route('/', name: 'api_root', methods: ['GET'])]
    public function index(): JsonResponse
    {
        return new JsonResponse([
            'name' => 'MediSecours API',
            'status' => 'online',
            'health' => '/api/health',
        ]);
    }

    #[Route('/api/health', name: 'api_health', methods: ['GET'])]
    public function health(Request $request, EntityManagerInterface $entityManager): JsonResponse
    {
        $connection = $entityManager->getConnection();

        try {
            $connection->executeQuery('SELECT 1');
        } catch (\Throwable) {
            return new JsonResponse([
                'status' => 'degraded',
                'services' => [
                    'api' => 'ok',
                    'database' => 'error',
                    'websocket' => 'configured',
                ],
                'schema' => 'unknown',
                'timestamp' => (new \DateTimeImmutable())->format(\DateTimeInterface::ATOM),
            ], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        $problems = array_merge($this->probeSchema($connection), $this->identityProblems($connection));
        $schemaOk = $problems === [];

        // Schéma incomplet => 200 "degraded" (voir docblock) : l'instance
        // reste routable, les endpoints dont le schéma est intact servent,
        // et le corps de réponse liste précisément ce qui manque.
        return new JsonResponse([
            'status' => $schemaOk ? 'ok' : 'degraded',
            'services' => [
                'api' => 'ok',
                'database' => 'ok',
                'websocket' => 'configured',
            ],
            'schema' => $schemaOk ? 'ok' : 'missing',
            // Le détail du schéma reste réservé au monitoring autorisé.
            'problems' => $this->canSeeDetails($request) ? $problems : [],
            'timestamp' => (new \DateTimeImmutable())->format(\DateTimeInterface::ATOM),
        ], Response::HTTP_OK);
    }

    private function canSeeDetails(Request $request): bool
    {
        $expected = (string) ($_ENV['MONITOR_TOKEN'] ?? '');
        if ($expected === '') {
            return false;
        }
        $provided = (string) $request->headers->get('X-Monitor-Token', '');

        return $provided !== '' && hash_equals($expected, $provided);
    }

    /**
     * Vérifie la présence des objets de schéma requis par cette release.
     *
     * @return list<string> libellés des objets manquants (vide = tout est là)
     */
    private function probeSchema(\Doctrine\DBAL\Connection $connection): array
    {
        $now = microtime(true);
        if (
            self::$schemaCache !== null
            && ($now - self::$schemaCache['checkedAt']) < self::SCHEMA_PROBE_TTL
        ) {
            return self::$schemaCache['problems'];
        }

        $problems = [];
        foreach (self::REQUIRED_SCHEMA as $label => $sql) {
            try {
                $connection->executeQuery($sql);
            } catch (\Throwable) {
                $problems[] = $label;
            }
        }

        self::$schemaCache = ['checkedAt' => $now, 'problems' => $problems];

        return $problems;
    }

    /**
     * Détecte les tables héritées restées en `id INT NOT NULL` sans identité
     * (INSERT Doctrine impossible : SQLSTATE 23502) ainsi que les tables
     * attendues manquantes. Retourne une liste de problèmes lisibles.
     *
     * @return list<string>
     */
    private function identityProblems(\Doctrine\DBAL\Connection $connection): array
    {
        try {
            $existing = $connection->executeQuery(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN (?)",
                [self::IDENTITY_TABLES],
                [\Doctrine\DBAL\ArrayParameterType::STRING],
            )->fetchFirstColumn();
            $missing = array_values(array_diff(self::IDENTITY_TABLES, $existing));

            $legacy = $connection->executeQuery(
                "SELECT table_name, is_identity FROM information_schema.columns WHERE column_name = 'id' AND table_name IN (?)",
                [self::IDENTITY_TABLES],
                [\Doctrine\DBAL\ArrayParameterType::STRING],
            )->fetchAllAssociative();

            $problems = array_map(
                static fn (string $table): string => 'identity:'.$table.' (table manquante)',
                $missing,
            );
            foreach ($legacy as $row) {
                if (($row['is_identity'] ?? 'YES') !== 'YES') {
                    $problems[] = 'identity:'.$row['table_name'].' (colonne id sans identité)';
                }
            }

            return $problems;
        } catch (\Throwable) {
            return ['identity:probe_failed'];
        }
    }
}
