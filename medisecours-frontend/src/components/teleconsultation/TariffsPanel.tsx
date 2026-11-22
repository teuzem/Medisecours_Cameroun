'use client'

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import api from '@/api/axios'
import styles from './Teleconsultation.module.css'

type CatalogItem = {
  nom: string
  declare: boolean
  horaires?: Record<string, { open?: string; close?: string; closed?: boolean }> | null
  note?: string | null
  tarif?: { id: number; montant: number; dureeMinutes: number; actif: boolean } | null
}

const DAYS: Array<[string, string]> = [
  ['lundi', 'Lundi'], ['mardi', 'Mardi'], ['mercredi', 'Mercredi'], ['jeudi', 'Jeudi'],
  ['vendredi', 'Vendredi'], ['samedi', 'Samedi'], ['dimanche', 'Dimanche'],
]

export default function TariffsPanel({ centreId, notify }: { centreId?: number; notify: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const suffix = centreId ? `?centre=${centreId}` : ''
  const { data: catalog, mutate } = useSWR<{ items: CatalogItem[] }>(`/api/teleconsultation/services${suffix}`, fetcher)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [montant, setMontant] = useState('')
  const [duree, setDuree] = useState('30')

  const items = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('fr')
    const list = catalog?.items ?? []
    if (!needle) return list
    return list.filter((item) => item.nom.toLocaleLowerCase('fr').includes(needle))
  }, [catalog, query])

  const active = (catalog?.items ?? []).find((item) => item.nom === selected)

  const save = async () => {
    try {
      await api.post('/api/teleconsultation/tarifs', {
        centre: centreId,
        specialite: selected,
        montant: Number(montant),
        dureeMinutes: Number(duree),
        teleconsultation: true,
        actif: true,
      })
      setMontant('')
      await mutate()
      notify(t('teleconsultation.tariffs.saved'))
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    }
  }

  const declare = async () => {
    if (!selected) return
    try {
      await api.post('/api/teleconsultation/services', { centre: centreId, nom: selected })
      await mutate()
      notify(t('teleconsultation.tariffs.serviceAdded'))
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
          <span className={styles.label}>{t('teleconsultation.tariffs.search')}</span>
          <input className={styles.input} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('teleconsultation.tariffs.search')} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.tariffs.specialty')}</span>
          <select className={styles.select} value={selected} onChange={(event) => {
            const next = event.target.value
            setSelected(next)
            const found = (catalog?.items ?? []).find((item) => item.nom === next)
            setMontant(found?.tarif ? String(found.tarif.montant) : '')
            setDuree(found?.tarif ? String(found.tarif.dureeMinutes) : '30')
          }}>
            <option value="">{t('teleconsultation.tariffs.allServices')}</option>
            {items.map((item) => <option key={item.nom} value={item.nom}>{item.nom}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.tariffs.amount')}</span>
          <input className={styles.input} type="number" min="1" value={montant} onChange={(event) => setMontant(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.tariffs.duration')}</span>
          <input className={styles.input} type="number" min="5" value={duree} onChange={(event) => setDuree(event.target.value)} />
        </label>
      </div>

      <div className={styles.row} style={{ marginTop: 12 }}>
        <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void save()} disabled={!selected || !montant}>{t('teleconsultation.tariffs.save')}</button>
        {selected && !active?.declare && <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => void declare()}>{t('teleconsultation.tariffs.declare')}</button>}
        {active?.declare && <span className={styles.pill}>{t('teleconsultation.tariffs.declared')}</span>}
      </div>

      {active && (
        <div className={styles.notice} style={{ marginTop: 12 }}>
          <strong>{t('teleconsultation.tariffs.hours')}</strong>
          <div className={styles.grid} style={{ marginTop: 8 }}>
            {DAYS.map(([key, label]) => {
              const row = active.horaires?.[key]
              return <span key={key} className={styles.help} style={{ margin: 0 }}>{label} : {row?.closed ? 'Fermé' : row ? `${row.open ?? ''} - ${row.close ?? ''}` : '08:00 - 18:00'}</span>
            })}
          </div>
        </div>
      )}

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
            {items.filter((item) => item.tarif).map((item) => (
              <tr key={item.nom}>
                <td className={styles.strong}>{item.nom}{item.declare ? ' · ' + t('teleconsultation.tariffs.declared') : ''}</td>
                <td className={styles.mono}>{new Intl.NumberFormat('fr-CM').format(item.tarif?.montant ?? 0)} FCFA</td>
                <td>{item.tarif?.dureeMinutes} min</td>
                <td><span className={`${styles.pill} ${item.tarif?.actif ? styles.pillMint : styles.pillRed}`}>{item.tarif?.actif ? 'Oui' : 'Non'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
