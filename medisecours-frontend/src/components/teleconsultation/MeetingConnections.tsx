'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import api from '@/api/axios'
import { ExternalLink, RefreshCw, Unplug } from 'lucide-react'
import styles from './Teleconsultation.module.css'

type Connection = { provider: string; actif: boolean; email: string | null }
type Verification = {
  provider: string
  configured: boolean
  reachable: boolean
  ok: boolean
  email: string | null
  message: string
}

function errorMessage(error: any, fallback: string): string {
  const data = error?.response?.data
  return data?.detail || data?.error || (typeof data === 'string' ? data : '') || fallback
}

export default function MeetingConnections({ notify }: { notify: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const pathname = usePathname()
  const { data, mutate } = useSWR<{ items: Connection[] }>('/api/teleconsultation/meeting/status', fetcher)
  const [busy, setBusy] = useState<string | null>(null)

  const returnPath = pathname.startsWith('/patient') ? '/patient/teleconsultation' : '/medecin/teleconsultation'

  const connect = async (provider: string) => {
    setBusy(provider)
    try {
      const response = await api.get('/api/teleconsultation/meeting/connect', { params: { provider, returnPath } })
      if (response.data.url) {
        window.location.assign(response.data.url)
        return
      }
      await mutate()
      if (response.data.message) {
        notify(response.data.message, response.data.ok === false ? 'error' : 'success')
      } else {
        notify(t('teleconsultation.meeting.connected'))
      }
    } catch (error) {
      notify(errorMessage(error, t('teleconsultation.messages.error')), 'error')
      await mutate()
    } finally {
      setBusy(null)
    }
  }

  const verify = async (provider: string) => {
    setBusy(provider)
    try {
      const { data: report } = await api.get<Verification>('/api/teleconsultation/meeting/verify', { params: { provider } })
      notify(report.message, report.ok ? 'success' : 'error')
      await mutate()
    } catch (error) {
      notify(errorMessage(error, t('teleconsultation.messages.error')), 'error')
    } finally {
      setBusy(null)
    }
  }

  const disconnect = async (provider: string) => {
    setBusy(provider)
    try {
      await api.delete(`/api/teleconsultation/meeting/${provider}`)
      await mutate()
      notify(t('teleconsultation.meeting.disconnected'))
    } catch (error) {
      notify(errorMessage(error, t('teleconsultation.messages.error')), 'error')
    } finally {
      setBusy(null)
    }
  }

  const items: Connection[] = data?.items ?? []
  const active = (provider: string) => items.some((item) => item.provider === provider && item.actif)
  const connection = (provider: string) => items.find((item) => item.provider === provider)

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>{t('teleconsultation.meeting.connected')}</h3>
      <div className={styles.grid}>
        {(['GOOGLE_MEET', 'ZOOM'] as const).map((provider) => {
          const isZoom = provider === 'ZOOM'
          const providerActive = active(provider)
          const isBusy = busy === provider
          const email = connection(provider)?.email
          return (
            <div key={provider} className={styles.provider}>
              <img className={isZoom ? styles.zoomLogo : styles.meetLogo} src={isZoom ? '/brand/zoom.png' : '/brand/google-meet.svg'} alt="" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <span className={styles.strong}>{t(`teleconsultation.meeting.${isZoom ? 'zoom' : 'google'}`)}</span>
                <p className={styles.help} style={{ margin: 0 }}>
                  {isZoom
                    ? providerActive ? t('teleconsultation.meeting.zoomServiceReady') : t('teleconsultation.meeting.zoomCheck')
                    : providerActive ? t('teleconsultation.meeting.connected') : t('teleconsultation.meeting.connect')}
                </p>
                {email && (
                  <p className={styles.help} style={{ margin: 0, overflowWrap: 'anywhere' }}>{email}</p>
                )}
                {isZoom && providerActive && (
                  <p className={styles.help} style={{ margin: 0 }}>{t('teleconsultation.meeting.zoomServiceHint')}</p>
                )}
              </div>
              {isBusy ? (
                <RefreshCw size={15} className={styles.spin} aria-hidden="true" />
              ) : providerActive ? (
                <div className={styles.providerActions}>
                  <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => void verify(provider)}>
                    <RefreshCw size={13} aria-hidden="true" />{t('teleconsultation.meeting.resync')}
                  </button>
                  <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => void disconnect(provider)}>
                    <Unplug size={13} aria-hidden="true" />{t('teleconsultation.meeting.disconnect')}
                  </button>
                </div>
              ) : (
                <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnMint}`} onClick={() => void (isZoom ? verify(provider) : connect(provider))}>
                  <ExternalLink size={13} aria-hidden="true" />{isZoom ? t('teleconsultation.meeting.zoomCheck') : t('teleconsultation.meeting.connect')}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
