'use client'

/**
 * Envoi d’un seul média (image, vidéo ou audio) avec bouton vue unique ①.
 * La vue unique n’existe que pour un seul élément ; dès qu’il y en a
 * plusieurs, l’interface ne la propose plus du tout.
 */

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Send, X } from 'lucide-react'
import styles from './SingleMediaSendModal.module.css'

type Props = {
  file: File
  onClose: () => void
  onSend: (caption: string, viewOnce: boolean) => void | Promise<void>
}

export default function SingleMediaSendModal({ file, onClose, onSend }: Props) {
  const { t } = useTranslation()
  const [caption, setCaption] = useState('')
  const [viewOnce, setViewOnce] = useState(false)
  const [sending, setSending] = useState(false)
  const isVideo = file.type.startsWith('video/')
  const isAudio = file.type.startsWith('audio/')
  const isImage = file.type.startsWith('image/')
  const previewUrl = useMemo(() => (isImage || isVideo ? URL.createObjectURL(file) : null), [file, isImage, isVideo])

  useEffect(() => {
    return () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }
  }, [previewUrl])

  const send = async () => {
    if (sending) return
    setSending(true)
    try { await onSend(caption.trim(), viewOnce) }
    finally { setSending(false) }
  }

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div className={styles.card} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={file.name}>
        <div className={styles.head}>
          <span className={styles.fileName} title={file.name}>{file.name}</span>
          <button type="button" onClick={onClose} aria-label={t('messaging.close', 'Fermer')}><X size={20} /></button>
        </div>

        <div className={styles.preview}>
          {isImage && previewUrl && <img src={previewUrl} alt="" />}
          {isVideo && previewUrl && <video src={previewUrl} controls playsInline preload="metadata" />}
          {isAudio && <audio src={URL.createObjectURL(file)} controls preload="metadata" />}
          {!isImage && !isVideo && !isAudio && <p>{file.name}</p>}
        </div>

        <div className={styles.captionRow}>
          <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={t('messaging.typeHere', 'Écrivez un message')} onKeyDown={(e) => { if (e.key === 'Enter') void send() }} />
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.viewOnceBtn} ${viewOnce ? styles.viewOnceBtnOn : ''}`}
            onClick={() => setViewOnce((v) => !v)}
            title={t('messaging.viewOnce.singleView', 'Vue unique')}
            aria-label={t('messaging.viewOnce.singleView', 'Vue unique')}
            aria-pressed={viewOnce}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" strokeDasharray="3 3" strokeLinecap="round" />
              <path d="M10.2 15.2 7 12l3.2-3.2M7.6 12H14a3.2 3.2 0 0 1 3.2 3.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <span className={styles.hint}>{viewOnce ? t('messaging.viewOnce.onlyOnceHint', 'Le destinataire pourra l’ouvrir une seule fois.') : t('messaging.viewOnce.normalHint', 'Envoi classique dans la discussion.')}</span>
          <button type="button" className={styles.sendBtn} onClick={() => void send()} disabled={sending} aria-label={t('messaging.send', 'Envoyer')}>
            <Send size={22} />
          </button>
        </div>
      </div>
    </div>
  )
}
