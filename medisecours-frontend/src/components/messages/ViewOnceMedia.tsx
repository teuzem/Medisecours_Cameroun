'use client'

/**
 * Vue unique : média sensible ouvert une seule fois, définitivement.
 *
 * Découpage volontaire en deux composants stables :
 * - `ViewOnceMedia` : le placeholder DANS la bulle (léger, sans état de lecture).
 *   Il ne gère rien de sensible et survit aux remontages de la liste.
 * - `ViewOnceOverlay` : la visionneuse plein écran, montée UNE FOIS à la racine
 *   de la messagerie (hors liste des messages). Elle garde donc son jeton, son
 *   contenu et son masque de confidentialité sans être remontée par les
 *   rafraîchissements de la conversation.
 *
 * Pendant l'ouverture : ni téléchargement, ni transfert, ni copie, ni zoom.
 * Masque immédiat si la fenêtre perd le focus ; brûlage à la fermeture.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Camera, Eye, Loader2, Mic, Video, X } from 'lucide-react'
import api from '@/api/axios'
import type { ChatMessage } from '@/hooks/useMessaging'
import VoicePlayer from './VoicePlayer'
import ViewOnceIcon from './ViewOnceIcon'
import styles from './WhatsAppChat.module.css'

function kindLabel(message: ChatMessage, t: (key: string, fallback: string) => string): string {
  return message.typeMessage === 'VIDEO'
    ? t('messaging.viewOnce.video', 'Vidéo en vue unique')
    : message.typeMessage === 'VOIX'
      ? t('messaging.viewOnce.voice', 'Message vocal en vue unique')
      : t('messaging.viewOnce.photo', 'Photo en vue unique')
}

/** Placeholder de la bulle : ouvre la visionneuse racine, jamais le média ici. */
export default function ViewOnceMedia({ message, mine, onOpen }: {
  message: ChatMessage
  mine: boolean
  onOpen: (message: ChatMessage) => void
}) {
  const { t } = useTranslation()
  const payload = (message.payload ?? {}) as Record<string, any>
  const opened = Boolean(message.vuUniqueAt || payload.viewOnceOpenedAt || payload.viewOnceOpened)
  const label = kindLabel(message, t)

  if (opened) {
    return (
      <div className={styles.viewOncePlaceholder} role="status" aria-label={t('messaging.viewOnce.opened', 'Ouvert')}>
        <span className={styles.viewOnceOpenedIcon} aria-hidden="true">
          <ViewOnceIcon size={18} />
        </span>
        <span><em>{t('messaging.viewOnce.openedLabel', 'Ouvert')}</em></span>
        {message.vuUniqueAt || payload.viewOnceOpenedAt ? (
          <small>{new Date(String(message.vuUniqueAt ?? payload.viewOnceOpenedAt)).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</small>
        ) : null}
      </div>
    )
  }

  return (
    <button
      type="button"
      className={styles.viewOnceTrigger}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (!mine) onOpen(message) }}
      disabled={mine}
      aria-label={label}
      data-testid={`view-once-trigger-${message.id}`}
    >
      <span className={styles.viewOnceIcon} aria-hidden="true">
        {message.typeMessage === 'VIDEO' ? <Video size={20} /> : message.typeMessage === 'VOIX' ? <Mic size={20} /> : <Camera size={20} />}
      </span>
      <span className={styles.viewOnceText}>
        <strong>{label}</strong>
        <small>{mine
          ? t('messaging.viewOnce.onlyOnceHint', 'Le destinataire pourra l’ouvrir une seule fois.')
          : t('messaging.viewOnce.tapToOpen', 'Appuyez pour ouvrir une seule fois')}</small>
      </span>
      <Eye size={18} />
    </button>
  )
}

/**
 * Visionneuse sécurisée plein écran, montée à la racine : elle possède son
 * jeton, son contenu et son masque, sans dépendre du cycle de rendu des bulles.
 */
