'use client'

/** Sonnerie et vibration des appels, générées localement sans fichier audio. */

type Mode = 'incoming' | 'outgoing'

let context: AudioContext | null = null
let interval: ReturnType<typeof setInterval> | null = null

function tone(frequency: number, duration: number, volume: number) {
  if (!context) return
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = frequency
  gain.gain.setValueAtTime(0, context.currentTime)
  gain.gain.linearRampToValueAtTime(volume, context.currentTime + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration)
  oscillator.connect(gain).connect(context.destination)
  oscillator.start()
  oscillator.stop(context.currentTime + duration + 0.02)
}

export function startRingtone(mode: Mode) {
  stopRingtone()
  if (typeof window === 'undefined') return
  const AudioContextClass = window.AudioContext ?? (window as any).webkitAudioContext
  if (!AudioContextClass) return
  try {
    context = new AudioContextClass()
    void context.resume()
  } catch { context = null }

  const ring = () => {
    if (mode === 'incoming') {
      tone(440, 0.18, 0.12)
      window.setTimeout(() => tone(480, 0.18, 0.12), 220)
      navigator.vibrate?.([180, 120, 180, 120, 180, 900])
    } else {
      tone(440, 0.12, 0.05)
      navigator.vibrate?.([90, 1800])
    }
  }
  ring()
  interval = setInterval(ring, mode === 'incoming' ? 1800 : 2400)
}

export function stopRingtone() {
  if (interval) { clearInterval(interval); interval = null }
  if (context) { void context.close().catch(() => {}); context = null }
  if (typeof navigator !== 'undefined') navigator.vibrate?.(0)
}
