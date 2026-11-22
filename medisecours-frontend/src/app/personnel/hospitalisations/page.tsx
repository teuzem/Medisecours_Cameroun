'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePersonnelMoi } from '@/hooks/useTypePersonnel'
import HospitalisationsWorkspace from '@/components/hospitalisations/HospitalisationsWorkspace'
import FacilityHoursEditor from '@/components/teleconsultation/FacilityHoursEditor'
import { useToast } from '@/components/ui/Toast'
import styles from '@/components/teleconsultation/Teleconsultation.module.css'

export default function PersonnelHospitalisationsPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const moi = usePersonnelMoi()
  const centreId = Number(moi?.etablissement?.id ?? 0)
  const [tab, setTab] = useState<'sejours' | 'horaires'>('sejours')

  return (
    <div className="px-4 py-6 lg:px-8">
      <div className={styles.tabs}>
        <button type="button" className={`${styles.tab}${tab === 'sejours' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('sejours')}>{t('hospitalisations.tabs.suivi')}</button>
        <button type="button" className={`${styles.tab}${tab === 'horaires' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('horaires')}>{t('teleconsultation.tabs.disponibilites')}</button>
      </div>
      {tab === 'sejours' ? (
        <HospitalisationsWorkspace scope="personnel" backHref="/personnel/archives" />
      ) : centreId > 0 ? (
        <FacilityHoursEditor centreId={centreId} onSaved={() => toast.success(t('teleconsultation.availability.saved'))} />
      ) : (
        <p className={styles.help}>{t('hospitalisations.messages.forbidden')}</p>
      )}
    </div>
  )
}
