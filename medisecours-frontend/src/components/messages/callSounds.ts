'use client'

/**
 * Sonneries d'appel procédurales WhatsApp-like (WebAudio, aucun fichier audio).
 *
 * Entrant : boucle marimba synthétisée — notes triangulaires descendantes
 *   (mi → do → ré → do) avec enveloppe douce, motif ~2 s puis pause, vibration
 *   [200,100,200,100,200,800] réarmée à chaque cycle.
 * Sortant : tonalité retour d'appel double (440+480 Hz), 1 s on / 4 s off, douce.
 *
 * Testabilité : `window.__callSoundState` = { mode, running, ringtoneEnabled,
 * vibrationEnabled, timeoutMs }. Timeout surchargeable pour les tests via
 * `window.__MS_RING_TIMEOUT_MS` (lu par getRingTimeoutMs, défaut 45 000 ms).
 * Réglages persiste dans localStorage `ms_call_settings` {ringtone,vibration}.
 */

export type RingMode = 'incoming' | 'outgoing'
type Mode = RingMode

export const RING_TIMEOUT_MS = 45_000
const SETTINGS_KEY = 'ms_call_settings'

export function getRingTimeoutMs(): number {
  if (typeof window !== 'undefined') {
    const override = Number((window as unknown as { __MS_RING_TIMEOUT_MS?: unknown }).__MS_RING_TIMEOUT_MS)
    if (Number.isFinite(override) && override >= 500) return override
    const param = new URLSearchParams(window.location.search).get('ringTimeout')
    const parsed = param ? Number(param) : NaN
    if (Number.isFinite(parsed) && parsed >= 500) return parsed
  }
  return RING_TIMEOUT_MS
}

export type CallSoundSettings = { ringtone: boolean; vibration: boolean }

export function getCallSoundSettings(): CallSoundSettings {
  if (typeof window === 'undefined') return { ringtone: true, vibration: true }
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { ringtone: true, vibration: true }
    const parsed = JSON.parse(raw) as Partial<CallSoundSettings>
    return { ringtone: parsed.ringtone !== false, vibration: parsed.vibration !== false }
  } catch { return { ringtone: true, vibration: true } }
}

export function setCallSoundSettings(next: Partial<CallSoundSettings>): CallSoundSettings {
  const merged = { ...getCallSoundSettings(), ...next }
  try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged)) } catch { /* stockage indisponible */ }
  publishDebug()
  if (current && !merged.ringtone) stopScheduled()
  else if (current && merged.ringtone && !cycleTimer) startRingtone(current)
  publishDebug()
  return merged
}

declare global {
  interface Window {
    __callSoundState?: { mode: Mode | null; running: boolean; ringtoneEnabled: boolean; vibrationEnabled: boolean; timeoutMs: number }
    __MS_RING_TIMEOUT_MS?: number
  }
}

function publishDebug() {
  if (typeof window === 'undefined') return
  const s = getCallSoundSettings()
  window.__callSoundState = {
    mode: current,
    running: current !== null && s.ringtone,
    ringtoneEnabled: s.ringtone,
    vibrationEnabled: s.vibration,
    timeoutMs: getRingTimeoutMs(),
  }
}

const VIBRATIONS: Record<Mode, number[]> = {
  incoming: [200, 100, 200, 100, 200, 800],
  outgoing: [150, 400],
}

/** Motif entrant : suite descendante type marimba, offsets en secondes. */
const INCOMING_PATTERN: Array<{ freq: number; at: number; dur: number; vol: number }> = [
  { freq: 659.25, at: 0, dur: 0.34, vol: 0.20 },
  { freq: 523.25, at: 0.36, dur: 0.34, vol: 0.17 },
  { freq: 587.33, at: 0.72, dur: 0.30, vol: 0.17 },
  { freq: 523.25, at: 1.08, dur: 0.42, vol: 0.18 },
  { freq: 659.25, at: 1.52, dur: 0.34, vol: 0.16 },
  { freq: 880.0, at: 1.88, dur: 0.28, vol: 0.12 },
]
const INCOMING_CYCLE_MS = 6000 // ~2,2 s de motif + pause
const OUTGOING_CYCLE_MS = 5000 // 1 s on / 4 s off

