'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/components/ui/Toast'
import ConsultationsBoard from '@/app/patient/consultations/ConsultationsBoard'
import BookingPanel from './BookingPanel'
import BookingsList from './BookingsList'
import MeetingConnections from './MeetingConnections'
import styles from './Teleconsultation.module.css'

type Tab = 'consultations' | 'reserver' | 'reservations' | 'reunions'

export default function PatientConsultationsUnified({ defaultTab = 'consultations' }: { defaultTab?: Tab }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>(defaultTab)

  useEffect(() => {
    // Retour depuis la page de paiement : le backend renvoie vers
    // /patient/teleconsultation#reservations.
    const hash = window.location.hash.replace('#', '')
    if (hash === 'reservations' || hash === 'consultations' || hash === 'reserver' || hash === 'reunions') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTab(hash)
    }
  }, [])

  const notify = (message: string, kind: 'success' | 'error' = 'success') => {
    if (kind === 'error') toast.error(message)
    else toast.success(message)
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.tabs}>
        <button type="button" className={`${styles.tab}${tab === 'consultations' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('consultations')}>{t('consultations.title')}</button>
        <button type="button" className={`${styles.tab}${tab === 'reserver' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('reserver')}>{t('teleconsultation.tabs.reserver')}</button>
        <button type="button" className={`${styles.tab}${tab === 'reservations' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('reservations')}>{t('teleconsultation.tabs.reservations')}</button>
        <button type="button" className={`${styles.tab}${tab === 'reunions' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('reunions')}>{t('teleconsultation.meeting.connected')}</button>
      </div>
      {tab === 'consultations' && <ConsultationsBoard />}
      {tab === 'reserver' && <BookingPanel notify={notify} />}
      {tab === 'reservations' && <BookingsList role="patient" notify={notify} />}
      {tab === 'reunions' && <MeetingConnections notify={notify} />}
    </div>
  )
}
