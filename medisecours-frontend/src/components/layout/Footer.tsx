'use client'

import { FormEvent, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Send,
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
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

// Glyphe officiel WhatsApp (Simple Icons, CC0).
const WHATSAPP_GLYPH =
  'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z'

function WhatsappGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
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
    () => [...buildIdentityLines(t, user), '', t('dashboardFooter.whatsappOutro')].join('\n'),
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
        <div className="flex items-start gap-2.5 border border-mint-200 bg-mint-50 p-2.5 text-mint-900 dark:border-mint-500/25 dark:bg-mint-500/10 dark:text-mint-200" role="status">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">{t('visitor.footer.newsletterSuccessTitle')}</p>
            <p className="mt-0.5 text-xs leading-4">{message}</p>
          </div>
        </div>
      )
    }
    if (newsletterStatus === 'error') {
      return (
        <p className="mt-1.5 flex items-start gap-2 text-[12px] font-medium leading-5 text-urgence-700 dark:text-urgence-400" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {newsletterError ?? t('visitor.footer.newsletterErrorGeneric')}
        </p>
      )
    }
    return null
  }

  /* ── Variante compacte (pages utilitaires) ───────────────────── */
  if (compact) {
    return (
      <footer className="w-full bg-[#F4F2EE] text-[#18181b] dark:bg-[#141415] dark:text-[#ededed]">
        <div className="flex w-full flex-col gap-5 px-5 py-7 md:flex-row md:items-center md:justify-between">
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
              <Link href="/a-propos#equipe" className="hover:text-mint-700 dark:hover:text-mint-300">{t('visitor.footer.teamItem')}</Link>
              <Link href="/sos" className="hover:text-mint-700 dark:hover:text-mint-300">{t('visitor.footer.sosItem')}</Link>
            </nav>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
              <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] font-semibold text-[#52525b] dark:text-[#a1a1a6]" aria-label={t('visitor.footer.legalAria')}>
                <Link href="/mentions-legales" className="hover:text-primary-900 dark:hover:text-white">{t('visitor.legal.mentions.title')}</Link>
                <Link href="/confidentialite" className="hover:text-primary-900 dark:hover:text-white">{t('visitor.legal.privacy.title')}</Link>
                <Link href="/conditions" className="hover:text-primary-900 dark:hover:text-white">{t('visitor.legal.terms.title')}</Link>
                <Link href="/donnees-de-sante" className="hover:text-primary-900 dark:hover:text-white">{t('visitor.legal.healthData.title')}</Link>
              </nav>
              <p className="text-[12px] font-medium text-[#71717a] dark:text-[#a1a1a6]">© {currentYear} MediSecours+</p>
            </div>
          </div>
        </div>
      </footer>
    )
  }

  /* ── Variante complète ─────────────────────────────────────────── */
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
        { href: '/a-propos#equipe', label: t('visitor.footer.teamItem') },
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
    <footer className="w-full">
      {/* ═══ Section 1 · CTA (navy plein écran) ═══ */}
      <section className="relative isolate overflow-hidden bg-[#0F2C52] px-5 py-7 text-center text-white sm:py-10">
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
        <svg aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 block h-12 w-full" viewBox="0 0 1440 60" preserveAspectRatio="none">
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
        <div className="relative mx-auto w-full max-w-4xl">
          <h2 className="mx-auto w-full max-w-max text-balance font-display text-[1.4rem] font-semibold leading-[1.18] tracking-[-0.03em] text-white sm:text-4xl lg:text-5xl">
            {t('visitor.footer.ctaLine1')}
            <br />
            <span className="text-mint-300">{t('visitor.footer.ctaLine2')}</span>
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-[14px] leading-6 text-white/78 sm:text-[15px] sm:leading-7">
            {t('visitor.footer.ctaDescription')}
          </p>
          <div className="mt-6 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:gap-4">
            <Link
              href={isAuthenticated ? accountHref : '/register'}
              className="group inline-flex min-h-[48px] items-center justify-center gap-2.5 bg-mint-400 px-6 text-[15px] font-bold text-[#0B1A33] transition-colors hover:bg-mint-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-200 sm:min-h-[52px] sm:px-7"
            >
              {isAuthenticated ? t('visitor.nav.myDashboard') : t('visitor.footer.createFreeAccount')}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </Link>
            <Link
              href="/carte"
              className="inline-flex min-h-[48px] items-center justify-center gap-2.5 border border-white/25 bg-white/5 px-6 text-[15px] font-semibold text-white transition-colors hover:border-white/40 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-200 sm:min-h-[52px] sm:px-7"
            >
              <MapPin className="h-4 w-4 text-mint-300" aria-hidden="true" />
              {t('visitor.footer.findCentre')}
            </Link>
          </div>
        </div>
      </section>

      {/* ═══ Section 2 · Menus (ivoire, une seule ligne sur desktop) ═══ */}
      <section className="bg-[#F4F2EE] text-[#18181b] dark:bg-[#141415] dark:text-[#ededed]">
        <nav className="grid w-full grid-cols-2 gap-x-6 gap-y-6 px-5 py-6 sm:py-7 lg:grid-cols-[1.2fr_0.95fr_0.95fr_0.95fr_0.95fr_1.3fr] lg:gap-5" aria-label={t('visitor.footer.linksAria')}>
          {/* Marque */}
          <div className="col-span-2 lg:col-span-1">
            <Link href="/" aria-label={t('visitor.nav.homeAria')} className="inline-block transition-opacity hover:opacity-85">
              <BrandLogo size="md" />
            </Link>
            <p className="mt-2 w-full text-justify text-[13px] leading-5 text-[#33415C] lg:max-w-[36ch] lg:text-left dark:text-[#e4e4e7]">
              {t('visitor.footer.tagline')}
            </p>
          </div>

          {/* Colonnes de liens */}
          {columns.map((column) => (
            <div key={column.title}>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#0F2C52] dark:text-mint-300">
                {column.title}
              </h3>
              <ul className="mt-2 space-y-1">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-[13px] leading-6 text-[#33415C] transition-colors hover:text-[#0F2C52] hover:underline hover:decoration-mint-400 hover:decoration-2 dark:text-[#e4e4e7] dark:hover:text-white"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Contact — tout cliquable */}
          <div className="col-span-2 lg:col-span-1">
            <h3 className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#0F2C52] dark:text-mint-300">
              {t('visitor.footer.contactTitle')}
            </h3>
            <ul className="mt-2 grid gap-2 text-[13px] leading-6 text-[#33415C] sm:grid-cols-2 lg:grid-cols-1 dark:text-[#e4e4e7]">
              <li>
                <span className="flex items-start gap-2.5">
                  <MapPin size={17} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#0F2C52] dark:text-mint-300" aria-hidden="true" />
                  <span>
                    {t('visitor.footer.physicalAddressLabel')} {t('visitor.contact.heroMetaAddress')}
                  </span>
                </span>
              </li>
              <li>
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="inline-flex min-w-0 max-w-full items-start gap-2.5 transition-colors hover:text-[#0F2C52] dark:hover:text-white"
                >
                  <Mail size={17} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#0F2C52] dark:text-mint-300" aria-hidden="true" />
                  <span className="min-w-0 break-all">{SUPPORT_EMAIL}</span>
                </a>
              </li>
              <li>
                <span className="flex items-start gap-2.5">
                  <Phone size={17} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#0F2C52] dark:text-mint-300" aria-hidden="true" />
                  <span className="flex flex-wrap items-center gap-x-2">
                    {PHONES.map((phone, index) => (
                      <span key={phone.href} className="inline-flex items-center gap-2">
                        {index > 0 ? <span aria-hidden="true" className="text-[#cbd5e1] dark:text-white/30">|</span> : null}
                        <a href={phone.href} className="tabular-nums transition-colors hover:text-[#0F2C52] dark:hover:text-white">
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
                  className="inline-flex items-start gap-2.5 transition-colors hover:text-[#0F2C52] dark:hover:text-white"
                >
                  <WhatsappGlyph className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#25D366]" />
                  WhatsApp : <span className="tabular-nums">{WHATSAPP_LABEL}</span>
                </a>
              </li>
            </ul>
          </div>
        </nav>
      </section>

      {/* ═══ Section 3 · Newsletter + réseaux (pleine largeur) ═══ */}
      <section className="bg-[#ECE9E3] dark:bg-[#1A1A1C]">
        <div className="flex w-full flex-col items-center gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          {/* Newsletter */}
          <div className="w-full max-w-xl text-justify sm:text-center lg:text-left">
            <h3 className="text-[13px] font-extrabold uppercase tracking-[0.16em] text-[#0F2C52] dark:text-mint-300">
              {t('visitor.footer.newsletterTitle')}
            </h3>
            <form className="mt-1.5" onSubmit={subscribeNewsletter} noValidate>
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
              <div className="flex min-w-0 items-stretch">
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
                  className="h-10 min-w-0 flex-1 border border-[#D8D3C9] bg-white px-3.5 text-[14px] text-[#18181b] outline-none transition-shadow placeholder:text-[#a1a1aa] focus:border-[#0F2C52] focus:ring-2 focus:ring-[#0F2C52]/15 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={newsletterStatus === 'submitting'}
                  className="inline-flex h-10 shrink-0 items-center gap-2 bg-[#0F2C52] px-4 text-[14px] font-bold text-white transition-colors hover:bg-[#0B1A33] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-mint-400 dark:text-[#0F2C52] dark:hover:bg-mint-300"
                >
                  {newsletterStatus === 'submitting'
                    ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    : <Send className="h-4 w-4" aria-hidden="true" />}
                  <span className="hidden sm:inline">
                    {newsletterStatus === 'submitting' ? t('visitor.footer.newsletterSending') : t('visitor.footer.newsletterSubmit')}
                  </span>
                </button>
              </div>
              <div className="mt-1.5">{newsletterFeedback()}</div>
              <p className="mt-1 text-[11px] leading-4 text-[#6f6f75] dark:text-[#a1a1a6]">
                {t('visitor.footer.newsletterConsent')}{' '}
                <Link href="/confidentialite" className="font-semibold underline underline-offset-2 hover:text-primary-900 dark:hover:text-white">
                  {t('visitor.legal.privacy.title')}
                </Link>
              </p>
            </form>
          </div>

          {/* Réseaux sociaux */}
          <div className="flex flex-col items-center gap-2 lg:items-end">
            <h3 className="text-[13px] font-extrabold uppercase tracking-[0.16em] text-[#0F2C52] dark:text-mint-300 lg:text-right">
              {t('visitor.footer.socialTitle')}
            </h3>
            <div className="flex items-center gap-2.5">
              {SOCIAL_PROFILES.map((profile) => (
                <a
                  key={profile.network}
                  href={profile.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t('visitor.contact.socialOpenAria', { network: profile.label })}
                  title={profile.label}
                  className="group rounded-md transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-500"
                >
                  <SocialIcon network={profile.network} className="h-6 w-6" />
                </a>
              ))}
            </div>
            <p className="font-mono text-[11px] tracking-wide text-[#6f6f75] dark:text-[#a1a1a6] lg:text-right">
              @{t('visitor.footer.socialHandle')}
            </p>
          </div>
        </div>
      </section>

      {/* ═══ Section 4 · Copyright + liens légaux (pleine largeur) ═══ */}
      <section className="bg-[#F4F2EE] dark:bg-[#141415]">
        <div className="flex w-full flex-col items-center justify-between gap-2 border-t border-[#E4E4E7] px-5 py-3 text-center dark:border-white/10 lg:flex-row lg:text-left">
          <p className="text-[12px] font-medium leading-5 text-[#52525b] dark:text-[#a1a1a6]">
            © {currentYear} MediSecours+ · {t('visitor.footer.rightsReserved')}
          </p>
          <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12px] font-semibold" aria-label={t('visitor.footer.legalAria')}>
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
      </section>
    </footer>
  )
}
