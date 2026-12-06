'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'

type Partenaire = {
  id: number
  nom: string
  ville?: string | null
  type?: string | null
  logoUrl?: string | null
}

/**
 * Moteur de retrait de fond « maison » : charge le logo dans un canvas,
 * détecte les pixels quasi-blancs, les rend transparents (avec lissage
 * des bords) et renvoie un data URL PNG. Réservé aux URLs même-origine :
 * les logos externes n'envoient généralement pas d'en-têtes CORS, leur
 * canvas serait contaminé — ils sont donc utilisés directement via <img>.
 * Repli silencieux vers l'URL brute si le canvas échoue.
 */
function isSameOriginUrl(url: string): boolean {
  if (typeof window === 'undefined') return false
  try {
    return new URL(url, window.location.origin).origin === window.location.origin
  } catch {
    return false
  }
}

function useCleanedLogo(logoUrl: string | null | undefined): string | null {
  const [clean, setClean] = useState<string | null>(null)

  useEffect(() => {
    // Pas de tentative canvas pour les hôtes externes (pas de CORS garanti) :
    // l'<img> finale les affiche directement, sans erreurs en console.
    if (!logoUrl || !isSameOriginUrl(logoUrl)) return
    let annule = false

    const image = new Image()
    image.crossOrigin = 'anonymous'

    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        const scale = Math.min(1, 260 / Math.max(image.width, image.height))
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height)

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const { data } = imgData
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i]
          const g = data[i + 1]
          const b = data[i + 2]
          const max = Math.max(r, g, b)
          const min = Math.min(r, g, b)
          const spread = max - min
          // Pixel quasi-blanc et peu saturé => arrière-plan
          if (max > 225 && spread < 40) {
            data[i + 3] = 0
          } else if (max > 195 && spread < 45) {
            // Bord : fondu progressif pour éviter l'auréole
            const alpha = Math.round(((255 - Math.max(r, g, b)) / 60) * data[i + 3])
            data[i + 3] = Math.max(0, Math.min(data[i + 3], alpha))
          }
        }
        ctx.putImageData(imgData, 0, 0)
        if (!annule) setClean(canvas.toDataURL('image/png'))
      } catch {
        if (!annule) setClean(null)
      }
    }
    image.onerror = () => {
      if (!annule) setClean(null)
    }
    image.src = logoUrl

    return () => {
      annule = true
    }
  }, [logoUrl])

  return clean
}

function PartnerMark({ partenaire, hidden }: { partenaire: Partenaire; hidden?: boolean }) {
  const cleaned = useCleanedLogo(partenaire.logoUrl)
  // Repli automatique : un logo externe en panne (chaudronnage anti-hotlink,
  // URL morte…) affiche le nom de l'établissement au lieu d'une image cassée.
  const [imageFailed, setImageFailed] = useState(false)
  const src = cleaned ?? partenaire.logoUrl ?? null
  const showImage = src !== null && !imageFailed

  return (
    <Link
      href={`/carte?centre=${partenaire.id}`}
      className="marquee-item"
      title={partenaire.nom}
      aria-label={partenaire.nom}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
    >
      {showImage ? (
        // Logo détouré via canvas (URL parfois externe) : <img> requis.
        <img
          src={src}
          alt=""
          width={180}
          height={64}
          loading="lazy"
          className="marquee-logo"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <span className="marquee-wordmark">{partenaire.nom}</span>
      )}
    </Link>
  )
}

/**
 * Bandeau partenaires — inspiré du hero Stripe : filet supérieur,
 * défilement infini masqué, une seule rangée de marques sans texte,
 * couleurs originales des logos (repli sur le nom en toutes lettres),
 * chaque marque ouvre la fiche de l'établissement sur la carte.
 */
