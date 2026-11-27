'use client'

import { useTranslation } from 'react-i18next'
import VerifiedMark from '../ui/VerifiedMark'

/** Pastille de vérification affichée juste après le nom d'un établissement. */
export function FacilityVerifiedBadge({ statut, compact = false }: { statut?: string | null; compact?: boolean }) {
  const { t } = useTranslation()
  if (statut !== 'VERIFIE') return null

  return (
    <VerifiedMark
      label={t('visitor.carte.verified')}
      className={compact
        ? 'ml-1 inline-block h-[0.95em] w-[0.95em] shrink-0 align-[-0.12em]'
        : 'ml-2 inline-block h-[0.85em] w-[0.85em] shrink-0 align-[-0.1em]'}
    />
  )
}
