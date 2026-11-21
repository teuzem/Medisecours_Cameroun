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
  const centreId = Number(managed?.centre?.id ?? 0) || undefined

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
      <TariffsPanel centreId={centreId} notify={notify} />
      <AnalyticsPanel centreId={centreId} />
      <BookingsList role="manager" notify={notify} />
    </main>
  )
}
