'use client'

/** Appel entrant façon WhatsApp : plein écran sombre, avatar animé,
 *  boutons refuser et répondre, sonnerie procédurale avec vibration.
 *  Le délai sans réponse (45 s) est géré par CallProvider. */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { resolveImgPath } from '../../lib/config'
import { startRingtone, stopRingtone } from './callSounds'
import { WhatsAppPhoneDownIcon, WhatsAppPhoneIcon, WhatsAppVideoIcon } from './CallIcons'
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
    return () => stopRingtone()
  }, [])

  const [photoErreur, setPhotoErreur] = useState(false)
  const name = `${caller?.prenom ?? ''} ${caller?.nom ?? ''}`.trim() || t('messaging.unknown', 'Correspondant')
  const photo = caller?.photoProfil ? resolveImgPath(caller.photoProfil) : null

  return (
    <div className={styles.backdrop} data-testid="incoming-call-modal">
      <div className={styles.panel}>
        <div className={styles.stage}>
          <div className={styles.avatarScreen}>
            <div className={`${styles.callAvatar} ${styles.incomingAvatar}`} aria-hidden="true">
              {photo && !photoErreur ? (
                <img src={photo} alt="" className={styles.callAvatarImg} onError={() => setPhotoErreur(true)} />
              ) : (
                <span style={{ fontSize: 34, fontWeight: 700 }} aria-hidden="true">{`${caller?.prenom?.[0] ?? ''}${caller?.nom?.[0] ?? ''}`.toUpperCase() || name.slice(0, 2).toUpperCase()}</span>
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
              <WhatsAppPhoneDownIcon size={26} />
            </button>
          </div>
          <div className={styles.controlsRight}>
            <button type="button" className={styles.answerBtn}
              title={t('messaging.answer', 'Répondre')} aria-label={t('messaging.answer', 'Répondre')}
              onClick={() => answerRef.current()}>
              {kind === 'VIDEO' ? <WhatsAppVideoIcon size={26} /> : <WhatsAppPhoneIcon size={26} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
