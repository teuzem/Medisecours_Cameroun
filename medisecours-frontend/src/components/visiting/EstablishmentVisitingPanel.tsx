'use client'

import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import VisitingHoursEditor from './VisitingHoursEditor'
import styles from './VisitingHours.module.css'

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

/** Panneau de l'onglet « Horaires de visite » du tableau de bord établissement. */
export default function EstablishmentVisitingPanel({ centreId }: { centreId: number }) {
  const { t } = useTranslation()
  const { data, isLoading, error, mutate } = useSWR<Response>(
    `/api/carte/horaires-visite?centre=${centreId}`,
    fetcher,
    { revalidateOnFocus: false },
  )

  if (isLoading) return <p className={styles.empty}>{t('visitingHours.admin.loading')}</p>
  if (error || !data) return <p className={styles.error}>{t('visitingHours.admin.error')}</p>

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
    <div className={styles.card}>
      <p className={styles.centerMeta}>
        {[data.centre.nom, data.centre.ville].filter(Boolean).join(' · ')}
      </p>
      <VisitingHoursEditor centreId={data.centre.id} initial={initial} onSaved={() => void mutate()} />
    </div>
  )
}
