'use client'

import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import api from '@/api/axios'
import WeekGridEditor, { type WeekSlot } from './WeekGridEditor'
import styles from './Teleconsultation.module.css'

type HoursResponse = {
  centre: { id: number; nom: string }
  weekly?: Record<string, { open?: string; close?: string; closed?: boolean }>
  holidays?: string[]
  exceptions?: string[]
}

const FR_DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

export default function FacilityHoursEditor({ centreId, onSaved }: { centreId: number; onSaved?: () => void }) {
  const { t } = useTranslation()
  const { data, mutate } = useSWR<HoursResponse>(
    `/api/teleconsultation/etablissements/${centreId}/horaires`,
    fetcher,
  )
  const slots: WeekSlot[] = FR_DAYS.flatMap((day, index) => {
    const row = data?.weekly?.[day]
    if (!row || row.closed || !row.open || !row.close) return []
    return [{ id: `hours-${day}`, day: index, start: row.open, end: row.close }]
  })

  const save = async (next: WeekSlot[]) => {
    const weekly: Record<string, { open: string; close: string; closed: boolean }> = {}
    FR_DAYS.forEach((day, index) => {
      const row = next.find((slot) => slot.day === index)
      weekly[day] = row
        ? { open: row.start, close: row.end, closed: false }
        : { open: '', close: '', closed: true }
    })
    await api.put(`/api/teleconsultation/etablissements/${centreId}/horaires`, {
      weekly,
      holidays: data?.holidays ?? [],
      exceptions: data?.exceptions ?? [],
    })
    await mutate()
    onSaved?.()
  }

  return (
    <div>
      <h3 className={styles.cardTitle}>{t('teleconsultation.tabs.disponibilites')}</h3>
      <WeekGridEditor initial={slots} onSave={save} startHour={7} endHour={21} />
    </div>
  )
}
