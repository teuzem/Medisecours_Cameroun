# Audit de sécurité — 28 novembre 2026

## Correctifs appliqués et poussés

| Anomalie | Correctif |
|---|---|
| Revendication d'un établissement existant par un compte anonyme | `JWTController` crée un rattachement `INVITE` pour un centre existant ; `CarteController::revendiquer` refuse un centre déjà dirigé et supprime `force` ; nouvelle API admin `PATCH /api/admin/equipes/{id}/statut` |
| Contournement MFA par empreinte User-Agent | Secret aléatoire généré côté serveur, stocké en hash dans `trusted_device.trust_secret_hash` et remis par cookie HttpOnly `medisecours_trusted_device` ; la confiance exige ce secret |
| XSS sur pièces justificatives | Service `SecureDocumentMime` : MIME détecté depuis les octets, allowlist PDF/JPEG/PNG/WebP, serveur `attachment`, documents refusés non persistés |
| `X-Forwarded-*` spoofables | Proxy Next ne relaie plus les en-têtes du client ; IP prise uniquement depuis `x-nf-client-connection-ip`/`x-vercel-forwarded-for`, hôte depuis `PUBLIC_SITE_HOST` ; services backend alignés sur `Request::getClientIp()` ; `TRUSTED_PROXIES` ne fait plus confiance à `REMOTE_ADDR` |
| Next.js 16.3.0 (RCE critique) | Passage à 16.4.6, `sharp` 0.35.6, SheetJS 0.20.3 (tarball officiel), 0 avis critique/high npm |
| 53 avis Composer | `composer update` ciblé : 0 avis de sécurité |
| Absence de limiteurs | `sos_create` (5/min/IP) et `carte_event` (60/min/IP) |
| Hooks conditionnels du dashboard personnel | Tous les hooks déplacés avant les `return` anticipés |
| Identité des patients dans les avis publics | Pseudonymes sans UUID ni photo |
| Détails du schéma exposés publiquement | `/api/health` masque `problems` sauf avec `X-Monitor-Token` valide |
| Repli HMAC faible | `GoogleCalendarService` échoue fermé si `APP_SECRET` vide |
| Seeds de contrôle avec mots de passe connus | `app:seed-partenaires-prod` exige `--force` en prod et génère un mot de passe aléatoire |
| En-têtes API absents | Ajoutés dans `docker/nginx/default.conf` |
| Build non reproductible | `npm run build` utilise désormais `--webpack` (Turbopack plantait sur le loader PostCSS local) |

## À faire sur l'environnement de production

1. Déployer le commit `fa4fd55` (et le commit `f5f77c1` si le déploiement a été sauté).
2. Mettre à jour `TRUSTED_PROXIES` avec les CIDR réels du reverse proxy :
   `127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16`
   (à resserrer sur l'IP exacte du proxy si elle est connue).
3. Définir `PUBLIC_SITE_HOST=medisecours.batirlepays.com` côté frontend.
4. Définir `MONITOR_TOKEN` côté backend si le monitoring doit recevoir les détails de schéma.
5. Jouer la migration :
   ```bash
   APP_ENV=prod APP_DEBUG=0 php bin/console doctrine:migrations:migrate --no-interaction
   ```
   La migration `Version20261205000000` ajoute `trusted_device.trust_secret_hash`.
6. **Important** : les appareils précédemment marqués comme fiables n'ont pas de secret stocké. Ils devront repasser la MFA une fois et être de nouveau approuvés. C'est attendu et voulu.

## Points restants (à traiter avec votre accord)

- Rotation et stockage dans un coffre des secrets présents dans `.env` local (jamais versionnés, mais lisibles sur le poste).
- Secret MTN `PAYMENT_WEBHOOK_SECRET` encore en query string du callback (le fournisseur impose cette forme) : journaliser sans `secret=` et prévoir une rotation.
- CSP frontend : `connect-src` est désormais explicite et les lecteurs vidéo manquants ont été ajoutés ; il reste `'unsafe-inline'` dans `script-src` (passage à un nonce par requête à prévoir, car Google GIS/Maps injectent des scripts inline).
- Tiptap migré en 3.35 : 0 avis high restant ; 3 avis `moderate` résiduels à réévaluer.
- Réaligner l'historique des migrations (6 versions déjà appliquées mais non enregistrées) après vérification du schéma.
- Instabilité API observée : `503 no available server` sur une première passe puis `200` — à corréler avec les logs Coolify.

## Réalignement de l'historique des migrations (optionnel)

Ces versions sont déjà appliquées dans le schéma mais absentes de la table `doctrine_migration_versions` :

```bash
for v in 20261123140000 20261124090000 20261124093000 20261124094500 20261124095000 20261203000000; do
  APP_ENV=prod APP_DEBUG=0 php bin/console doctrine:migrations:version \
    --add --no-interaction "DoctrineMigrations\\Version${v}"
done
```

À exécuter uniquement après avoir confirmé la présence des objets correspondants. En cas de doute, laisser `migrate` les rejouer : ces migrations sont idempotentes (`IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS`).

## Instabilité API observée

Un `503 no available server` a été observé sur une première passe des endpoints métier, puis un `200` cohérent à la seconde, alors que `/api/health` répondait `ok`. Cela indique un redémarrage ou un bassin de workers PHP temporairement vide. À corréler avec les logs Coolify ; le healthcheck reste volontairement en `200 degraded` pour ne pas faire redémarrer le conteneur, mais les détails sont désormais protégés par `X-Monitor-Token`.
