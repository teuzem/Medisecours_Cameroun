'use client'

/** Lecteur vocal avec forme d'onde interactive, calquée sur WhatsApp. */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Headphones, Pause, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'

type Props = { src: string; duration?: number | null; bars?: number[]; onForward?: () => void; secure?: boolean; onEnded?: () => void }

export default function VoicePlayer({ src, duration, bars, onForward, secure = false, onEnded }: Props) {
  const { t } = useTranslation()
  const audioRef = useRef<HTMLAudioElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  // Fichier audio importé (pas de forme d’onde enregistrée) : bulle WhatsApp
  // avec grand cercle orange au casque, lecture et progression réelles.
  const fileMode = !bars?.length && !secure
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
    if (wave.length || secure || fileMode) return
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
  }, [secure, src, wave.length, fileMode])

  const values = useMemo(() => wave.length ? wave : Array.from({ length: 48 }, (_, i) => 0.25 + 0.45 * Math.abs(Math.sin(i * 0.6))), [wave])

  const toggle = () => {
    const a = audioRef.current
    if (!a) return
    if (playing) { a.pause(); setPlaying(false) }
    else {
      setError(false)
      a.play().then(() => setPlaying(true)).catch((e) => {
        // Interruption par un re-rendu pendant le chargement : on réessaie
        // dès que le flux est prêt, au lieu d’afficher une erreur définitive.
        if ((e as Error)?.name === 'AbortError') {
          a.addEventListener('canplay', () => { void a.play().catch(() => {}) }, { once: true })
        } else setError(true)
      })
    }
  }

  const fmt = (s?: number) => s && isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00'

  const seekFile = (clientX: number) => {
    const a = audioRef.current
    const bar = trackRef.current
    if (!a || !bar || !Number.isFinite(a.duration) || a.duration <= 0) return
    const r = bar.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
    a.currentTime = ratio * a.duration
    setCurrent(a.currentTime)
    setProgress(ratio)
  }

  if (fileMode) {
    return (
      <div className="audioFilePlayer" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 316, color: '#111b21' }}>
        <audio key="audio" ref={audioRef} src={src} preload="none"
          onLoadedMetadata={(e) => setRealDuration(e.currentTarget.duration || null)}
          onTimeUpdate={(e) => {
            const a = e.currentTarget
            setCurrent(a.currentTime)
            setProgress(a.duration ? a.currentTime / a.duration : 0)
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false); setProgress(0); setCurrent(0)
            setPlayedAll(true)
            try { localStorage.setItem(`ms-voice-played:${src}`, '1') } catch { /* ignoré */ }
          }}
          onError={() => { setPlaying(false); setError(true) }}
          style={{ display: 'none' }} />
        <div style={{ width: 38, height: 38, borderRadius: '50%', background: '#ffae00', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Headphones size={21} color="#fff" strokeWidth={2} />
        </div>
        <button onClick={toggle} aria-label={playing ? t('messaging.pause', 'Pause') : t('messaging.play', 'Lecture')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#111b21', display: 'flex', padding: 2, flexShrink: 0 }}>
          {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
        </button>
        <div style={{ flex: 1, minWidth: 120, position: 'relative', height: 44 }}>
          <div
            ref={trackRef}
            onClick={(e) => seekFile(e.clientX)}
            style={{ position: 'absolute', left: 0, right: 0, top: '50%', transform: 'translateY(-50%)', height: 3, borderRadius: 999, background: '#d4d9de', cursor: 'pointer' }}
          >
            <div style={{ height: '100%', width: `${progress * 100}%`, background: '#29a9e0', borderRadius: 999 }} />
            <span style={{ position: 'absolute', top: '50%', left: `${progress * 100}%`, transform: 'translate(-50%,-50%)', width: 11, height: 11, borderRadius: '50%', background: '#1da1f2' }} />
          </div>
          <div style={{ position: 'absolute', left: 0, top: 'calc(50% + 7px)', fontSize: 12, fontVariantNumeric: 'tabular-nums', color: error ? '#b42318' : '#111b21' }}>
            {error ? t('messaging.playbackError', 'Lecture impossible') : fmt(realDuration || (duration ?? undefined))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 260, color: '#111b21' }}>
      <audio key="audio" ref={audioRef} src={src} preload="none" controlsList="nodownload"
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
