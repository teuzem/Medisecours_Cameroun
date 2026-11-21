'use client'

import { useTranslation } from 'react-i18next'
import { useToast } from '@/components/ui/Toast'
import AnalyticsPanel from '@/components/teleconsultation/AnalyticsPanel'
import BookingsList from '@/components/teleconsultation/BookingsList'
import styles from '@/components/teleconsultation/Teleconsultation.module.css'

export default function AdminTeleconsultationPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const notify = (message: string, kind: 'success' | 'error' = 'success') => {
    if (kind === 'error') toast.error(message)
    else toast.success(message)
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{t('teleconsultation.nav.admin')}</h1>
          <p className={styles.sub}>{t('teleconsultation.subtitle')}</p>
        </div>
      </div>
      <AnalyticsPanel />
      <BookingsList role="admin" notify={notify} />
    </div>
  )
}
