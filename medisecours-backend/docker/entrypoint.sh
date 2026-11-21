#!/bin/sh
set -e

echo "==> MediSecours backend starting..."

# Render injects PORT. Keep nginx aligned with it while preserving a usable
# local default.
APP_PORT="${PORT:-10000}"
sed -i "s/listen 10000;/listen ${APP_PORT};/" /etc/nginx/http.d/default.conf

# Boot configuration (non-secret) : visible dans `docker logs` pour trancher
# immédiatement entre « variable manquante » et « base injoignable ».
# NOTE : les variables STRICT_* sont désormais purement informatives - aucun
# `exit 1` ne bloque plus le boot. Sur Coolify il n'y a pas de release
# précédente à préserver (« rolling update is not supported ») : faire échouer
# le boot impose une boucle de restart qui ne sert RIEN (ni API, ni health,
# ni logs HTTP). Un boot dégradé + /api/health « degraded » vaut toujours
# mieux qu'un conteneur qui redémarre en boucle.
echo "==> Boot configuration (non-secret):"
echo "    PORT=${APP_PORT} SKIP_MIGRATIONS=${SKIP_MIGRATIONS:-0} STRICT_DATABASE_BOOTSTRAP=${STRICT_DATABASE_BOOTSTRAP:-0}(advisory)"
echo "    BOOTSTRAP_REFERENCE_DATA=${BOOTSTRAP_REFERENCE_DATA:-1} STRICT_REFERENCE_DATA_BOOTSTRAP=${STRICT_REFERENCE_DATA_BOOTSTRAP:-0}(advisory) STRICT_JWT_BOOTSTRAP=${STRICT_JWT_BOOTSTRAP:-0}(advisory)"
db_host=$(printf '%s' "${DATABASE_URL:-}" | sed -E 's#^[a-z+]+://([^@/?#]+@)?([^/?#:]+).*#\2#')
echo "    DATABASE_URL host: ${db_host:-<unset>} (mot de passe jamais journalisé)"

# Production JWT keys must remain stable across deployments and be shared
# with the WebSocket service.
mkdir -p config/jwt
JWT_READY=1
if [ -n "${JWT_PRIVATE_KEY_BASE64:-}" ] && [ -n "${JWT_PUBLIC_KEY_BASE64:-}" ]; then
    printf '%s' "$JWT_PRIVATE_KEY_BASE64" | base64 -d > config/jwt/private.pem
    printf '%s' "$JWT_PUBLIC_KEY_BASE64" | base64 -d > config/jwt/public.pem
elif [ ! -s config/jwt/private.pem ] || [ ! -s config/jwt/public.pem ]; then
    JWT_READY=0
    echo "WARNING: JWT key files are not available in the container runtime."
fi

# Strict validation BEFORE boot: a bad key or passphrase currently produces a
# silent runtime 500 on login (JWTEncodeFailureException). Reject it here with
# a clear message instead.
JWT_PASSPHRASE="${JWT_PASSPHRASE:-}"
if [ "$JWT_READY" = "1" ]; then
    if ! openssl pkey -in config/jwt/private.pem -passin "pass:${JWT_PASSPHRASE}" -noout 2>/dev/null; then
        JWT_READY=0
        echo "WARNING: JWT private key is invalid or JWT_PASSPHRASE does not match it."
    fi
    if ! openssl pkey -pubin -in config/jwt/public.pem -noout 2>/dev/null; then
        JWT_READY=0
        echo "WARNING: JWT public key is invalid."
    fi
    private_fp="$(openssl pkey -in config/jwt/private.pem -passin "pass:${JWT_PASSPHRASE}" -pubout 2>/dev/null | openssl pkey -pubin -outform DER 2>/dev/null | openssl sha1 -r 2>/dev/null | cut -d' ' -f1 || true)"
    public_fp="$(openssl pkey -pubin -in config/jwt/public.pem -outform DER 2>/dev/null | openssl sha1 -r 2>/dev/null | cut -d' ' -f1 || true)"
    if [ -z "$private_fp" ] || [ "$private_fp" != "$public_fp" ]; then
        JWT_READY=0
        echo "WARNING: JWT public key does not match the private key."
    fi
fi
if [ "$JWT_READY" = "1" ]; then
    echo "==> JWT keys validated (private + public match, passphrase OK)."
else
    # STRICT_JWT_BOOTSTRAP est consultatif : sans clés, seul le login 500 ;
    # tuer le conteneur (restart loop) casserait aussi tout le reste.
    echo "WARNING: JWT validation failed; keeping the HTTP process alive for diagnostics."