let ctx: AudioContext | null = null
let current: Mode | null = null
let unlocked = false
let cycleTimer: ReturnType<typeof setInterval> | null = null
let vibrationTimer: ReturnType<typeof setInterval> | null = null
const liveNodes = new Set<AudioScheduledSourceNode>()
const liveGains = new Set<GainNode>()

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    if (!ctx) ctx = new Ctor()
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    return ctx
  } catch { return null }
}

function tone(freq: number, dur: number, vol: number, at = 0, type: OscillatorType = 'triangle') {
  const ac = ensureContext()
  if (!ac || !current) return
  try {
    const start = ac.currentTime + at
    const osc = ac.createOscillator()
    const gain = ac.createGain()
    const harm = ac.createOscillator()
    const harmGain = ac.createGain()
    osc.type = type
    osc.frequency.value = freq
    harm.type = 'sine'
    harm.frequency.value = freq * 2
    harmGain.gain.value = 0.22
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(vol, start + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur)
    osc.connect(gain)
    harm.connect(harmGain).connect(gain)
    gain.connect(ac.destination)
    osc.start(start); harm.start(start)
    osc.stop(start + dur + 0.05); harm.stop(start + dur + 0.05)
    liveNodes.add(osc); liveNodes.add(harm); liveGains.add(gain)
    const cleanup = () => { liveNodes.delete(osc); liveNodes.delete(harm); liveGains.delete(gain) }
    osc.onended = cleanup
  } catch { /* WebAudio indisponible : repli visuel */ }
}

function playCycle(mode: Mode) {
  const settings = getCallSoundSettings()
  if (!settings.ringtone) return
  if (mode === 'incoming') {
    for (const n of INCOMING_PATTERN) tone(n.freq, n.dur, n.vol, n.at)
  } else {
    tone(440, 1.0, 0.05, 0, 'sine')
    tone(480, 1.0, 0.05, 0, 'sine')
  }
}

function vibrate(mode: Mode) {
  if (!getCallSoundSettings().vibration) return
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try { navigator.vibrate(VIBRATIONS[mode]) } catch { /* ignoré */ }
}

function stopScheduled() {
  if (cycleTimer) { clearInterval(cycleTimer); cycleTimer = null }
  for (const node of liveNodes) { try { node.stop() } catch { /* déjà arrêté */ } try { node.disconnect() } catch { /* ignoré */ } }
  liveNodes.clear()
  for (const g of liveGains) { try { g.disconnect() } catch { /* ignoré */ } }
  liveGains.clear()
}

function stopVibration() {
  if (vibrationTimer) { clearInterval(vibrationTimer); vibrationTimer = null }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate(0) } catch { /* ignoré */ }
  }
}

/** À appeler une fois au montage : déverrouille WebAudio au premier geste. */
export function installAudioUnlock() {
  if (typeof window === 'undefined' || unlocked) return
  const events = ['pointerdown', 'touchstart', 'keydown', 'click'] as const
  const unlock = () => {
    unlocked = true
    events.forEach((name) => document.removeEventListener(name, unlock, { capture: true }))
    ensureContext()
    if (current && getCallSoundSettings().ringtone) playCycle(current)
    publishDebug()
  }
  events.forEach((name) => document.addEventListener(name, unlock, { capture: true, passive: true }))
}

export function startRingtone(mode: Mode): void {
  stopRingtone()
  current = mode
  publishDebug()
  if (getCallSoundSettings().ringtone) {
    ensureContext()
    playCycle(mode)
    const cycle = mode === 'incoming' ? INCOMING_CYCLE_MS : OUTGOING_CYCLE_MS
    cycleTimer = setInterval(() => { if (current === mode) playCycle(mode) }, cycle)
  }
  if (getCallSoundSettings().vibration) {
    vibrate(mode)
    const vibCycle = VIBRATIONS[mode].reduce((a, b) => a + b, 0) + (mode === 'incoming' ? 1200 : 3600)
    vibrationTimer = setInterval(() => { if (current) vibrate(current) }, vibCycle)
  }
  publishDebug()
}

export function stopRingtone(): void {
  current = null
  stopScheduled()
  stopVibration()
  publishDebug()
}

// Compat : anciens appels stopRingtone() déjà idempotents.
export const stopRinging = stopRingtone
