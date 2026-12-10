'use client'

/** Lecteur vocal avec forme d'onde interactive, calquée sur WhatsApp. */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'

type Props = { src: string; duration?: number | null; bars?: number[]; onForward?: () => void; secure?: boolean; onEnded?: () => void }

export default function VoicePlayer({ src, duration, bars, onForward, secure = false, onEnded }: Props) {
  const { t } = useTranslation()
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [wave, setWave] = useState<number[]>(bars ?? [])
  const [progress, setProgress] = useState(0)
  const [current, setCurrent] = useState(0)
  const [error, setError] = useState(false)
  const [realDuration, setRealDuration] = useState<number | null>(null)
  const [rateIndex, setRateIndex] = useState(0)
  const rates = [1, 1.5, 2]
  const [playedAll, setPlayedAll] = useState<boolean>(() => {
    try { return localStorage.getItem(`ms-voice-played:${src}`) === '1' } catch { return false }
  })

  useEffect(() => {
    if (wave.length || secure) return
    let cancelled = false
    fetch(src).then((r) => r.arrayBuffer()).then((buf) => {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext
      if (!Ctx || cancelled) return
      const ctx = new Ctx()
      ctx.decodeAudioData(buf.slice(0)).then((decoded: AudioBuffer) => {
        if (cancelled) { void ctx.close(); return }
        const data = decoded.getChannelData(0)
        const count = 48
        const step = Math.max(1, Math.floor(data.length / count))
        const result: number[] = []
        for (let i = 0; i < count; i++) {
          let max = 0
          for (let j = 0; j < step; j++) {
            const v = Math.abs(data[i * step + j] ?? 0)
            if (v > max) max = v
          }
          result.push(Math.min(1, Math.max(0.12, max * 3)))
        }
        setWave(result)
        void ctx.close()
      }).catch(() => { void ctx.close() })
    }).catch(() => {})
    return () => { cancelled = true }
  }, [secure, src, wave.length])

  const values = useMemo(() => wave.length ? wave : Array.from({ length: 48 }, (_, i) => 0.25 + 0.45 * Math.abs(Math.sin(i * 0.6))), [wave])

  const toggle = () => {
    const a = audioRef.current
    if (!a) return
    if (playing) { a.pause(); setPlaying(false) }
    else {
      setError(false)
      a.play().then(() => setPlaying(true)).catch(() => setError(true))
    }
  }

  const fmt = (s?: number) => s && isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00'

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 260, color: '#111b21' }}>
      <audio ref={audioRef} src={src} preload={secure ? 'none' : 'metadata'} controlsList="nodownload"
        onLoadedMetadata={(e) => setRealDuration(e.currentTarget.duration || null)}
        onTimeUpdate={(e) => {
          const a = e.currentTarget
          setCurrent(a.currentTime)
          setProgress(a.duration ? a.currentTime / a.duration : 0)
        }}
        onEnded={() => {
          setPlaying(false); setProgress(0); setCurrent(0)
          setPlayedAll(true)
          try { localStorage.setItem(`ms-voice-played:${src}`, '1') } catch { /* ignoré */ }
          onEnded?.()
        }}
        onError={() => {
          setPlaying(false); setError(true)
          if (secure) onEnded?.()
        }}
        style={{ display: 'none' }} />
      <button onClick={toggle} style={{ width: 36, height: 36, borderRadius: '50%', border: 'none', background: '#00a884', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 1.5, height: 34, flex: 1, minWidth: 120 }}>
        {values.map((v, i) => (
          <span key={i} style={{
            width: 2.5, height: `${Math.max(4, v * 30)}px`, borderRadius: 2,
            background: playedAll ? '#53bdeb' : '#111b21',
            opacity: playedAll || i / values.length <= progress ? 1 : 0.28,
            transition: 'background .15s, opacity .15s',
          }} />
        ))}
      </div>
      <span style={{ fontSize: 12, color: error ? '#b42318' : '#111b21', flexShrink: 0, minWidth: 34, fontVariantNumeric: 'tabular-nums' }}>{error ? t('messaging.playbackError', 'Lecture impossible') : fmt(current || realDuration || (duration ?? undefined))}</span>
      {!secure && <button onClick={() => {
        const next = (rateIndex + 1) % rates.length
        setRateIndex(next)
        if (audioRef.current) audioRef.current.playbackRate = rates[next]
      }} title={t('messaging.playbackSpeed', 'Vitesse de lecture')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#00a884', fontSize: 12, fontWeight: 700, padding: '2px 4px', flexShrink: 0 }}>{rates[rateIndex]}x</button>}
      {!secure && onForward && (
        <button onClick={onForward} title={t('messaging.forward', 'Transférer')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#8696a0', padding: 2 }}>↗</button>
      )}
    </div>
  )
}
