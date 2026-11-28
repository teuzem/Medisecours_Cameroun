'use client'

import { useTranslation } from 'react-i18next'
import FinancePanel from '@/components/teleconsultation/FinancePanel'
import styles from '@/components/teleconsultation/Teleconsultation.module.css'

export default function AdminTeleconsultationFinancePage() {
  const { t } = useTranslation()
  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{t('teleconsultation.wallet.title')}</h1>
          <p className={styles.sub}>{t('teleconsultation.wallet.payouts')}</p>
        </div>
      </div>
      <FinancePanel role="admin" />
    </div>
  )
}
