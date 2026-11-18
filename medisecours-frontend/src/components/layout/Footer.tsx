'use client'

import { FormEvent, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Send,
  Siren,
  TriangleAlert,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuthContext } from '../../contexts/AuthContext'
import api from '@/api/axios'
import BrandLogo from './BrandLogo'
import SocialIcon, { SOCIAL_PROFILES } from '@/components/brand/SocialIcons'
import { buildIdentityLines } from '@/lib/identity'
import { destinationForUser } from '@/lib/auth-routing'

const SUPPORT_EMAIL = 'contact@medisecours.batirlepays.com'
const WHATSAPP_NUMBER = '237686487271'
const WHATSAPP_LABEL = '+237 686 487 271'
const PHONES = [
  { label: '+237 671 766 621', href: 'tel:+237671766621' },
  { label: '+237 692 752 517', href: 'tel:+237692752517' },
] as const
const MAPS_QUERY = 'Saint Jean Ingénieur Etok-Koss Simbock Yaoundé'
const MAPS_LINK = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(MAPS_QUERY)}`
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

// Glyphe officiel WhatsApp (Font Awesome Free, CC-BY 4.0).
const WHATSAPP_GLYPH =
  'M380.9 97.1C339 55.1 283.2 32 223.9 32c-73.5 0-134.3 59.2-135.3 132.8 0 23.4 6.1 46.4 17.6 66.8L32 480l152.1-39.8c21 11.4 44.3 17.4 68.2 17.4h.1c73.4 0 134.1-59.2 135.1-133.5 0-35.4-13.8-68.6-38.6-93.3zM223.9 432c-21.1 0-41.8-5.7-60-16.5l-4.3-2.6-89.7 23.4 24.1-88.3-2.8-4.5c-11.7-18.8-17.9-40.4-17.9-62.5.8-52.9 44.6-96.1 97.2-96.1 25.9 0 50.4 10.1 68.8 28.5 18.4 18.3 28.8 42.7 28.7 67.9-.8 53-44.6 96.2-97.8 96.2zm53.8-73.4c-2.9-1.4-17.2-8.5-19.9-9.5-2.7-1-4.6-1.4-6.6 1.4-2 2.9-7.6 9.5-9.3 11.4-1.7 2-3.4 2.1-6.3.7-2.9-1.4-12.2-4.5-23.2-14.3-8.6-7.6-14.4-17-16.1-19.8-1.7-2.9 0-4.5 1.3-5.9 1.3-1.3 2.9-3.4 4.3-5.1 1.4-1.7 1.9-2.9 2.9-4.8.9-2-.5-3.7-1.3-6.6-.8-2.9-6.6-15.7-9-21.5-2.4-5.7-4.8-4.9-6.6-5-1.7-.1-3.7-.1-5.6-.1-2 0-5.2.7-8 3.7-2.7 2.9-10.4 10.2-10.4 24.8 0 14.6 10.6 28.8 12.1 30.8 1.4 2 20.9 32 50.7 44.8 29.8 12.8 29.8 8.5 35.2 8 5.3-.5 17.2-7 19.6-13.8 2.4-6.8 2.4-12.6 1.7-13.8-.7-1.2-2.6-2-5.6-3.4z'

function WhatsappGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 448 512" className={className} fill="currentColor" aria-hidden="true">
      <path d={WHATSAPP_GLYPH} />
    </svg>
  )
}

type NewsletterStatus = 'idle' | 'submitting' | 'pending' | 'already_subscribed' | 'confirmed' | 'error'

export default function Footer({ compact = false }: { compact?: boolean }) {
  const { isAuthenticated, user } = useAuthContext()
  const { t, i18n } = useTranslation()
  const accountHref = user ? destinationForUser(user) : '/login'
  const currentYear = new Date().getFullYear()

  const [newsletterEmail, setNewsletterEmail] = useState('')
  const [newsletterWebsite, setNewsletterWebsite] = useState('') // honeypot anti-robots
  const [newsletterStatus, setNewsletterStatus] = useState<NewsletterStatus>('idle')
  const [newsletterError, setNewsletterError] = useState<string | null>(null)

  const identityText = useMemo(
    () => [...buildIdentityLines(t, user), '', t('visitor.contact.identityOutro')].join('\n'),
    [t, user],
  )
  const whatsappHref = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(identityText)}`

  const subscribeNewsletter = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (newsletterStatus === 'submitting') return

    const email = newsletterEmail.trim().toLowerCase()
    if (!EMAIL_PATTERN.test(email)) {
      setNewsletterStatus('error')
      setNewsletterError(t('visitor.footer.newsletterInvalidEmail'))
      return
    }

    setNewsletterStatus('submitting')
    setNewsletterError(null)

    try {
      const locale = i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'fr'
      const { data } = await api.post<{ status?: string }>('/api/newsletter/subscribe', {
        email,
        locale,
        source: 'footer',
        consent: true,
        website: newsletterWebsite,
      })
      const status = data?.status
      if (status === 'already_subscribed') setNewsletterStatus('already_subscribed')
      else if (status === 'confirmed') setNewsletterStatus('confirmed')
      else setNewsletterStatus('pending')
      setNewsletterEmail('')
    } catch (error: unknown) {
      const statusCode = (error as { response?: { status?: number; data?: { message?: string } } })?.response?.status
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message
      setNewsletterError(
        statusCode === 422 && message ? message : t('visitor.footer.newsletterErrorGeneric'),
      )
      setNewsletterStatus('error')
    }
  }

  const newsletterFeedback = () => {
    if (newsletterStatus === 'pending' || newsletterStatus === 'confirmed' || newsletterStatus === 'already_subscribed') {
      const message =
        newsletterStatus === 'pending'
          ? t('visitor.footer.newsletterPendingDesc')
          : newsletterStatus === 'confirmed'
            ? t('visitor.footer.newsletterConfirmedDesc')
            : t('visitor.footer.newsletterAlreadyDesc')
      return (
        <div className="flex items-start gap-2.5 border border-mint-200 bg-mint-50 p-3 text-mint-900 dark:border-mint-500/25 dark:bg-mint-500/10 dark:text-mint-200" role="status">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">{t('visitor.footer.newsletterSuccessTitle')}</p>
            <p className="mt-0.5 text-xs leading-5">{message}</p>
          </div>
        </div>
      )
    }
    if (newsletterStatus === 'error') {
      return (
        <p className="mt-2 flex items-start gap-2 text-[13px] font-medium leading-5 text-urgence-700 dark:text-urgence-400" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {newsletterError ?? t('visitor.footer.newsletterErrorGeneric')}
        </p>
      )
    }
    return null
  }

  /* ── Variante compacte (pages utilitaires) ─────────────────────────── */
  if (compact) {
    return (
      <footer className="w-full border-t border-[#E4E4E7] bg-[#F4F2EE] dark:border-[#353539] dark:bg-[#141415]">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-5 px-5 py-8 md:flex-row md:items-center md:justify-between">
          <div>
            <Link href="/" aria-label={t('visitor.nav.homeAria')}><BrandLogo size="sm" /></Link>
            <p className="mt-1.5 max-w-xl text-[13px] leading-6 text-[#52525b] dark:text-[#a1a1a6]">
              {t('visitor.footer.tagline')}
            </p>
          </div>
          <div className="flex flex-col gap-3 md:items-end">
            <nav className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-semibold text-[#33415C] dark:text-[#ededed]" aria-label={t('visitor.footer.linksAria')}>
              <Link href="/premiers-soins" className="hover:text-mint-700 dark:hover:text-mint-300">{t('visitor.nav.firstAid')}</Link>
              <Link href="/centres" className="hover:text-mint-700 dark:hover:text-mint-300">{t('visitor.nav.centres')}</Link>
              <Link href="/medecins" className="hover:text-mint-700 dark:hover:text-mint-300">{t('visitor.nav.doctors')}</Link>
              <Link href="/guide-utilisation" className="hover:text-mint-700 dark:hover:text-mint-300">{t('visitor.footer.guide')}</Link>
              <Link href="/faq" className="hover:text-mint-700 dark:hover:text-mint-300">{t('visitor.footer.faqItem')}</Link>
              <Link href="/sos" className="hover:text-mint-700 dark:hover:text-mint-300">{t('visitor.footer.sosItem')}</Link>
            </nav>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] font-semibold text-[#52525b] dark:text-[#a1a1a6]" aria-label={t('visitor.footer.legalAria')}>
                <Link href="/mentions-legales" className="hover:text-primary-900 dark:hover:text-white">{t('visitor.legal.mentions.title')}</Link>
                <Link href="/confidentialite" className="hover:text-primary-900 dark:hover:text-white">{t('visitor.legal.privacy.title')}</Link>
                <Link href="/conditions" className="hover:text-primary-900 dark:hover:text-white">{t('visitor.legal.terms.title')}</Link>
                <Link href="/donnees-de-sante" className="hover:text-primary-900 dark:hover:text-white">{t('visitor.legal.healthData.title')}</Link>
              </nav>
              <p className="text-[12px] font-medium text-[#71717a] dark:text-[#a1a1a6]">© {currentYear} MediSecours</p>
            </div>
          </div>
        </div>
      </footer>
    )
  }

  /* ── Variante complète ─────────────────────────────────────────────── */
  const columns: Array<{ title: string; links: Array<{ href: string; label: string }> }> = [
    {
      title: t('visitor.footer.platformTitle'),
      links: [
        { href: '/carte', label: t('visitor.footer.carteItem') },
        { href: '/sos', label: t('visitor.footer.sosItem') },
        { href: '/premiers-soins', label: t('visitor.footer.firstAidActs') },
        { href: '/maladies', label: t('visitor.footer.maladiesItem') },
        { href: '/categories', label: t('visitor.footer.medicalCategories') },
        { href: '/centres', label: t('visitor.footer.healthCentres') },
      ],
    },
    {
      title: t('visitor.footer.professionalsTitle'),
      links: [
        { href: '/medecins', label: t('visitor.footer.doctorsItem') },
        { href: '/personnels', label: t('visitor.footer.personnelItem') },
        { href: '/espace-etablissement', label: t('visitor.footer.etablissementItem') },
        { href: '/register', label: t('visitor.footer.joinUs') },
      ],
    },
    {
      title: t('visitor.footer.learnTitle'),
      links: [
        { href: '/guide-utilisation', label: t('visitor.footer.guide') },
        { href: '/faq', label: t('visitor.footer.faqItem') },
        { href: '/a-propos', label: t('visitor.footer.aboutItem') },
        { href: '/contact', label: t('visitor.search.pageContact') },
      ],
    },
    {
      title: t('visitor.footer.legalTitle'),
      links: [
        { href: '/mentions-legales', label: t('visitor.legal.mentions.title') },
        { href: '/confidentialite', label: t('visitor.legal.privacy.title') },
        { href: '/conditions', label: t('visitor.legal.terms.title') },
        { href: '/donnees-de-sante', label: t('visitor.legal.healthData.title') },
      ],
    },
  ]

  return (
    <footer className="w-full bg-[#F4F2EE] text-[#18181b] dark:bg-[#141415] dark:text-[#ededed]">
      {/* ── Bandeau SOS : déclencheur réel de la plateforme ── */}
      <div className="mx-auto w-full max-w-[1180px] px-4 pt-5 sm:px-6">
        <Link
          href="/sos"
          className="group flex flex-col gap-4 border border-urgence-200 bg-gradient-to-r from-[#FDECEA] via-[#FFF4F2] to-[#FDECEA] px-5 py-4 transition-shadow duration-200 hover:shadow-[var(--shadow-lift)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-urgence-500 sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-5 dark:border-urgence-500/30 dark:from-urgence-500/10 dark:via-urgence-500/5 dark:to-urgence-500/10"
        >
          <span className="flex items-center gap-4 sm:gap-5">
            <Siren size={34} strokeWidth={1.7} className="shrink-0 text-urgence-600 dark:text-urgence-400" aria-hidden="true" />
            <span>
              <span className="block text-[11px] font-extrabold uppercase tracking-[0.2em] text-urgence-700 dark:text-urgence-300">
                {t('visitor.footer.sosKicker')}
              </span>
              <span className="mt-1 block text-[15px] font-bold leading-6 text-primary-900 sm:text-base dark:text-white">
                {t('visitor.footer.sosTitle')}
              </span>
              <span className="mt-0.5 hidden max-w-[56ch] text-[12px] leading-5 text-primary-700 sm:block dark:text-primary-100/80">
                {t('visitor.footer.sosText')}
              </span>
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center justify-center gap-2 bg-urgence-600 px-5 py-3 text-[13px] font-bold text-white transition-colors group-hover:bg-urgence-700 sm:text-[14px]">
            {t('visitor.footer.sosCta')}
            <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </span>
        </Link>
      </div>

      {/* ── Panneau marque : navy profond, halo menthe, trait ECG ── */}
      <div className="mx-auto w-full max-w-[1180px] px-4 pt-4 sm:px-6">
        <div className="relative overflow-hidden rounded-2xl bg-[#0F2C52] px-6 py-11 text-center text-white sm:px-14 sm:py-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(52,211,153,0.20) 0%, rgba(52,211,153,0.05) 42%, transparent 70%)' }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-40 -left-36 h-96 w-96 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(70,111,153,0.42) 0%, rgba(70,111,153,0.1) 46%, transparent 72%)' }}
          />
          <svg aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-14 w-full" viewBox="0 0 1440 60" preserveAspectRatio="none">
            <path
              className="ecg-line"
              d="M0 34 H340 L362 14 L386 50 L410 6 L436 34 H560 L578 22 L596 44 L612 34 H760 L784 10 L806 54 L830 24 L852 34 H1000 L1018 26 L1036 42 L1052 34 H1210 L1234 16 L1256 48 L1280 30 L1300 34 H1440"
              fill="none"
              stroke="#34D399"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.8"
            />
          </svg>
          <h2 className="relative mx-auto max-w-4xl font-display text-3xl font-semibold leading-[1.08] tracking-[-0.03em] sm:text-5xl">
            {t('visitor.footer.ctaLine1')}
            <br />
            <span className="text-mint-300">{t('visitor.footer.ctaLine2')}</span>
          </h2>
          <p className="relative mx-auto mt-5 max-w-xl text-[15px] leading-7 text-white/78 sm:text-base">
            {t('visitor.footer.ctaDescription')}
          </p>
          <div className="relative mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:gap-4">
            <Link
              href={isAuthenticated ? accountHref : '/register'}
              className="group inline-flex min-h-[52px] items-center justify-center gap-2.5 bg-mint-400 px-7 text-[15px] font-bold text-[#0B1A33] transition-colors hover:bg-mint-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-200"
            >
              {isAuthenticated ? t('visitor.nav.myDashboard') : t('visitor.footer.createFreeAccount')}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </Link>
            <Link
              href="/carte"
              className="group inline-flex min-h-[52px] items-center justify-center gap-2.5 border border-white/25 bg-white/5 px-7 text-[15px] font-semibold text-white backdrop-blur-sm transition-colors hover:border-white/40 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-200"
            >
              <MapPin className="h-4 w-4 text-mint-300" aria-hidden="true" />
              {t('visitor.footer.findCentre')}
            </Link>
          </div>
        </div>
      </div>

      {/* ── Panneau principal : colonnes de routes, lisibles et complètes ── */}
      <div className="mx-auto w-full max-w-[1180px] px-4 py-4 sm:px-6 sm:py-5">
        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-6 shadow-[var(--shadow-card)] sm:p-9 dark:border-[#353539] dark:bg-[#19191b]">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-12 lg:gap-8">
            {/* Marque + lettre santé */}
            <div className="lg:col-span-3">
              <Link href="/" aria-label={t('visitor.nav.homeAria')} className="inline-block transition-opacity hover:opacity-85">
                <BrandLogo size="md" />
              </Link>
              <p className="mt-3 max-w-[36ch] text-[13px] leading-6 text-[#33415C] dark:text-[#e4e4e7]">
                {t('visitor.footer.tagline')}
              </p>

              <form className="mt-6" onSubmit={subscribeNewsletter} noValidate>
                <label htmlFor="footer-newsletter-email" className="text-[13px] font-bold leading-6 text-[#0F2C52] dark:text-white">
                  {t('visitor.footer.newsletterTitle')}
                </label>
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label htmlFor="footer-newsletter-website">Website</label>
                  <input
                    id="footer-newsletter-website"
                    type="text"
                    value={newsletterWebsite}
                    onChange={(event) => setNewsletterWebsite(event.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                  />
                </div>
                <div className="mt-2.5 flex min-w-0 items-stretch">
                  <label htmlFor="footer-newsletter-email" className="sr-only">{t('visitor.footer.newsletterPlaceholder')}</label>
                  <input
                    id="footer-newsletter-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    inputMode="email"
                    maxLength={180}
                    disabled={newsletterStatus === 'submitting'}
                    placeholder={t('visitor.footer.newsletterPlaceholder')}
                    value={newsletterEmail}
                    onChange={(event) => {
                      setNewsletterEmail(event.target.value)
                      if (newsletterStatus === 'error') {
                        setNewsletterStatus('idle')
                        setNewsletterError(null)
                      }
                    }}
                    className="h-11 min-w-0 flex-1 border border-[#E4E4E7] bg-white px-3.5 text-[14px] text-[#18181b] outline-none transition-shadow placeholder:text-[#a1a1aa] focus:border-[#0F2C52] focus:ring-2 focus:ring-[#0F2C52]/15 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={newsletterStatus === 'submitting'}
                    className="inline-flex h-11 shrink-0 items-center gap-2 bg-[#0F2C52] px-4 text-[14px] font-bold text-white transition-colors hover:bg-[#0B1A33] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-mint-400 dark:text-[#0F2C52] dark:hover:bg-mint-300"
                  >
                    {newsletterStatus === 'submitting'
                      ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      : <Send className="h-4 w-4" aria-hidden="true" />}
                    <span className="hidden sm:inline">
                      {newsletterStatus === 'submitting' ? t('visitor.footer.newsletterSending') : t('visitor.footer.newsletterSubmit')}
                    </span>
                  </button>
                </div>
                <div className="mt-2">{newsletterFeedback()}</div>
                <p className="mt-1.5 text-[11px] leading-4 text-[#71717a] dark:text-[#a1a1a6]">
                  {t('visitor.footer.newsletterConsent')}{' '}
                  <Link href="/confidentialite" className="font-semibold underline underline-offset-2 hover:text-primary-900 dark:hover:text-white">
                    {t('visitor.legal.privacy.title')}
                  </Link>
                </p>
              </form>
            </div>

            {/* Colonnes de routes */}
            {columns.map((column) => (
              <nav key={column.title} className="lg:col-span-2" aria-label={column.title}>
                <h3 className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#0F2C52] dark:text-mint-300">
                  {column.title}
                </h3>
                <ul className="mt-3.5 space-y-2.5">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="text-[14px] leading-6 text-[#33415C] underline-offset-4 transition-colors hover:text-[#0F2C52] hover:underline hover:decoration-mint-400 hover:decoration-2 dark:text-[#e4e4e7] dark:hover:text-white"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}

            {/* Contact complet — tout est cliquable */}
            <div className="lg:col-span-3 md:col-span-2">
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#0F2C52] dark:text-mint-300">
                {t('visitor.footer.contactTitle')}
              </h3>
              <ul className="mt-3.5 space-y-3.5 text-[14px] leading-6 text-[#33415C] dark:text-[#e4e4e7]">
                <li>
                  <a
                    href={MAPS_LINK}
                    target="_blank"
                    rel="noreferrer"
                    className="group inline-flex items-start gap-2.5 underline-offset-4 transition-colors hover:text-[#0F2C52] dark:hover:text-white"
                  >
                    <MapPin size={17} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#0F2C52] dark:text-mint-300" aria-hidden="true" />
                    <span>
                      Saint Jean Ingénieur, Etok-Koss — Simbock, Yaoundé
                      <span className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold text-mint-700 dark:text-mint-300">
                        {t('visitor.contact.channelsAddressCta')}
                        <ArrowUpRight size={12} aria-hidden="true" />
                      </span>
                    </span>
                  </a>
                </li>
                <li>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="inline-flex items-start gap-2.5 break-all underline-offset-4 transition-colors hover:text-[#0F2C52] dark:hover:text-white"
                  >
                    <Mail size={17} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#0F2C52] dark:text-mint-300" aria-hidden="true" />
                    {SUPPORT_EMAIL}
                  </a>
                </li>
                <li>
                  <span className="flex items-start gap-2.5">
                    <Phone size={17} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#0F2C52] dark:text-mint-300" aria-hidden="true" />
                    <span className="flex flex-wrap items-center gap-x-2">
                      {PHONES.map((phone, index) => (
                        <span key={phone.href} className="inline-flex items-center gap-2">
                          {index > 0 ? <span aria-hidden="true" className="text-[#cbd5e1] dark:text-white/30">|</span> : null}
                          <a
                            href={phone.href}
                            className="tabular-nums underline-offset-4 transition-colors hover:text-[#0F2C52] hover:underline dark:hover:text-white"
                          >
                            {phone.label}
                          </a>
                        </span>
                      ))}
                    </span>
                  </span>
                </li>
                <li>
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={t('dashboardFooter.whatsappAria', { phone: WHATSAPP_LABEL })}
                    className="inline-flex items-start gap-2.5 underline-offset-4 transition-colors hover:text-[#0F2C52] dark:hover:text-white"
                  >
                    <WhatsappGlyph className="mt-0.5 h-[17px] w-[17px] shrink-0 text-[#25D366]" />
                    <span>
                      WhatsApp : <span className="tabular-nums">{WHATSAPP_LABEL}</span>
                    </span>
                  </a>
                </li>
              </ul>
            </div>
          </div>

          {/* ── Réseaux sociaux : icônes officielles, aucun cadre ── */}
          <div className="mt-8 flex flex-col gap-4 border-t border-[#EDEFF3] pt-6 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
            <div>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#0F2C52] dark:text-mint-300">
                {t('visitor.footer.socialTitle')}
              </h3>
              <p className="mt-1 font-mono text-[12px] tracking-wide text-[#71717a] dark:text-[#a1a1a6]">
                @{t('visitor.footer.socialHandle')}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {SOCIAL_PROFILES.map((profile) => (
                <a
                  key={profile.network}
                  href={profile.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t('visitor.contact.socialOpenAria', { network: profile.label })}
                  title={profile.label}
                  className="rounded-xl transition-transform duration-200 hover:-translate-y-0.5 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-500"
                >
                  <SocialIcon network={profile.network} />
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Barre légale ── */}
      <div className="border-t border-[#E4E4E7] dark:border-[#353539]">
        <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-[12px] font-medium leading-5 text-[#52525b] dark:text-[#a1a1a6]">
            © {currentYear} MediSecours · {t('visitor.footer.editorLine')} {t('visitor.footer.rightsReserved')}
          </p>
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] font-semibold" aria-label={t('visitor.footer.legalAria')}>
            {[
              { href: '/mentions-legales', label: t('visitor.legal.mentions.title') },
              { href: '/confidentialite', label: t('visitor.legal.privacy.title') },
              { href: '/conditions', label: t('visitor.legal.terms.title') },
              { href: '/donnees-de-sante', label: t('visitor.legal.healthData.title') },
              { href: '/contact', label: t('visitor.search.pageContact') },
            ].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-[#52525b] transition-colors hover:text-[#0F2C52] dark:text-[#a1a1a6] dark:hover:text-white"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  )
}
