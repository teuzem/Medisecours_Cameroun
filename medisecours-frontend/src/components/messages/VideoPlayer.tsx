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
  ArrowLeft, Check, ChevronRight, Loader2, Maximize, Minimize, MoreVertical, Pause, Play, Volume2, VolumeX,
} from 'lucide-react'
import styles from './VideoPlayer.module.css'

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

/** Icône « Vitesse de lecture » WhatsApp : demi-arc pointillé à gauche,
 *  demi-arc plein et gras à droite, triangle de lecture au centre. */
export function WhatsAppSpeedIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 20.6A8.6 8.6 0 0 1 12 3.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="2.6 2.3" />
      <path d="M12 3.4A8.6 8.6 0 0 1 12 20.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10.4 8.7v6.6L15.9 12z" fill="currentColor" />
    </svg>
  )
}

/** Icône « Image dans l’image » WhatsApp : cadre avec petite fenêtre en bas à droite. */
function WhatsAppPipIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
      <rect x="12.2" y="12.8" width="6.2" height="4.4" rx="1" fill="currentColor" />
    </svg>
  )
}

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
  /** Boîte explicite du lecteur (éditeur : taille calculée sur la zone disponible). */
  style?: React.CSSProperties
}

export default function VideoPlayer({ src, fit = 'contain', className = '', poster, durationHint, hdHint, ratioHint, videoRef, onMetadata, style }: Props) {
  const { t } = useTranslation()
  const wrapRef = useRef<HTMLDivElement>(null)
  const vidRef = useRef<HTMLVideoElement>(null)
  const seekDragRef = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [rate, setRate] = useState(1)
  const [menu, setMenu] = useState<null | 'main' | 'speed'>(null)
  const [menuPos, setMenuPos] = useState<{ right: number; bottom: number; width: number; maxHeight?: number } | null>(null)
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const menuBoxRef = useRef<HTMLDivElement>(null)
  const [isFs, setIsFs] = useState(false)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(durationHint ?? 0)
  const [isHd, setIsHd] = useState(hdHint ?? false)
  const [canPlayReady, setCanPlayReady] = useState(false)
  const [buffering, setBuffering] = useState(false)
  // Bulle : le flux ne se charge que lorsque la vidéo approche de l’écran
  // (la miniature capturée s’affiche en attendant). Évite de saturer le
  // serveur et les connexions avec des dizaines de préchargements.
  const [activeSrc, setActiveSrc] = useState(fit === 'cover' ? '' : src)
  const pendingPlayRef = useRef(false)

  const [natRatio, setNatRatio] = useState<number | null>(null)

  const [lastSrc, setLastSrc] = useState(src)
  if (src !== lastSrc) {
    setLastSrc(src)
    setCanPlayReady(false)
    setActiveSrc(fit === 'cover' ? '' : src)
  }

  useEffect(() => {
    if (fit !== 'cover') return undefined
    const el = wrapRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setActiveSrc(src)
        io.disconnect()
      }
    }, { rootMargin: '240px' })
    io.observe(el)
    return () => io.disconnect()
  }, [fit, src])

  useEffect(() => {
    if (pendingPlayRef.current && activeSrc && vidRef.current) {
      pendingPlayRef.current = false
      void vidRef.current.play().catch(() => {}).finally(() => setBuffering(false))
    }
  }, [activeSrc])

  useEffect(() => {
    const v = vidRef.current
    if (v) v.muted = true
  }, [src])

  useEffect(() => {
    const onFs = () => setIsFs(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  // Le menu « … » est positionné en fixe : dans l’éditeur, il est intégré
  // dans le cadre de la vidéo (centré, marges internes, comme WhatsApp) ;
  // en plein écran, il est ancré au bouton. Jamais rogné, jamais débordant.
  const openMenu = (kind: 'main' | 'speed', anchor: HTMLElement) => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const estH = kind === 'speed' ? 248 : 104
    let right: number
    let bottom: number
    let width: number
    let maxHeight: number | undefined
    const wrapEl = wrapRef.current
    if (fit === 'contain' && !document.fullscreenElement && wrapEl) {
      const wr = wrapEl.getBoundingClientRect()
      width = Math.min(340, wr.width * 0.94, vw - 16)
      right = vw - (wr.left + (wr.width - width) / 2 + width)
      bottom = vh - wr.bottom + 54
      // Hauteur réglée ci-dessous pour le sous-menu des vitesses.
    } else {
      const r = anchor.getBoundingClientRect()
      width = Math.min(300, vw - 16)
      right = vw - r.right
      bottom = vh - r.top + 8
    }
    // Sous-menu des vitesses : hauteur mesurée pour montrer d’emblée
    // « Options » jusqu’à « Normale » sans défilement (comme WhatsApp).
    if (kind === 'speed') maxHeight = Math.min(248, vh - 24)
    right = Math.min(Math.max(8, right), Math.max(8, vw - width - 8))
    bottom = Math.min(Math.max(8, bottom), Math.max(8, vh - Math.min(estH, maxHeight ?? estH) - 8))
    // Jamais tronqué sous l’en-tête de la messagerie dans l’éditeur.
    const stage = anchor.closest('[class*="stage"]')
    if (stage && !document.fullscreenElement) {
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
      // Le défilement interne du sous-menu des vitesses ne le ferme pas.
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

  const togglePlay = () => {
    const v = vidRef.current
    if (!v) return
    if (v.paused) {
      // Retour visuel immédiat : le flux se charge, puis la lecture démarre
      // dès les premières images (spinner sur le bouton central en attendant).
      setBuffering(true)
      if (!activeSrc) {
        pendingPlayRef.current = true
        setActiveSrc(src)
        return
      }
      void v.play().catch(() => {}).finally(() => setBuffering(false))
    } else v.pause()
  }

  const toggleFullscreen = async () => {
    if (!activeSrc) setActiveSrc(src)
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

  // Boîte de bulle WhatsApp : média ajusté dans 336×340 max en préservant
  // son ratio (portrait plus étroite, paysage plus large, jamais recadré).
  const hintRatio = (() => {
    if (!ratioHint) return null
    const [w, h] = ratioHint.split('/').map(Number)
    return w && h ? w / h : null
  })()
  const fitRatio = fit === 'cover' ? (hintRatio ?? natRatio) : null
  const coverStyle: React.CSSProperties = fitRatio
    ? { aspectRatio: String(fitRatio), width: `min(336px, 92vw, ${Math.round(340 * fitRatio)}px)` }
    : {}

  return (
    <div ref={wrapRef} className={`${styles.wrap} ${fit === 'cover' ? styles.wrapCover : styles.wrapContain} ${className}`} style={{ ...coverStyle, ...style }}>
      {poster && <img src={poster} alt="" className={styles.posterImg} aria-hidden="true" draggable={false} />}
      {fit === 'cover' && !playing && (
        <button type="button" className={styles.centerPlay} onClick={togglePlay} aria-label={t('messaging.play', 'Lecture')}>
          {buffering ? <Loader2 size={22} className={styles.spin} /> : <Play size={22} fill="currentColor" />}
        </button>
      )}
      {fit === 'cover' && (
        <>
          <span className={styles.durBadge}>
            {isHd && <span className={styles.hdBadge}>HD</span>}
            {duration > 0 && <span>{fmtDuration(duration)}</span>}
          </span>
          <button type="button" className={styles.expandBtn} onClick={() => void toggleFullscreen()} aria-label={isFs ? t('messaging.exitFullscreen', 'Quitter le plein écran') : t('messaging.fullscreen', 'Plein écran')}>
            {isFs ? <Minimize size={20} /> : <Maximize size={20} />}
          </button>
        </>
      )}
      <video
        key="vp"
        ref={(el) => { vidRef.current = el; if (videoRef) videoRef.current = el }}
        src={activeSrc || undefined}
        style={poster && !canPlayReady ? { opacity: 0 } : undefined}
        onCanPlay={() => setCanPlayReady(true)}
        className={fit === 'cover' ? styles.videoCover : styles.videoContain}
        playsInline
        preload={fit === 'cover' ? 'metadata' : 'auto'}
        muted={muted}
        onClick={togglePlay}
        onWaiting={() => setBuffering(true)}
        onPlay={() => { setPlaying(true); setBuffering(false) }}
        onPlaying={() => setBuffering(false)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = rate
          e.currentTarget.muted = true
          setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
          setIsHd(e.currentTarget.videoWidth >= 720 && e.currentTarget.videoHeight >= 720)
          if (e.currentTarget.videoWidth > 0 && e.currentTarget.videoHeight > 0) {
            setNatRatio(e.currentTarget.videoWidth / e.currentTarget.videoHeight)
          }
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
      {/* Barre de commandes complète : éditeur et plein écran uniquement.
          Dans la bulle, WhatsApp n’affiche que lecture centrale, HD/durée. */}
      {(fit !== 'cover' || isFs) && (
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
            ref={menuBtnRef}
            type="button"
            className={styles.ctlBtn}
            aria-label={t('messaging.more', 'Plus')}
            aria-expanded={menu !== null}
            aria-haspopup="menu"
            onClick={(e) => { if (menu) { setMenu(null); setMenuPos(null) } else openMenu('main', e.currentTarget) }}
          >
            <MoreVertical size={20} />
          </button>
          {menu === 'main' && (
            <div ref={menuBoxRef} className={styles.menu} role="menu" style={menuPos ? { position: 'fixed', right: menuPos.right, bottom: menuPos.bottom, width: menuPos.width, maxHeight: menuPos.maxHeight } : undefined}>
              <button type="button" className={`${styles.menuItem} ${styles.menuItemMain}`} onClick={(e) => openMenu('speed', menuBtnRef.current ?? e.currentTarget)}>
                <WhatsAppSpeedIcon size={22} />
                <span>{t('messaging.playbackSpeed', 'Vitesse de lecture')}</span>
                <ChevronRight size={16} className={styles.menuChevron} />
              </button>
              <button type="button" className={`${styles.menuItem} ${styles.menuItemMain}`} onClick={() => void togglePip()}>
                <WhatsAppPipIcon size={22} />
                <span>{t('messaging.pictureInPicture', 'Image dans l’image')}</span>
              </button>
            </div>
          )}
          {menu === 'speed' && (
            <div ref={menuBoxRef} className={styles.menu} role="menu" aria-label={t('messaging.playbackSpeed', 'Vitesse de lecture')} style={menuPos ? { position: 'fixed', right: menuPos.right, bottom: menuPos.bottom, width: menuPos.width, maxHeight: menuPos.maxHeight } : undefined}>
              {/* En-tête dans la liste défilante, comme WhatsApp (non figé) */}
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
                    if (vidRef.current) vidRef.current.playbackRate = s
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
      )}
      {(fit === 'contain' || isFs || playing) && (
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
      )}
    </div>
  )
}

