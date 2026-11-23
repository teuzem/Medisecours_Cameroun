'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import ChatDemo from './ChatDemo'
import FeatureCard from './FeatureCard'
import FeatureDetailModal from './FeatureDetailModal'
import GeoDemo from './GeoDemo'
import MaternityDemo from './MaternityDemo'
import NotificationsDemo from './NotificationsDemo'
import SosDemo from './SosDemo'
import TeleconsultDemo from './TeleconsultDemo'

type Part = { text: string; tone?: 'plain' | 'strong' | 'teal' | 'red' }
type FeatureKey = 'sos' | 'geo' | 'teleconsult' | 'chat' | 'maternity' | 'notifications'

const toneClass = (tone?: Part['tone']) => {
  if (tone === 'strong') return 'font-semibold text-[#102237] dark:text-white'
  if (tone === 'teal') return 'font-semibold text-[#1E7A93] dark:text-mint-300'
  if (tone === 'red') return 'font-semibold text-[#C62E3B] dark:text-rose-300'
  return ''
}

/** Section « Fonctionnalités ». Six démonstrations en direct, disposées
 *  sur trois rangées : SOS et cartographie, téléconsultation et messagerie,
 *  puis suivi de maternité et centre de notifications. */
export default function FeaturesSection() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features'
  const [detail, setDetail] = useState<FeatureKey | null>(null)
  const raw = t(`${base}.descriptionParagraphs`, { returnObjects: true })
  const paragraphs = (Array.isArray(raw) ? raw : []) as Part[][]

  const card = (key: FeatureKey, demo: React.ReactNode, titleClass?: string) => (
    <FeatureCard
      title={t(`${base}.${key}.cardTitle`)}
      note={t(`${base}.${key}.cardNote`)}
      detailsLabel={t(`${base}.details`)}
      titleClass={titleClass}
      onDetails={() => setDetail(key)}
    >
      {demo}
    </FeatureCard>
  )

  return (
    <section
      className="relative overflow-hidden bg-[var(--color-ms-50)] px-3 py-12 dark:bg-[#0a1622] sm:px-4 sm:py-14 lg:px-6 lg:py-16"
      aria-label={t(`${base}.ariaLabel`)}
    >
      <div className="mx-auto max-w-[1500px]">
        <h2 className="ms-display text-center text-[clamp(14px,4vw,17px)] font-extrabold leading-[1.18] tracking-[-0.025em] text-[#102237] dark:text-white sm:text-[1.35rem] md:text-[1.9rem] lg:text-[2.15rem] xl:text-[clamp(1.9rem,2.6vw,2.5rem)]">
          <span className="ms-feature-title-line">
            {t(`${base}.titleTop`)}{' '}
            <span className="text-[#C62E3B] dark:text-rose-300">{t(`${base}.titleMiddleA`)}</span>
          </span>
          <br />
          <span className="ms-feature-title-line">
            <span className="text-[#C62E3B] dark:text-rose-300">{t(`${base}.titleMiddleB`)}</span>{' '}
            <span className="text-[#1E7A93] dark:text-mint-300">{t(`${base}.titleAccent`)}</span>
          </span>
        </h2>

        <div className="mx-auto mt-5 max-w-[1300px] space-y-2.5">
          {paragraphs.map((parts, index) => (
            <p key={index} className="text-justify text-[1rem] leading-[1.65] text-[#35506B] dark:text-white/80 sm:text-[1.15rem] lg:text-[1.22rem] xl:text-[1.28rem]">
              {parts.map((part, partIndex) => (
                <span key={partIndex} className={toneClass(part.tone)}>{part.text}</span>
              ))}
            </p>
          ))}
        </div>
      </div>

      <div className="mx-auto mt-9 grid max-w-[1500px] grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
        {card('sos', <SosDemo />)}
        {card('geo', <GeoDemo />, 'text-[12px] sm:text-[15px] lg:text-[16px]')}
        {card('teleconsult', <TeleconsultDemo />, 'text-[16px] sm:text-[18px]')}
        {card('chat', <ChatDemo />, 'text-[16px] sm:text-[18px]')}
        {card('maternity', <MaternityDemo />, 'text-[16px] sm:text-[18px]')}
        {card('notifications', <NotificationsDemo />, 'text-[16px] sm:text-[18px]')}
      </div>

      <FeatureDetailModal feature={detail} onClose={() => setDetail(null)} />
    </section>
  )
}
