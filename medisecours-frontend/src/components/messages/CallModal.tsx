'use client'

/** Appel audio/vidéo intégré via l'API officielle Jitsi Meet (service gratuit).
 *  L'écran reprend la présentation WhatsApp Web : interlocuteur centré, nom,
 *  statut dessous et barre de contrôles en bas de l'écran. */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Maximize, Minimize } from 'lucide-react'
import { resolveImgPath } from '../../lib/config'
import { startRingtone, stopRingtone } from './callSounds'
import { WhatsAppMicIcon, WhatsAppMicOffIcon, WhatsAppMonitorIcon, WhatsAppPhoneDownIcon, WhatsAppRaiseHandIcon, WhatsAppSmileIcon, WhatsAppVideoIcon, WhatsAppVideoOffIcon } from './CallIcons'
import type { EndedReason } from './CallProvider'
import styles from './CallModal.module.css'

declare global {
  interface Window { JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => JitsiApi }
}

type JitsiApi = {
  executeCommand: (command: string, ...args: unknown[]) => void
  addEventListener: (event: string, handler: (data?: unknown) => void) => void
  dispose: () => void
}

export type CallPeer = { prenom?: string; nom?: string; photoProfil?: string | null; displayName?: string } | null

function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export default function CallModal({ roomName, displayName, email, kind, ringing, peer, peerTitle, endedReason, onEnded }: {
  roomName: string
  displayName: string
  email?: string
  kind: 'AUDIO' | 'VIDEO'
  /** Appel sortant sans réponse : sonnerie sortante + vibration jusqu'à la réponse. */
  ringing?: boolean
  /** Interlocuteur affiché au centre de l'écran (nom et photo). */
  peer?: CallPeer
  /** Titre d'un appel de groupe, affiché à la place du nom d'une personne. */
  peerTitle?: string | null
  endedReason?: EndedReason | null
  onEnded: (seconds: number) => void
}) {
  const { t } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const api = useRef<JitsiApi | null>(null)
  const started = useRef(0)
  const connectedAt = useRef(0)
  const ended = useRef(false)
  const [status, setStatus] = useState<'loading' | 'connected' | 'error'>('loading')
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(kind === 'VIDEO')
  const [sharing, setSharing] = useState(false)
  // Interactions d'appel (façon WhatsApp / Google Meet) : réactions emoji
  // rapides et main levée. Repli local si l'API Jitsi n'est pas disponible.
  const [reactionTray, setReactionTray] = useState(false)
  const [handRaised, setHandRaised] = useState(false)
  const [reactionBurst, setReactionBurst] = useState<string | null>(null)
  const [reactionSeq, setReactionSeq] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [reconnecting, setReconnecting] = useState(false)
  const [photoPassee, setPhotoPassee] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    started.current = Date.now()

    const launch = () => {
      if (cancelled || !host.current || !window.JitsiMeetExternalAPI) return
      try {
        const instance = new window.JitsiMeetExternalAPI('meet.jit.si', {
          roomName,
          parentNode: host.current,
          width: '100%',
          height: '100%',
          userInfo: { displayName, email },
          configOverwrite: {
            startWithAudioMuted: false,
            startWithVideoMuted: kind !== 'VIDEO',
            prejoinPageEnabled: false,
            disableDeepLinking: true,
          },
          interfaceConfigOverwrite: {
            SHOW_JITSI_WATERMARK: false,
            SHOW_WATERMARK_FOR_GUESTS: false,
            SHOW_CHROME_EXTENSION_BANNER: false,
            TOOLBAR_BUTTONS: [],
            TOOLBAR_ALWAYS_VISIBLE: false,
          },
        })
        api.current = instance
        // L'iframe Jitsi doit pouvoir réclamer micro, caméra et partage
        // d'écran ; sans attribut `allow` explicite, certains navigateurs
        // refusent et affichent « Bloqué par le site ».
        try {
          host.current?.querySelector('iframe')?.setAttribute(
            'allow',
            'camera; microphone; display-capture; autoplay; clipboard-write; fullscreen',
          )
        } catch { /* attribut best-effort selon la version Jitsi */ }
        instance.addEventListener('videoConferenceJoined', () => {
          if (cancelled) return
          connectedAt.current = Date.now()
          setStatus('connected')
        })
        const finish = () => {
          if (ended.current) return
          ended.current = true
          onEnded(Math.max(1, Math.round((Date.now() - started.current) / 1000)))
        }
        try {
          instance.addEventListener('connectionInterrupted', () => { if (!cancelled) setReconnecting(true) })
          instance.addEventListener('connectionRestored', () => { if (!cancelled) setReconnecting(false) })
          // Le vrai état du partage d'écran (accepté ou arrêté par le navigateur).
          instance.addEventListener('screenSharingStatusChanged', (data) => {
            const on = Boolean((data as { on?: boolean } | undefined)?.on)
            if (!cancelled) setSharing(on)
          })
          instance.addEventListener('participantConnectionStatusChanged', (data) => {
            const status = String((data as { connectionStatus?: string } | undefined)?.connectionStatus ?? '')
            if (!cancelled && status) setReconnecting(status !== 'active' && status !== 'ready')
          })
        } catch { /* événements réseau optionnels selon la version Jitsi */ }
        instance.addEventListener('videoConferenceLeft', finish)
        instance.addEventListener('readyToClose', finish)
        instance.addEventListener('errorOccurred', () => { if (!cancelled) setStatus('error') })
      } catch {
        setStatus('error')
      }
    }
    let script: HTMLScriptElement | null = null
    if (window.JitsiMeetExternalAPI) {
      launch()
    } else {
      script = document.createElement('script')
      script.src = 'https://meet.jit.si/external_api.js'
      script.async = true
      script.onerror = () => { if (!cancelled) setStatus('error') }
      script.onload = () => { if (!cancelled) launch() }
      document.head.appendChild(script)
    }

    return () => {
      cancelled = true
      api.current?.dispose()
      api.current = null
      script?.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomName])

  useEffect(() => {
    // Sans prop explicite (pages visio/téléconsultation) : sonnerie pendant
    // le chargement. Depuis la messagerie, `ringing` reste vrai tant que le
    // destinataire n'a pas répondu — même après l'entrée dans la salle Jitsi.
    const shouldRing = ringing ?? status === 'loading'
    if (shouldRing) startRingtone('outgoing')
    else stopRingtone()
    return () => stopRingtone()
  }, [ringing, status])

  // Durée de l'appel une fois le correspondant en ligne.
  useEffect(() => {
    if (status !== 'connected' || ringing) return undefined
    const base = connectedAt.current || Date.now()
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - base) / 1000)))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [status, ringing])

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // Demande proactive des permissions micro/caméra sur la page hôte : le
  // navigateur les accorde à notre origine, et l'iframe Jitsi en hérite.
  // Sans cela, certains navigateurs bloquent l'iframe (« Bloqué par le site »).
  const [permission, setPermission] = useState<'pending' | 'granted' | 'denied' | 'unavailable'>(() =>
    typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia ? 'pending' : 'unavailable')
  const [permissionRetry, setPermissionRetry] = useState(0)
  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | null = null
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return undefined
    }
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === 'VIDEO' })
        if (!cancelled) setPermission('granted')
      } catch (error) {
        const name = (error as DOMException)?.name
        if (!cancelled) setPermission(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable')
      } finally {
        // Les pistes servent uniquement à obtenir l'autorisation : Jitsi
        // ouvrira ensuite ses propres flux.
        stream?.getTracks().forEach((track) => track.stop())
      }
    })()
    return () => { cancelled = true; stream?.getTracks().forEach((track) => track.stop()) }
  }, [kind, permissionRetry])

  /** Envoi de commande Jitsi protégé : une commande inconnue de la version
   *  déployée ne doit JAMAIS faire planter l'appel (l'état local reste juste). */
  const runCommand = (command: string, ...args: unknown[]) => {
    try { api.current?.executeCommand(command, ...args) } catch { /* commande indisponible : repli local */ }
  }

  const hangup = () => {
    if (ended.current) return
    ended.current = true
    runCommand('hangup')
    // Durée déjà suivie par le compteur (aucun appel impur au rendu).
    onEnded(Math.max(1, elapsed))
  }

  const toggleMic = () => {
    const next = !micOn
    setMicOn(next)
    // Commandes officielles de l'API iframe (setAudioMuted n'existe pas).
    runCommand('toggleAudio')
  }

  const toggleCamera = () => {
    const next = !camOn
    setCamOn(next)
    runCommand('toggleVideo')
  }

  const toggleShare = () => {
    const next = !sharing
    setSharing(next)
    runCommand('toggleShareScreen')
  }

  /** Main levée : bascule l'état et prévient Jitsi quand l'API est disponible. */
  const toggleHand = () => {
    const next = !handRaised
    setHandRaised(next)
    runCommand('toggleRaiseHand')
  }

  /** Réaction : animation locale immédiate + envoi Jitsi si possible. */
  const sendReaction = (emoji: string) => {
    setReactionSeq((n) => n + 1)
    setReactionBurst(emoji)
    setReactionTray(false)
    runCommand('sendReaction', emoji)
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void panelRef.current?.requestFullscreen?.().catch(() => {})
  }

  const peerName = peerTitle
    || `${peer?.prenom ?? ''} ${peer?.nom ?? ''}`.trim()
    || peer?.displayName
    || t('messaging.unknown', 'Correspondant')
  const peerPhoto = peer?.photoProfil ? resolveImgPath(peer.photoProfil) : null
  const showAvatarScreen = kind === 'AUDIO' || status !== 'connected'
  const statusLabel = endedReason === 'refused'
    ? t('messaging.callsPage.refused', 'Refusé')
    : endedReason === 'noAnswer'
      ? t('messaging.callsPage.noAnswer', 'Sans réponse')
      : endedReason === 'busy'
        ? t('messaging.callsPage.busy', 'Occupé')
        : endedReason
          ? t('messaging.callsPage.callEnded', 'Appel terminé')
          : status === 'error'
            ? t('messaging.callError', 'Indisponible')
            : reconnecting
              ? t('messaging.callsPage.reconnecting', 'Reconnexion…')
              : ringing
                ? t('messaging.callRinging', 'Appel en cours…')
                : status === 'connected'
                  ? formatDuration(elapsed)
                  : t('messaging.callConnecting', 'Connexion…')

  return (
    <div className={styles.backdrop}>
      <div className={styles.panel} ref={panelRef}>
        <div className={styles.stage}>
          <div ref={host} className={`${styles.host} ${kind === 'AUDIO' ? styles.hostHidden : ''}`} />
          {showAvatarScreen && status !== 'error' && (
            <div className={styles.avatarScreen}>
              <div className={`${styles.callAvatar} ${ringing ? styles.callAvatarRinging : ''}`} aria-hidden="true">
                {peerPhoto && photoPassee !== peerPhoto ? (
                  <img src={peerPhoto} alt="" className={styles.callAvatarImg} onError={() => setPhotoPassee(peerPhoto)} />
                ) : (
                  <span style={{ fontSize: 34, fontWeight: 700 }} aria-hidden="true">{`${peer?.prenom?.[0] ?? ''}${peer?.nom?.[0] ?? ''}`.toUpperCase() || peerName.slice(0, 2).toUpperCase()}</span>
                )}
              </div>
              {peerName && <div className={styles.peerName}>{peerName}</div>}
              <div className={styles.callStatus}>{statusLabel}</div>
              {kind === 'AUDIO' && status === 'connected' && !endedReason && (
                <div className={styles.waveform} aria-hidden="true"><span /><span /><span /><span /><span /></div>
              )}
            </div>
          )}
          {endedReason && (
            <div className={styles.endedOverlay} data-testid="call-ended-overlay">
              <div className={styles.endedLabel}>{statusLabel}</div>
            </div>
          )}
          {status === 'error' && (
            <div className={styles.errorOverlay}>
              <p>{t('messaging.callUnavailable', 'Le service d’appel est momentanément indisponible.')}</p>
              <a href={`https://meet.jit.si/${encodeURIComponent(roomName)}`} target="_blank" rel="noreferrer" className={styles.externalLink}>
                {t('messaging.callOpenBrowser', 'Ouvrir l’appel dans le navigateur')}
              </a>
            </div>
          )}
          {(permission === 'denied' || permission === 'unavailable') && !endedReason && (
            <div className={styles.permissionNotice} data-testid="call-permission-notice" role="alert">
              <p>
                {permission === 'denied'
                  ? t('messaging.permissionBlocked', 'Le micro et la caméra sont bloqués par le navigateur. Autorisez-les pour ce site (icône à gauche de l’adresse), puis réessayez.')
                  : t('messaging.permissionUnavailable', 'Le micro ou la caméra est indisponible sur cet appareil. Vérifiez qu’aucune autre application ne les utilise.')}
              </p>
              <button type="button" onClick={() => setPermissionRetry((n) => n + 1)}>
                {t('messaging.retry', 'Réessayer')}
              </button>
            </div>
          )}
          {handRaised && (
            <div className={styles.handChip} data-testid="call-hand-raised">
              <WhatsAppRaiseHandIcon size={15} /> {t('messaging.handRaised', 'Main levée')}
            </div>
          )}
          {reactionBurst && (
            <span
              key={reactionSeq}
              className={styles.reactionBurst}
              data-testid="call-reaction-burst"
              onAnimationEnd={() => setReactionBurst(null)}
              aria-hidden="true"
            >
              {reactionBurst}
            </span>
          )}
        </div>

        <div className={styles.controlsBar}>
          <div className={styles.controlsLeft}>
            <button type="button" className={`${styles.pill} ${!camOn ? styles.pillOff : ''}`}
              title={camOn ? t('messaging.cameraOff', 'Couper la caméra') : t('messaging.cameraOn', 'Activer la caméra')}
              aria-label={camOn ? t('messaging.cameraOff', 'Couper la caméra') : t('messaging.cameraOn', 'Activer la caméra')}
              onClick={toggleCamera}>
              {camOn ? <WhatsAppVideoIcon size={22} /> : <WhatsAppVideoOffIcon size={22} />}
              <ChevronDown size={14} className={styles.pillChevron} />
            </button>
            <button type="button" className={`${styles.pill} ${!micOn ? styles.pillOff : ''}`}
              title={micOn ? t('messaging.mute', 'Couper le micro') : t('messaging.unmute', 'Activer le micro')}
              aria-label={micOn ? t('messaging.mute', 'Couper le micro') : t('messaging.unmute', 'Activer le micro')}
              onClick={toggleMic}>
              {micOn ? <WhatsAppMicIcon size={21} /> : <WhatsAppMicOffIcon size={21} />}
              <ChevronDown size={14} className={styles.pillChevron} />
            </button>
          </div>

          <div className={styles.controlsCenter}>
            {kind === 'VIDEO' && (
              <button type="button" className={`${styles.roundBtn} ${sharing ? styles.roundBtnActive : ''}`}
                title={t('messaging.shareScreen', 'Partager l’écran')} aria-label={t('messaging.shareScreen', 'Partager l’écran')}
                aria-pressed={sharing} data-testid="call-share-screen" onClick={toggleShare}>
                <WhatsAppMonitorIcon size={21} />
              </button>
            )}
            <span className={styles.menuWrap}>
              <button type="button" className={`${styles.roundBtn} ${reactionTray ? styles.roundBtnActive : ''}`}
                title={t('messaging.react', 'Réagir')} aria-label={t('messaging.react', 'Réagir')}
                aria-pressed={reactionTray} data-testid="call-react" onClick={() => setReactionTray((v) => !v)}>
                <WhatsAppSmileIcon size={21} />
              </button>
              {reactionTray && (
                <div className={styles.reactionTray} role="menu" aria-label={t('messaging.react', 'Réagir')} data-testid="call-reaction-tray">
                  {['👍', '❤️', '👎', '😂', '😮', '🎉', '🙏'].map((emoji) => (
                    <button key={emoji} type="button" role="menuitem" aria-label={emoji} onClick={() => sendReaction(emoji)}>{emoji}</button>
                  ))}
                </div>
              )}
            </span>
            <button type="button" className={`${styles.roundBtn} ${handRaised ? styles.roundBtnActive : ''}`}
              title={handRaised ? t('messaging.lowerHand', 'Baisser la main') : t('messaging.raiseHand', 'Lever la main')}
              aria-label={handRaised ? t('messaging.lowerHand', 'Baisser la main') : t('messaging.raiseHand', 'Lever la main')}
              aria-pressed={handRaised} data-testid="call-raise-hand" onClick={toggleHand}>
              <WhatsAppRaiseHandIcon size={21} />
            </button>
          </div>

          <div className={styles.controlsRight}>
            <button type="button" className={styles.roundBtn}
              title={isFullscreen ? t('messaging.exitFullscreen', 'Quitter le plein écran') : t('messaging.fullscreen', 'Plein écran')}
              aria-label={isFullscreen ? t('messaging.exitFullscreen', 'Quitter le plein écran') : t('messaging.fullscreen', 'Plein écran')}
              onClick={toggleFullscreen}>
              {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
            </button>
            <button type="button" className={styles.hangupBtn} title={t('messaging.hangup', 'Raccrocher')}
              aria-label={t('messaging.hangup', 'Raccrocher')} onClick={hangup}>
              <WhatsAppPhoneDownIcon size={22} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
