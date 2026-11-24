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

export type PushServerStatus = {
  configured: boolean
  publicKey: string | null
  count: number
  subscriptions: Array<{ host: string; lastSuccessAt: string | null }>
}

/** État côté serveur : le badge peut s'afficher sans qu'aucun abonnement existe. */
export async function getPushServerStatus(): Promise<PushServerStatus | null> {
  try {
    const res = await api.get('/api/push/status')
    const data = res.data
    if (!data || typeof data.count !== 'number') return null
    return {
      configured: Boolean(data.configured),
      publicKey: typeof data.publicKey === 'string' ? data.publicKey : null,
      count: data.count,
      subscriptions: Array.isArray(data.subscriptions) ? data.subscriptions : [],
    }
  } catch {
    return null
  }
}

/**
 * Empreinte de la clé publique VAPID utilisée lors de l'abonnement.
 * Elle est publique : elle sert uniquement à détecter une rotation de clés
 * côté serveur et à forcer un nouvel abonnement, sinon le serveur de push
 * refuse les messages d'un abonnement établi avec l'ancienne clé.
 */
const VAPID_FINGERPRINT_KEY = 'medisecours.push.vapidKey'

function readLocal(key: string): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeLocal(key: string, value: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Stockage indisponible : l'abonnement reste valide pour la session.
  }
}

function clearLocal(key: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(key)
  } catch {
    // ignoré
  }
}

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

  const server = await getPushServerStatus()
  let browserSubscribed = false
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    browserSubscribed = Boolean(await registration?.pushManager.getSubscription())
  } catch {
    // Pas d'enregistrement existant : on retombe sur la permission.
  }

  if (browserSubscribed && server && server.count > 0) return 'subscribed'
  // Abonnement présent dans le navigateur mais absent du serveur : il faut
  // le réenregistrer, sinon aucun message ne peut être livré.
  if (browserSubscribed && server && server.count === 0) return 'granted'
  if (browserSubscribed && !server) return 'granted'

  return permission === 'granted' ? 'granted' : 'default'
}

async function fetchVapidPublicKey(): Promise<string | null> {
  const res = await api.get('/api/push/vapid-key')
  const publicKey = res.data?.publicKey
  return typeof publicKey === 'string' && publicKey.length > 0 ? publicKey : null
}

async function persistSubscription(subscription: PushSubscription, publicKey: string): Promise<boolean> {
  const json = subscription.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    return false
  }
  await api.post('/api/push/subscriptions', {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    userAgent: navigator.userAgent,
  })
  writeLocal(VAPID_FINGERPRINT_KEY, publicKey)
  return true
}

/**
 * Réaligne silencieusement l'abonnement quand la clé VAPID du serveur change.
 * Sans cela, un utilisateur déjà abonné continue d'afficher « activées » mais
 * ne reçoit plus rien : le serveur de push rejette l'ancienne clé.
 */
export async function resyncPushSubscription(): Promise<void> {
  if (!isPushSupported() || Notification.permission !== 'granted') return
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (!registration) return
    const server = await getPushServerStatus()
    if (!server?.configured) return
    const publicKey = server.publicKey ?? await fetchVapidPublicKey()
    if (!publicKey) return

    const current = await registration.pushManager.getSubscription()
    if (current && readLocal(VAPID_FINGERPRINT_KEY) === publicKey) {
      // Abonnement présent mais absent du serveur (base réinitialisée) :
      // on le réenregistre sans demander une nouvelle permission.
      if (server.count === 0) await persistSubscription(current, publicKey)
      return
    }
    if (current) {
      try {
        await current.unsubscribe()
      } catch {
        // L'ancien endpoint sera retiré côté serveur s'il répond 403/404/410.
      }
    }
    const next = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey).buffer as ArrayBuffer,
    })
    await persistSubscription(next, publicKey)
  } catch {
    // La resynchronisation est discrète : l'utilisateur pourra réactiver
    // manuellement depuis la page Sécurité.
  }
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

    const publicKey = await fetchVapidPublicKey()
    if (!publicKey) {
      return { ok: false, reason: 'unconfigured' }
    }

    let subscription = await registration.pushManager.getSubscription()
    // Un abonnement créé avec une ancienne clé VAPID reste présent sur
    // l'appareil mais le serveur de push le rejette. On le remplace.
    if (subscription && readLocal(VAPID_FINGERPRINT_KEY) !== publicKey) {
      try {
        await subscription.unsubscribe()
      } catch {
        // Le serveur de push nettoiera l'ancien endpoint s'il répond 404/410.
      }
      subscription = null
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey).buffer as ArrayBuffer,
      })
    }

    if (!await persistSubscription(subscription, publicKey)) {
      return { ok: false, reason: 'error' }
    }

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
    clearLocal(VAPID_FINGERPRINT_KEY)

    return true
  } catch {
    return false
  }
}

/**
 * Envoie une notification de contrôle à tous les appareils abonnés du compte.
 * Permet de vérifier en quelques secondes que la chaîne VAPID fonctionne,
 * sans attendre le prochain rappel santé.
 */
export async function sendTestPush(): Promise<boolean> {
  try {
    await api.post('/api/push/test')
    return true
  } catch {
    return false
  }
}
