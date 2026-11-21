'use client'

import type { ReactNode } from 'react'
import { Maximize2 } from 'lucide-react'

/**
 * Carte Stripe-like : surface claire, angle doux de 6 px, liseré supérieur
 * coloré au survol, léger soulèvement et icône d'expansion en haut à droite.
 * C'est cette icône qui ouvre la vue détaillée.
 */
export default function FeatureCard({
  title,
  note,
  detailsLabel,
  titleClass = '',
  onDetails,
  children,
}: {
  title: string
  note: string
  detailsLabel: string
  titleClass?: string
  onDetails: () => void
  children: ReactNode
}) {
  return (
    <article className="group relative flex min-w-0 flex-col overflow-hidden rounded-[6px] border border-[#E2E9EF] bg-white shadow-[0_1px_2px_rgba(16,34,55,0.03)] transition-all duration-300 ease-out hover:-translate-y-1 hover:border-[#9DBBD3] hover:shadow-[0_22px_55px_-28px_rgba(16,34,55,0.28)] dark:border-white/10 dark:bg-[#0c1a28] dark:hover:border-mint-300/40 dark:hover:shadow-[0_22px_55px_-28px_rgba(0,0,0,0.7)]">
      <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#1E7A93] via-[#3085A2] to-[#C62E3B] opacity-0 transition-opacity duration-300 group-hover:opacity-100" aria-hidden="true" />

      <div className="flex min-h-[126px] items-start justify-between gap-3 px-4 pb-4 pt-5 sm:min-h-[91px] sm:px-5 sm:pt-6">
        <div className="min-w-0">
          <h3
            className={`font-display font-bold leading-snug tracking-[-0.025em] text-[#102237] dark:text-white ${titleClass || 'text-[17px] sm:text-[20px]'}`}
          >
            {title}
          </h3>
          <p className="mt-1.5 text-[12px] leading-5 text-[#6B8199] dark:text-white/60 sm:text-[12.5px]">{note}</p>
        </div>
        <button
          type="button"
          onClick={onDetails}
          aria-label={detailsLabel}
          title={detailsLabel}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[5px] border border-[#9DBBD3] bg-[#F4F8FA] text-[#102237] shadow-[0_1px_2px_rgba(16,34,55,0.06)] transition-all duration-300 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E7A93]/40 group-hover:border-[#102237] group-hover:bg-[#102237] group-hover:text-white dark:border-white/30 dark:bg-white/10 dark:text-white dark:group-hover:bg-mint-400 dark:group-hover:text-[#0B1A33]"
        >
          <Maximize2 className="h-4 w-4 transition-transform duration-300 group-hover:scale-110" aria-hidden="true" />
        </button>
      </div>

      {children}
    </article>
  )
}
