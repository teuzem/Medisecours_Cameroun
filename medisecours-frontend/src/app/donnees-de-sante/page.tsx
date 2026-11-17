'use client'

import { useTranslation } from 'react-i18next'

import LegalPage from '../../components/legal/LegalPage'

const SECTIONS = [
  { id: 'cadre', label: 'visitor.legal.healthDataCadre' },
  { id: 'donnees', label: 'visitor.legal.healthDataDonnees' },
  { id: 'bases', label: 'visitor.legal.healthDataBases' },
  { id: 'principes', label: 'visitor.legal.healthDataPrincipes' },
  { id: 'secret', label: 'visitor.legal.healthDataSecret' },
  { id: 'droits', label: 'visitor.legal.healthDataDroits' },
  { id: 'securite', label: 'visitor.legal.healthDataSecurite' },
  { id: 'destinataires', label: 'visitor.legal.healthDataDestinataires' },
  { id: 'limites', label: 'visitor.legal.healthDataLimites' },
  { id: 'contact', label: 'visitor.legal.healthDataContact' },
]

/** Charte de protection des données de santé (Cameroun). */
export default function DonneesDeSantePage() {
  const { t } = useTranslation()

  return (
    <LegalPage
      slug="healthData"
      sections={SECTIONS}
      updatedAt={t('visitor.legal.updatedAt', { date: t('visitor.legal.updatedDate') })}
    />
  )
}
