'use client'

import Link from 'next/link'
import {
  Activity,
  ArrowRight,
  Building2,
  Cross,
  FileCheck2,
  MapPin,
  ShieldCheck,
  Stethoscope,
  TriangleAlert,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

const COVERS = [
  { icon: Cross, titleKey: 'visitor.apropos.coversFirstAidTitle', descKey: 'visitor.apropos.coversFirstAidDesc' },
  { icon: Activity, titleKey: 'visitor.apropos.coversOrientationTitle', descKey: 'visitor.apropos.coversOrientationDesc' },
  { icon: MapPin, titleKey: 'visitor.apropos.coversMapTitle', descKey: 'visitor.apropos.coversMapDesc' },
  { icon: ShieldCheck, titleKey: 'visitor.apropos.coversSosTitle', descKey: 'visitor.apropos.coversSosDesc' },
  { icon: Stethoscope, titleKey: 'visitor.apropos.coversProTitle', descKey: 'visitor.apropos.coversProDesc' },
] as const

export default function AboutContent() {
  const { t } = useTranslation()

  return (
    <div className="ms-page">
      <div className="mx-auto w-full max-w-[1180px] px-5 py-12 sm:py-16 lg:py-20">
        <header className="max-w-3xl">
          <h1 className="ms-display text-3xl sm:text-5xl">{t('visitor.apropos.title')}</h1>
          <p className="ms-lede mt-5">{t('visitor.apropos.intro')}</p>
        </header>

        {/* Mission */}
        <section className="mt-14 max-w-3xl border-l-4 border-mint-500 pl-6">
          <h2 className="font-display text-xl font-semibold text-primary-500 dark:text-white sm:text-2xl">
            {t('visitor.apropos.missionTitle')}
          </h2>
          <p className="mt-3 text-[15px] leading-7 text-primary-500 dark:text-primary-100">
            {t('visitor.apropos.missionText')}
          </p>
        </section>

        {/* Ce que la plateforme fait */}
        <section className="mt-14">
          <h2 className="font-display text-xl font-semibold text-primary-500 dark:text-white sm:text-2xl">
            {t('visitor.apropos.coversTitle')}
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {COVERS.map(({ icon: Icon, titleKey, descKey }) => (
              <li key={titleKey} className="border border-primary-500/15 bg-white p-5 dark:border-white/10 dark:bg-white/5">
                <span className="grid h-11 w-11 place-items-center rounded-md bg-[var(--color-ms-100)] text-primary-500 dark:bg-white/10 dark:text-primary-100" aria-hidden="true">
                  <Icon size={21} strokeWidth={1.8} />
                </span>
                <h3 className="mt-4 text-[15px] font-bold text-primary-500 dark:text-white">{t(titleKey)}</h3>
                <p className="mt-1.5 text-sm leading-6 text-primary-400 dark:text-primary-200">{t(descKey)}</p>
              </li>
            ))}
            {/* Carte d'orientation visuelle vers la carte santé */}
            <li className="flex flex-col justify-between border border-primary-500/15 bg-primary-500 p-5 text-white dark:border-white/10">
              <div>
                <Building2 size={22} strokeWidth={1.8} className="text-mint-300" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold leading-6">{t('visitor.footer.ctaDescription')}</p>
              </div>
              <Link href="/carte" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-mint-300 transition-colors hover:text-mint-200">
                {t('visitor.footer.findCentre')}
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </li>
          </ul>
        </section>

        {/* Ce que la plateforme n'est pas / Contenus relus */}
        <section className="mt-10 grid gap-4 lg:grid-cols-2">
          <div className="border border-primary-500/15 bg-white p-6 dark:border-white/10 dark:bg-white/5">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-primary-500 dark:text-white">
              <TriangleAlert size={17} className="text-urgence-600 dark:text-urgence-400" aria-hidden="true" />
              {t('visitor.apropos.notMedicalTitle')}
            </span>
            <p className="mt-3 text-sm leading-7 text-primary-400 dark:text-primary-200">{t('visitor.apropos.notMedicalText')}</p>
          </div>
          <div className="border border-primary-500/15 bg-white p-6 dark:border-white/10 dark:bg-white/5">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-primary-500 dark:text-white">
              <FileCheck2 size={17} className="text-mint-600 dark:text-mint-400" aria-hidden="true" />
              {t('visitor.apropos.verifiedTitle')}
            </span>
            <p className="mt-3 text-sm leading-7 text-primary-400 dark:text-primary-200">{t('visitor.apropos.verifiedText')}</p>
          </div>
        </section>

        {/* Éditeur */}
        <section className="mt-10 border border-primary-500/15 bg-white p-6 dark:border-white/10 dark:bg-white/5">
          <h2 className="font-display text-lg font-semibold text-primary-500 dark:text-white">
            {t('visitor.apropos.legalTitle')}
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-primary-400 dark:text-primary-200">
            {t('visitor.apropos.legalText')}
          </p>
          <nav className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-mint-700 dark:text-mint-400" aria-label={t('visitor.footer.legalAria')}>
            <Link href="/mentions-legales" className="underline underline-offset-4 hover:text-mint-600 dark:hover:text-mint-300">{t('visitor.legal.mentions.title')}</Link>
            <Link href="/confidentialite" className="underline underline-offset-4 hover:text-mint-600 dark:hover:text-mint-300">{t('visitor.legal.privacy.title')}</Link>
            <Link href="/conditions" className="underline underline-offset-4 hover:text-mint-600 dark:hover:text-mint-300">{t('visitor.legal.terms.title')}</Link>
          </nav>
        </section>

        {/* CTA */}
        <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link
            href="/register"
            className="group inline-flex h-12 items-center justify-center gap-2 bg-primary-500 px-7 text-sm font-bold text-white transition-colors hover:bg-primary-600 dark:bg-mint-500 dark:text-primary-900 dark:hover:bg-mint-400"
          >
            {t('visitor.apropos.ctaRegister')}
            <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </Link>
          <Link
            href="/contact"
            className="inline-flex h-12 items-center justify-center gap-2 border-2 border-primary-500 px-7 text-sm font-bold text-primary-600 transition-colors hover:bg-primary-500 hover:text-white dark:border-white/25 dark:text-white dark:hover:bg-white/10"
          >
            {t('visitor.apropos.ctaContact')}
          </Link>
        </div>
      </div>
    </div>
  )
}
