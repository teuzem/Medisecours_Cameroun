'use client'

import { useEffect, useMemo, useState } from 'react'
import { Building2 } from 'lucide-react'
import { detouredLogo } from '@/lib/imageBackground'
import { imgSrcCandidates } from '@/lib/config'

type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero'

const SIZE_PX: Record<LogoSize, number> = {
  xs: 32,
  sm: 44,
  md: 64,
  lg: 88,
  xl: 120,
  hero: 160,
}

const SIZE_CLASS: Record<LogoSize, string> = {
  xs: 'h-8 w-8 rounded-lg',
  sm: 'h-11 w-11 rounded-xl',
  md: 'h-16 w-16 rounded-2xl',
  lg: 'h-[88px] w-[88px] rounded-[22px]',
  xl: 'h-[120px] w-[120px] rounded-[28px]',
  hero: 'h-40 w-40 rounded-[34px]',
}

function initialsOf(name: string): string {
  const clean = name
    .replace(/\b(centre|hospitalier|hopital|hôpital|clinique|polyclinique|cabinet|medical|médical|de|du|des|la|le|les)\b/gi, ' ')
    .trim()
  const words = clean.split(/[\s'-]+/).filter(Boolean)
  if (words.length === 0) return 'MS'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

function hueOf(value: string): number {
  let hash = 0
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) % 360
  }
  return hash
}

export type EstablishmentLogoProps = {
  /** URL du logo, relative à l'API ou absolue. */
  src?: string | null
  /** Nom affiché en alternative et en repli. */
  name: string
  size?: LogoSize | number
  /** Forme du support. */
  shape?: 'rounded' | 'circle' | 'square'
  /** Affiche un fond ivoire (recommandé sur les surfaces sombres). */
  plate?: boolean
  /** Classe du conteneur. */
  className?: string
  /** Classe de l'image. */
  imageClassName?: string
  /** Désactive le détourage (ex. logo déjà transparent). */
  detour?: boolean
  /** Priorité de chargement pour les logos au-dessus de la ligne de flottaison. */
  priority?: boolean
}

/**
 * Logo d'établissement uniforme sur toute la plateforme.
 *
 * Le composant absorbe trois problèmes qui revenaient sur chaque écran :
 * les URL relatives à l'API, les logos photographiés avec un fond blanc, et
 * les établissements sans logo. Le détourage est mis en cache par URL, donc
 * une grille de vingt logos ne déclenche pas vingt traitements.
 */
function EstablishmentLogoContent({
  src,
  name,
  size = 'md',
  shape = 'rounded',
  plate = true,
  className = '',
  imageClassName = '',
  detour = true,
  priority = false,
}: EstablishmentLogoProps) {
  const candidates = useMemo(() => imgSrcCandidates(src), [src])
  const [candidateIndex, setCandidateIndex] = useState(0)
  const [transparent, setTransparent] = useState<string | null>(null)
  const [processed, setProcessed] = useState(false)

  const directSource = candidates[candidateIndex] ?? null
  const source = transparent ?? directSource

  useEffect(() => {
    let alive = true
    if (!src || !detour || processed) return
    if (src.startsWith('data:image/svg')) return

    const target = candidates[0]
    if (!target) return

    // Le détourage canvas exige une image lisible en pixels. Les fichiers
    // servis par le proxy Next sont same-origin ; les URL distantes restent
    // affichées telles quelles si le serveur n'autorise pas la lecture.
    detouredLogo(target)
      .then((result) => {
        if (!alive) return
        if (result) setTransparent(result)
        setProcessed(true)
      })
      .catch(() => {
        if (alive) setProcessed(true)
      })

    return () => {
      alive = false
    }
  }, [candidates, detour, processed, src])

  const handleError = () => {
    if (candidateIndex < candidates.length - 1) {
      setCandidateIndex((current) => current + 1)
      return
    }
    setTransparent(null)
  }

  const dimension = typeof size === 'number' ? size : SIZE_PX[size]
  const sizeClass = typeof size === 'number' ? 'rounded-2xl' : SIZE_CLASS[size]
  const shapeClass = shape === 'circle' ? 'rounded-full' : shape === 'square' ? 'rounded-none' : ''
  const hue = hueOf(name || 'MediSecours')

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${
        plate
          ? 'border border-[#E7E2D6] bg-[#FCFBF7] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_24px_-18px_rgba(15,44,82,0.55)] dark:border-white/12 dark:bg-white/95'
          : 'bg-transparent'
      } ${sizeClass} ${shapeClass} ${className}`}
      style={typeof size === 'number' ? { width: dimension, height: dimension } : undefined}
      aria-hidden={false}
    >
      {source ? (
        // eslint-disable-next-line @next/next/no-img-element -- logo externe ou média API
        <img
          src={source}
          alt={`Logo de ${name}`}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          onError={handleError}
          className={`h-full w-full object-contain object-center ${
            transparent ? 'p-[9%]' : 'p-[12%]'
          } ${imageClassName}`}
        />
      ) : (
        <span
          className="grid h-full w-full place-items-center text-center font-display font-bold uppercase tracking-tight text-white"
          style={{
            backgroundImage: `linear-gradient(145deg, hsl(${hue} 38% 28%), hsl(${(hue + 28) % 360} 44% 40%))`,
            fontSize: Math.max(10, Math.round(dimension * 0.28)),
          }}
          aria-label={`Logo de ${name}`}
        >
          {name ? initialsOf(name) : <Building2 className="h-1/3 w-1/3" aria-hidden="true" />}
        </span>
      )}
    </span>
  )
}

/**
 * Le contenu est remonté avec une clé liée à la source : changer de logo
 * réinitialise naturellement le candidat, le détourage et l'état d'erreur
 * sans passer par un effet de synchronisation.
 */
export default function EstablishmentLogo(props: EstablishmentLogoProps) {
  return <EstablishmentLogoContent key={props.src ?? 'no-logo'} {...props} />
}
