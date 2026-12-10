'use client'

/**
 * Vue unique : média sensible ouvert une seule fois, définitivement.
 *
 * Pendant l'ouverture, toutes les actions sont proscrites : pas de
 * téléchargement, pas de transfert, pas de copie, pas de zoom, pas de
 * capture facilitée. À la fermeture, le jeton est brûlé côté serveur et
 * le contenu devient inaccessible.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, Eye, Loader2, Mic, Video, X } from 'lucide-react'
import api from '@/api/axios'
import type { ChatMessage } from '@/hooks/useMessaging'
import VoicePlayer from './VoicePlayer'
import styles from './WhatsAppChat.module.css'

type Props = {
  message: ChatMessage
  mine: boolean
  onOpened?: (messageId: number) => void
  onClose?: (messageId: number) => void
  notify?: (message: string, kind?: 'success' | 'error') => void
  activeGrant?: { token: string } | null
  onGrantChange?: (messageId: number, grant: { token: string } | null) => void
}

export default function ViewOnceMedia({ message, mine, onOpened, onClose, notify, activeGrant, onGrantChange }: Props) {
  const { t } = useTranslation()
  const [localPhase, setLocalPhase] = useState<'idle' | 'opening' | 'open' | 'burned'>('idle')
  const [localToken, setLocalToken] = useState<string | null>(null)
  const [src, setSrc] = useState<string | null>(null)
  const tokenRef = useRef<string | null>(null)
  const contentRequestedRef = useRef<string | null>(null)
  const payload = (message.payload ?? {}) as Record<string, any>
  const serverOpened = Boolean(message.vuUniqueAt || payload.viewOnceOpenedAt || payload.viewOnceOpened)
  const token = activeGrant?.token ?? localToken
  const phase: 'idle' | 'opening' | 'open' | 'burned' = activeGrant?.token ? 'open' : localPhase
  const opened = phase === 'burned' || (serverOpened && !token)

  const contentUrl = token
    ? `/api/messages/${message.id}/view-once/content?token=${encodeURIComponent(token)}`
    : null

  useEffect(() => {
    tokenRef.current = token
  }, [token])

  const burn = useCallback(async () => {
    if (phase === 'burned') return
    setLocalPhase('burned')
    setLocalToken(null)
    onGrantChange?.(message.id, null)
    setSrc(null)
    onClose?.(message.id)
    try {
      await api.post(`/api/messages/${message.id}/view-once/consume`, { token: tokenRef.current })
    } catch {
      // Le brûlage serveur est best-effort : l'interface a déjà disparu.
    }
  }, [message.id, onClose, onGrantChange, phase])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && tokenRef.current) void burn()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [burn])

  const open = async () => {
    if (phase !== 'idle' || token) return
    setLocalPhase('opening')
    try {
      const { data } = await api.post(`/api/messages/${message.id}/view-once/open`, {})
      setLocalToken(data.token)
      onGrantChange?.(message.id, { token: data.token })
      setLocalPhase('open')
      onOpened?.(message.id)
    } catch (e: any) {
      setLocalPhase('burned')
      notify?.(
        e?.response?.data?.detail ?? t('messaging.viewOnce.alreadyOpened', 'Ce média a déjà été ouvert.'),
        'error',
      )
    }
  }

  useEffect(() => {
    if (!contentUrl || contentRequestedRef.current === contentUrl) return undefined
    contentRequestedRef.current = contentUrl
    let createdUrl: string | null = null
    void api.get(contentUrl, { responseType: 'blob', timeout: 120000 })
      .then((res) => {
        createdUrl = URL.createObjectURL(res.data as Blob)
        setSrc(createdUrl)
      })
      .catch(() => {
        contentRequestedRef.current = null
        void burn()
      })
    return () => {
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [burn, contentUrl])

  const label = message.typeMessage === 'VIDEO'
    ? t('messaging.viewOnce.video', 'Vidéo en vue unique')
    : message.typeMessage === 'VOIX'
      ? t('messaging.viewOnce.voice', 'Message vocal en vue unique')
      : t('messaging.viewOnce.photo', 'Photo en vue unique')

  if (opened) {
    return (
      <div className={styles.viewOncePlaceholder} role="status" aria-label={t('messaging.viewOnce.opened', 'Ouvert')}>
        <span className={styles.viewOnceOpenedIcon} aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 3" strokeLinecap="round" />
            <path d="M10.2 15.2 7 12l3.2-3.2M7.6 12H14a3.2 3.2 0 0 1 3.2 3.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span><em>{t('messaging.viewOnce.openedLabel', 'Ouvert')}</em></span>
        {message.vuUniqueAt || payload.viewOnceOpenedAt ? (
          <small>{new Date(String(message.vuUniqueAt ?? payload.viewOnceOpenedAt)).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</small>
        ) : null}
      </div>
    )
  }

  if (phase === 'open') {
    return (
      <div
        className={styles.viewOnceSecure}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onContextMenu={(e) => e.preventDefault()}
        style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
      >
        <div className={styles.viewOnceSecureHead}>
          <span>{label}</span>
          <button type="button" onClick={() => void burn()} aria-label={t('messaging.close', 'Fermer')}>
            <X size={18} />
          </button>
        </div>
        {message.typeMessage === 'IMAGE' && src && <img src={src} alt="" draggable={false} className={styles.viewOnceImg} onContextMenu={(e) => e.preventDefault()} />}
        {message.typeMessage === 'VIDEO' && src && (
          <video src={src} controls playsInline preload="auto" controlsList="nodownload noremoteplayback" disablePictureInPicture disableRemotePlayback className={styles.viewOnceVideo} onContextMenu={(e) => e.preventDefault()} onEnded={() => void burn()} onError={() => void burn()} />
        )}
        {message.typeMessage === 'VOIX' && src && (
          <VoicePlayer src={src} duration={message.dureeVoix} bars={(payload.wave as number[]) ?? undefined} secure onEnded={() => void burn()} />
        )}
        <p className={styles.viewOnceHint}>{t('messaging.viewOnce.secureHint', 'Capture, enregistrement, téléchargement et partage sont désactivés.')}</p>
      </div>
    )
  }

  return (
    <button
      type="button"
      className={styles.viewOnceTrigger}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); void open() }}
      disabled={phase === 'opening'}
      aria-label={label}
    >
      <span className={styles.viewOnceIcon} aria-hidden="true">
        {message.typeMessage === 'VIDEO' ? <Video size={20} /> : message.typeMessage === 'VOIX' ? <Mic size={20} /> : <Camera size={20} />}
      </span>
      <span className={styles.viewOnceText}>
        <strong>{label}</strong>
        <small>{phase === 'opening' ? t('messaging.loading', 'Chargement…') : t('messaging.viewOnce.tapToOpen', 'Appuyez pour ouvrir une seule fois')}</small>
      </span>
      {phase === 'opening' ? <Loader2 size={18} className={styles.viewOnceSpin} /> : <Eye size={18} />}
    </button>
  )
}
