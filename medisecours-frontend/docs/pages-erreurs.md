# Pages d'erreur MediSecours+ - couverture complète et architecture

Mise à jour : 17 novembre 2026 · Audience : équipe produit, SRE, QA

Toute condition d'erreur connue sur un site web a un traitement dédié, un
fichier propriétaire à cet écran, et une recette manuelle. Aucune page
blanche n'est possible côté client, et aucun `500` brut non traité n'est
possible côté serveur.

## 1. Matrice des erreurs couvertes

### Erreurs HTTP de requête

| Code | Où c'est traité | Comportement |
|---|---|---|
| 400 / 422 | Formulaires côté client (`apiErrorMessage`) | Message inline au champ, aucune page. |
| 401 | `app/unauthorized.tsx` + garde client `useAuth` (redirection `/login?from=`) | Écran « Il faut être connecté pour voir ça. » ; `app/layout` redirige aussi les non-connectés vers /login ; le callback OAuth 401 renvoie vers l'auth. |
| 403 | `app/forbidden.tsx` + garde client (destination par rôle) | Écran « Cet espace est réservé à un autre rôle. » ; `destinationForUser` redirige vers l'espace du rôle. |
| 404 | `app/not-found.tsx` (et `notFound()` côté serveur, `[...slug]` implicite) | Écran « Cette page n'existe pas. » ; statut HTTP 404 rendu. |
| 405 / 409 / 410 / 429 | Handlers côté client | Réponses inline contextualisées (inscription 409 doublon, 429 rate-limit, etc.). |
| 500 | `app/error.tsx` + 5 `app/{patient,medecin,personnel,admin,espace-etablissement}/error.tsx` | Écran « Un incident est survenu. » avec digest visible + rapport technique copiable. |
| 501 / 505 | Hors scope | Le backend n'expose ni upgrade WebSocket brut ni méthodes non supportées. |
| 502 / 503 / 504 | `app/error.tsx` (crash runtime, chunk périmé) et `app/indisponible/page.tsx` (maintenance) | Écran 503 lisible avec bouton Réessayer ; les données ne sont pas perdues (state serveur externe). |

### Erreurs d'exécution client (React)

| Classe | Où c'est traité |
|---|---|
| Exception dans un segment de route | Le `error.tsx` le plus proche (`app/error.tsx` racine ou par segment). |
| Exception dans le layout racine | `app/global-error.tsx` (remplace le layout ; document autonome avec `<html lang="fr">`). |
| Échec d'import de chunk après déploiement | Idem `app/error.tsx` ; « Réessayer » recharge la route, purge le chunk périmé. |
| Mismatch d'hydratation | Même frontière ; digest visible + rapport copiable pour diagnostic. |
| Erreur d'un composant isolé (panneau) | `PanelErrorBoundary` (`components/ui/PanelErrorBoundary.tsx`) : bannière amber inline, le reste de l'espace reste utilisable. |

### Erreurs réseau et de données

| Classe | Où c'est traité |
|---|---|
| Backend injoignable (proxy /api) | `502 { error: 'backend_unreachable' }` pour `/api/*` ; les pages affichent un état vide + « Réessayer » inline (jamais de crash). |
| Requêtes API 401 en vol | Intercepteur axios : refresh unique puis retry ; si échec, états inline. |
| Image/vidéo distante en échec | Fallback de chaque composant (Carnet, PDF skeletons). |

## 2. Les écrans

Composant unique : `components/ui/ErrorShell.tsx`, variantes par `kind`.

| Kind | Code | Titre | Route(s) |
|---|---|---|---|
| `notFound` | HTTP 404 | « Cette page n'existe pas. » | `app/not-found.tsx` |
| `serverError` | HTTP 500 | « Un incident est survenu. » | `app/error.tsx`, `app/*/error.tsx` (× 5 segments), `RouteErrorFallback` |
| `forbidden` | HTTP 403 | « Cet espace est réservé à un autre rôle. » | `app/forbidden.tsx` |
| `unauthorized` | HTTP 401 | « Il faut être connecté pour voir ça. » | `app/unauthorized.tsx` |
| `unavailable` | HTTP 503 | « Le service est momentanément indisponible. » | `app/indisponible/page.tsx` |
| (document global) | HTTP 500 | « Un incident est survenu. » | `app/global-error.tsx` (autonome, sans providers) |

Interactions sur chaque écran :

- **Action principale** : retour à l'accueil (404, 500, 403) ; rechargement
  de la session (401) ; rechargement de la page (503).
- **Action secondaire** : « Revenir en arrière » (404, 403), « Réessayer »
  (500, 503).
- **Détail technique** (quand une `Error` est transmise) : panneau repliable
  avec message, digest, URL, navigateur, pile. Bouton « Copier le rapport » :
  produit un rapport prêt à coller dans un ticket support (aucune donnée
  sensible n'y figure, uniquement la trace technique visible par l'utilisateur
  dans sa propre session).
- **Support** : bloc d'aide pleinement visible (icône, titre, délai de
  réponse annoncé, bouton « Écrire au support »). Aucun numéro d'urgence
  non actif n'est affiché.
- **Signature de la plateforme** : marque MediSecours+ et devise, sans
  ligne de séparation décorative.

## 3. Recette rapide

```bash
# 404 : ouvrez n'importe quelle URL inexistante
http://localhost:3000/nimporte-quoi

# 500 : lancez le serveur de dev, ajoutez temporairement `throw new Error('test')`
# dans une page ; la frontière du segment s'affiche avec le bouton « détail technique ».
# (la page doit être dynamique : `export const dynamic = 'force-dynamic'`)

# 503 (indisponibilité volontaire)
http://localhost:3000/indisponible
```

Vérifications automatisées :

| Vérification | Commande |
|---|---|
| i18n (clés FR/EN complètes) | `node --test src/lib/i18nKeys.test.mjs` |
| Types | `npx tsc --noEmit` |
| Build prod | `npm run build` |
| Rendu prod 404/503 | serveur standalone, `curl -s http://127.0.0.1:PORT/_not-found` |

## 4. Principes de copie

- Vouvoiement, phrases complètes, zéro jargon (« digest » est uniquement
  dans le panneau technique).
- Jamais de ton sensationnel, jamais d'humour, jamais d'émoji.
- Chaque écran dit : ce qui s'est passé, ce qui est sûr (vos données), ce
  que vous pouvez faire maintenant, et où écrire si ça dure.
