'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import FeatureCard from './FeatureCard'
import FeatureDetailModal from './FeatureDetailModal'
import GeoDemo from './GeoDemo'
import SosDemo from './SosDemo'

type Part = { text: string; tone?: 'plain' | 'strong' | 'teal' | 'red' }

const toneClass = (tone?: Part['tone']) => {
  if (tone === 'strong') return 'font-semibold text-[#102237] dark:text-white'
  if (tone === 'teal') return 'font-semibold text-[#1E7A93] dark:text-mint-300'
  if (tone === 'red') return 'font-semibold text-[#C62E3B] dark:text-rose-300'
  return ''
}

/** Section « Fonctionnalités ». Titre en trois couleurs tenu sur deux lignes
 *  à toutes les largeurs, puis trois paragraphes courts et convaincants. */
export default function FeaturesSection() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features'
  const [detail, setDetail] = useState<'sos' | 'geo' | null>(null)
  const raw = t(`${base}.descriptionParagraphs`, { returnObjects: true })
  const paragraphs = (Array.isArray(raw) ? raw : []) as Part[][]

  return (
    <section
      className="relative overflow-hidden bg-[var(--color-ms-50)] px-3 py-12 dark:bg-[#0a1622] sm:px-4 sm:py-14 lg:px-6 lg:py-16"
      aria-label={t(`${base}.ariaLabel`)}
    >
      <div className="mx-auto max-w-[1500px]">
        <h2 className="ms-display text-center text-[16px] font-extrabold leading-[1.14] tracking-[-0.035em] text-[#102237] dark:text-white sm:text-[1.5rem] md:text-[2rem] lg:text-[2.5rem] xl:text-[clamp(2.1rem,2.9vw,2.8rem)]">
          <span className="ms-feature-title-line">
            {t(`${base}.titleTop`)}
            <span className="text-[#C62E3B] dark:text-rose-300">{t(`${base}.titleMiddleA`)}</span>
          </span>
          <br />
          <span className="ms-feature-title-line">
            <span className="text-[#C62E3B] dark:text-rose-300">{t(`${base}.titleMiddleB`)}</span>
            <span className="text-[#1E7A93] dark:text-mint-300">{t(`${base}.titleAccent`)}</span>
          </span>
        </h2>

        <div className="mx-auto mt-5 max-w-[1300px] space-y-2.5">
          {paragraphs.map((parts, index) => (
            <p
              key={index}
              className="text-justify text-[1rem] leading-[1.65] text-[#35506B] dark:text-white/80 sm:text-[1.15rem] lg:text-[1.22rem] xl:text-[1.28rem]"
            >
              {parts.map((part, partIndex) => (
                <span key={partIndex} className={toneClass(part.tone)}>
                  {part.text}
                </span>
              ))}
            </p>
          ))}
        </div>
      </div>

      <div className="mx-auto mt-9 grid max-w-[1500px] grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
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
          titleClass="text-[16px] sm:text-[18px]"
          onDetails={() => setDetail('geo')}
        >
          <GeoDemo />
        </FeatureCard>
      </div>

      <FeatureDetailModal feature={detail} onClose={() => setDetail(null)} />
    </section>
  )
}
