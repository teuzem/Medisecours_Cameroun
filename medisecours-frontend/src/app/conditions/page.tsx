'use client'

import { useTranslation } from 'react-i18next'

import LegalPage from '../../components/legal/LegalPage'

const SECTIONS = [
  { id: 'purpose', label: 'visitor.legal.purpose' },
  { id: 'accounts', label: 'visitor.legal.accounts' },
  { id: 'obligations', label: 'visitor.legal.obligations' },
  { id: 'medical', label: 'visitor.legal.medical' },
  { id: 'suspension', label: 'visitor.legal.suspension' },
  { id: 'userData', label: 'visitor.legal.userData' },
  { id: 'disputes', label: 'visitor.legal.disputes' },
]

/** Conditions générales d'utilisation de la plateforme. */
export default function ConditionsPage() {
  const { t } = useTranslation()

  return (
    <LegalPage
      slug="terms"
      sections={SECTIONS}
      updatedAt={t('visitor.legal.updatedAt', { date: t('visitor.legal.updatedDate') })}
    />
  )
}
