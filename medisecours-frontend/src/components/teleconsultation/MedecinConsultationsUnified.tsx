'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/components/ui/Toast'
import ConsultationsBoard from '@/app/medecin/consultations/ConsultationsBoard'
import AvailabilityEditor from './AvailabilityEditor'
import BookingsList from './BookingsList'
import MeetingConnections from './MeetingConnections'
import AnalyticsPanel from './AnalyticsPanel'
import styles from './Teleconsultation.module.css'
import type { AvailabilityBlock } from './types'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'

type Tab = 'consultations' | 'planning' | 'reservations' | 'reunions' | 'revenus'

export default function MedecinConsultationsUnified({ defaultTab = 'consultations' }: { defaultTab?: Tab }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>(defaultTab)
  const medecinId = String(user?.id ?? '')
  const { data } = useSWR<{ items: AvailabilityBlock[] }>(
    medecinId ? `/api/teleconsultation/medecins/${medecinId}/disponibilites` : null,
    fetcher,
  )

  const notify = (message: string, kind: 'success' | 'error' = 'success') => {
    if (kind === 'error') toast.error(message)
    else toast.success(message)
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.tabs}>
        <button type="button" className={`${styles.tab}${tab === 'consultations' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('consultations')}>{t('consultations.title')}</button>
        <button type="button" className={`${styles.tab}${tab === 'planning' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('planning')}>{t('teleconsultation.tabs.disponibilites')}</button>
        <button type="button" className={`${styles.tab}${tab === 'reservations' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('reservations')}>{t('teleconsultation.tabs.reservations')}</button>
        <button type="button" className={`${styles.tab}${tab === 'reunions' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('reunions')}>{t('teleconsultation.meeting.connected')}</button>
        <button type="button" className={`${styles.tab}${tab === 'revenus' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('revenus')}>{t('teleconsultation.tabs.revenus')}</button>
      </div>
      {tab === 'consultations' && <ConsultationsBoard />}
      {tab === 'planning' && medecinId && (
        <AvailabilityEditor apiBase="/api/teleconsultation" medecinId={medecinId} initial={data?.items ?? []} notify={notify} />
      )}
      {tab === 'reservations' && <BookingsList role="medecin" notify={notify} />}
      {tab === 'reunions' && <MeetingConnections notify={notify} />}
      {tab === 'revenus' && <AnalyticsPanel />}
    </div>
  )
}
