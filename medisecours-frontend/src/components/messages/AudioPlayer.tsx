'use client'

/**
 * Lecteur audio façon WhatsApp (canvas d’envoi) : pilule centrée avec
 * lecture/pause, temps courant/total, progression cliquable, volume et
 * menu « … » partagé avec la vidéo (Télécharger + Vitesse de lecture).
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft, Check, ChevronRight, Download,
} from 'lucide-react'

/** Icônes fines de la pilule audio, dessinées au millimètre comme WhatsApp. */
function PlayIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 2.4v11.2L13.2 8z" fill="currentColor" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3.4" y="2.8" width="2.4" height="10.4" rx="0.8" fill="currentColor" />
      <rect x="10.2" y="2.8" width="2.4" height="10.4" rx="0.8" fill="currentColor" />
    </svg>
  )
}

function VolumeOnIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M2.2 8v4h3.1L10 15.6V4.4L5.3 8H2.2z" fill="currentColor" />
      <path d="M12.8 6.6a4.6 4.6 0 0 1 0 6.8M15 4.4a8 8 0 0 1 0 11.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

function VolumeOffIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M2.2 8v4h3.1L10 15.6V4.4L5.3 8H2.2z" fill="currentColor" />
      <path d="M12.6 7.4l4.8 5.2M17.4 7.4l-4.8 5.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

function DotsIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="4.2" r="1.5" fill="currentColor" />
      <circle cx="10" cy="10" r="1.5" fill="currentColor" />
      <circle cx="10" cy="15.8" r="1.5" fill="currentColor" />
    </svg>
  )
}
import { SPEEDS, WhatsAppSpeedIcon } from './VideoPlayer'
import styles from './AudioPlayer.module.css'

