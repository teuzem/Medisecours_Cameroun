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
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Camera, Eye, Loader2, Mic, Video, X } from 'lucide-react'
import api from '@/api/axios'
import type { ChatMessage } from '@/hooks/useMessaging'
import VoicePlayer from './VoicePlayer'
import ViewOnceIcon from './ViewOnceIcon'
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
  // Masque de confidentialité : dès que la fenêtre perd le focus (changement
  // d'onglet, capture d'outil, autre fenêtre), le média est masqué jusqu'à
  // un geste explicite de l'utilisateur.
  const [masked, setMasked] = useState(false)
  // Échec de récupération du contenu protégé (réseau/session) : on l’affiche
  // clairement et on permet de réessayer, sans image cassée silencieuse.
  const [contentError, setContentError] = useState(false)
  const [contentAttempt, setContentAttempt] = useState(0)
  const tokenRef = useRef<string | null>(null)
  const contentRequestedRef = useRef<string | null>(null)
  const payload = (message.payload ?? {}) as Record<string, any>
  const serverOpened = Boolean(message.vuUniqueAt || payload.viewOnceOpenedAt || payload.viewOnceOpened)
  // Le jeton local est prioritaire ; celui conservé par le parent permet de
  // survivre au remontage provoqué par le rafraîchissement de la liste après
  // l’ouverture (sinon la lecture retombait sur « Ouvert » aussitôt).
  const token = localToken ?? activeGrant?.token ?? null
  const phase: 'idle' | 'opening' | 'open' | 'burned' = localPhase === 'burned' ? 'burned' : token ? 'open' : localPhase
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
    // Perte de focus : masquage immédiat (déterrent capture/partage d'écran).
    const onBlur = () => { if (tokenRef.current) setMasked(true) }
    // Raccourcis de copie/sauvegarde/impression neutralisés pendant la lecture.
    const onKey = (e: KeyboardEvent) => {
      if (!tokenRef.current) return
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

  // L'URL blob vit tant que la visionneuse l'affiche : elle n'est jamais
  // révoquée par un re-rendu (sinon l'<img> garde une source morte).
  const objectUrlRef = useRef<string | null>(null)
  useEffect(() => () => {
    if (objectUrlRef.current) { URL.revokeObjectURL(objectUrlRef.current); objectUrlRef.current = null }
  }, [])
  useEffect(() => {
    if (!contentUrl || contentRequestedRef.current === contentUrl) return undefined
    contentRequestedRef.current = contentUrl
    let cancelled = false
    void api.get(contentUrl, { responseType: 'blob', timeout: 120000 })
      .then((res) => {
        if (cancelled) return
        const blob = res.data as Blob
        // Une réponse HTML (session expirée / redirection) n'est PAS le média :
        // on refuse plutôt que d'afficher une image cassée.
        if (!blob || blob.size === 0 || (blob.type || '').startsWith('text/')) throw new Error('content-invalide')
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = URL.createObjectURL(blob)
        setSrc(objectUrlRef.current)
      })
      .catch(() => {
        if (cancelled) return
        contentRequestedRef.current = null
        setContentError(true)
      })
    return () => { cancelled = true }
  }, [contentUrl, contentAttempt])

  const label = message.typeMessage === 'VIDEO'
    ? t('messaging.viewOnce.video', 'Vidéo en vue unique')
    : message.typeMessage === 'VOIX'
      ? t('messaging.viewOnce.voice', 'Message vocal en vue unique')
      : t('messaging.viewOnce.photo', 'Photo en vue unique')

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

  if (phase === 'open') {
    // Portail sur document.body : la visionneuse doit couvrir TOUT l'écran,
    // au-dessus de l'en-tête de discussion (les ancêtres créent des contextes
    // d'empilement qui piégeaient le fixed dans la zone des messages).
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
          <button type="button" onClick={() => void burn()} aria-label={t('messaging.close', 'Fermer')}>
            <X size={20} />
          </button>
        </div>
        <div className={styles.viewOnceSecureMedia}>
          {message.typeMessage === 'IMAGE' && src && (
            <img src={src} alt="" draggable={false} className={styles.viewOnceImg} onContextMenu={(e) => e.preventDefault()} />
          )}
          {message.typeMessage === 'VIDEO' && src && (
            <video src={src} controls playsInline preload="auto" controlsList="nodownload noplaybackrate noremoteplayback" disablePictureInPicture disableRemotePlayback className={styles.viewOnceVideo} onContextMenu={(e) => e.preventDefault()} onEnded={() => void burn()} onError={() => void burn()} />
          )}
          {message.typeMessage === 'VOIX' && src && (
            <div className={styles.viewOnceAudioWrap}>
              <VoicePlayer src={src} duration={message.dureeVoix} bars={(payload.wave as number[]) ?? undefined} secure onEnded={() => void burn()} />
            </div>
          )}
          {!src && !contentError && (
            <span className={styles.viewOnceLoading} role="status" aria-label={t('messaging.loading', 'Chargement…')}>
              <Loader2 size={30} className={styles.viewOnceSpin} />
            </span>
          )}
          {contentError && (
            <div className={styles.viewOnceMask} data-testid="view-once-content-error">
              <span>{t('messaging.viewOnce.loadFailed', 'Impossible de charger le média protégé.')}</span>
              <button type="button" onClick={() => { setContentError(false); setContentAttempt((n) => n + 1) }}>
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
        <p className={styles.viewOnceHint}>{t('messaging.viewOnce.secureHint', 'Capture, enregistrement, téléchargement et partage sont désactivés.')}</p>
      </div>
    )
    return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay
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
