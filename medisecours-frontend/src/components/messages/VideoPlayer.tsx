'use client'

/**
 * Lecteur vidéo façon WhatsApp : aperçu muet par défaut, lecture/pause,
 * volume, plein écran, barre de progression et menu « … »
 * (Vitesse de lecture, Image dans l’image). Utilisé dans l’écran
 * d’envoi vidéo comme dans les bulles de conversation.
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Check, ChevronRight, Maximize, Minimize, MoreVertical, Pause, PictureInPicture2, Play, Volume2, VolumeX,
} from 'lucide-react'
import styles from './VideoPlayer.module.css'

const SPEEDS = [0.5, 1, 1.5, 2]

type Props = {
  src: string
  /** contain : toute la vidéo visible (éditeur) ; cover : remplissage borné (bulle). */
  fit?: 'contain' | 'cover'
  className?: string
  /** Première image capturée à l’envoi, affichée instantanément dans la bulle. */
  poster?: string
  durationHint?: number
  hdHint?: boolean
  /** Ratio d’origine « l/h » pour caler la boîte de bulle avant chargement du flux. */
  ratioHint?: string
  videoRef?: React.RefObject<HTMLVideoElement | null>
  onMetadata?: (info: { duration: number; width: number; height: number; video: HTMLVideoElement }) => void
}