type Props = {
  src: string
  filename?: string
  onDuration?: (seconds: number) => void
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export default function AudioPlayer({ src, filename, onDuration }: Props) {
  const { t } = useTranslation()
  const audioRef = useRef<HTMLAudioElement>(null)
  const seekRef = useRef<HTMLDivElement>(null)
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const menuBoxRef = useRef<HTMLDivElement>(null)
  const seekDragRef = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [menu, setMenu] = useState<null | 'main' | 'speed'>(null)
  const [menuPos, setMenuPos] = useState<{ right: number; bottom: number; width: number; maxHeight?: number } | null>(null)

  const togglePlay = () => {
    const a = audioRef.current
    if (!a) return
    if (a.paused) {
      if (a.ended) a.currentTime = 0
      void a.play().catch(() => {})
    } else a.pause()
  }

  const seekTo = (clientX: number) => {
    const a = audioRef.current
    const bar = seekRef.current
    if (!a || !bar || !Number.isFinite(a.duration) || a.duration <= 0) return
    const r = bar.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
    a.currentTime = ratio * a.duration
    setCurrent(a.currentTime)
  }

  // Menu « … » en position fixe depuis le bouton, comme le lecteur vidéo.
  const openMenu = (kind: 'main' | 'speed', anchor: HTMLElement) => {
    const r = anchor.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const estH = kind === 'speed' ? 272 : 104
    const width = Math.min(260, vw - 16)
    let right = vw - r.right
    let bottom = vh - r.top + 8
    let maxHeight: number | undefined
    if (kind === 'speed') maxHeight = Math.min(272, vh - 24)
    right = Math.min(Math.max(8, right), Math.max(8, vw - width - 8))
    bottom = Math.min(Math.max(8, bottom), Math.max(8, vh - Math.min(estH, maxHeight ?? estH) - 8))
    // Jamais tronqué sous l’en-tête de la messagerie : le haut du popup
    // reste dans la zone du stage de l’éditeur.
    const stage = anchor.closest('[class*="stage"]')
    if (stage) {
      const sr = stage.getBoundingClientRect()
      const popupH = Math.min(estH, maxHeight ?? estH)
      bottom = Math.min(bottom, Math.max(8, vh - sr.top - 8 - popupH))
    }
    setMenuPos({ right, bottom, width, maxHeight })
    setMenu(kind)
  }

  useEffect(() => {
    if (!menu) return undefined
    const close = (e: Event) => {
      if (e.target instanceof Node && menuBoxRef.current?.contains(e.target)) return
      setMenu(null); setMenuPos(null)
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [menu])

  const progress = duration > 0 ? (current / duration) * 100 : 0
  const menuStyle = menuPos
    ? { position: 'fixed' as const, right: menuPos.right, bottom: menuPos.bottom, width: menuPos.width, maxHeight: menuPos.maxHeight }
    : undefined

  return (
    <div className={styles.pill}>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = rate
          const d = Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0
          setDuration(d)
          if (d > 0) onDuration?.(Math.round(d * 10) / 10)
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <button type="button" className={styles.ctlBtn} onClick={togglePlay} aria-label={playing ? t('messaging.pause', 'Pause') : t('messaging.play', 'Lecture')}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <span className={styles.time}>{fmt(current)} / {fmt(duration)}</span>
      <div
        ref={seekRef}
        className={styles.seek}
        role="slider"
        aria-label={t('messaging.seek', 'Position')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        onPointerDown={(e) => {
          seekDragRef.current = true
          ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
          seekTo(e.clientX)
        }}
        onPointerMove={(e) => { if (seekDragRef.current) seekTo(e.clientX) }}
        onPointerUp={() => { seekDragRef.current = false }}
      >
        <div className={styles.seekFill} style={{ width: `${progress}%` }} />
      </div>
      <button
        type="button"
        className={styles.ctlBtn}
        onClick={() => { const a = audioRef.current; if (a) { a.muted = !muted; setMuted(!muted) } }}
        aria-label={muted ? t('messaging.volumeUnmute', 'Activer le son') : t('messaging.volumeMute', 'Couper le son')}
        aria-pressed={muted}
      >
        {muted ? <VolumeOffIcon /> : <VolumeOnIcon />}
      </button>
      <span className={styles.menuWrap}>
        <button
          ref={menuBtnRef}
          type="button"
          className={styles.ctlBtn}
          aria-label={t('messaging.more', 'Plus')}
          aria-expanded={menu !== null}
          aria-haspopup="menu"
          onClick={(e) => { if (menu) { setMenu(null); setMenuPos(null) } else openMenu('main', e.currentTarget) }}
        >
          <DotsIcon />
        </button>
        {menu === 'main' && (
          <div ref={menuBoxRef} className={styles.menu} role="menu" style={menuStyle}>
            <a
              className={styles.menuItem}
              href={src}
              download={filename || 'audio'}
              onClick={() => { setMenu(null); setMenuPos(null) }}
            >
              <Download size={20} />
              <span>{t('messaging.download', 'Télécharger')}</span>
            </a>
            <button type="button" className={styles.menuItem} onClick={(e) => openMenu('speed', menuBtnRef.current ?? e.currentTarget)}>
              <WhatsAppSpeedIcon size={22} />
              <span>{t('messaging.playbackSpeed', 'Vitesse de lecture')}</span>
              <ChevronRight size={16} className={styles.menuChevron} />
            </button>
          </div>
        )}
        {menu === 'speed' && (
          <div ref={menuBoxRef} className={styles.menu} role="menu" aria-label={t('messaging.playbackSpeed', 'Vitesse de lecture')} style={menuStyle}>
            <button type="button" className={styles.menuItem} onClick={(e) => openMenu('main', menuBtnRef.current ?? e.currentTarget)}>
              <ArrowLeft size={18} />
              <span>{t('messaging.options', 'Options')}</span>
            </button>
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                role="menuitemradio"
                aria-checked={rate === s}
                className={`${styles.menuItem} ${rate === s ? styles.menuItemActive : ''}`}
                onClick={() => {
                  setRate(s)
                  if (audioRef.current) audioRef.current.playbackRate = s
                  setMenu(null)
                  setMenuPos(null)
                }}
              >
                <span>{s === 1 ? t('messaging.speedNormal', 'Normale') : String(s).replace('.', ',')}</span>
                {rate === s && <Check size={17} className={styles.menuCheck} />}
              </button>
            ))}
          </div>
        )}
      </span>
    </div>
  )
}