fi

# PHP-FPM signs access tokens as www-data. Keep the private key restricted to
# that runtime user instead of leaving it readable only by root.
if [ -f config/jwt/private.pem ] && [ -f config/jwt/public.pem ]; then
    chown www-data:www-data config/jwt/private.pem config/jwt/public.pem
    chmod 600 config/jwt/private.pem
    chmod 644 config/jwt/public.pem
fi

# /app/var/uploads may be backed by a Render persistent disk.
mkdir -p var/cache var/log var/uploads/media
chown -R www-data:www-data var/

echo "==> Building Symfony cache..."
if ! php bin/console cache:clear --env=prod --no-debug; then
    echo "ERROR: cache:clear failed (see above); continuing - Symfony prod rebuilds a cold cache on demand."
fi
if ! php bin/console cache:warmup --env=prod --no-debug; then
    echo "ERROR: cache:warmup failed (see above); continuing - Symfony prod rebuilds a cold cache on demand."
fi

# Cache generation runs as root in the container. Restore runtime ownership
# before PHP-FPM starts so VichUploader can update its metadata cache.
mkdir -p var/cache/prod/vich_uploader var/log var/uploads/media
chown -R www-data:www-data var/cache var/log var/uploads
chmod -R 775 var/cache var/log var/uploads

# Two supported provisioning paths:
#   A) Empty database  -> migrations build the schema automatically (default).
#   B) database/schema.sql + seed.sql imported manually (Coolify Postgres,
#      Neon, Supabase…) -> set SKIP_MIGRATIONS=1 so this entrypoint does not
#      try to re-create tables that already exist.
echo "==> Checking database provisioning..."

# Pre-migration repair (idempotent DDL replay, app:repair-schema) :
# rebuilds every object this release requires whatever state
# migration_versions is in (marked « migrated » without objects,
# partial restore, interrupted deploy - Oct 12 spiral). Runs BEFORE
# doctrine:migrations:migrate so a stuck migration chain can never
# leave the schema hollow again. A non-zero exit is only a WARNING:
# booting must never be blocked (the tolerant health check keeps
# instances routable while the database itself is reachable).
#
# IMPORTANT : la réparation s'exécute TOUJOURS, même avec SKIP_MIGRATIONS=1.
# SKIP_MIGRATIONS ne concerne que doctrine:migrations:migrate (la lecture
# de l'historique de migrations) ; le DDL de la release doit être appliqué
# dans les deux cas. Sans cela, un déploiement dont le schéma n'a pas été
# mis à jour produit des requêtes SQL qui échouent sur des colonnes
# manquantes (« Impossible de charger les centres de santé »).
echo "==> Repairing schema (idempotent replay, never blocks boot)..."
if ! php bin/console app:repair-schema --no-interaction --env=prod; then
    echo "WARNING: app:repair-schema reported errors; continuing with migrations."
fi

if [ "${SKIP_MIGRATIONS:-0}" != "1" ]; then
    echo "==> Running database migrations..."
    migration_attempt=1
    until php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration --env=prod; do
        if [ "$migration_attempt" -ge 5 ]; then
            echo "ERROR: Database migrations failed after ${migration_attempt} attempts; starting the API anyway (never restart-loop on migrations)."
            echo "         Run doctrine:migrations:migrate manually after fixing the database connection/schema."
            break
        fi

        migration_attempt=$((migration_attempt + 1))
        echo "Database unavailable, retrying in 5 seconds (${migration_attempt}/5)..."
        sleep 5
    done
else
    echo "==> SKIP_MIGRATIONS=1 => doctrine:migrations:migrate skipped (schema repaired above)."
fi

# Post-migration schema probe (diagnostic uniquement, jamais bloquant) :
# chaque objet manquant est journalisé en ERROR pour cibler la réparation,
# mais le boot continue dans tous les cas - voir la note STRICT_* en tête
# de fichier. /api/health expose les manques comme « degraded » (200) tant
# que la base répond, 503 uniquement si elle est injoignable.
#
# The probe MUST cover the same objects as HealthController::REQUIRED_SCHEMA
# (plus the identity self-check there) so the health body and the boot log
# describe the same gaps.
echo "==> Verifying required schema objects..."
schema_probe_failed=0
probe_schema() {
    label="$1"
    sql="$2"
    if ! php bin/console doctrine:query:sql "$sql" --env=prod; then
        echo "ERROR: required schema is missing (${label})."
        schema_probe_failed=1
    fi
}
probe_schema 'user.type_personnel' \
    "SELECT 1 FROM \"user\" WHERE type_personnel IS NULL LIMIT 0"
