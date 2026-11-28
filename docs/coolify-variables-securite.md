# Variables Coolify — durcissement de sécurité (28 nov. 2026)

Ces valeurs doivent être renseignées dans l’onglet **Environment** de chaque application Coolify, puis l’application redéployée. Les secrets ne sont **pas** versionnés : la valeur réelle du `MONITOR_TOKEN` a été générée localement et est communiquée séparément (elle est aussi dans `.env.coolify.local`, fichier ignoré par Git).

## Backend `medisecours-backend` (API + FPM)

| Clé | Valeur à coller | Rôle |
|---|---|---|
| `APP_ENV` | `prod` | Environnement Symfony (déjà présent) |
| `APP_DEBUG` | `0` | Désactive les traces (déjà présent) |
| `APP_SECRET` | valeur existante, **ne pas régénérer** | Signature HMAC (Google OAuth, webhooks, ICS) — un repli faible a été supprimé, cette variable est désormais obligatoire |
| `TRUSTED_PROXIES` | `127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` | Remplace l’ancien `127.0.0.1,REMOTE_ADDR` qui faisait trust de n’importe quel client. À resserrer sur le CIDR exact du proxy si Coolify le fournit |
| `CORS_ALLOW_ORIGIN` | `^https://medisecours\.batirlepays\.com$` | Origine autorisée (déjà présente, conservée) |
| `MONITOR_TOKEN` | **valeur générée, voir fichier gitignoré / message transmis** | Token du header `X-Monitor-Token` : sans lui, `/api/health` ne renvoie plus le détail des tables/colonnes manquantes |
| `PAYOUT_WEBHOOK_SECRET` | secret partagé (hex 64) | Signature des webhooks de décaissement (`X-Payout-Secret` ou HMAC `X-Payout-Signature`) |
| `PAYOUT_MTN_MOMO_API_USER`, `PAYOUT_MTN_MOMO_API_KEY`, `PAYOUT_MTN_MOMO_SUBSCRIPTION_KEY` | identifiants du **produit Disbursements** (différent de Collections) | Retraits MTN MoMo |
| `PAYOUT_MTN_MOMO_CALLBACK_HOST` | `https://api.medisecours.batirlepays.com` | URL de callback MTN |
| `PAYOUT_MTN_MOMO_MODE` | `production` (ou `sandbox`) | Environnement MTN |
| `PAYOUT_PAWA_PAY_API_KEY`, `PAYOUT_PAWA_PAY_WEBHOOK_SECRET`, `PAYOUT_PAWA_PAY_MODE` | identifiants PawaPay | Retraits PawaPay (MTN/Orange) |
| `PAYOUT_FLUTTERWAVE_SECRET_KEY`, `PAYOUT_FLUTTERWAVE_MODE` | clé Flutterwave | Transferts de retrait |
| `TELECONSULTATION_MARGIN_PERCENT` | `10` | Marge plateforme ajoutée au tarif établissement (0–50) |
| `TELECONSULTATION_MARGIN_CAP_XAF` | `1000` | Plafond de la marge par consultation, en FCFA |
| `DATABASE_URL` | valeur existante | Inchangée |
| `JWT_SECRET_KEY` / `JWT_PUBLIC_KEY` | valeurs existantes | Inchangées |

Le Dockerfile fournit déjà des valeurs par défaut sûres pour `CORS_ALLOW_ORIGIN` et `TRUSTED_PROXIES` si Coolify ne les définit pas.

## Frontend `medisecours-frontend` (Next.js)

| Clé | Valeur à coller | Rôle |
|---|---|---|
| `API_BASE_URL` | `https://api.medisecours.batirlepays.com` | Backend appelé par le proxy `/api/*` (déjà présent) |
| `PUBLIC_SITE_HOST` | `medisecours.batirlepays.com` | **Nouvelle** : hôte public utilisé pour `X-Forwarded-Host` envoyé au backend ; empêche un client de forger l’hôte des liens emails/redirections |
| `NEXT_PUBLIC_WS_URL` | `wss://ws.medisecours.batirlepays.com/ws` | WebSocket (déjà présent) |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | valeur existante | Inchangée |
| `PEXELS_API_KEY` / `PIXABAY_API_KEY` | valeurs existantes | Serveur uniquement, inchangées |

Le proxy Next lit désormais l’IP du client uniquement depuis `x-nf-client-connection-ip` ou `x-vercel-forwarded-for` (en-têtes posés par l’hébergeur). Si Coolify utilise un autre reverse proxy, ajouter son en-tête dédié dans `trustedClientIp()`.

## WebSocket `medisecours-websocket`

| Clé | Valeur à coller | Rôle |
|---|---|---|
| `NODE_VERSION` | `22` | Épingle la version Node (ajoutée dans `render.yaml`) |
| `WS_PUBLISH_SECRET` | valeur existante (≥ 32 caractères) | Inchangée |
| `JWT_PUBLIC_KEY_BASE64` | valeur existante | Inchangée |
| `WS_ALLOWED_ORIGINS` | `https://medisecours.batirlepays.com` | Inchangée |

## Après le redéploiement

```bash
cd medisecours-backend
APP_ENV=prod APP_DEBUG=0 php bin/console doctrine:migrations:migrate --no-interaction
APP_ENV=prod APP_DEBUG=0 php bin/console cache:clear --env=prod --no-warmup
```

La migration `Version20261205000000` ajoute `trusted_device.trust_secret_hash`. Les appareils précédemment approuvés devront repasser la MFA une fois.
