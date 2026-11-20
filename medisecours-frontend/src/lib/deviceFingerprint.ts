/**
 * Signal local de l'appareil pour la détection avancée des connexions.
 *
 * Le navigateur envoie au backend un identifiant stable de profil (conservé
 * dans localStorage) et des caractéristiques matérielles non personnelles :
 * résolution d'écran, fuseau horaire, langue, cœurs CPU, mémoire, tactile.
 * Le tout est haché en SHA-256 : aucune donnée brute ne quitte l'appareil.
 *
 * Cela permet de distinguer deux ordinateurs ayant exactement le même
 * User-Agent, sans utiliser l'adresse IP (qui change de réseau).
 */

const STORAGE_KEY = 'medisecours_device_id'
let cachedSignal: Promise<string | null> | null = null

function deviceId(): string {
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY)
    if (existing && /^[a-f0-9-]{36}$/i.test(existing)) return existing
    const created = typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`
    window.localStorage.setItem(STORAGE_KEY, created)
    return created
  } catch {
    return 'ephemeral-device'
  }
}

export function collectDeviceSignal(): Promise<string | null> {
  if (typeof window === 'undefined' || !globalThis.crypto?.subtle) return Promise.resolve(null)
  if (cachedSignal) return cachedSignal

  cachedSignal = (async () => {
    try {
      const nav = navigator as Navigator & { deviceMemory?: number }
      const payload = {
        id: deviceId(),
        ua: nav.userAgent,
        lang: nav.language,
        langs: (nav.languages || []).slice(0, 5).join(','),
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        screen: `${screen.width}x${screen.height}x${screen.colorDepth}`,
        dpr: window.devicePixelRatio,
        cores: nav.hardwareConcurrency ?? 0,
        memory: nav.deviceMemory ?? 0,
        touch: nav.maxTouchPoints ?? 0,
        platform: nav.platform,
        vendor: nav.vendor,
      }
      const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)))
      return Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, '0')).join('')
    } catch {
      return null
    }
  })()

  return cachedSignal
}

/** En-tête HTTP prêt à l'emploi pour les endpoints de connexion. */
export async function deviceSignalHeaders(): Promise<Record<string, string>> {
  const signal = await collectDeviceSignal()
  return signal ? { 'X-Device-Signal': signal } : {}
}
