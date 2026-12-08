/**
 * Génère les sonneries d'appel WAV utilisées par la messagerie.
 * Aucun fichier externe n'est nécessaire : les deux pistes sont produites
 * localement, en PCM 16 bits mono 44,1 kHz, et versionnées dans public/sounds.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../public/sounds')
const RATE = 44100

function wav(samples) {
  const buffer = Buffer.alloc(44 + samples.length * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + samples.length * 2, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(RATE, 24)
  buffer.writeUInt32LE(RATE * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((value, index) => buffer.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(value * 32767))), 44 + index * 2))
  return buffer
}

function tone(samples, start, duration, frequency, volume) {
  const first = Math.floor(start * RATE)
  const count = Math.floor(duration * RATE)
  for (let i = 0; i < count && first + i < samples.length; i++) {
    const t = i / RATE
    const fade = Math.min(1, t / 0.008)
    if (fade <= 0) continue
    // Timbre en clochette électronique : fondamentale soutenue et harmoniques
    // qui s'amortissent vite, proche des sonneries d'appel type WhatsApp.
    const decay = Math.exp(-2.4 * t / duration)
    const wave = Math.sin(2 * Math.PI * frequency * t) * 0.62 * decay
      + Math.sin(2 * Math.PI * frequency * 2 * t) * 0.24 * Math.exp(-5 * t / duration)
      + Math.sin(2 * Math.PI * frequency * 2.76 * t) * 0.1 * Math.exp(-8 * t / duration)
      + Math.sin(2 * Math.PI * frequency * 0.5 * t) * 0.12 * decay
    samples[first + i] += wave * volume * fade
  }
}

// Sonnerie entrante : deux notes montantes, répétées, puis une pause.
const incoming = new Float32Array(RATE * 4)
for (let cycle = 0; cycle < 2; cycle++) {
  const base = cycle * 2
  tone(incoming, base, 0.18, 523.25, 0.5)
  tone(incoming, base + 0.22, 0.18, 659.25, 0.5)
  tone(incoming, base + 0.44, 0.16, 783.99, 0.36)
}

// Sonnerie sortante : sonnerie plus douce, deux notes espacées.
const outgoing = new Float32Array(RATE * 2.4)
tone(outgoing, 0, 0.13, 493.88, 0.34)
tone(outgoing, 0.24, 0.13, 587.33, 0.34)

mkdirSync(OUT, { recursive: true })
writeFileSync(resolve(OUT, 'call-incoming.wav'), wav(incoming))
writeFileSync(resolve(OUT, 'call-outgoing.wav'), wav(outgoing))
console.log('Sonneries générées dans', OUT)
