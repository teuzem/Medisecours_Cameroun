'use client'

import Image from 'next/image'

/**
 * Logotype officiel MediSecours.
 *
 * Deux déclinaisons du même dessin : l'originale (encre navy) pour les fonds
 * clairs, et une version crème/menthe/corail pour les fonds sombres. Aucune
 * plaque blanche n'est nécessaire : le fond reste transparent et le logo
 * garde sa lisibilité sur les surfaces claires comme sombres.
 *
 * `variant` permet de forcer la déclinaison quand le fond ne suit pas le
 * thème (barres latérales navy toujours sombres, panneau d'authentification).
 */
export type BrandLogoVariant = 'auto' | 'on-light' | 'on-dark'

export default function BrandLogo({
  size = 'md',
  className = '',
  priority = false,
  variant = 'auto',
}: {
  size?: 'sm' | 'md' | 'lg'
  className?: string
  /** Priorité de chargement (above-the-fold). */
  priority?: boolean
  /** `auto` suit le thème, `on-dark` force la version claire, `on-light` l'originale. */
  variant?: BrandLogoVariant
}) {
  const largeurs = {
    sm: 108,
    md: 132,
    lg: 168,
  } as const

  const style = { width: largeurs[size], maxWidth: '100%' }
  const base = 'h-auto object-contain'
  const lightVisibility =
    variant === 'on-dark' ? 'hidden' : variant === 'auto' ? 'dark:hidden' : ''
  const darkVisibility =
    variant === 'on-light' ? 'hidden' : variant === 'auto' ? 'hidden dark:block' : ''

  return (
    <>
      <Image
        src="/brand/medisecours-logo.png"
        alt="MediSecours"
        width={853}
        height={299}
        priority={priority}
        className={`${base} ${lightVisibility} ${className}`}
        style={style}
      />
      <Image
        src="/brand/medisecours-logo-dark.png"
        alt="MediSecours"
        width={853}
        height={299}
        priority={priority}
        className={`${base} ${darkVisibility} ${className}`}
        style={style}
      />
    </>
  )
}
