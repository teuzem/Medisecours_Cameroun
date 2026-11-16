/* MediSecours+ service worker : notifications push persistantes (rappels santé). */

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

  const title = data.title || 'MediSecours+ : rappel'
  const options = {
    body: data.detail || data.body || '',
    icon: '/brand/medisecours-logo.png',
    badge: '/brand/medisecours-logo.png',
    tag: data.tag || 'medisecours-rappel',
    renotify: true,
    requireInteraction: data.requireInteraction !== false,
    vibrate: [180, 80, 180],
    data: { url: data.url || '/patient/notifications' },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = (event.notification.data && event.notification.data.url) || '/patient/notifications'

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
