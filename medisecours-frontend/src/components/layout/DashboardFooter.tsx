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
const WHATSAPP_NUMBER = '237686487271'
const WHATSAPP_LABEL = '+237 686 487 271'
const PHONES: Array<{ label: string; href: string }> = [
  { label: '+237 671 766 621', href: 'tel:+237671766621' },
  { label: '+237 692 752 517', href: 'tel:+237692752517' },
]

/**
 * Pied de page des espaces de travail.
 *
 * Fond navy plein, logotype officiel, colonnes resserrées : les longues
 * adresses restent sur une ligne. Contact direct clic-à-cliquer : email,
 * téléphone (deux lignes cliquables) et WhatsApp (conversation ouverte
 * sur le compte MediSecours).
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
    { href: '/donnees-de-sante', label: t('dashboardFooter.healthData') },
  ]

  return (
    <footer className="mt-auto bg-[#0F2C52] text-white">
      <div className="mx-auto max-w-[1320px] px-5 py-10 sm:px-8 sm:py-12 lg:py-14">
        <div className="grid gap-x-6 gap-y-8 md:grid-cols-[minmax(0,1.35fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,1.2fr)] lg:gap-x-10">
          {/* Marque */}
          <div>
            <Link href="/" aria-label="MediSecours+" className="inline-block transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-mint-300">
              <BrandLogo size="lg" variant="on-dark" />
            </Link>
            <p className="mt-4 max-w-[34ch] text-[14px] leading-6 text-white/85">
              {t('dashboardFooter.baseline')}
            </p>
            <a
              href="https://medisecours.batirlepays.com"
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-block text-[14px] font-semibold text-mint-300 underline-offset-4 transition hover:text-mint-200 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300"
            >
              medisecours.batirlepays.com
            </a>
          </div>

          {/* Plateforme */}
          <nav aria-label={t('dashboardFooter.platform')}>
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.16em] text-mint-300">
              {t('dashboardFooter.platform')}
            </h2>
            <ul className="mt-3 space-y-2">
              {platformLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-[14px] leading-6 text-white/85 underline-offset-4 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Légal */}
          <nav aria-label={t('dashboardFooter.legal')}>
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.16em] text-mint-300">
              {t('dashboardFooter.legal')}
            </h2>
            <ul className="mt-3 space-y-2">
              {legalLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-[14px] leading-6 text-white/85 underline-offset-4 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Contact */}
          <div>
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.16em] text-mint-300">
              {t('dashboardFooter.contact')}
            </h2>
            {/* Email cliquable, tient sur une ligne */}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-3 block whitespace-nowrap text-[14px] leading-6 text-white/90 underline-offset-4 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300"
            >
              {SUPPORT_EMAIL}
            </a>
            {/* Téléphones directement cliquables */}
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[14px] leading-6 text-white/85">
              {PHONES.map((phone, index) => (
                <span key={phone.href} className="inline-flex items-center gap-2">
                  {index > 0 ? <span aria-hidden="true" className="text-white/30">|</span> : null}
                  <a
                    href={phone.href}
                    className="tabular-nums underline-offset-4 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300"
                  >
                    {phone.label}
                  </a>
                </span>
              ))}
            </p>
            {/* WhatsApp, icône de la marque (Font Awesome Free, CC-BY 4.0) */}
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}`}
              target="_blank"
              rel="noreferrer"
              aria-label={t('dashboardFooter.whatsappAria', { phone: WHATSAPP_LABEL })}
              className="mt-2 inline-flex items-center gap-2 text-[14px] leading-6 text-white/85 underline-offset-4 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300"
            >
              <svg
                viewBox="0 0 448 512"
                width="16"
                height="16"
                fill="#25D366"
                aria-hidden="true"
              >
                <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-73.5 0-134.3 59.2-135.3 132.8 0 23.4 6.1 46.4 17.6 66.8L32 480l152.1-39.8c21 11.4 44.3 17.4 68.2 17.4h.1c73.4 0 134.1-59.2 135.1-133.5 0-35.4-13.8-68.6-38.6-93.3zM223.9 432c-21.1 0-41.8-5.7-60-16.5l-4.3-2.6-89.7 23.4 24.1-88.3-2.8-4.5c-11.7-18.8-17.9-40.4-17.9-62.5.8-52.9 44.6-96.1 97.2-96.1 25.9 0 50.4 10.1 68.8 28.5 18.4 18.3 28.8 42.7 28.7 67.9-.8 53-44.6 96.2-97.8 96.2zm53.8-73.4c-2.9-1.4-17.2-8.5-19.9-9.5-2.7-1-4.6-1.4-6.6 1.4-2 2.9-7.6 9.5-9.3 11.4-1.7 2-3.4 2.1-6.3.7-2.9-1.4-12.2-4.5-23.2-14.3-8.6-7.6-14.4-17-16.1-19.8-1.7-2.9 0-4.5 1.3-5.9 1.3-1.3 2.9-3.4 4.3-5.1 1.4-1.7 1.9-2.9 2.9-4.8.9-2-.5-3.7-1.3-6.6-.8-2.9-6.6-15.7-9-21.5-2.4-5.7-4.8-4.9-6.6-5-1.7-.1-3.7-.1-5.6-.1-2 0-5.2.7-8 3.7-2.7 2.9-10.4 10.2-10.4 24.8 0 14.6 10.6 28.8 12.1 30.8 1.4 2 20.9 32 50.7 44.8 29.8 12.8 29.8 8.5 35.2 8 5.3-.5 17.2-7 19.6-13.8 2.4-6.8 2.4-12.6 1.7-13.8-.7-1.2-2.6-2-5.6-3.4z" />
              </svg>
              {WHATSAPP_LABEL}
            </a>
            <p className="mt-2 text-[14px] leading-6 text-white/85">
              Saint Jean, Etok-Koss, Yaoundé
            </p>
            <p className="mt-1.5 text-[12px] leading-5 text-white/60">
              {t('dashboardFooter.availability')}
            </p>
          </div>
        </div>

        {/* Barre légale (espacement seul, aucune ligne) */}
        <div className="mt-8 flex flex-col gap-3 text-[13px] leading-6 text-white/70 sm:flex-row sm:items-center sm:justify-between">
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
      </div>
    </footer>
  )
}
