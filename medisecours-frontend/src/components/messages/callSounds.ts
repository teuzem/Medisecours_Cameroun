'use client'

/**
 * Sonneries entrante/sortante et vibrations des appels, façon WhatsApp.
 *
 * - De vrais fichiers audio sont joués en boucle sur l'appareil.
 * - `installAudioUnlock()` précharge les lecteurs et les déverrouille au
 *   premier geste tactile/souris/clavier (les navigateurs bloquent tout son
 *   avant une interaction). Une sonnerie demandée avant ce geste est
 *   rejouée automatiquement dès qu'il a lieu.
 * - Si le navigateur refuse le fichier (politique autoplay, format…), un
 *   repli WebAudio génère la même cadence de sonnerie sur l'appareil.
 * - La vibration est réarmée à chaque cycle car Chrome/Android l'arrête en
 *   arrière-plan ; elle repart aussi au retour au premier plan.
 *   (Safari iOS n'expose aucune API vibration : limitation du système,
 *   compensée par la notification push du service worker app fermé.)
 */

type Mode = 'incoming' | 'outgoing'

const SOURCES: Record<Mode, string> = {
  incoming: '/sounds/call-incoming.wav',
  outgoing: '/sounds/call-outgoing.wav',
}

const VIBRATIONS: Record<Mode, number[]> = {
  incoming: [300, 150, 300, 150, 300, 1000],
  outgoing: [120, 1880],
}

const VOLUMES: Record<Mode, number> = { incoming: 0.95, outgoing: 0.55 }

const players: Partial<Record<Mode, HTMLAudioElement>> = {}
let unlocked = false
let current: Mode | null = null
let pending: Mode | null = null
let vibrationTimer: ReturnType<typeof setInterval> | null = null
let synthTimer: ReturnType<typeof setInterval> | null = null
let synthContext: AudioContext | null = null
let audioFailed: Partial<Record<Mode, boolean>> = {}

function player(mode: Mode): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null
  if (!players[mode]) {
    try {
      const audio = new Audio(SOURCES[mode])
      audio.loop = true
      audio.preload = 'auto'
      audio.volume = VOLUMES[mode]
      audio.setAttribute('playsinline', '')
      audio.addEventListener('error', () => { audioFailed[mode] = true }, { once: true })
      players[mode] = audio
    } catch {
      audioFailed[mode] = true
      return null
    }
  }
  return players[mode] ?? null
}

function vibrate(mode: Mode) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try { navigator.vibrate(VIBRATIONS[mode]) } catch { /* appareil sans moteur */ }
}

function stopVibration() {
  if (vibrationTimer) { clearInterval(vibrationTimer); vibrationTimer = null }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate(0) } catch { /* ignoré */ }
  }
}

function ensureSynthContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    if (!synthContext) synthContext = new Ctor()
    if (synthContext.state === 'suspended') void synthContext.resume().catch(() => {})
    return synthContext
  } catch {
    return null
  }
}

function synthTone(frequency: number, duration: number, volume: number, when = 0) {
  const ctx = ensureSynthContext()
  if (!ctx) return
  try {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const start = ctx.currentTime + when
    osc.type = 'sine'
    osc.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(gain).connect(ctx.destination)
    osc.start(start)
    osc.stop(start + duration + 0.05)
  } catch { /* WebAudio indisponible */ }
}

function synthRing(mode: Mode) {
  if (mode === 'incoming') {
    synthTone(880, 0.42, 0.16)
    synthTone(880, 0.42, 0.16, 0.55)
  } else {
    synthTone(440, 0.45, 0.1)
  }
}

function startSynth(mode: Mode) {
  if (synthTimer) { clearInterval(synthTimer); synthTimer = null }
  synthRing(mode)
  synthTimer = setInterval(() => { if (current === mode) synthRing(mode) }, 2000)
}

function stopSynth() {
  if (synthTimer) { clearInterval(synthTimer); synthTimer = null }
}

/** Doit être appelé une fois au montage de l'application, côté client. */
export function installAudioUnlock() {
  if (typeof window === 'undefined' || unlocked) return

  // Précharge les deux lecteurs dès maintenant : sans cela, le déverrouillage
  // ci-dessous n'avait aucun lecteur à déverrouiller sur les appareils qui
  // n'avaient pas encore reçu d'appel.
  player('incoming')
  player('outgoing')

  const events = ['pointerdown', 'touchstart', 'keydown', 'click'] as const
  const detachGestures = () => {
    events.forEach((name) => document.removeEventListener(name, unlock, { capture: true }))
  }

  const unlock: () => void = () => {
    if (unlocked) { detachGestures(); return }
    unlocked = true
    detachGestures()

    ;(Object.keys(players) as Mode[]).forEach((mode) => {
      const audio = players[mode]
      if (!audio || current === mode) return
      const previous = audio.volume
      audio.volume = 0
      void audio.play().then(() => {
        audio.pause()
        audio.currentTime = 0
        audio.volume = previous
      }).catch(() => { audio.volume = previous })
    })

    // Débloque aussi WebAudio (repli sonnerie) pendant le geste.
    ensureSynthContext()

    if (pending) {
      const mode = pending
      pending = null
      if (current === mode) startRingtone(mode)
    }
  }

  events.forEach((name) => document.addEventListener(name, unlock, { capture: true, passive: true }))
}

function onVisibilityChange() {
  if (document.visibilityState !== 'visible' || !current) return
  const mode = current
  const audio = player(mode)
  if (audio && !audioFailed[mode] && audio.paused) {
    void audio.play().catch(() => { if (current === mode && unlocked) startSynth(mode) })
  }
  vibrate(mode)
  if (vibrationTimer) clearInterval(vibrationTimer)
  const cycle = VIBRATIONS[mode].reduce((a, b) => a + b, 0)
  vibrationTimer = setInterval(() => { if (current) vibrate(current) }, cycle)
}

export function startRingtone(mode: Mode) {
  stopRingtone()
  current = mode

  const audio = player(mode)
  if (audio && !audioFailed[mode]) {
    try { audio.currentTime = 0 } catch { /* média pas encore prêt */ }
    void audio.play().catch(() => {
      if (!unlocked) {
        // Sonnerie arrivée avant le premier geste : rejouée au geste.
        pending = mode
      } else if (current === mode) {
        // Fichier refusé par le navigateur : repli WebAudio immédiat.
        startSynth(mode)
      }
    })
  } else if (unlocked) {
    startSynth(mode)
  } else {
    pending = mode
  }

  vibrate(mode)
  const cycle = VIBRATIONS[mode].reduce((a, b) => a + b, 0)
  vibrationTimer = setInterval(() => { if (current) vibrate(current) }, cycle)
  document.addEventListener('visibilitychange', onVisibilityChange)
}

export function stopRingtone() {
  current = null
  pending = null
  stopVibration()
  stopSynth()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  ;(Object.keys(players) as Mode[]).forEach((mode) => {
    const audio = players[mode]
    if (!audio) return
    try {
      audio.pause()
      audio.currentTime = 0
    } catch { /* média pas encore prêt */ }
  })
}
