'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/components/ui/Toast'
import BookingPanel from '@/components/teleconsultation/BookingPanel'
import BookingsList from '@/components/teleconsultation/BookingsList'
import MeetingConnections from '@/components/teleconsultation/MeetingConnections'
import styles from '@/components/teleconsultation/Teleconsultation.module.css'

export default function PatientTeleconsultationPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const [tab, setTab] = useState<'reserver' | 'reservations'>('reserver')
  const notify = (message: string, kind: 'success' | 'error' = 'success') => {
    if (kind === 'error') toast.error(message)
    else toast.success(message)
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{t('teleconsultation.title')}</h1>
          <p className={styles.sub}>{t('teleconsultation.subtitle')}</p>
        </div>
      </div>
      <div className={styles.tabs}>
        <button type="button" className={`${styles.tab}${tab === 'reserver' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('reserver')}>{t('teleconsultation.tabs.reserver')}</button>
        <button type="button" className={`${styles.tab}${tab === 'reservations' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('reservations')}>{t('teleconsultation.tabs.reservations')}</button>
      </div>
      {tab === 'reserver' ? <BookingPanel notify={notify} /> : (
        <>
          <MeetingConnections notify={notify} />
          <BookingsList role="patient" notify={notify} />
        </>
      )}
    </div>
  )
}
