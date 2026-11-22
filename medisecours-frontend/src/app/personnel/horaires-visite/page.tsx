'use client'

import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import VisitingHoursEditor from '@/components/visiting/VisitingHoursEditor'
import styles from '@/components/visiting/VisitingHours.module.css'

type Response = {
  centre: { id: number; nom: string; ville?: string | null }
  services: string[]
  horaires: Array<{
    id: number | null
    service: string
    note: string | null
    creneaux: Array<{ jour: number; debut: string; fin: string }>
    updatedAt: string
  }>
}

export default function PersonnelVisitingHoursPage() {
  const { t } = useTranslation()
  const { data, isLoading, error, mutate } = useSWR<Response>('/api/carte/horaires-visite', fetcher, { revalidateOnFocus: false })

  if (isLoading) return <div className={styles.wrap}><p className={styles.empty}>{t('visitingHours.admin.loading')}</p></div>
  if (error || !data) return <div className={styles.wrap}><p className={styles.error}>{t('visitingHours.admin.error')}</p></div>

  const initial = data.horaires.map((item) => ({
    service: item.service,
    note: item.note,
    slots: item.creneaux.map((slot, index) => ({
      id: `slot-${item.id ?? item.service}-${index}`,
      day: slot.jour,
      start: slot.debut,
      end: slot.fin,
    })),
  }))

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <h1 className={styles.title}>{t('visitingHours.personnel.title')}</h1>
        <p className={styles.subtitle}>{t('visitingHours.personnel.subtitle')}</p>
        <p className={styles.centerMeta}>{data.centre.nom}{data.centre.ville ? ` · ${data.centre.ville}` : ''}</p>
      </div>
      <div className={styles.card}>
        <VisitingHoursEditor centreId={data.centre.id} initial={initial} onSaved={() => void mutate()} />
      </div>
    </div>
  )
}