export default function PartnerSection() {
  const { t } = useTranslation()
  const [partenaires, setPartenaires] = useState<Partenaire[]>([])
  const [chargement, setChargement] = useState(true)

  useEffect(() => {
    let annule = false
    let minuteur: ReturnType<typeof setTimeout> | undefined

    /**
     * Au démarrage à froid, le proxy /api peut renvoyer une erreur pour une
     * des deux requêtes lancées en parallèle (StrictMode) : on retente avec
     * un délai croissant au lieu d'afficher silencieusement l'état vide.
     */
    const charger = async (tentative: number) => {
      try {
        const response = await api.get('/api/public/partenaires', { timeout: 45_000 })
        if (annule) return
        const data = response.data as { total?: number; partenaires?: Partenaire[] }
        const liste = Array.isArray(data?.partenaires) ? data.partenaires : []
        if (liste.length === 0) throw new Error('réponse partenaires vide')
        setPartenaires(liste)
        setChargement(false)
      } catch (error) {
        if (annule) return
        if (tentative < 2) {
          minuteur = setTimeout(() => void charger(tentative + 1), 1500 * (tentative + 1))
          return
        }
        console.error('[partenaires] chargement impossible après 3 tentatives', error)
        setPartenaires([])
        setChargement(false)
      }
    }

    void charger(0)
    return () => {
      annule = true
      if (minuteur) clearTimeout(minuteur)
    }
  }, [])

  // Chaque établissement n'existe qu'une seule fois : la copie miroir sert
  // uniquement à la boucle infinie (2×), sans jamais répéter un logo en ligne.
  const demi = partenaires
  const useMarquee = demi.length >= 4
  const marqueeItems = useMarquee ? [...demi, ...demi] : demi

  return (
    <section
      className="bg-white dark:bg-[#08131f] xl:border-t xl:border-[#E7E4DD] dark:xl:border-white/10"
      aria-label={t('visitor.landing.v3.partners.ariaLabel')}
    >
      {/* Titre des établissements partenaires — au-dessus du carrousel : */}
      {/* justifié pleine largeur sur mobile (taille compacte), centré et */}
      {/* tenu sur une seule ligne sur tablette et desktop. */}
      <div className="w-full px-5 pb-1.5 pt-3 sm:px-8 lg:px-14 xl:pb-1.5 xl:pl-20 xl:pt-7">
        <h2 className="w-full hyphens-auto text-justify font-display text-[13.5px] font-semibold leading-[1.34] tracking-[-0.012em] text-[#26405C] dark:text-white/85 sm:text-center sm:text-[12.5px] sm:leading-[1.35] md:text-[13px] lg:text-[14px] xl:text-[clamp(1.05rem,1.4vw,1.25rem)] xl:hyphens-none">
          {t('visitor.landing.v3.partners.before')}{' '}
          <span className="font-bold text-[#3085A2] [background:linear-gradient(transparent_60%,rgba(48,133,162,0.22)_60%)] dark:text-mint-300">
            {t('visitor.landing.v3.partners.highlight')}
          </span>
          {t('visitor.landing.v3.partners.after')}
        </h2>
      </div>
      {chargement ? (
        <div className="mx-auto flex h-[84px] w-full max-w-[1320px] items-center justify-center gap-10 px-5 sm:gap-16" aria-hidden="true">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="h-9 w-28 animate-pulse rounded bg-[#EDEFF3] dark:bg-white/10" />
          ))}
        </div>
      ) : partenaires.length === 0 ? (
        <div className="mx-auto flex w-full max-w-[1320px] items-center justify-center px-5 py-10">
          <Link
            href="/espace-etablissement"
            className="inline-flex min-h-12 items-center gap-2 border border-[#D2D9E4] px-5 text-sm font-semibold text-[#1A3958] transition hover:border-[#B9C6D8] hover:bg-[#FBFCFE] dark:border-white/15 dark:text-white/85 dark:hover:bg-white/5"
          >
            {t('visitor.landing.v3.partners.emptyCta')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : useMarquee ? (
        <div className="marquee-mask">
          <div className="marquee-track">
            {marqueeItems.map((partenaire, index) => (
              <PartnerMark
                key={`${partenaire.id}-${index}`}
                partenaire={partenaire}
                hidden={index >= demi.length}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-6 px-5 py-10">
          {demi.map((partenaire) => (
            <PartnerMark key={partenaire.id} partenaire={partenaire} />
          ))}
        </div>
      )}
    </section>
  )
}