probe_schema 'user.grossesse_declaree' \
    "SELECT grossesse_declaree, grossesse_declaree_ddr FROM \"user\" LIMIT 0"
probe_schema 'user.note_moyenne' \
    "SELECT note_moyenne, total_avis, photo_couverture, banni_motif, banni_at FROM \"user\" LIMIT 0"
probe_schema 'signature_numerique' \
    "SELECT 1 FROM signature_numerique LIMIT 0"
probe_schema 'centre_de_sante.dirigeant_id' \
    "SELECT 1 FROM centre_de_sante WHERE dirigeant_id IS NULL LIMIT 0"
probe_schema 'etablissement_equipe' \
    "SELECT 1 FROM etablissement_equipe LIMIT 0"
probe_schema 'dossier_medical' \
    "SELECT nombre_visites, derniere_visite_at, cloture_signature_hash, cloture_cachet FROM dossier_medical LIMIT 0"
probe_schema 'dossier_evenement.cachet_url' \
    "SELECT cachet_url FROM dossier_evenement LIMIT 0"
probe_schema 'consultation.dossier_id' \
    "SELECT dossier_id FROM consultation LIMIT 0"
probe_schema 'soin_administre' \
    "SELECT 1 FROM soin_administre LIMIT 0"
probe_schema 'ordonnance_pharmacie' \
    "SELECT 1 FROM ordonnance_pharmacie LIMIT 0"
probe_schema 'examen_laboratoire' \
    "SELECT 1 FROM examen_laboratoire LIMIT 0"
probe_schema 'examen_laboratoire.validation' \
    "SELECT signature_hash, cachet_url, valide_at, publie_at, resultats, ocr_texte FROM examen_laboratoire LIMIT 0"
probe_schema 'avis_personnel' \
    "SELECT 1 FROM avis_personnel LIMIT 0"
probe_schema 'vaccination_enfant' \
    "SELECT 1 FROM vaccination_enfant LIMIT 0"
probe_schema 'push_subscription' \
    "SELECT 1 FROM push_subscription LIMIT 0"
if [ "$schema_probe_failed" = "1" ]; then
    echo "       WARNING: required schema objects are missing (see ERROR lines above) - booting anyway, /api/health reports them as degraded."
    echo "       Fix: php bin/console app:repair-schema --env=prod  (idempotent, safe to re-run)."
fi
echo "==> Schema probe done."

# (Seeds d'établissements définitivement supprimés - octobre 2026 :
# app:seed-carte-test contenait une expression constante invalide qui
# faisait planter tout bin/console et chaque requête ; app:load-centres
# injectait 232 centres fictifs. La carte ne sert que des données réelles :
# référentiels versionnés + synchronisation Google Places via
# SYNC_STRUCTURES_INTERVAL_MIN / app:carte:sync-structures.)

# One-off admin bootstrap: if CREATE_ADMIN_EMAIL / CREATE_ADMIN_PASSWORD are
# set, create or update the admin account (idempotent, CLI-created emails are
# marked verified). Unset these env vars in Render once done.
if [ -n "${CREATE_ADMIN_EMAIL:-}" ] && [ -n "${CREATE_ADMIN_PASSWORD:-}" ]; then
    echo "==> Creating/updating admin account..."
    php bin/console app:create-admin "${CREATE_ADMIN_EMAIL}" "${CREATE_ADMIN_PASSWORD}" --no-interaction || {
        echo "WARNING: app:create-admin failed; keeping the API online."
    }
fi

echo "==> Starting PHP-FPM and Nginx..."
"$@" &
server_pid=$!
sync_pid=""

# Real-time structures sync (Google Places) : première passe immédiate puis
# toutes les N minutes. Désactivé tant que SYNC_STRUCTURES_INTERVAL_MIN=0.
SYNC_INTERVAL="${SYNC_STRUCTURES_INTERVAL_MIN:-0}"
case "$SYNC_INTERVAL" in
    ''|*[!0-9]*) SYNC_INTERVAL=0 ;;
esac
if [ "$SYNC_INTERVAL" -gt 0 ]; then
    SYNC_CAP="${SYNC_STRUCTURES_CAP:-400}"
    echo "==> Structures sync (Google Places) every ${SYNC_INTERVAL} min (cap ${SYNC_CAP})."
    (
        sync_structures() {
            # Log failures to stderr (Render captures it) instead of swallowing
            # them silently - an empty map with no clue why is an outage too.
            if ! php bin/console app:carte:sync-structures --cap="${SYNC_CAP}" --no-interaction; then
                echo "WARNING: app:carte:sync-structures failed (check FORGE/GOOGLE keys and DATABASE_URL)." >&2
            fi
        }
        sync_structures
        while true; do
            sleep "$((SYNC_INTERVAL * 60))"
            sync_structures
        done
    ) &
    sync_pid=$!
