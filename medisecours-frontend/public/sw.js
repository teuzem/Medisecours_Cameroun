/* MediSecours+ service worker v2 : notifications push (rappels, dossier, securite). */

self.addEventListener('install', (event) => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch (error) {
    data = { title: 'MediSecours+', body: event.data ? event.data.text() : '' }
  }

  const appName = data.appName || 'MediSecours+'
  const title = data.title || appName
  const target = data.url || '/notifications'
  const options = {
    body: data.detail || data.body || '',
    icon: '/brand/medisecours-logo.png',
    badge: '/brand/medisecours-logo.png',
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
    data: { url: target, appName },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  const action = event.action
  event.notification.close()
  if (action === 'dismiss') return
  const targetUrl = (event.notification.data && event.notification.data.url) || '/notifications'

  event.waitUntil((async () => {
    const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of allClients) {
      if (client.url.includes(self.location.origin)) {
        await client.focus()
        if ('navigate' in client) {
          try {
            await client.navigate(targetUrl)
          } catch (error) {
            // Navigation best effort : la fenêtre est déjà au bon domaine.
          }
        }
        return
      }
    }
    await self.clients.openWindow(targetUrl)
  })())
})
