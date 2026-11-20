/**
 * Enregistrement unique du service worker MediSecours+.
 *
 * Le SW doit être enregistré au démarrage de l'application (et pas seulement
 * quand l'utilisateur active les notifications) : c'est ce qui rend la PWA
 * installable, donne accès au mode hors ligne et permet les notifications
 * push sur Android, iOS (PWA installée) et Desktop.
 */
let registrationPromise: Promise<ServiceWorkerRegistration> | null = null

export function isServiceWorkerSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator
}

export function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  if (!isServiceWorkerSupported()) {
    return Promise.reject(new Error('Service worker non pris en charge'))
  }

  if (!registrationPromise) {
    registrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(async (registration) => {
        await navigator.serviceWorker.ready
        return registration
      })
      .catch((error) => {
        // Autorise une nouvelle tentative lors du prochain appel.
        registrationPromise = null
        throw error
      })
  }

  return registrationPromise
}

/** Demande une mise à jour du SW (utile après un déploiement). */
export async function updateServiceWorker(): Promise<void> {
  const registration = await registerServiceWorker()
  await registration.update()
}
