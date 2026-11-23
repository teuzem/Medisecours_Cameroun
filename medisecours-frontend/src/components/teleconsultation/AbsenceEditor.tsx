'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import api from '@/api/axios'
import styles from './Teleconsultation.module.css'

type Absence = {
  id: number
  dateDebut: string
  dateFin: string
  type: string
  motif: string | null
}

const TYPES = ['CONGE', 'FERIE', 'MALADIE', 'EXTERNE', 'AUTRE']

/** Absences du médecin : aucun créneau n'est proposé pendant ces dates. */
export default function AbsenceEditor({ medecinId, notify }: { medecinId: string; notify: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const { data, mutate } = useSWR<{ items: Absence[] }>(
    `/api/teleconsultation/medecins/${medecinId}/indisponibilites`,
    fetcher,
  )
  const [type, setType] = useState('CONGE')
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  const [motif, setMotif] = useState('')
  const [busy, setBusy] = useState(false)

  const add = async () => {
    if (!debut) return
    setBusy(true)
    try {
      await api.post(`/api/teleconsultation/medecins/${medecinId}/indisponibilites`, {
        type,
        dateDebut: debut,
        dateFin: fin || debut,
        motif: motif || null,
      })
      await mutate()
      setDebut('')
      setFin('')
      setMotif('')
      notify(t('teleconsultation.availability.absenceTypes.saved'))
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: number) => {
    setBusy(true)
    try {
      await api.delete(`/api/teleconsultation/indisponibilites/${id}`)
      await mutate()
      notify(t('teleconsultation.availability.absenceTypes.removed'))
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const items = data?.items ?? []

  return (
    <div className={styles.card} style={{ marginTop: 16 }}>
      <h3 className={styles.cardTitle}>{t('teleconsultation.availability.absenceAdd')}</h3>
      <div className={styles.grid}>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.availability.absenceType')}</span>
          <select className={styles.select} value={type} onChange={(event) => setType(event.target.value)}>
            {TYPES.map((item) => <option key={item} value={item}>{t(`teleconsultation.availability.absenceTypes.${item}`)}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.availability.absenceFrom')}</span>
          <input className={styles.input} type="date" value={debut} onChange={(event) => setDebut(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.availability.absenceTo')}</span>
          <input className={styles.input} type="date" value={fin} onChange={(event) => setFin(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.availability.absenceMotif')}</span>
          <input className={styles.input} value={motif} onChange={(event) => setMotif(event.target.value)} />
        </label>
      </div>
      <div className={styles.row} style={{ marginTop: 10 }}>
        <button type="button" className={`${styles.btn} ${styles.btnMint}`} disabled={busy || !debut} onClick={() => void add()}>
          {t('teleconsultation.availability.absenceAdd')}
        </button>
      </div>
      {items.length > 0 && (
        <div className={styles.tableWrap} style={{ marginTop: 14 }}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t('teleconsultation.availability.absenceType')}</th>
                <th>{t('teleconsultation.availability.absenceFrom')}</th>
                <th>{t('teleconsultation.availability.absenceTo')}</th>
                <th>{t('teleconsultation.availability.absenceMotif')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{t(`teleconsultation.availability.absenceTypes.${item.type}`, item.type)}</td>
                  <td>{item.dateDebut}</td>
                  <td>{item.dateFin}</td>
                  <td>{item.motif || '-'}</td>
                  <td>
                    <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} disabled={busy} onClick={() => void remove(item.id)}>
                      {t('teleconsultation.availability.remove')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
