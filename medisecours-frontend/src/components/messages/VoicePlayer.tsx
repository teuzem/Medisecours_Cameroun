'use client'

/** Lecteur de message vocal avec forme d'onde calculée depuis le buffer audio réel. */

import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'

type Props = { src: string; duration?: number | null; bars?: number[] }

export default function VoicePlayer({ src, duration, bars }: Props) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [wave, setWave] = useState<number[]>(bars ?? [])
  const [progress, setProgress] = useState(0)

  // Calcule la forme d'onde depuis le fichier audio réel si absente du payload.
  useEffect(() => {
    if (wave.length) return
    let cancelled = false
    fetch(src).then((r) => r.arrayBuffer()).then((buf) => {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext
      if (!Ctx || cancelled) return
      const ctx = new Ctx()
      ctx.decodeAudioData(buf.slice(0)).then((decoded: AudioBuffer) => {
        if (cancelled) { ctx.close(); return }
        const data = decoded.getChannelData(0)
        const count = 40
        const step = Math.floor(data.length / count) || 1
        const result: number[] = []
        for (let i = 0; i < count; i++) {
          let max = 0
          for (let j = 0; j < step; j++) {
            const v = Math.abs(data[i * step + j] ?? 0)
            if (v > max) max = v
          }
          result.push(Math.min(1, max * 3))
        }
        setWave(result)
        ctx.close()
      }).catch(() => ctx.close())
    }).catch(() => {})
    return () => { cancelled = true }
  }, [src, wave.length])

  const toggle = () => {
    const a = audioRef.current
    if (!a) return
    if (playing) { a.pause(); setPlaying(false) } else { a.play().then(() => setPlaying(true)).catch(() => {}) }
  }

  const fmt = (s?: number) => s && isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00'
  const fallback = Array.from({ length: 40 }, (_, i) => 0.25 + 0.5 * Math.abs(Math.sin(i * 0.7)))
  const values = wave.length ? wave : fallback

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 220 }}>
      <audio ref={audioRef} src={src} preload="metadata"
        onTimeUpdate={(e) => {
          const a = e.currentTarget
          setProgress(a.duration ? a.currentTime / a.duration : 0)
        }}
        onEnded={() => { setPlaying(false); setProgress(0) }}
        style={{ display: 'none' }} />
      <button onClick={toggle} style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', background: '#00a884', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
        {playing ? <Pause size={14} /> : <Play size={14} />}
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 1, height: 26, flex: 1 }}>
        {values.map((v, i) => (
          <span key={i} style={{
            width: 2, height: `${Math.max(10, v * 24)}px`, borderRadius: 2,
            background: i / values.length <= progress ? '#075e54' : '#9fb3ab',
          }} />
        ))}
      </div>
      <span style={{ fontSize: 10, color: '#667781', flexShrink: 0 }}>{fmt(duration ?? undefined)}</span>
    </div>
  )
}
