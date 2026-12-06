/* MediSecours+ service worker v11 : offline, cache, push appels, installation. */
const CACHE = 'medisecours-v11';
const RUNTIME = 'medisecours-runtime-v11';
const SHELL = [
  '/offline',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon-180.png',
  '/icons/caduceus.svg',
  '/brand/medisecours-logo.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async (url) => {
      try {
        const response = await fetch(url, { cache: 'no-store' });
        if (response && response.ok) await cache.put(url, response.clone());
      } catch {
        // Un asset absent ne doit pas empêcher l'installation du service worker.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

/** Les espaces authentifiés ne sont jamais mis en cache. */
const PRIVATE_PREFIXES = [
  '/patient', '/medecin', '/personnel', '/admin', '/brenyayel-admin',
  '/messages', '/notifications', '/profil', '/espace-etablissement', '/parametres',
];

function isHtml(response) {
  if (!response || !response.ok) return false;
  const type = (response.headers && response.headers.get('content-type')) || '';
  return type.indexOf('text/html') !== -1;
}

/**
 * La racine est le point d'entrée de l'application installée. Si un cache
 * intermédiaire renvoie un 404 pendant un déploiement, on refait une requête
 * unique avec un paramètre qui change, puis on ne met jamais cette réponse
 * en cache.
 */
async function fetchNavigation(request, url) {
  const response = await fetch(request);
  if (url.pathname === '/' && !isHtml(response)) {
    const bust = new URL(url.toString());
    bust.searchParams.set('sw', String(Date.now()));
    const retry = await fetch(bust.toString(), { cache: 'no-store', headers: { Accept: 'text/html' } });
    if (isHtml(retry)) return retry;
  }
  return response;
}

async function navigationHandler(request) {
  const url = new URL(request.url);
  const isPrivate = PRIVATE_PREFIXES.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`));
  try {
    const response = await fetchNavigation(request, url);
    if (isHtml(response) && !isPrivate) {
      const cache = await caches.open(RUNTIME);
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    if (isPrivate) {
      const offline = await caches.match('/offline');
      return isHtml(offline) ? offline : Response.error();
    }
    const cached = await caches.match(request);
    if (isHtml(cached)) return cached;
    const home = await caches.match('/');
    if (isHtml(home)) return home;
    const offline = await caches.match('/offline');
    return isHtml(offline) ? offline : Response.error();
  }
}

/**
 * Assets : réseau d'abord pour les chunks JavaScript, qui changent à chaque
 * déploiement, cache d'abord pour les images et polices immuables.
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
      const cached = await caches.match(request);
      return cached || Response.error();
    }
  }
  const cached = await caches.match(request);
  if (cached && cached.ok) {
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
    url.pathname.startsWith('/splash/') ||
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
  const isIncomingCall = data.type === 'call_incoming' || (data.tag || '').startsWith('call-');
  const options = {
    body: data.detail || data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-monochrome-512.png',
    tag: data.tag || 'medisecours-notification',
    renotify: data.renotify !== false,
    requireInteraction: data.requireInteraction !== false,
    silent: false,
    // Appel entrant, app fermée ou en arrière-plan : vibration longue et
    // répétée sur l'appareil, comme un appel WhatsApp.
    vibrate: isIncomingCall
      ? [400, 200, 400, 200, 400, 800, 400, 200, 400, 200, 400]
      : [180, 80, 180],
    lang: 'fr',
    timestamp: Date.now(),
    actions: isIncomingCall
      ? [
          { action: 'open', title: 'Répondre' },
          { action: 'dismiss', title: 'Refuser' },
        ]
      : [
          { action: 'open', title: 'Ouvrir' },
          { action: 'dismiss', title: 'Ignorer' },
        ],
    data: { url: data.url || '/notifications', appName, type: data.type || null },
  };
  event.waitUntil(self.registration.showNotification(data.title || appName, options));
  // La page ouverte (même masquée) rafraîchit ses compteurs dès que le push
  // arrive : les badges restent justes sans attendre un focus ou un WebSocket.
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((clients) => clients.forEach((client) => client.postMessage({ type: 'messaging-counters-refresh' })))
    .catch(() => undefined));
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
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data.type === 'CLEAR_CACHE') {
    event.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    })());
  }
});
