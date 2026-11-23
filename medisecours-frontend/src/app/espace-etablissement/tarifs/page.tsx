'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/components/ui/Toast'
import { destinationForUser } from '@/lib/auth-routing'
import TariffsPanel from '@/components/teleconsultation/TariffsPanel'
import AnalyticsPanel from '@/components/teleconsultation/AnalyticsPanel'
import BookingsList from '@/components/teleconsultation/BookingsList'
import FacilityHoursEditor from '@/components/teleconsultation/FacilityHoursEditor'
import styles from '@/components/teleconsultation/Teleconsultation.module.css'

export default function EtablissementTarifsPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const { user, isAuthenticated, isEtablissement, isAdmin, mounted } = useAuth()
  const toast = useToast()
  const { data: managed } = useSWR<{ centre?: { id?: number } }>(
    isEtablissement && mounted ? '/api/carte/mon-etablissement' : null,
    fetcher,
  )
  const [adminCentre, setAdminCentre] = useState<number | undefined>()
  const centreId = Number(managed?.centre?.id ?? 0) || adminCentre || undefined
  const [tab, setTab] = useState<'tarifs' | 'horaires'>('tarifs')

  useEffect(() => {
    // Un administrateur n'a pas d'établissement rattaché : il précise le
    // centre à piloter avec ?centre= dans l'URL.
    if (!isAdmin) return
    const id = Number(new URLSearchParams(window.location.search).get('centre'))
    if (id > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAdminCentre(id)
    }
  }, [isAdmin])

  useEffect(() => {
    if (!mounted) return
    if (!isAuthenticated) router.replace('/login')
    else if (!isEtablissement && !isAdmin) router.replace(destinationForUser(user ?? {}))
  }, [mounted, isAuthenticated, isEtablissement, isAdmin, router, user])

  const notify = (message: string, kind: 'success' | 'error' = 'success') => {
    if (kind === 'error') toast.error(message)
    else toast.success(message)
  }

  if (!mounted || !isAuthenticated || (!isEtablissement && !isAdmin)) {
    return <main className={styles.wrap}><p className={styles.help}>{t('common.loading')}</p></main>
  }

  return (
    <main className={styles.wrap}>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{t('teleconsultation.nav.etablissement')}</h1>
          <p className={styles.sub}>{t('teleconsultation.subtitle')}</p>
        </div>
      </div>
      <div className={styles.tabs}>
        <button type="button" className={`${styles.tab}${tab === 'tarifs' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('tarifs')}>{t('teleconsultation.tabs.tarifs')}</button>
        <button type="button" className={`${styles.tab}${tab === 'horaires' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('horaires')}>{t('teleconsultation.tabs.disponibilites')}</button>
      </div>
      {tab === 'tarifs' ? <TariffsPanel centreId={centreId} notify={notify} /> : centreId ? <FacilityHoursEditor centreId={centreId} onSaved={() => notify(t('teleconsultation.availability.saved'))} /> : null}
      <AnalyticsPanel centreId={centreId} />
      <BookingsList role="manager" notify={notify} />
    </main>
  )
}
