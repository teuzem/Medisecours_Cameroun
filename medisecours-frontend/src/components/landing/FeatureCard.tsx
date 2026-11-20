'use client'

import type { ReactNode } from 'react'
import { Maximize2 } from 'lucide-react'

/** Cadre commun des cartes fonctionnalités : titre, note, et bouton
 *  d'ouverture de la vue détaillée (icône d'agrandissement, sans pastille). */
export default function FeatureCard({
  title,
  note,
  detailsLabel,
  onDetails,
  children,
  className = '',
}: {
  title: string
  note: string
  detailsLabel: string
  onDetails: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <article
      className={`flex min-w-0 flex-col overflow-hidden rounded-[26px] border border-[#E4EAF0] bg-white shadow-[0_24px_60px_-42px_rgba(16,34,55,0.45)] dark:border-white/10 dark:bg-[#0c1a28] ${className}`}
    >
      <div className="flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-6 sm:pt-6">
        <div className="min-w-0">
          <h3 className="font-display text-[19px] font-bold leading-snug tracking-[-0.02em] text-[#102237] dark:text-white sm:text-[21px]">
            {title}
          </h3>
          <p className="mt-1 text-[13px] leading-5 text-[#6B8199] dark:text-white/60">{note}</p>
        </div>
        <button
          type="button"
          onClick={onDetails}
          aria-label={detailsLabel}
          title={detailsLabel}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#DCE6EE] bg-white text-[#1A3958] transition hover:border-[#3085A2] hover:bg-[#F3F9FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {children}
    </article>
  )
}
