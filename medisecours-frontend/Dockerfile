# ============================================================================
# MediSecours+ frontend - production Dockerfile (Next.js 16 standalone)
# ============================================================================
# Multi-stage build produces a small self-contained image (~120 MB).
# L'API est relayée à l'EXÉCUTION par src/app/api/[...path]/route.ts qui lit
# API_BASE_URL (ou NEXT_PUBLIC_API_BASE_URL) à chaque requête : fournissez-la
# en variable d'environnement du conteneur (Coolify / compose / VPS).
# L'ARG ci-dessous n'est qu'un repli de build, jamais une obligation.
# ============================================================================

# ── Stage 1: build ────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

RUN apk add --no-cache git python3 make g++

WORKDIR /app

# Install all dependencies (including devDeps needed for build: @tailwindcss/postcss, typescript, etc.)
# --include=dev ensures devDependencies install even when Coolify sets NODE_ENV=production.
# Do NOT set NODE_ENV=development here - Next.js requires NODE_ENV=production at build time.
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --include=dev \
    && npm rebuild sharp --ignore-scripts=false

# NOTE: `--webpack` avoids a Turbopack prerender bug ("useContext null" during
# prerender of /medecin). Next.js 16 defaults to Turbopack for `next build`;
# forcing the webpack bundler fixes the runtime while we wait for the fix.

# Copy application source
COPY . .

# Next.js rewrite uses API_BASE_URL at build time.
# On Coolify/Vercel it can be unset (same-domain) or set to the public API URL.
# NEXT_PUBLIC_* variables are inlined by Next.js at build time.
ARG API_BASE_URL=https://api.medisecours.batirlepays.com
ARG NEXT_PUBLIC_WS_URL=wss://ws.medisecours.batirlepays.com/ws
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ARG NEXT_PUBLIC_FRONTEND_FORGE_API_KEY
ARG NEXT_PUBLIC_FRONTEND_FORGE_API_URL=https://forge.butterfly-effect.dev
ARG NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
ARG NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN
ARG VITE_MAPBOX_ACCESS_TOKEN
ARG MAPBOX_ACCESS_TOKEN
ARG NEXT_PUBLIC_BUILT_IN_FORGE_API_KEY
ARG NEXT_PUBLIC_BUILT_IN_FORGE_API_URL
# Noms exacts du projet de référence Manus : acceptés en entrée puis
# canonicalisés dans les NEXT_PUBLIC_* inlinés par Next.js au build.
ARG VITE_FRONTEND_FORGE_API_KEY
ARG VITE_FRONTEND_FORGE_API_URL
ARG BUILT_IN_FORGE_API_KEY
ARG BUILT_IN_FORGE_API_URL
ENV API_BASE_URL=${API_BASE_URL} \
    NEXT_PUBLIC_WS_URL=${NEXT_PUBLIC_WS_URL} \
    NEXT_PUBLIC_GOOGLE_CLIENT_ID=${NEXT_PUBLIC_GOOGLE_CLIENT_ID} \
    NEXT_PUBLIC_FRONTEND_FORGE_API_KEY=${NEXT_PUBLIC_FRONTEND_FORGE_API_KEY:-${VITE_FRONTEND_FORGE_API_KEY:-${NEXT_PUBLIC_BUILT_IN_FORGE_API_KEY:-${BUILT_IN_FORGE_API_KEY}}}} \
    NEXT_PUBLIC_FRONTEND_FORGE_API_URL=${NEXT_PUBLIC_FRONTEND_FORGE_API_URL:-${VITE_FRONTEND_FORGE_API_URL:-${NEXT_PUBLIC_BUILT_IN_FORGE_API_URL:-${BUILT_IN_FORGE_API_URL:-https://forge.butterfly-effect.dev}}}} \
    NEXT_PUBLIC_BUILT_IN_FORGE_API_KEY=${NEXT_PUBLIC_BUILT_IN_FORGE_API_KEY:-${BUILT_IN_FORGE_API_KEY}} \
    NEXT_PUBLIC_BUILT_IN_FORGE_API_URL=${NEXT_PUBLIC_BUILT_IN_FORGE_API_URL:-${BUILT_IN_FORGE_API_URL:-https://forge.butterfly-effect.dev}} \
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=${NEXT_PUBLIC_GOOGLE_MAPS_API_KEY} \
    NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN=${NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN:-${VITE_MAPBOX_ACCESS_TOKEN:-${MAPBOX_ACCESS_TOKEN}}} \
    NEXT_TELEMETRY_DISABLED=1

RUN npm run build -- --webpack

# ── Stage 2: production ──────────────────────────────────────────────────
FROM node:22-alpine AS runner

RUN apk add --no-cache curl \
    && addgroup --system --gid 1001 nodejs \
    && adduser  --system --uid 1001 nextjs

WORKDIR /app

# Copy only what is needed for standalone output
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

RUN chown -R nextjs:nodejs /app

USER nextjs

EXPOSE 3000
ENV PORT=3000
# Backend de production par défaut : le proxy runtime (/api/* → backend) lit
# API_BASE_URL À CHAQUE REQUÊTE. Sans cette valeur (ni Coolify ni compose), le
# repli serait http://127.0.0.1:8000 → API morte en prod. Docker compose
# surcharge avec http://backend:10000 (réseau interne).
ENV API_BASE_URL=https://api.medisecours.batirlepays.com
# Bind explicite IPv4-any : sans lui, certaines résolutions de `localhost`
# (musl → ::1 en premier) ratent le healthcheck alors que le serveur tourne.
ENV HOSTNAME=0.0.0.0
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Healthcheck explicite sur loopback IPv4 (jamais ::1) et PORT effectif :
# un `wget http://localhost:3000/` peut échouer par résolution alors que
# l'application répond - ce qui provoquait un rollback à chaque déploiement.
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:${PORT:-3000}/ || exit 1

CMD ["node", "server.js"]
