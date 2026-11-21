'use client'

import Link from 'next/link'
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react'
import {
  AlertTriangle,
  ArrowUpRight,
  Baby,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardList,
  MapPin,
  MessageSquareText,
  Stethoscope,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

type FeatureKey = 'sos' | 'geo' | 'teleconsult' | 'chat' | 'maternity' | 'notifications'

type Step = { label: string; title: string; text: string }

const asStrings = (value: unknown): string[] => (Array.isArray(value) ? (value as string[]) : [])
const asSteps = (value: unknown): Step[] =>
  Array.isArray(value) ? (value as Step[]).filter((s) => s && typeof s.title === 'string') : []

/** Vue détaillée d'une fonctionnalité. Le parcours se lit comme une fiche
 *  de protocole : qui intervient, ce qui est vérifié, les imprévus, le résultat. */
export default function FeatureDetailModal({
  feature,
  onClose,
}: {
  feature: FeatureKey | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features'
  const key = feature ?? 'sos'
  const isSos = key === 'sos'

  const title = t(`${base}.${key}.detailTitle`)
  const intro = t(`${base}.${key}.detailIntro`)
  const actorsTitle = t(`${base}.${key}.actorsTitle`)
  const actors = asStrings(t(`${base}.${key}.actors`, { returnObjects: true }))
  const stepsTitle = t(`${base}.${key}.stepsTitle`)
  const steps = asSteps(t(`${base}.${key}.steps`, { returnObjects: true }))
  const rulesTitle = t(`${base}.${key}.rulesTitle`)
  const rules = asStrings(t(`${base}.${key}.rules`, { returnObjects: true }))
  const errorsTitle = t(`${base}.${key}.errorsTitle`)
  const errors = asStrings(t(`${base}.${key}.errors`, { returnObjects: true }))
  const outcomeTitle = t(`${base}.${key}.outcomeTitle`)
  const outcome = t(`${base}.${key}.outcome`)
  const link = t(`${base}.${key}.link`)
  const closeLabel = t(`${base}.close`)

  return (
    <Dialog open={feature !== null} onClose={onClose} className="relative z-[90]">
      <div className="fixed inset-0 bg-[#08131f]/65 backdrop-blur-[3px]" aria-hidden="true" />
      <div className="fixed inset-0 flex items-start justify-center overflow-y-auto p-3 sm:items-center sm:p-6">
        <DialogPanel className="my-auto flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_40px_100px_-30px_rgba(8,19,31,0.55)] dark:bg-[#0c1a28] dark:ring-1 dark:ring-white/10">
          <div className="flex items-start gap-3 border-b border-[#EAEFF3] px-5 py-5 dark:border-white/10 sm:px-8 sm:py-6">
            {isSos ? (
              <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-[#E33745]" aria-hidden="true" />
            ) : key === 'chat' ? (
              <MessageSquareText className="mt-1 h-5 w-5 shrink-0 text-[#1E7A93] dark:text-mint-300" aria-hidden="true" />
            ) : key === 'teleconsult' ? (
              <Stethoscope className="mt-1 h-5 w-5 shrink-0 text-[#1E7A93] dark:text-mint-300" aria-hidden="true" />
            ) : key === 'maternity' ? (
              <Baby className="mt-1 h-5 w-5 shrink-0 text-[#C62E3B] dark:text-rose-300" aria-hidden="true" />
            ) : key === 'notifications' ? (
              <BellRing className="mt-1 h-5 w-5 shrink-0 text-[#1E7A93] dark:text-mint-300" aria-hidden="true" />
            ) : (
              <MapPin className="mt-1 h-5 w-5 shrink-0 text-[#3085A2] dark:text-mint-300" aria-hidden="true" />
            )}
            <DialogTitle className="min-w-0 flex-1 font-display text-[20px] font-bold leading-snug tracking-[-0.025em] text-[#102237] dark:text-white sm:text-[25px]">
              {title}
            </DialogTitle>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              title={closeLabel}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6B8199] transition hover:bg-[#F2F6F8] hover:text-[#102237] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8 sm:py-7">
            <p className="hyphens-auto text-justify text-[13.5px] leading-[1.75] text-[#35506B] dark:text-white/75 sm:text-[15px] sm:leading-7">
              {intro}
            </p>

            <section className="mt-8">
              <h4 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#102237] dark:text-white">
                <Users className="h-4 w-4 text-[#3085A2] dark:text-mint-300" aria-hidden="true" />
                {actorsTitle}
              </h4>
              <ul className="mt-4 grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
                {actors.map((item, index) => (
                  <li key={index} className="flex gap-2.5 text-[13px] leading-6 text-[#35506B] dark:text-white/70 sm:text-[14px]">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#3085A2] dark:text-mint-300" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-9">
              <h4 className="font-display text-[15px] font-bold text-[#102237] dark:text-white">{stepsTitle}</h4>
              <ol className="mt-5 space-y-0">
                {steps.map((step, index) => (
                  <li key={index} className="flex gap-4">
                    <div className="flex flex-col items-center">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white dark:text-[#0B1A33] ${
                          isSos && index === 2 ? 'bg-[#E33745]' : 'bg-[#102237] dark:bg-mint-400'
                        }`}
                      >
                        {index + 1}
                      </span>
                      {index < steps.length - 1 && (
                        <span className="my-1 w-px flex-1 bg-[#DCE6EE] dark:bg-white/15" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 pb-6">
                      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#3085A2] dark:text-mint-300">
                        {step.label}
                      </p>
                      <p className="mt-0.5 font-display text-[14.5px] font-semibold text-[#102237] dark:text-white sm:text-[15px]">
                        {step.title}
                      </p>
                      <p className="mt-1 text-[13px] leading-6 text-[#35506B] dark:text-white/70 sm:text-[14px]">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <div className="grid gap-7 sm:grid-cols-2">
              <section>
                <h4 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#102237] dark:text-white">
                  <ClipboardList className="h-4 w-4 text-[#3085A2] dark:text-mint-300" aria-hidden="true" />
                  {rulesTitle}
                </h4>
                <ul className="mt-3 space-y-2.5">
                  {rules.map((item, index) => (
                    <li key={index} className="flex gap-2.5 text-[13px] leading-6 text-[#35506B] dark:text-white/70">
                      <Check className="mt-1 h-4 w-4 shrink-0 text-[#2F8663] dark:text-mint-300" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h4 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#102237] dark:text-white">
                  <XCircle className="h-4 w-4 text-[#C62E3B] dark:text-rose-300" aria-hidden="true" />
                  {errorsTitle}
                </h4>
                <ul className="mt-3 space-y-2.5">
                  {errors.map((item, index) => (
                    <li key={index} className="flex gap-2.5 text-[13px] leading-6 text-[#35506B] dark:text-white/70">
                      <X className="mt-1 h-4 w-4 shrink-0 text-[#C62E3B] dark:text-rose-300" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="mt-8 rounded-2xl bg-[#102237] px-5 py-5 dark:bg-[#123049]">
              <h4 className="flex items-center gap-2 font-display text-[15px] font-bold text-white">
                <CheckCircle2 className="h-4 w-4 text-mint-300" aria-hidden="true" />
                {outcomeTitle}
              </h4>
              <p className="mt-2 text-[13.5px] leading-6 text-white/85 sm:text-[14px]">{outcome}</p>
            </section>

            <Link
              href={isSos ? '/sos' : key === 'chat' ? '/messages' : key === 'teleconsult' ? '/medecins' : key === 'maternity' ? '/patient/maternite' : key === 'notifications' ? '/notifications' : '/carte'}
              className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#1A3958] underline decoration-[#9DBBD3] underline-offset-4 transition hover:text-[#3085A2] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 dark:text-mint-300"
            >
              {link}
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  )
}
