'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import VisitingHoursEditor, { VisitingHoursReadonly } from '@/components/visiting/VisitingHoursEditor'
import styles from '@/components/visiting/VisitingHours.module.css'
import type { ServiceVisitingSchedule } from '@/lib/visitingSchedule'

type VisitingCentre = {
  centreId: number
  centreNom: string
  ville?: string | null
  region?: string | null
  services: Array<{
    id: number | null
    service: string
    note: string | null
    creneaux: Array<{ jour: number; debut: string; fin: string }>
    updatedAt: string
  }>
}

function toSchedules(services: VisitingCentre['services']): ServiceVisitingSchedule[] {
  return services.map((item) => ({
    service: item.service,
    note: item.note,
    slots: item.creneaux.map((slot, index) => ({
      id: `slot-${item.id ?? item.service}-${index}`,
      day: slot.jour,
      start: slot.debut,
      end: slot.fin,
    })),
  }))
}

export default function AdminVisitingHoursPage() {
  const { t } = useTranslation()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const { data, isLoading, error, mutate } = useSWR<{ total: number; centres: VisitingCentre[] }>(
    '/api/admin/horaires-visite',
    fetcher,
    { revalidateOnFocus: false },
  )

  const { data: verifiedData } = useSWR<Array<{ id: number; verificationStatut?: string }>>(
    '/api/carte/etablissements?limit=500',
    fetcher,
    { revalidateOnFocus: false },
  )
  const verifiedIds = new Set((verifiedData ?? []).filter((item) => item.verificationStatut === 'VERIFIE').map((item) => item.id))
  const centres = (data?.centres ?? []).filter((item) => verifiedIds.has(item.centreId))
  const selected = centres.find((item) => item.centreId === selectedId) ?? centres[0] ?? null

  if (isLoading) return <div className={styles.wrap}><p className={styles.empty}>{t('visitingHours.admin.loading')}</p></div>
  if (error) return <div className={styles.wrap}><p className={styles.error}>{t('visitingHours.admin.error')}</p></div>

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <h1 className={styles.title}>{t('visitingHours.admin.title')}</h1>
        <p className={styles.subtitle}>{t('visitingHours.admin.subtitle')}</p>
        <span className={styles.badge}>{t('visitingHours.admin.total', { count: centres.length })}</span>
      </div>

      <div className={styles.toolbar}>
        <select
          className={styles.select}
          style={{ width: 'auto', minWidth: 260 }}
          value={selected?.centreId ?? ''}
          onChange={(event) => { setSelectedId(Number(event.target.value)); setEditing(false) }}
          aria-label={t('visitingHours.admin.selectCentre')}
        >
          <option value="">{t('visitingHours.admin.selectCentre')}</option>
          {centres.map((item) => (
            <option key={item.centreId} value={item.centreId}>{item.centreNom}{item.ville ? ` · ${item.ville}` : ''}</option>
          ))}
        </select>
        {selected ? (
          <button type="button" className={styles.btn} onClick={() => setEditing((value) => !value)}>
            {editing ? t('visitingHours.admin.closeEditor') : t('visitingHours.admin.edit')}
          </button>
        ) : null}
      </div>

      {selected ? (
        <div className={styles.card}>
          <h2 className={styles.centerName}>{selected.centreNom}</h2>
          <p className={styles.centerMeta}>{[selected.ville, selected.region].filter(Boolean).join(' · ')}</p>
          {editing ? (
            <VisitingHoursEditor
              centreId={selected.centreId}
              initial={toSchedules(selected.services)}
              onSaved={() => void mutate()}
            />
          ) : (
            <div>
              <VisitingHoursReadonly services={toSchedules(selected.services)} />
              {selected.services.flatMap((service) => service.creneaux).length > 0 ? (
                <p className={styles.help}>
                  {t('visitingHours.patient.updatedAt', {
                    date: new Date(Math.max(...selected.services.map((item) => new Date(item.updatedAt).getTime()))).toLocaleDateString(),
                  })}
                </p>
              ) : null}
            </div>
          )}
        </div>
      ) : (
        <p className={styles.empty}>{t('visitingHours.admin.selectCentre')}</p>
      )}
    </div>
  )
}
