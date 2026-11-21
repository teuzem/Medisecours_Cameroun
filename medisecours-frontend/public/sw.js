/* MediSecours+ service worker v6 : offline, cache, push, installation. */
const CACHE = 'medisecours-v6';
const RUNTIME = 'medisecours-runtime-v6';
const SHELL = [
  '/',
  '/offline',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon-180.png',
  '/icons/caduceus.svg',
  '/brand/medisecours-logo.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

/** Réseau d'abord pour la navigation, avec repli hors ligne. */
// Les espaces authentifiés ne sont jamais mis en cache : on évite qu'une
// page contenant des données de santé reste sur un appareil partagé.
const PRIVATE_PREFIXES = [
  '/patient', '/medecin', '/personnel', '/admin', '/brenyayel-admin',
  '/messages', '/notifications', '/profil', '/espace-etablissement', '/parametres',
];

async function navigationHandler(request) {
  const url = new URL(request.url);
  const isPrivate = PRIVATE_PREFIXES.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`));
  try {
    const response = await fetch(request);
    if (response && response.ok && !isPrivate) {
      const cache = await caches.open(RUNTIME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    if (isPrivate) return (await caches.match('/offline')) || Response.error();
    const cached = await caches.match(request) || await caches.match('/');
    return cached || (await caches.match('/offline')) || Response.error();
  }
}

/**
 * Assets : réseau d'abord pour les chunks JavaScript (ils changent à chaque
 * déploiement et un ancien chunk cassait l'application après une mise à jour),
 * cache d'abord pour les images et polices qui sont immuables.
 */
async function assetHandler(request, networkFirst) {
  if (networkFirst) {
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        const cache = await caches.open(RUNTIME);
        cache.put(request, response.clone());
      }
      return response;
    } catch {
      return (await caches.match(request)) || Response.error();
    }
  }
  const cached = await caches.match(request);
  if (cached) {
    fetch(request).then((response) => {
      if (response && response.ok) caches.open(RUNTIME).then((c) => c.put(request, response.clone()));
    }).catch(() => undefined);
    return cached;
  }
  const response = await fetch(request);
  if (response && response.ok) {
    const cache = await caches.open(RUNTIME);
    cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET') return;
  // Les appels API (sessions, notifications, dossiers) ne sont jamais mis en cache :
  // ils doivent toujours refléter l'état réel du compte.
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigationHandler(request));
    return;
  }
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.mjs') ||
    url.pathname.endsWith('.css')
  ) {
    event.respondWith(assetHandler(request, true));
    return;
  }
  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/brand/') ||
    url.pathname.startsWith('/images/') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg')
  ) {
    event.respondWith(assetHandler(request, false));
  }
});

/* Push : même présentation que les notifications in-app, au nom de la plateforme. */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'MediSecours+', body: event.data ? event.data.text() : '' }; }
  const appName = data.appName || 'MediSecours+';
  const options = {
    body: data.detail || data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-monochrome-512.png',
    tag: data.tag || 'medisecours-notification',
    renotify: data.renotify !== false,
    requireInteraction: data.requireInteraction !== false,
    silent: false,
    vibrate: [180, 80, 180],
    lang: 'fr',
    timestamp: Date.now(),
    actions: [
      { action: 'open', title: 'Ouvrir' },
      { action: 'dismiss', title: 'Ignorer' },
    ],
    data: { url: data.url || '/notifications', appName },
  };
  event.waitUntil(self.registration.showNotification(data.title || appName, options));
});

self.addEventListener('notificationclick', (event) => {
  const action = event.action;
  event.notification.close();
  if (action === 'dismiss') return;
  const targetUrl = (event.notification.data && event.notification.data.url) || '/notifications';
  event.waitUntil((async () => {
    const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of allClients) {
      if (client.url.includes(self.location.origin)) {
        await client.focus();
        if ('navigate' in client) {
          try { await client.navigate(targetUrl); } catch { /* déjà sur la page */ }
        }
        return;
      }
    }
    await self.clients.openWindow(targetUrl);
  })());
});

/* Mise à jour contrôlée depuis l'interface. */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
