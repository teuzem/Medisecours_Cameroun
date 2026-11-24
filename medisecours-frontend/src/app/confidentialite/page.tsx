'use client'

import { useTranslation } from 'react-i18next'

import LegalPage from '../../components/legal/LegalPage'

const SECTIONS = [
  { id: 'responsable', label: 'visitor.legal.dataController' },
  { id: 'dataCollected', label: 'visitor.legal.dataCollected' },
  { id: 'purposes', label: 'visitor.legal.purposes' },
  { id: 'recipients', label: 'visitor.legal.recipients' },
  { id: 'googleConnection', label: 'visitor.legal.googleConnection' },
  { id: 'retention', label: 'visitor.legal.retention' },
  { id: 'rights', label: 'visitor.legal.rights' },
  { id: 'security', label: 'visitor.legal.security' },
  { id: 'cookies', label: 'visitor.legal.cookies' },
]

/** Politique de protection des données personnelles. */
export default function ConfidentialitePage() {
  const { t } = useTranslation()

  return (
    <LegalPage
      slug="privacy"
      sections={SECTIONS}
      updatedAt={t('visitor.legal.updatedAt', { date: t('visitor.legal.updatedDate') })}
    />
  )
}
