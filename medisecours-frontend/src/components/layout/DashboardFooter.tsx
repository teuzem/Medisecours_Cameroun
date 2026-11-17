'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import BrandLogo from './BrandLogo'

const CREDITS = [
  { name: 'YEIAYEL TEUZEM', href: 'https://yeiayel.batirlepays.com' },
  { name: 'ROSTAND NGABA', href: null },
  { name: 'BRENDA KAMSU', href: 'https://brenda.batirlepays.com' },
] as const

const SUPPORT_EMAIL = 'contact@medisecours.batirlepays.com'

/**
 * Pied de page des espaces de travail.
 *
 * Fond navy plein, logotype officiel, libellés larges : aucune icône
 * décorative, aucun filet de séparation, aucune mention d'urgence locale.
 */
export default function DashboardFooter() {
  const { t } = useTranslation()
  const year = new Date().getFullYear()

  const platformLinks: Array<{ href: string; label: string }> = [
    { href: '/guide-utilisation', label: t('dashboardFooter.guide') },
    { href: '/carte', label: t('dashboardFooter.carte') },
    { href: '/centres', label: t('dashboardFooter.annuaire') },
    { href: '/faq', label: t('dashboardFooter.faq') },
  ]
  const legalLinks: Array<{ href: string; label: string }> = [
    { href: '/mentions-legales', label: t('dashboardFooter.mentionsLegales') },
    { href: '/confidentialite', label: t('dashboardFooter.confidentialite') },
    { href: '/conditions', label: t('dashboardFooter.conditions') },
  ]

  return (
    <footer className="mt-auto bg-[#0F2C52] text-white">
      <div className="mx-auto max-w-[1320px] px-6 py-12 sm:px-8 sm:py-14">
        <div className="grid gap-10 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)]">
          {/* Marque */}
          <div>
            <Link href="/" aria-label="MediSecours+" className="inline-block transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-mint-300">
              <BrandLogo size="lg" variant="on-dark" />
            </Link>
            <p className="mt-5 max-w-[38ch] text-[15px] leading-7 text-white/85">
              {t('dashboardFooter.baseline')}
            </p>
            <a
              href="https://medisecours.batirlepays.com"
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-block text-[15px] font-semibold text-mint-300 underline-offset-4 transition hover:text-mint-200 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300"
            >
              medisecours.batirlepays.com
            </a>
          </div>

          {/* Plateforme */}
          <nav aria-label={t('dashboardFooter.platform')}>
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.18em] text-mint-300">
              {t('dashboardFooter.platform')}
            </h2>
            <ul className="mt-4 space-y-3">
              {platformLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-[15px] leading-6 text-white/85 underline-offset-4 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Légal */}
          <nav aria-label={t('dashboardFooter.legal')}>
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.18em] text-mint-300">
              {t('dashboardFooter.legal')}
            </h2>
            <ul className="mt-4 space-y-3">
              {legalLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-[15px] leading-6 text-white/85 underline-offset-4 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Contact */}
          <div>
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.18em] text-mint-300">
              {t('dashboardFooter.contact')}
            </h2>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-4 block break-all text-[15px] leading-6 text-white/85 underline-offset-4 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300"
            >
              {SUPPORT_EMAIL}
            </a>
            <p className="mt-3 text-[15px] leading-6 text-white/85">
              Saint Jean, Etok-Koss, Yaoundé
            </p>
            <p className="mt-3 text-[13px] leading-5 text-white/60">
              {t('dashboardFooter.availability')}
            </p>
          </div>
        </div>

        {/* Barre légale (espacement seul, aucune ligne) */}
        <div className="mt-12 flex flex-col gap-4 text-[14px] leading-6 text-white/70 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} MediSecours+. {t('dashboardFooter.rights')}
          </p>
          <p>
            {t('dashboardFooter.designed')}{' '}
            {CREDITS.map((credit, index) => (
              <span key={credit.name}>
                {index > 0 ? ', ' : ''}
                {credit.href ? (
                  <a
                    href={credit.href}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-white underline-offset-4 transition hover:text-mint-200 hover:underline"
                  >
                    {credit.name}
                  </a>
                ) : (
                  <span className="font-semibold text-white">{credit.name}</span>
                )}
              </span>
            ))}
          </p>
        </div>
        <p className="mt-4 text-[13px] leading-6 text-white/60">
          {t('dashboardFooter.madeIn')}
        </p>
      </div>
    </footer>
  )
}