export function ViewOnceOverlay({ message, notify, onClose, viewerLabel, viewerContact }: {
  message: ChatMessage
  notify?: (message: string, kind?: 'success' | 'error') => void
  onClose: () => void
  /** Identité du lecteur, incrustée en filigrane : toute capture porte son nom. */
  viewerLabel?: string
  viewerContact?: string
}) {
  const { t } = useTranslation()
  const [token, setToken] = useState<string | null>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [masked, setMasked] = useState(false)
  const [openError, setOpenError] = useState(false)
  const [contentError, setContentError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const burnedRef = useRef(false)
  const tokenRef = useRef<string | null>(null)
  const objectUrlRef = useRef<string | null>(null)
  const payload = (message.payload ?? {}) as Record<string, any>
  const label = kindLabel(message, t)
  // Filigrane dissuasif : la capture d'écran système ne peut pas être bloquée
  // par un navigateur, mais elle emporte alors l'identité du lecteur et l'heure.
  const watermark = [viewerLabel, viewerContact, new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })]
    .filter((part) => part && String(part).trim())
    .join(' · ')

  useEffect(() => { tokenRef.current = token }, [token])

  /** Ferme définitivement : le jeton est brûlé côté serveur (au mieux). */
  const burn = useCallback(() => {
    if (burnedRef.current) return
    burnedRef.current = true
    const currentToken = tokenRef.current
    onClose()
    void api.post(`/api/messages/${message.id}/view-once/consume`, { token: currentToken }).catch(() => { /* déjà fermé côté UI */ })
  }, [message.id, onClose])

  // Ouverture unique au montage de la visionneuse racine. La promesse est
  // mémorisée : une seconde exécution d'effet (mode strict en développement)
  // ne relance pas un POST qui échouerait en 403 « déjà ouvert ».
  const openPromiseRef = useRef<Promise<void> | null>(null)
  useEffect(() => {
    if (!openPromiseRef.current) {
      openPromiseRef.current = api.post(`/api/messages/${message.id}/view-once/open`, {})
        .then((r) => { setToken(String(r.data?.token ?? '')) })
        .catch(() => { setOpenError(true) })
    }
  }, [message.id])

  // Contenu protégé : une seule requête par tentative, URL blob conservée
  // pendant toute la durée d'affichage.
  const contentUrl = token ? `/api/messages/${message.id}/view-once/content?token=${encodeURIComponent(token)}` : null
  useEffect(() => {
    if (!contentUrl) return undefined
    let cancelled = false
    void api.get(contentUrl, { responseType: 'blob', timeout: 120000 })
      .then((res) => {
        if (cancelled) return
        const blob = res.data as Blob
        if (!blob || blob.size === 0 || (blob.type || '').startsWith('text/')) throw new Error('content-invalide')
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = URL.createObjectURL(blob)
        setSrc(objectUrlRef.current)
      })
      .catch(() => { if (!cancelled) setContentError(true) })
    return () => { cancelled = true }
  }, [contentUrl, attempt])

  useEffect(() => () => {
    if (objectUrlRef.current) { URL.revokeObjectURL(objectUrlRef.current); objectUrlRef.current = null }
  }, [])

  // Masque si la fenêtre perd le focus, brûlage si l'onglet est caché,
  // raccourcis copie/sauvegarde/impression neutralisés.
  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === 'hidden') burn() }
    const onBlur = () => setMasked(true)
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if ((mod && ['c', 's', 'p', 'a', 'u'].includes(key)) || e.key === 'PrintScreen') {
        e.preventDefault()
        notify?.(t('messaging.viewOnce.captureBlocked', 'Capture, copie et impression sont bloquées pour ce message.'), 'error')
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('keydown', onKey)
    }
  }, [burn, notify, t])

  const overlay = (
    <div
      className={styles.viewOnceSecure}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid="view-once-secure"
      onContextMenu={(e) => e.preventDefault()}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
    >
      <div className={styles.viewOnceSecureHead}>
        <span className={styles.viewOnceSecureTitle}>
          <ViewOnceIcon size={20} />
          {t('messaging.viewOnce.title', 'Vue unique')}
        </span>
        <span className={styles.viewOnceSecureKind}>{label}</span>
        <button type="button" onClick={burn} aria-label={t('messaging.close', 'Fermer')}>
          <X size={20} />
        </button>
      </div>
      <div className={styles.viewOnceSecureMedia}>
        {message.typeMessage === 'IMAGE' && src && (
          <img src={src} alt="" draggable={false} className={styles.viewOnceImg} data-testid="view-once-image" onContextMenu={(e) => e.preventDefault()} />
        )}
        {message.typeMessage === 'VIDEO' && src && (
          <video src={src} controls playsInline preload="auto" controlsList="nodownload noplaybackrate noremoteplayback" disablePictureInPicture disableRemotePlayback className={styles.viewOnceVideo} data-testid="view-once-video" onContextMenu={(e) => e.preventDefault()} onEnded={burn} onError={burn} />
        )}
        {message.typeMessage === 'VOIX' && src && (
          <div className={styles.viewOnceAudioWrap} data-testid="view-once-voice">
            <VoicePlayer src={src} duration={message.dureeVoix} bars={(payload.wave as number[]) ?? undefined} secure onEnded={burn} />
          </div>
        )}
        {watermark && (
          <div className={styles.viewOnceWatermark} data-testid="view-once-watermark" aria-hidden="true">
            {Array.from({ length: 15 }).map((_, i) => <span key={i}>{watermark}</span>)}
          </div>
        )}
        {!src && !contentError && !openError && (
          <span className={styles.viewOnceLoading} role="status" aria-label={t('messaging.loading', 'Chargement…')}>
            <Loader2 size={30} className={styles.viewOnceSpin} />
          </span>
        )}
        {openError && !token && (
          <div className={styles.viewOnceMask} data-testid="view-once-open-error">
            <span>{t('messaging.viewOnce.alreadyOpened', 'Ce média a déjà été ouvert.')}</span>
            <button type="button" onClick={onClose}>{t('messaging.close', 'Fermer')}</button>
          </div>
        )}
        {contentError && (
          <div className={styles.viewOnceMask} data-testid="view-once-content-error">
            <span>{t('messaging.viewOnce.loadFailed', 'Impossible de charger le média protégé.')}</span>
            <button type="button" onClick={() => { setContentError(false); setAttempt((n) => n + 1) }}>
              {t('messaging.retry', 'Réessayer')}
            </button>
          </div>
        )}
        {masked && (
          <div className={styles.viewOnceMask} data-testid="view-once-mask">
            <span>{t('messaging.viewOnce.hiddenForPrivacy', 'Masqué pour votre confidentialité')}</span>
            <button type="button" onClick={() => setMasked(false)}>{t('messaging.viewOnce.showAgain', 'Afficher')}</button>
          </div>
        )}
      </div>
      <p className={styles.viewOnceHint}>
        {t('messaging.viewOnce.secureHint', 'Capture, enregistrement, téléchargement et partage sont désactivés.')}{' '}
        {t('messaging.viewOnce.screenshotWarning', 'Les captures d’écran sont interdites et identifiées à votre nom.')}
      </p>
    </div>
  )
  return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay
}
