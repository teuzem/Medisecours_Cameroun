'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import FeatureCard from './FeatureCard'
import FeatureDetailModal from './FeatureDetailModal'
import GeoDemo from './GeoDemo'
import SosDemo from './SosDemo'

/** Section « Fonctionnalités » : en-tête éditorial, puis deux cartes en
 *  démonstration live — le parcours SOS complet à gauche, la géolocalisation
 *  des centres au format mobile à droite. Chaque carte ouvre sa vue détaillée. */
export default function FeaturesSection() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features'
  const [detail, setDetail] = useState<'sos' | 'geo' | null>(null)

  return (
    <section
      className="relative overflow-hidden bg-[#F8FAFB] px-5 py-12 sm:px-8 sm:py-14 lg:px-14 lg:py-16 dark:bg-[#0a1622]"
      aria-label={t(`${base}.ariaLabel`)}
    >
      <div className="mx-auto max-w-[1320px]">
        <p className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#3085A2] dark:text-mint-300 sm:text-[11px]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#E33745]" aria-hidden="true" />
          {t(`${base}.eyebrow`)}
        </p>
        <h2 className="mt-3 text-center font-display text-[1.6rem] font-extrabold leading-[1.1] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-left xl:text-[clamp(2.2rem,3.4vw,3rem)]">
          {t(`${base}.titleBefore`)} <span className="text-[#3085A2] dark:text-mint-300">{t(`${base}.titleHighlight`)}</span>
        </h2>
        <p className="mx-auto mt-4 max-w-[900px] hyphens-auto text-justify text-[0.9rem] leading-[1.7] text-[#35506B] dark:text-white/75 sm:text-[1rem] sm:leading-[1.75] xl:mx-0 xl:max-w-[1000px] xl:text-[1.06rem] xl:hyphens-none">
          {t(`${base}.description`)}
        </p>
      </div>

      <div className="mx-auto mt-8 grid max-w-[1320px] grid-cols-1 gap-5 xl:grid-cols-[1.65fr_1fr]">
        <FeatureCard
          title={t(`${base}.sos.cardTitle`)}
          note={t(`${base}.sos.cardNote`)}
          detailsLabel={t(`${base}.details`)}
          onDetails={() => setDetail('sos')}
        >
          <SosDemo />
        </FeatureCard>

        <FeatureCard
          title={t(`${base}.geo.cardTitle`)}
          note={t(`${base}.geo.cardNote`)}
          detailsLabel={t(`${base}.details`)}
          onDetails={() => setDetail('geo')}
        >
          <GeoDemo />
        </FeatureCard>
      </div>

      <FeatureDetailModal feature={detail} onClose={() => setDetail(null)} />
    </section>
  )
}
