'use client'

import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import api from '@/api/axios'
import { ExternalLink } from 'lucide-react'
import styles from './Teleconsultation.module.css'

type Connection = { provider: string; actif: boolean; email: string | null }

export default function MeetingConnections({ notify }: { notify: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const { data, mutate } = useSWR<{ items: Connection[] }>('/api/teleconsultation/meeting/status', fetcher)

  const connect = async (provider: string) => {
    try {
      const response = await api.get('/api/teleconsultation/meeting/connect', { params: { provider, returnPath: '/medecin/teleconsultation' } })
      if (response.data.url) {
        window.location.assign(response.data.url)
        return
      }
      await mutate()
      notify(t('teleconsultation.meeting.connected'))
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    }
  }

  const disconnect = async (provider: string) => {
    try {
      await api.delete(`/api/teleconsultation/meeting/${provider}`)
      await mutate()
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    }
  }

  const items: Connection[] = data?.items ?? []
  const active = (provider: string) => items.some((item) => item.provider === provider && item.actif)

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>{t('teleconsultation.meeting.connected')}</h3>
      <div className={styles.grid}>
        {(['GOOGLE_MEET', 'ZOOM'] as const).map((provider) => (
          <div key={provider} className={styles.provider}>
            <img className={provider === 'ZOOM' ? styles.zoomLogo : styles.meetLogo} src={provider === 'ZOOM' ? '/brand/zoom.png' : '/brand/google-meet.svg'} alt="" />
            <div style={{ flex: 1 }}>
              <span className={styles.strong}>{t(`teleconsultation.meeting.${provider === 'ZOOM' ? 'zoom' : 'google'}`)}</span>
              <p className={styles.help} style={{ margin: 0 }}>
                {active(provider) ? t('teleconsultation.meeting.connected') : t('teleconsultation.meeting.connect')}
              </p>
            </div>
            {active(provider) ? (
              <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => void disconnect(provider)}>
                {t('teleconsultation.meeting.disconnect')}
              </button>
            ) : (
              <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnMint}`} onClick={() => void connect(provider)}>
                <ExternalLink size={13} aria-hidden="true" />{t('teleconsultation.meeting.connect')}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
