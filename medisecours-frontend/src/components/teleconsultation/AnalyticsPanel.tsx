'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import styles from './Teleconsultation.module.css'
import type { Analytics } from './types'

export default function AnalyticsPanel({ centreId }: { centreId?: number }) {
  const { t } = useTranslation()
  const [days, setDays] = useState(30)
  const url = `/api/teleconsultation/analytics?days=${days}${centreId ? `&centre=${centreId}` : ''}`
  const { data } = useSWR<Analytics>(url, fetcher, { refreshInterval: 60000 })
  const max = Math.max(1, ...(data?.parJour ?? []).map((item) => item.total))

  return (
    <div className={styles.card}>
      <div className={styles.row} style={{ justifyContent: 'space-between' }}>
        <h3 className={styles.cardTitle} style={{ margin: 0 }}>{t('teleconsultation.tabs.revenus')}</h3>
        <select className={styles.select} style={{ width: 120 }} value={days} onChange={(event) => setDays(Number(event.target.value))}>
          <option value={7}>7</option>
          <option value={30}>30</option>
          <option value={90}>90</option>
        </select>
      </div>
      <div className={styles.stats} style={{ marginTop: 14 }}>
        <div className={styles.stat}><span className={styles.statLabel}>{t('teleconsultation.analytics.consultations')}</span><span className={styles.statValue}>{data?.consultations ?? 0}</span></div>
        <div className={styles.stat}><span className={styles.statLabel}>{t('teleconsultation.analytics.revenue')}</span><span className={styles.statValue}>{new Intl.NumberFormat('fr-CM').format(data?.chiffreAffaires ?? 0)}</span></div>
        <div className={styles.stat}><span className={styles.statLabel}>{t('teleconsultation.analytics.collected')}</span><span className={styles.statValue}>{new Intl.NumberFormat('fr-CM').format(data?.encaisse ?? 0)}</span></div>
        <div className={styles.stat}><span className={styles.statLabel}>{t('teleconsultation.analytics.paid')}</span><span className={styles.statValue}>{data?.paiementsReussis ?? 0}</span></div>
      </div>

      {(data?.parJour ?? []).length > 0 && (
        <h4 className={styles.cardTitle}>{t('teleconsultation.analytics.byDay')}</h4>
      )}
      <ul className={styles.list}>
        {(data?.parJour ?? []).slice(-14).map((item) => (
          <li key={item.jour} className={styles.listItem}>
            <div className={styles.listHead}><span>{item.jour}</span><span>{item.total}</span></div>
            <div className={styles.bar}><div className={styles.barFill} style={{ width: `${Math.round(item.total / max * 100)}%` }} /></div>
          </li>
        ))}
      </ul>

      {(data?.parMedecin ?? []).length > 0 && (
        <>
          <h4 className={styles.cardTitle}>{t('teleconsultation.analytics.byDoctor')}</h4>
          <ul className={styles.list}>
            {data?.parMedecin?.map((item) => (
              <li key={item.medecinId} className={styles.listItem}>
                <div className={styles.listHead}>
                  <span>{item.prenom} {item.nom}</span>
                  <span>{new Intl.NumberFormat('fr-CM').format(Number(item.montant ?? 0))} FCFA</span>
                </div>
                <p className={styles.help} style={{ margin: 0 }}>{item.total} consultations</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
