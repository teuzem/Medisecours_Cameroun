'use client'

/** Appel entrant : accepter, refuser, sonnerie avec délai d'expiration. */

import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Mic, PhoneOff, Video } from 'lucide-react'
import UserAvatar from './UserAvatar'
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

  return (
    <div className={styles.backdrop}>
      <div className={styles.panel} style={{ maxWidth: 420, height: 'auto', padding: '36px 24px', alignItems: 'center', textAlign: 'center', gap: 18 }}>
        <UserAvatar user={caller as any} size={88} />
        <div>
          <strong style={{ color: '#fff', fontSize: 20 }}>{name}</strong>
          <p style={{ color: '#94a3b8', fontSize: 14, marginTop: 6 }}>
            {kind === 'VIDEO' ? t('messaging.incomingVideo', 'Appel vidéo entrant…') : t('messaging.incomingAudio', 'Appel audio entrant…')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 18 }}>
          <button className={`${styles.ctrl} ${styles.hangup}`} title={t('messaging.decline', 'Refuser')} onClick={() => declineRef.current()}><PhoneOff size={24} /></button>
          <button className={styles.ctrl} style={{ background: '#25d366', width: 56, height: 56 }} title={t('messaging.answer', 'Répondre')} onClick={() => answerRef.current()}>
            {kind === 'VIDEO' ? <Video size={24} /> : <Mic size={24} />}
          </button>
        </div>
      </div>
    </div>
  )
}
