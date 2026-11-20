/**
 * Abonnement Web Push pour les rappels santé (CPN, DPA, CPON, vaccinations).
 *
 * Le navigateur s'abonne auprès du service push (FCM, autopush, WNS) via le
 * service worker /sw.js et la clé publique VAPID servie par le backend. Les
 * abonnements sont enregistrés sur /api/push/subscriptions et utilisés par
 * app:send-rappels pour livrer des notifications persistantes (elles ne se
 * ferment pas toutes seules).
 */
import api from '../api/axios'
import { registerServiceWorker, updateServiceWorker } from './serviceWorker'

export type PushSupport = 'unsupported' | 'subscribed' | 'granted' | 'denied' | 'default'

export function isPushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export async function getPushSupport(): Promise<PushSupport> {
  if (!isPushSupported()) return 'unsupported'
  const permission = Notification.permission
  if (permission === 'denied') return 'denied'

  try {
    const registration = await navigator.serviceWorker.getRegistration()
    const subscription = await registration?.pushManager.getSubscription()
    if (subscription) return 'subscribed'
  } catch {
    // Pas d'enregistrement existant : on retombe sur la permission.
  }

  return permission === 'granted' ? 'granted' : 'default'
}

async function fetchVapidPublicKey(): Promise<string | null> {
  const res = await api.get('/api/push/vapid-key')
  const publicKey = res.data?.publicKey
  return typeof publicKey === 'string' && publicKey.length > 0 ? publicKey : null
}

export async function enablePushReminders(): Promise<{ ok: boolean; reason?: 'denied' | 'unsupported' | 'unconfigured' | 'error' }> {
  if (!isPushSupported()) {
    return { ok: false, reason: 'unsupported' }
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    return { ok: false, reason: 'denied' }
  }

  try {
    const registration = await registerServiceWorker()
    // Force la mise à jour du service worker après un déploiement.
    await updateServiceWorker()

    let subscription = await registration.pushManager.getSubscription()
    if (!subscription) {
      const publicKey = await fetchVapidPublicKey()
      if (!publicKey) {
        return { ok: false, reason: 'unconfigured' }
      }
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey).buffer as ArrayBuffer,
      })
    }

    const json = subscription.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, reason: 'error' }
    }

    await api.post('/api/push/subscriptions', {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      userAgent: navigator.userAgent,
    })

    return { ok: true }
  } catch (error) {
    console.error('Push subscription failed', error)
    return { ok: false, reason: 'error' }
  }
}

export async function disablePushReminders(): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    const subscription = await registration?.pushManager.getSubscription()
    const endpoint = subscription?.endpoint

    if (subscription) {
      await subscription.unsubscribe()
    }

    await api.delete('/api/push/subscriptions', endpoint ? { data: { endpoint } } : undefined)

    return true
  } catch {
    return false
  }
}
