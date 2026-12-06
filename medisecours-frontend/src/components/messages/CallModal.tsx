'use client'

/** Appel audio/vidéo intégré via l'API officielle Jitsi Meet (service gratuit). */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react'
import { startRingtone, stopRingtone } from './callSounds'
import styles from './CallModal.module.css'

declare global {
  interface Window { JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => JitsiApi }
}

type JitsiApi = {
  executeCommand: (command: string, ...args: unknown[]) => void
  addEventListener: (event: string, handler: (data?: unknown) => void) => void
  dispose: () => void
}

export default function CallModal({ roomName, displayName, email, kind, ringing, onEnded }: {
  roomName: string
  displayName: string
  email?: string
  kind: 'AUDIO' | 'VIDEO'
  /** Appel sortant sans réponse : sonnerie sortante + vibration jusqu'à la réponse. */
  ringing?: boolean
  onEnded: (seconds: number) => void
}) {
  const { t } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<JitsiApi | null>(null)
  const started = useRef(0)
  const ended = useRef(false)
  const [status, setStatus] = useState<'loading' | 'connected' | 'error'>('loading')
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(kind === 'VIDEO')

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
          },
        })
        api.current = instance
        instance.addEventListener('videoConferenceJoined', () => { if (!cancelled) setStatus('connected') })
        const finish = () => {
          if (ended.current) return
          ended.current = true
          onEnded(Math.max(1, Math.round((Date.now() - started.current) / 1000)))
        }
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

  const hangup = () => {
    if (ended.current) return
    ended.current = true
    api.current?.executeCommand('hangup')
    onEnded(Math.max(1, Math.round((Date.now() - started.current) / 1000)))
  }

  return (
    <div className={styles.backdrop}>
      <div className={styles.panel}>
        <div className={styles.bar}>
          <div>
            <span className={styles.barTitle}>{kind === 'VIDEO' ? t('messaging.videoCall', 'Appel vidéo') : t('messaging.call', 'Appel audio')}</span>
            <span className={styles.barStatus}>{status === 'connected' ? t('messaging.callConnected', 'En cours') : status === 'error' ? t('messaging.callError', 'Indisponible') : t('messaging.callConnecting', 'Connexion…')}</span>
          </div>
          <div className={styles.controls}>
            <button className={`${styles.ctrl} ${!micOn ? styles.ctrlOff : ''}`} title={micOn ? t('messaging.mute', 'Couper le micro') : t('messaging.unmute', 'Activer le micro')}
              onClick={() => { const next = !micOn; setMicOn(next); api.current?.executeCommand('setAudioMuted', !next) }}>
              {micOn ? <Mic size={20} /> : <MicOff size={20} />}
            </button>
            {kind === 'VIDEO' && (
              <button className={`${styles.ctrl} ${!camOn ? styles.ctrlOff : ''}`} title={camOn ? t('messaging.cameraOff', 'Couper la caméra') : t('messaging.cameraOn', 'Activer la caméra')}
                onClick={() => { const next = !camOn; setCamOn(next); api.current?.executeCommand('setVideoMuted', !next) }}>
                {camOn ? <Video size={20} /> : <VideoOff size={20} />}
              </button>
            )}
            <button className={`${styles.ctrl} ${styles.hangup}`} title={t('messaging.hangup', 'Raccrocher')} onClick={hangup}><PhoneOff size={22} /></button>
          </div>
        </div>
        <div className={styles.stage}>
          <div ref={host} className={styles.host} />
          {status === 'loading' && <div className={styles.loading}><Loader2 size={26} className={styles.spin} /> {t('messaging.callConnecting', 'Connexion…')}</div>}
          {status === 'error' && (
            <div className={`${styles.loading} ${styles.error}`}>
              <span>{t('messaging.callUnavailable', 'Le service d’appel est momentanément indisponible.')}</span>
              <a href={`https://meet.jit.si/${encodeURIComponent(roomName)}`} target="_blank" rel="noreferrer" className={styles.externalLink}>
                {t('messaging.callOpenBrowser', 'Ouvrir l’appel dans le navigateur')}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
