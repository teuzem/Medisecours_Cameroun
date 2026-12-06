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
    const fade = Math.min(1, t / 0.012, (duration - t) / 0.02)
    if (fade <= 0) continue
    const envelope = Math.sin(Math.PI * Math.min(1, t / duration)) ** 0.35
    const wave = Math.sin(2 * Math.PI * frequency * t) * 0.75
      + Math.sin(4 * Math.PI * frequency * t) * 0.18
      + Math.sin(6 * Math.PI * frequency * t) * 0.07
    samples[first + i] += wave * volume * fade * envelope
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
