'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import api from '@/api/axios'
import styles from './Teleconsultation.module.css'
import type { Tarif } from './types'

export default function TariffsPanel({ centreId, notify }: { centreId?: number; notify: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const url = `/api/teleconsultation/tarifs${centreId ? `?centre=${centreId}` : ''}`
  const { data, mutate } = useSWR<{ items: Tarif[] }>(url, fetcher)
  const [specialite, setSpecialite] = useState('')
  const [montant, setMontant] = useState('')
  const [duree, setDuree] = useState('30')

  const save = async () => {
    try {
      await api.post('/api/teleconsultation/tarifs', {
        centre: centreId,
        specialite,
        montant: Number(montant),
        dureeMinutes: Number(duree),
        teleconsultation: true,
        actif: true,
      })
      setSpecialite('')
      setMontant('')
      await mutate()
      notify(t('teleconsultation.tariffs.saved'))
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    }
  }

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>{t('teleconsultation.tabs.tarifs')}</h3>
      <p className={styles.help}>{t('teleconsultation.tariffs.help')}</p>
      <div className={styles.grid}>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.tariffs.specialty')}</span>
          <input className={styles.input} value={specialite} onChange={(event) => setSpecialite(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.tariffs.amount')}</span>
          <input className={styles.input} type="number" min="1" value={montant} onChange={(event) => setMontant(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.tariffs.duration')}</span>
          <input className={styles.input} type="number" min="5" value={duree} onChange={(event) => setDuree(event.target.value)} />
        </label>
        <div className={styles.field}>
          <span className={styles.label}>&nbsp;</span>
          <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void save()} disabled={!specialite || !montant}>
            {t('teleconsultation.tariffs.save')}
          </button>
        </div>
      </div>

      <div className={styles.tableWrap} style={{ marginTop: 14 }}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t('teleconsultation.tariffs.specialty')}</th>
              <th>{t('teleconsultation.tariffs.amount')}</th>
              <th>{t('teleconsultation.tariffs.duration')}</th>
              <th>{t('teleconsultation.tariffs.active')}</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).map((item) => (
              <tr key={item.id}>
                <td className={styles.strong}>{item.specialite}</td>
                <td className={styles.mono}>{new Intl.NumberFormat('fr-CM').format(item.montant)} FCFA</td>
                <td>{item.dureeMinutes} min</td>
                <td><span className={`${styles.pill} ${item.actif ? styles.pillMint : styles.pillRed}`}>{item.actif ? 'Oui' : 'Non'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
