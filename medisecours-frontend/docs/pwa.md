# PWA MediSecours+ — installation, APK et vérification

## Ce qui est en place
- **Manifeste complet** (`public/manifest.webmanifest`) : `id`, `start_url`, `scope`, `display` + `display_override`, couleurs, catégories, icônes `any` (192/512), `maskable` 512, `monochrome` 512, Apple 180, raccourcis (SOS, premiers soins, carte), captures d'écran pour l'invite Android, `share_target`.
- **Icônes vectorielles** : maîtrise SVG dans `scripts/generate-pwa-assets.cjs` (croix médicale mint, cœur, pouls, fond navy, zone de sécurité 80 % pour les masques Android). Régénération : `node scripts/generate-pwa-assets.cjs`.
- **Service worker v3** (`public/sw.js`) : installation avec précache du shell, navigation « réseau d'abord » avec repli `offline`, assets hachés Next.js en « cache d'abord + revalidation », API **jamais** mis en cache (sessions/auth), push avec nom `MediSecours+`, badge, actions Ouvrir/Ignorer, vibration, `notificationclick` avec navigation ou ouverture de fenêtre, message `SKIP_WAITING`.
- **Bannière d'installation** (`src/components/pwa/InstallBanner.tsx`) : bandeau haut fermable, `beforeinstallprompt` (Chrome/Edge/Samsung), feuille d'instructions iOS (Partager → Sur l'écran d'accueil → Ajouter), report **7 jours**, **2 fois maximum**, puis plus jamais d'affichage ; arrêt définitif dès que l'app est installée (`appinstalled` / `display-mode: standalone`).
- **Page hors ligne** (`/offline`), métadonnées Apple/mobile (`layout.tsx`), `sitemap.xml` et `robots.txt` existants.

## Tester l'installation
1. **Android / Desktop (Chrome, Edge)** : ouvrir le site en HTTPS → la bannière apparaît → « Installer » déclenche le dialogue natif. Vérifier aussi l'icône « installer » dans la barre d'adresse.
2. **iPhone / iPad** : ouvrir dans **Safari** (Chrome iOS ne peut pas installer de PWA) → bannière → « Installer » affiche les 3 étapes. S'assurer que le site est bien ouvert via Safari, pas dans une webview.
3. **Mode installé** : `display: standalone` masque la bannière, la barre d'adresse disparaît.
4. **Hors ligne** : installer, couper le réseau, rouvrir l'app → la page d'accueil et les pages déjà visitées s'affichent, `/api` renvoie une erreur propre.

## Construire l'APK (Trusted Web Activity, Bubblewrap)
```bash
npm i -g @bubblewrap/cli
mkdir -p ~/medisecours-twa && cd ~/medisecours-twa
bubblewrap init --manifest https://medisecours.batirlepays.com/manifest.webmanifest
# Remplacer le twa-manifest.json généré par celui du dépôt (package cm.medisecours.app)
bubblewrap build
# APK : app-release-signed.apk ; AAB : bubblewrap build --aab (mettre "aab": true)
```
1. `bubblewrap build` affiche l'empreinte SHA-256 de la signature.
2. Écrire le fichier de vérification avec cette empreinte :
   ```bash
   node scripts/write-assetlinks.cjs AA:BB:...   # 64 caractères hex, sans espaces
   ```
   Le script génère `public/.well-known/assetlinks.json` pour le paquet
   `cm.medisecours.app`. Le commiter puis redéployer le frontend **avant** de
   publier l'APK, sinon la TWA s'ouvre avec la barre d'adresse.
3. Vérifier avec `bubblewrap validate`.
4. Pour publier sur le Play Store : générer l'AAB et compléter la fiche (captures de `public/icons/`).

## SEO
- `metadataBase`, OpenGraph, Twitter, canonical, robots, `sitemap.ts`, icônes multidimension déclarées dans `src/app/layout.tsx`.
- Les espaces authentifiés et `/api` sont `disallow` dans `robots.ts`.
- PWA installable = signal de qualité supplémentaire pour les moteurs ; le manifeste et le SW sont servis à la racine.

## Pièges à éviter
- Ne **jamais** mettre `/api/*` en cache dans le service worker (sessions, notifications, dossiers).
- Le `purpose: maskable` doit rester un fichier **séparé** du `any` (sinon l'icône apparaît trop petite).
- `beforeinstallprompt` ne se déclenche qu'une fois par visite et nécessite un geste utilisateur ; iOS n'a pas cet événement.
- Après modification du SW, incrémenter `CACHE`/`RUNTIME` et la version du commentaire en tête de `sw.js`.
