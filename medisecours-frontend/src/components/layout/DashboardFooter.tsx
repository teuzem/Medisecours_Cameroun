'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import BrandLogo from './BrandLogo'
import { useAuth } from '@/hooks/useAuth'
import { buildIdentityLines } from '@/lib/identity'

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
 * téléphone (deux lignes cliquables) et WhatsApp : le lien ouvre la
 * conversation avec un message pré-rempli identifiant précisément
 * l'expéditeur selon son espace (rôle, établissement, ID compte).
 */
export default function DashboardFooter() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const year = new Date().getFullYear()

  const identityLines = useMemo(() => buildIdentityLines(t, user), [t, user])
  const whatsappMessage = useMemo(
    () => [...identityLines, '', t('dashboardFooter.whatsappOutro')].join('\n'),
    [t, identityLines],
  )
  const whatsappHref = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(whatsappMessage)}`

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
        <div className="grid gap-x-6 gap-y-8 justify-items-center text-center md:grid-cols-[minmax(0,1.35fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,1.2fr)] lg:gap-x-10 lg:justify-items-start lg:text-left">
          {/* Marque */}
          <div className="flex w-full flex-col items-center lg:items-start">
            <Link href="/" aria-label="MediSecours+" className="inline-block transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-mint-300">
              <BrandLogo size="lg" variant="on-dark" />
            </Link>
            <p className="mt-4 w-full text-[14px] leading-6 text-white/85 lg:max-w-[34ch]">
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
          <nav aria-label={t('dashboardFooter.platform')} className="flex w-full flex-col items-center lg:w-auto lg:items-start">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.16em] text-mint-300">
              {t('dashboardFooter.platform')}
            </h2>
            <ul className="mt-3 flex flex-col items-center space-y-2 lg:items-start">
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
          <nav aria-label={t('dashboardFooter.legal')} className="flex w-full flex-col items-center lg:w-auto lg:items-start">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.16em] text-mint-300">
              {t('dashboardFooter.legal')}
            </h2>
            <ul className="mt-3 flex flex-col items-center space-y-2 lg:items-start">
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
          <div className="flex flex-col items-center lg:items-start">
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
            <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 text-[14px] leading-6 text-white/85 lg:justify-start">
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
            {/* WhatsApp, conversation directe sans icône */}
            <a
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              aria-label={t('dashboardFooter.whatsappAria', { phone: WHATSAPP_LABEL })}
              className="mt-2 inline-flex items-center gap-2 text-[14px] leading-6 text-white/85 underline-offset-4 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300"
            >
              WhatsApp : {WHATSAPP_LABEL}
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
        <div className="mt-8 flex flex-col items-center gap-3 text-center text-[13px] leading-6 text-white/70 lg:flex-row lg:items-center lg:justify-between lg:text-left">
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
