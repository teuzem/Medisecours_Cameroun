'use client'

/** Appel entrant façon WhatsApp : plein écran sombre, avatar animé,
 *  boutons refuser et répondre, sonnerie avec vibration jusqu'à réponse. */

import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Phone, User, Video } from 'lucide-react'
import { resolveImgPath } from '../../lib/config'
import { startRingtone, stopRingtone } from './callSounds'
import styles from './CallModal.module.css'

export default function IncomingCallModal({ caller, kind, onAnswer, onDecline }: {
  caller: { prenom?: string; nom?: string; photoProfil?: string | null } | null
  kind: 'AUDIO' | 'VIDEO'
  onAnswer: () => void
  onDecline: () => void
}) {
  const { t } = useTranslation()
  const declineRef = useRef(onDecline)
  const answerRef = useRef(onAnswer)
  useEffect(() => { declineRef.current = onDecline }, [onDecline])
  useEffect(() => { answerRef.current = onAnswer }, [onAnswer])

  useEffect(() => {
    startRingtone('incoming')
    const timer = setTimeout(() => declineRef.current(), 45000)
    return () => { clearTimeout(timer); stopRingtone() }
  }, [])

  const name = `${caller?.prenom ?? ''} ${caller?.nom ?? ''}`.trim() || t('messaging.unknown', 'Correspondant')
  const photo = caller?.photoProfil ? resolveImgPath(caller.photoProfil) : null

  return (
    <div className={styles.backdrop}>
      <div className={styles.panel}>
        <div className={styles.stage}>
          <div className={styles.avatarScreen}>
            <div className={`${styles.callAvatar} ${styles.incomingAvatar}`} aria-hidden="true">
              {photo ? (
                <img src={photo} alt="" className={styles.callAvatarImg} />
              ) : (
                <User size={58} strokeWidth={1.4} />
              )}
            </div>
            <div className={styles.peerName}>{name}</div>
            <div className={styles.callStatus}>
              {kind === 'VIDEO' ? t('messaging.incomingVideo', 'Appel vidéo entrant…') : t('messaging.incomingAudio', 'Appel audio entrant…')}
            </div>
          </div>
        </div>

        <div className={styles.controlsBar}>
          <div className={styles.controlsLeft}>
            <button type="button" className={styles.declineBtn}
              title={t('messaging.decline', 'Refuser')} aria-label={t('messaging.decline', 'Refuser')}
              onClick={() => declineRef.current()}>
              <Phone size={26} style={{ transform: 'rotate(135deg)' }} />
            </button>
          </div>
          <div className={styles.controlsRight}>
            <button type="button" className={styles.answerBtn}
              title={t('messaging.answer', 'Répondre')} aria-label={t('messaging.answer', 'Répondre')}
              onClick={() => answerRef.current()}>
              {kind === 'VIDEO' ? <Video size={26} /> : <Phone size={26} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
