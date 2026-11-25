'use client'

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { SERVICE_CATALOG, SPECIALITY_CATALOG } from '../lib/healthCatalog'

export type CatalogueOption = { value: string; label: string }

/**
 * Listes médicales de référence (spécialités et services) dans la langue
 * courante. Elles évitent la saisie libre dans les formulaires des tableaux
 * de bord : les valeurs enregistrées restent des chaînes, donc un libellé
 * personnalisé reste possible quand le catalogue ne convient pas.
 */
export function useMedicalCatalogue() {
  const { i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en' : 'fr'

  const specialities = useMemo<CatalogueOption[]>(
    () => SPECIALITY_CATALOG.map((item) => ({ value: item.fr, label: item[locale] }))
      .sort((a, b) => a.label.localeCompare(b.label, locale)),
    [locale],
  )

  const services = useMemo<CatalogueOption[]>(
    () => SERVICE_CATALOG.map((item) => ({ value: item.fr, label: item[locale] }))
      .sort((a, b) => a.label.localeCompare(b.label, locale)),
    [locale],
  )

  const bloodGroups = useMemo<CatalogueOption[]>(
    () => ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((value) => ({ value, label: value })),
    [],
  )

  return { specialities, services, bloodGroups }
}
