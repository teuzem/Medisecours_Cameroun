'use client'

import { useTranslation } from 'react-i18next'

type Props = {
  className?: string
  label?: string
}

/**
 * Marque de vérification discrète : aucun texte affiché, seulement un badge
 * vert foncé. Par défaut il se place juste après le titre, sur la même ligne,
 * comme un badge de profil certifié. Le libellé reste disponible aux lecteurs
 * d'écran.
 */
export default function VerifiedMark({
  className = 'ml-1.5 inline-block h-[1em] w-[1em] shrink-0 align-[-0.12em]',
  label,
}: Props) {
  const { t } = useTranslation()
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={label ?? t('visitor.profil.verifiedAccount', { defaultValue: 'Compte vérifié' })}
      className={className}
    >
      <circle cx="12" cy="12" r="10" fill="#0B6E52" />
      <path
        d="m7.4 12.3 3.1 3.1 6.1-6.4"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
