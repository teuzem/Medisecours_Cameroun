'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/components/ui/Toast'
import AvailabilityEditor from '@/components/teleconsultation/AvailabilityEditor'
import BookingsList from '@/components/teleconsultation/BookingsList'
import MeetingConnections from '@/components/teleconsultation/MeetingConnections'
import AnalyticsPanel from '@/components/teleconsultation/AnalyticsPanel'
import styles from '@/components/teleconsultation/Teleconsultation.module.css'
import type { AvailabilityBlock } from '@/components/teleconsultation/types'

export default function MedecinTeleconsultationPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState<'disponibilites' | 'reservations' | 'revenus'>('disponibilites')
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
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{t('teleconsultation.title')}</h1>
          <p className={styles.sub}>{t('teleconsultation.subtitle')}</p>
        </div>
      </div>
      <div className={styles.tabs}>
        <button type="button" className={`${styles.tab}${tab === 'disponibilites' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('disponibilites')}>{t('teleconsultation.tabs.disponibilites')}</button>
        <button type="button" className={`${styles.tab}${tab === 'reservations' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('reservations')}>{t('teleconsultation.tabs.reservations')}</button>
        <button type="button" className={`${styles.tab}${tab === 'revenus' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('revenus')}>{t('teleconsultation.tabs.revenus')}</button>
      </div>

      {tab === 'disponibilites' && medecinId && (
        <AvailabilityEditor apiBase="/api/teleconsultation" medecinId={medecinId} initial={data?.items ?? []} notify={notify} />
      )}
      {tab === 'reservations' && (
        <>
          <MeetingConnections notify={notify} />
          <BookingsList role="medecin" notify={notify} />
        </>
      )}
      {tab === 'revenus' && <AnalyticsPanel />}
    </div>
  )
}
