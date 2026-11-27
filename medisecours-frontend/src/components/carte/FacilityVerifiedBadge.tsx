'use client'

import { BadgeCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/** Pastille de vérification affichée à la fin du nom d'un établissement. */
export function FacilityVerifiedBadge({ statut, compact = false }: { statut?: string | null; compact?: boolean }) {
  const { t } = useTranslation()
  if (statut !== 'VERIFIE') return null

  const label = t('visitor.carte.verified')
  return (
    <span
      className="maps-verified-badge"
      title={label}
      aria-label={label}
    >
      <BadgeCheck aria-hidden="true" />
      {!compact && <span>{label}</span>}
    </span>
  )
}