export default function VideoPlayer({ src, fit = 'contain', className = '', poster, durationHint, hdHint, ratioHint, videoRef, onMetadata }: Props) {
  const { t } = useTranslation()
  const wrapRef = useRef<HTMLDivElement>(null)
  const vidRef = useRef<HTMLVideoElement>(null)
  const seekDragRef = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [rate, setRate] = useState(1)
  const [menu, setMenu] = useState<null | 'main' | 'speed'>(null)
  const [isFs, setIsFs] = useState(false)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(durationHint ?? 0)
  const [isHd, setIsHd] = useState(hdHint ?? false)
  const [canPlayReady, setCanPlayReady] = useState(false)

  const [lastSrc, setLastSrc] = useState(src)
  if (src !== lastSrc) {
    setLastSrc(src)
    setCanPlayReady(false)
  }

  useEffect(() => {
    const v = vidRef.current
    if (v) v.muted = true
  }, [src])

  useEffect(() => {
    const onFs = () => setIsFs(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const togglePlay = () => {
    const v = vidRef.current
    if (!v) return
    if (v.paused) void v.play().catch(() => {})
    else v.pause()
  }

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await wrapRef.current?.requestFullscreen()
    } catch { /* plein écran indisponible sur cet appareil */ }
  }

  const togglePip = async () => {
    const v = vidRef.current as (HTMLVideoElement & { requestPictureInPicture?: () => Promise<void> }) | null
    if (!v) return
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else if (document.pictureInPictureEnabled && v.requestPictureInPicture) await v.requestPictureInPicture()
    } catch { /* image-dans-l’image indisponible */ }
    setMenu(null)
  }

  const seekBarRef = useRef<HTMLDivElement>(null)
  const seekTo = (clientX: number) => {
    const v = vidRef.current
    const bar = seekBarRef.current
    if (!v || !bar || !Number.isFinite(v.duration) || v.duration <= 0) return
    const r = bar.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
    v.currentTime = ratio * v.duration
    setProgress(ratio * 100)
  }

  const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  return (
    <div ref={wrapRef} className={`${styles.wrap} ${fit === 'cover' ? styles.wrapCover : styles.wrapContain} ${className}`} style={fit === 'cover' && ratioHint ? { aspectRatio: ratioHint } : undefined}>
      {poster && <img src={poster} alt="" className={styles.posterImg} aria-hidden="true" draggable={false} />}
      {fit === 'cover' && !playing && (
        <button type="button" className={styles.centerPlay} onClick={togglePlay} aria-label={t('messaging.play', 'Lecture')}>
          <Play size={26} fill="currentColor" />
        </button>
      )}
      {fit === 'cover' && (
        <>
          <span className={styles.durBadge}>
            {isHd && <span className={styles.hdBadge}>HD</span>}
            {duration > 0 && <span>{fmtDuration(duration)}</span>}
          </span>
          <button type="button" className={styles.expandBtn} onClick={() => void toggleFullscreen()} aria-label={isFs ? t('messaging.exitFullscreen', 'Quitter le plein écran') : t('messaging.fullscreen', 'Plein écran')}>
            {isFs ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
        </>
      )}
      <video
        ref={(el) => { vidRef.current = el; if (videoRef) videoRef.current = el }}
        src={src}
        style={poster && !canPlayReady ? { opacity: 0 } : undefined}
        onCanPlay={() => setCanPlayReady(true)}
        className={fit === 'cover' ? styles.videoCover : styles.videoContain}
        playsInline
        preload="auto"
        muted={muted}
        onClick={togglePlay}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = rate
          e.currentTarget.muted = true
          setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
          setIsHd(e.currentTarget.videoWidth >= 720 && e.currentTarget.videoHeight >= 720)
          onMetadata?.({
            duration: Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0,
            width: e.currentTarget.videoWidth,
            height: e.currentTarget.videoHeight,
            video: e.currentTarget,
          })
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget
          if (Number.isFinite(v.duration) && v.duration > 0) setProgress((v.currentTime / v.duration) * 100)
        }}
      />
      <div className={styles.controls}>
        <button type="button" className={styles.ctlBtn} onClick={togglePlay} aria-label={playing ? t('messaging.pause', 'Pause') : t('messaging.play', 'Lecture')}>
          {playing ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <button
          type="button"
          className={styles.ctlBtn}
          onClick={() => { const v = vidRef.current; if (v) { v.muted = !muted; setMuted(!muted) } }}
          aria-label={muted ? t('messaging.volumeUnmute', 'Activer le son') : t('messaging.volumeMute', 'Couper le son')}
          aria-pressed={muted}
        >
          {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
        <span className={styles.ctlSpacer} />
        <button type="button" className={styles.ctlBtn} onClick={() => void toggleFullscreen()} aria-label={isFs ? t('messaging.exitFullscreen', 'Quitter le plein écran') : t('messaging.fullscreen', 'Plein écran')}>
          {isFs ? <Minimize size={19} /> : <Maximize size={19} />}
        </button>
        <span className={styles.menuWrap}>
          <button
            type="button"
            className={styles.ctlBtn}
            aria-label={t('messaging.more', 'Plus')}
            aria-expanded={menu !== null}
            aria-haspopup="menu"
            onClick={() => setMenu((m) => (m ? null : 'main'))}
          >
            <MoreVertical size={20} />
          </button>
          {menu === 'main' && (
            <div className={styles.menu} role="menu">
              <button type="button" className={styles.menuItem} onClick={() => setMenu('speed')}>
                <Play size={19} />
                <span>{t('messaging.playbackSpeed', 'Vitesse de lecture')}</span>
                <ChevronRight size={16} className={styles.menuChevron} />
              </button>
              <button type="button" className={styles.menuItem} onClick={() => void togglePip()}>
                <PictureInPicture2 size={19} />
                <span>{t('messaging.pictureInPicture', 'Image dans l’image')}</span>
              </button>
            </div>
          )}
          {menu === 'speed' && (
            <div className={styles.menu} role="menu" aria-label={t('messaging.playbackSpeed', 'Vitesse de lecture')}>
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="menuitemradio"
                  aria-checked={rate === s}
                  className={styles.menuItem}
                  onClick={() => {
                    setRate(s)
                    if (vidRef.current) vidRef.current.playbackRate = s
                    setMenu(null)
                  }}
                >
                  <span>{s === 1 ? t('messaging.speedNormal', 'Normale') : `${String(s).replace('.', ',')}×`}</span>
                  {rate === s && <Check size={17} className={styles.menuCheck} />}
                </button>
              ))}
            </div>
          )}
        </span>
      </div>
      <div
        ref={seekBarRef}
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
    </div>
  )
}

