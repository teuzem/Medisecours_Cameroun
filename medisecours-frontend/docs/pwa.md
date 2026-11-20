# PWA MediSecours+, installation et APK

## Ce qui est en place

Le manifeste (`public/manifest.webmanifest`) contient le nom, la couleur, les raccourcis SOS, premiers soins et carte, ainsi que deux captures d'écran réelles de la page d'accueil. Les icônes viennent du tracé `heart-pulse` de Lucide, licence ISC, repris tel quel dans `scripts/generate-pwa-assets.cjs`. Il n'y a ni image générée, ni dégradé, ni motif décoratif.

Le service worker (`public/sw.js`) met en cache la page d'accueil et les pages publiques déjà visitées. Il ne met jamais en cache les appels `/api` ni les espaces patient, médecin, personnel et administration. Il affiche aussi les notifications push au nom de MediSecours+, avec les actions Ouvrir et Ignorer.

Le bandeau d'ajout s'affiche au-dessus du header. Sur Android et desktop, le bouton ouvre la fenêtre d'installation du navigateur. Sur iPhone et iPad, il ouvre les trois étapes du menu Partager de Safari. Fermer le bandeau le cache tout de suite. Il revient sept jours plus tard, une seule fois. Après la deuxième fermeture, il ne revient plus. Il disparaît aussi dès que l'application est installée.

La page `/offline` s'affiche quand la connexion est coupée. Les métadonnées de `layout.tsx` couvrent iOS, Android, le titre, la description, OpenGraph, Twitter, le sitemap et robots.txt.

## Vérifier l'installation

1. Android ou desktop, avec Chrome ou Edge : ouvrir le site en HTTPS, puis toucher Ajouter à l'écran d'accueil. Le navigateur affiche sa fenêtre d'installation.
2. iPhone ou iPad : ouvrir le site dans Safari, toucher Partager, puis Sur l'écran d'accueil, puis Ajouter. Les autres navigateurs iOS n'installent pas les PWA.
3. Une fois installée, l'application s'ouvre en plein écran et le bandeau disparaît.
4. Pour tester le mode hors ligne, installer l'application, couper le réseau, puis rouvrir une page déjà visitée.

Les captures du manifeste sont de vraies captures prises avec Playwright et le navigateur Chrome installé :

```bash
npx playwright screenshot --browser chromium --channel chrome --viewport-size "1280,720" --wait-for-timeout 5000 http://localhost:3000/ public/icons/screenshot-desktop.png
npx playwright screenshot --browser chromium --channel chrome --viewport-size "390,844" --wait-for-timeout 5000 http://localhost:3000/ public/icons/screenshot-mobile.png
```

## Construire l'APK

Le fichier `twa-manifest.json` est prêt pour Bubblewrap avec le paquet `cm.medisecours.app`.

```bash
npm i -g @bubblewrap/cli
mkdir -p ~/medisecours-twa && cd ~/medisecours-twa
bubblewrap init --manifest https://medisecours.batirlepays.com/manifest.webmanifest
# remplacer le twa-manifest.json généré par celui du dépôt
bubblewrap build
```

Bubblewrap affiche une empreinte SHA-256 à la fin du build. La passer au script, puis redéployer le frontend avant de publier l'APK :

```bash
node scripts/write-assetlinks.cjs AA:BB:...
```

Le script écrit `public/.well-known/assetlinks.json`. Sans ce fichier, la TWA s'ouvre avec la barre d'adresse. `bubblewrap validate` permet de vérifier la configuration. Pour le Play Store, générer l'AAB avec `bubblewrap build --aab` après avoir mis `"aab": true` dans le manifeste.

## Points à surveiller

Ne jamais mettre les appels `/api` en cache dans le service worker : ils contiennent les sessions et les dossiers médicaux. Garder l'icône `maskable` dans un fichier séparé de l'icône `any`, sinon Android l'affiche trop petite. `beforeinstallprompt` ne se déclenche qu'après un geste de l'utilisateur et n'existe pas sur iOS. Après une modification du service worker, changer la version de `CACHE` et de `RUNTIME` en tête de `sw.js`.
