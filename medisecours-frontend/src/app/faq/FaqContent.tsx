'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ArrowRight, Mail } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EMERGENCY_NUMBER } from '@/config/firstAid'

interface FaqItem {
  id: string
  questionKey: string
  answerKey: string
  /** Interpole {{number}} pour les réponses qui citent le numéro d'urgence. */
  emergencyNumber?: boolean
}

interface FaqSection {
  id: string
  titleKey: string
  items: FaqItem[]
}

const SECTIONS: FaqSection[] = [
  {
    id: 'basics',
    titleKey: 'visitor.faq.sectionBasics',
    items: [
      { id: 'basics-1', questionKey: 'visitor.guide.faq1.q', answerKey: 'visitor.guide.faq1.a' },
      { id: 'basics-6', questionKey: 'visitor.guide.faq6.q', answerKey: 'visitor.guide.faq6.a', emergencyNumber: true },
    ],
  },
  {
    id: 'account',
    titleKey: 'visitor.faq.sectionAccount',
    items: [
      { id: 'account-2', questionKey: 'visitor.guide.faq2.q', answerKey: 'visitor.guide.faq2.a' },
      { id: 'account-3', questionKey: 'visitor.guide.faq3.q', answerKey: 'visitor.guide.faq3.a' },
      { id: 'account-4', questionKey: 'visitor.guide.faq4.q', answerKey: 'visitor.guide.faq4.a' },
      { id: 'account-5', questionKey: 'visitor.guide.faq5.q', answerKey: 'visitor.guide.faq5.a' },
    ],
  },
  {
    id: 'platform',
    titleKey: 'visitor.faq.sectionPlatform',
    items: [
      { id: 'platform-search', questionKey: 'visitor.faq.qSearch', answerKey: 'visitor.faq.aSearch' },
      { id: 'platform-newsletter', questionKey: 'visitor.faq.qNewsletter', answerKey: 'visitor.faq.aNewsletter' },
      { id: 'platform-establishment', questionKey: 'visitor.faq.qEstablishment', answerKey: 'visitor.faq.aEstablishment' },
      { id: 'platform-data', questionKey: 'visitor.faq.qData', answerKey: 'visitor.faq.aData' },
      { id: 'platform-contact', questionKey: 'visitor.faq.qContact', answerKey: 'visitor.faq.aContact', emergencyNumber: true },
    ],
  },
]

function FaqAccordion({ item, open, onToggle }: { item: FaqItem; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const panelId = useId()
  const buttonId = useId()

  const answer = item.emergencyNumber
    ? t(item.answerKey, { number: EMERGENCY_NUMBER })
    : t(item.answerKey)

  return (
    <div className="border-b border-primary-500/10 last:border-b-0 dark:border-white/10">
      <h3>
        <button
          id={buttonId}
          type="button"
          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-primary-50 dark:hover:bg-white/5"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span className="text-[15px] font-semibold leading-6 text-primary-500 dark:text-white">
            {t(item.questionKey)}
          </span>
          <ChevronDown
            size={18}
            strokeWidth={2}
            aria-hidden="true"
            className={`shrink-0 text-primary-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h3>
      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        hidden={!open}
        className="px-5 pb-5"
      >
        <p className="max-w-3xl text-sm leading-7 text-primary-400 dark:text-primary-200">{answer}</p>
      </div>
    </div>
  )
}

export default function FaqContent() {
  const { t } = useTranslation()
  const [openId, setOpenId] = useState<string>('basics-1')

  return (
    <div className="ms-page">
      <div className="mx-auto w-full max-w-[880px] px-5 py-12 sm:py-16">
        <header>
          <h1 className="ms-display text-3xl sm:text-5xl">{t('visitor.faq.pageTitle')}</h1>
          <p className="ms-lede mt-4">{t('visitor.faq.pageIntro')}</p>
        </header>

        {SECTIONS.map((section) => (
          <section key={section.id} className="mt-10" aria-label={t(section.titleKey)}>
            <h2 className="mb-3 px-1 text-xs font-bold uppercase tracking-[0.045em] text-primary-400 dark:text-primary-300">
              {t(section.titleKey)}
            </h2>
            <div className="overflow-hidden border border-primary-500/15 bg-white dark:border-white/10 dark:bg-white/5">
              {section.items.map((item) => (
                <FaqAccordion
                  key={item.id}
                  item={item}
                  open={openId === item.id}
                  onToggle={() => setOpenId((current) => (current === item.id ? '' : item.id))}
                />
              ))}
            </div>
          </section>
        ))}

        <div className="mt-12 flex flex-col items-start justify-between gap-5 border border-mint-200 bg-mint-50 p-6 dark:border-mint-500/25 dark:bg-mint-500/10 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Mail size={20} className="mt-0.5 shrink-0 text-mint-700 dark:text-mint-400" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-primary-800 dark:text-mint-100">{t('visitor.faq.stillQuestions')}</p>
              <Link href="/guide-utilisation" className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-mint-800 underline underline-offset-2 hover:text-mint-700 dark:text-mint-300">
                {t('visitor.faq.readGuide')}
              </Link>
            </div>
          </div>
          <Link
            href="/contact"
            className="inline-flex h-11 shrink-0 items-center gap-2 bg-primary-500 px-6 text-sm font-bold text-white transition-colors hover:bg-primary-600 dark:bg-mint-500 dark:text-primary-900 dark:hover:bg-mint-400"
          >
            {t('visitor.search.pageContact')}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  )
}