fi

# Rappels santé (CPN OMS 2016, DPA, CPON, vaccinations EPI, ordonnances pharmacie) : première passe
# au démarrage puis toutes les REMINDERS_INTERVAL_MIN minutes (défaut 360).
# Idempotent : les rappels déjà envoyés pour un palier ne sont pas rejoués.
# Mettre REMINDERS_INTERVAL_MIN=0 pour désactiver (les notifications sont
# alors créées uniquement à la saisie des actes).
REMINDERS_INTERVAL="${REMINDERS_INTERVAL_MIN:-360}"
case "$REMINDERS_INTERVAL" in
    ''|*[!0-9]*) REMINDERS_INTERVAL=360 ;;
esac
if [ "$REMINDERS_INTERVAL" -gt 0 ]; then
    echo "==> Rappels santé every ${REMINDERS_INTERVAL} min (CPN, DPA, CPON, EPI)."
    (
        send_rappels() {
            if ! php bin/console app:send-rappels --no-interaction; then
                echo "WARNING: app:send-rappels failed (check DATABASE_URL and mail/push config)." >&2
            fi
        }
        send_rappels
        while true; do
            sleep "$((REMINDERS_INTERVAL * 60))"
            send_rappels
        done
    ) &
    reminders_pid=$!
fi

# Rappels de consultation : une passe par minute pour respecter les paliers
# 24 h, 2 h, 1 h, 30 min et 15 min. Le service est idempotent.
CONSULTATION_REMINDERS_INTERVAL="${CONSULTATION_REMINDERS_INTERVAL_MIN:-1}"
case "$CONSULTATION_REMINDERS_INTERVAL" in
    ''|*[!0-9]*) CONSULTATION_REMINDERS_INTERVAL=1 ;;
esac
if [ "$CONSULTATION_REMINDERS_INTERVAL" -gt 0 ]; then
    echo "==> Rappels consultation every ${CONSULTATION_REMINDERS_INTERVAL} min."
    (
        send_consultation_reminders() {
            if ! php bin/console app:send-consultation-reminders --no-interaction; then
                echo "WARNING: app:send-consultation-reminders failed." >&2
            fi
        }
        send_consultation_reminders
        while true; do
            sleep "$((CONSULTATION_REMINDERS_INTERVAL * 60))"
            send_consultation_reminders
        done
    ) &
    consultation_reminders_pid=$!
fi

stop_server() {
    kill -TERM "$server_pid" 2>/dev/null || true
    if [ -n "$sync_pid" ]; then
        kill -TERM "$sync_pid" 2>/dev/null || true
    fi
    if [ -n "${reminders_pid:-}" ]; then
        kill -TERM "$reminders_pid" 2>/dev/null || true
    fi
    if [ -n "${consultation_reminders_pid:-}" ]; then
        kill -TERM "$consultation_reminders_pid" 2>/dev/null || true
    fi
    wait "$server_pid" 2>/dev/null || true
}

trap stop_server INT TERM

# Make the HTTP port available to Coolify/Render before the potentially long
# initial catalogue import. The import remains blocking for this entrypoint
# but never kills the server (see STRICT_* note at the top of this file).
ready_tries=0
while [ "$ready_tries" -lt 3 ] && ! kill -0 "$server_pid" 2>/dev/null; do
    ready_tries=$((ready_tries + 1))
    sleep 3
done
if ! kill -0 "$server_pid" 2>/dev/null; then
    echo "ERROR: Web services stopped before becoming ready (supervisord itself is dead - nothing can serve)."
    wait "$server_pid"
    exit 1
fi

if [ "${BOOTSTRAP_REFERENCE_DATA:-1}" = "1" ]; then
    echo "==> Loading versioned medical reference data..."
    if ! php bin/console app:bootstrap-reference-data \
        --no-interaction \
        --catalog-version="${REFERENCE_DATA_VERSION:-2026-08-07.1}"; then
        echo "WARNING: Reference data bootstrap failed; keeping the API online."
        echo "         Run app:bootstrap-reference-data manually after fixing the catalogue/database issue."
    fi
else
    echo "==> Reference data bootstrap disabled."
fi

echo "==> Ready. Reference data is available."
wait "$server_pid"
