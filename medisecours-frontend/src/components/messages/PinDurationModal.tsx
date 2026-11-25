'use client'

/** Choix de la durée d'épinglage d'un message. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pin } from 'lucide-react'
import styles from './WhatsAppChat.module.css'

type Duree = '24h' | '7j' | 'always'

export default function PinDurationModal({ onClose, onPin }: {
  onClose: () => void
  onPin: (duree: Duree) => void
}) {
  const { t } = useTranslation()
  const [duree, setDuree] = useState<Duree>('7j')
  const options: Array<[Duree, string]> = [
    ['24h', t('messaging.pin24h', '24 heures')],
    ['7j', t('messaging.pin7d', '7 jours')],
    ['always', t('messaging.pinAlways', 'Toujours')],
  ]

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
        <h3 className={styles.modalTitle} style={{ fontSize: 20, marginBottom: 12 }}>{t('messaging.pinDurationTitle', 'Choisissez la durée d’épinglage')}</h3>
        <p style={{ fontSize: 14, color: '#54656f', margin: '0 0 18px' }}>{t('messaging.pinDurationHint', 'Vous pouvez à tout moment détacher ce qui a été épinglé.')}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {options.map(([key, label]) => (
            <button key={key} onClick={() => setDuree(key)} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 4px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontSize: 15, color: '#111b21' }}>
              <span style={{ width: 20, height: 20, borderRadius: '50%', border: `2px solid ${duree === key ? '#00a884' : '#8696a0'}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                {duree === key && <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#00a884' }} />}
              </span>
              {label}
            </button>
          ))}
        </div>
        <div className={styles.modalRow} style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 22 }}>
          <Pin size={18} color="#8696a0" />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className={styles.btnGhost} onClick={onClose}>{t('messaging.cancel', 'Annuler')}</button>
            <button className={styles.btnPrimary} onClick={() => onPin(duree)}>{t('messaging.pinAction', 'Épingler')}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
