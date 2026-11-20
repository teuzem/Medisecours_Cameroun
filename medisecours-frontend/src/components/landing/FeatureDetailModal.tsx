'use client'

import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ListOrdered,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

type FeatureKey = 'sos' | 'geo'

const list = (value: unknown): string[] => (Array.isArray(value) ? (value as string[]) : [])

/** Vue détaillée d'une fonctionnalité : le parcours complet, les
 *  intervenants, les vérifications et la gestion des imprévus. */
export default function FeatureDetailModal({
  feature,
  onClose,
}: {
  feature: FeatureKey | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features'

  const actors = list(t(`${base}.${feature ?? 'sos'}.actors`, { returnObjects: true }))
  const rules = list(t(`${base}.${feature ?? 'sos'}.rules`, { returnObjects: true }))
  const errors = list(t(`${base}.${feature ?? 'sos'}.errors`, { returnObjects: true }))
  const steps = list(t(`${base}.${feature ?? 'sos'}.steps`, { returnObjects: true })) as unknown as Array<{
    label: string
    title: string
    text: string
  }>

  return (
    <Dialog open={feature !== null} onClose={onClose} className="relative z-[90]">
      <div className="fixed inset-0 bg-[#08131f]/60 backdrop-blur-[3px]" aria-hidden="true" />
      <div className="fixed inset-0 flex items-start justify-center overflow-y-auto p-3 sm:items-center sm:p-6">
        <DialogPanel className="my-auto w-full max-w-3xl rounded-[24px] bg-white shadow-[0_40px_100px_-30px_rgba(8,19,31,0.55)] dark:bg-[#0c1a28] dark:ring-1 dark:ring-white/10">
          <div className="flex items-start gap-4 border-b border-[#EAEFF3] px-6 py-6 dark:border-white/10 sm:px-8">
            <span className="mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF5F8] text-[#3085A2] dark:bg-white/10 dark:text-mint-300">
              {feature === 'sos' ? <AlertTriangle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
            </span>
            <div className="min-w-0 flex-1">
              <DialogTitle className="font-display text-[21px] font-bold leading-snug tracking-[-0.02em] text-[#102237] dark:text-white sm:text-[25px]">
                {t(`${base}.${feature ?? 'sos'}.detailTitle`)}
              </DialogTitle>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6B8199] transition hover:bg-[#F2F6F8] hover:text-[#102237] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="space-y-8 px-6 py-7 sm:px-8">
            <p className="hyphens-auto text-justify text-[14px] leading-7 text-[#35506B] dark:text-white/75 sm:text-[15px]">
              {t(`${base}.${feature ?? 'sos'}.detailIntro`)}
            </p>

            <section>
              <h4 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#102237] dark:text-white">
                <Users className="h-4 w-4 text-[#3085A2]" aria-hidden="true" />
                {t(`${base}.${feature ?? 'sos'}.actorsTitle`)}
              </h4>
              <ul className="mt-3 space-y-2">
                {actors.map((item, i) => (
                  <li key={i} className="flex gap-3 text-[14px] leading-6 text-[#35506B] dark:text-white/70">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#3085A2]" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h4 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#102237] dark:text-white">
                <ListOrdered className="h-4 w-4 text-[#3085A2]" aria-hidden="true" />
                {t(`${base}.${feature ?? 'sos'}.stepsTitle`)}
              </h4>
              <ol className="mt-4 space-y-4">
                {steps.map((s, i) => (
                  <li key={i} className="flex gap-4">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#102237] text-[12px] font-bold text-white dark:bg-mint-400 dark:text-[#0B1A33]">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[#3085A2] dark:text-mint-300">{s.label}</p>
                      <p className="mt-0.5 font-display text-[15px] font-semibold text-[#102237] dark:text-white">{s.title}</p>
                      <p className="mt-1 text-[14px] leading-6 text-[#35506B] dark:text-white/70">{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <div className="grid gap-6 sm:grid-cols-2">
              <section>
                <h4 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#102237] dark:text-white">
                  <ShieldCheck className="h-4 w-4 text-[#3085A2]" aria-hidden="true" />
                  {t(`${base}.${feature ?? 'sos'}.rulesTitle`)}
                </h4>
                <ul className="mt-3 space-y-2">
                  {rules.map((item, i) => (
                    <li key={i} className="flex gap-2.5 text-[13px] leading-6 text-[#35506B] dark:text-white/70">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#3085A2]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h4 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#102237] dark:text-white">
                  <AlertTriangle className="h-4 w-4 text-[#D9861D]" aria-hidden="true" />
                  {t(`${base}.${feature ?? 'sos'}.errorsTitle`)}
                </h4>
                <ul className="mt-3 space-y-2">
                  {errors.map((item, i) => (
                    <li key={i} className="flex gap-2.5 text-[13px] leading-6 text-[#35506B] dark:text-white/70">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E0A03A]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="rounded-2xl bg-[#EAF5F8] p-5 dark:bg-white/5">
              <h4 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#102237] dark:text-white">
                <CheckCircle2 className="h-4 w-4 text-[#2F8663]" aria-hidden="true" />
                {t(`${base}.${feature ?? 'sos'}.outcomeTitle`)}
              </h4>
              <p className="mt-2 text-[14px] leading-6 text-[#35506B] dark:text-white/75">
                {t(`${base}.${feature ?? 'sos'}.outcome`)}
              </p>
            </section>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  )
}
