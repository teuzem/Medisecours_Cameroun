'use client'

import { FormEvent, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, CheckCircle2, Loader2, Mail, MapPin, Send, Siren, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuthContext } from '../../contexts/AuthContext'
import api from '@/api/axios'
import BrandLogo from './BrandLogo'
import { destinationForUser } from '@/lib/auth-routing'

const SUPPORT_EMAIL = 'contact@medisecours.batirlepays.com'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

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
      const status = (error as { response?: { status?: number; data?: { message?: string } } })?.response?.status
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message
      setNewsletterError(
        status === 422 && message
          ? message
          : t('visitor.footer.newsletterErrorGeneric'),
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
        <p className="mt-2 flex items-start gap-2 text-xs font-medium leading-5 text-urgence-700 dark:text-urgence-400" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {newsletterError ?? t('visitor.footer.newsletterErrorGeneric')}
        </p>
      )
    }
    return null
  }

  const legalLinks = (
    <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold" aria-label={t('visitor.footer.legalAria')}>
      <Link href="/mentions-legales" className="text-primary-500 transition-colors hover:text-mint-600 dark:text-primary-200 dark:hover:text-mint-400">{t('visitor.legal.mentions.title')}</Link>
      <Link href="/confidentialite" className="text-primary-500 transition-colors hover:text-mint-600 dark:text-primary-200 dark:hover:text-mint-400">{t('visitor.legal.privacy.title')}</Link>
      <Link href="/conditions" className="text-primary-500 transition-colors hover:text-mint-600 dark:text-primary-200 dark:hover:text-mint-400">{t('visitor.legal.terms.title')}</Link>
      <Link href="/donnees-de-sante" className="text-primary-500 transition-colors hover:text-mint-600 dark:text-primary-200 dark:hover:text-mint-400">{t('visitor.legal.healthData.title')}</Link>
      <Link href="/contact" className="text-primary-500 transition-colors hover:text-mint-600 dark:text-primary-200 dark:hover:text-mint-400">{t('visitor.search.pageContact')}</Link>
    </nav>
  )

  const copyright = (
    <p className="text-xs font-medium text-primary-400 dark:text-primary-200">
      © {currentYear} MediSecours - {t('visitor.footer.editorLine')} {t('visitor.footer.rightsReserved')}
    </p>
  )

  if (compact) {
    return (
      <footer className="w-full border-t border-[#deddda] bg-[#f4f2ee] dark:border-[#344252] dark:bg-[#0e1823]">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-5 px-5 py-8 md:flex-row md:items-center md:justify-between">
          <div>
            <Link href="/" aria-label={t('visitor.nav.homeAria')}><BrandLogo size="sm" /></Link>
            <p className="mt-1 max-w-xl text-xs leading-5 text-primary-400 dark:text-primary-200">
              {t('visitor.footer.tagline')}
            </p>
          </div>
          <div className="flex flex-col gap-3 md:items-end">
            <nav className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-primary-500 dark:text-primary-200" aria-label={t('visitor.footer.linksAria')}>
              <Link href="/premiers-soins" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.nav.firstAid')}</Link>
              <Link href="/centres" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.nav.centres')}</Link>
              <Link href="/medecins" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.nav.doctors')}</Link>
              <Link href="/guide-utilisation" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.guide')}</Link>
              <Link href="/faq" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.faqItem')}</Link>
              <Link href="/sos" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.sosItem')}</Link>
            </nav>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {legalLinks}
              {copyright}
            </div>
          </div>
        </div>
      </footer>
    )
  }

  return (
    <footer className="mt-10 w-full min-w-0 overflow-x-clip border-t border-primary-500/20 bg-white dark:border-white/10 dark:bg-primary-900">
      <div className="mx-auto w-full max-w-[1180px] min-w-0 px-5 py-10 sm:py-16 lg:py-20">

        {/* --- TOP SECTION: Main CTA --- */}
        <div className="mb-12 min-w-0 border-b border-primary-500/20 pb-12 text-center dark:border-white/10 sm:mb-16 sm:pb-16">
          <h2 className="mb-5 min-w-0 break-words font-display text-2xl font-semibold leading-tight text-primary-500 sm:mb-6 sm:text-4xl lg:text-5xl dark:text-white">
            {t('visitor.footer.ctaLine1')}
            <br />
            <span className="break-words text-mint-600 dark:text-mint-400">
              {t('visitor.footer.ctaLine2')}
            </span>
          </h2>

          <p className="mx-auto mb-8 max-w-2xl break-words text-sm leading-relaxed text-primary-400 sm:mb-10 sm:text-lg dark:text-primary-200">
            {t('visitor.footer.ctaDescription')}
          </p>

          <div className="flex min-w-0 flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:gap-4">
            <Link
              href={isAuthenticated ? accountHref : '/register'}
              className="group inline-flex min-h-12 min-w-0 items-center justify-center gap-2.5 bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-600 sm:px-8 sm:py-4 dark:bg-mint-500 dark:text-primary-900 dark:hover:bg-mint-400"
            >
              <span className="min-w-0 break-words">{isAuthenticated ? t('visitor.nav.myDashboard') : t('visitor.footer.createFreeAccount')}</span>
              <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </Link>

            <Link
              href="/centres"
              className="group inline-flex min-h-12 min-w-0 items-center justify-center gap-2.5 border-2 border-primary-500 bg-white px-5 py-3 text-sm font-semibold text-primary-500 transition-colors hover:bg-primary-50 sm:px-8 sm:py-4 dark:border-white/25 dark:bg-transparent dark:text-white dark:hover:bg-white/10"
            >
              <MapPin className="h-4 w-4 shrink-0 text-mint-600 dark:text-mint-400" aria-hidden="true" />
              <span className="min-w-0 break-words">{t('visitor.footer.findCentre')}</span>
            </Link>
          </div>
        </div>

        {/* --- BOTTOM SECTION: Newsletter & Links --- */}
        <div className="mb-10 flex min-w-0 flex-col gap-10 sm:mb-14 sm:gap-12 xl:flex-row xl:gap-24">
           {/* Left Column: Logo + Newsletter */}
           <div className="w-full min-w-0 xl:w-[380px] xl:shrink-0">
             <Link
               href="/"
               className="mb-6 inline-flex h-[88px] w-[232px] items-center"
               aria-label={t('visitor.nav.homeAria')}
             >
                 <BrandLogo size="lg" />
             </Link>

             <p className="text-sm leading-relaxed text-primary-400 dark:text-primary-200">
               {t('visitor.footer.tagline')}
             </p>

             {/* Newsletter - double opt-in réel via /api/newsletter/subscribe */}
             <form className="mt-8" onSubmit={subscribeNewsletter} noValidate>
               <label htmlFor="footer-newsletter-email" className="text-sm font-semibold text-primary-500 dark:text-white">
                 {t('visitor.footer.newsletterTitle')}
               </label>

               {/* Honeypot : invisible pour les humains, appâté pour les robots */}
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

               <div className="mt-3 flex min-w-0 items-stretch">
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
                   className="h-11 min-w-0 flex-1 border border-primary-500/30 bg-white px-3 text-sm text-primary-900 outline-none transition-colors placeholder:text-primary-400 focus:border-primary-500 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-primary-300"
                 />
                 <button
                   type="submit"
                   disabled={newsletterStatus === 'submitting'}
                   className="inline-flex h-11 shrink-0 items-center gap-2 border border-primary-500 bg-primary-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-70 dark:border-mint-500 dark:bg-mint-500 dark:text-primary-900 dark:hover:bg-mint-400"
                 >
                   {newsletterStatus === 'submitting'
                     ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                     : <Send className="h-4 w-4" aria-hidden="true" />}
                   <span className="hidden sm:inline">
                     {newsletterStatus === 'submitting' ? t('visitor.footer.newsletterSending') : t('visitor.footer.newsletterSubmit')}
                   </span>
                 </button>
               </div>

               <div aria-live="polite" className="mt-2 min-h-0">{newsletterFeedback()}</div>

               <p className="mt-2 text-[11px] leading-4 text-primary-400 dark:text-primary-300">
                 {t('visitor.footer.newsletterConsent')}{' '}
                 <Link href="/confidentialite" className="font-semibold text-primary-500 underline underline-offset-2 hover:text-mint-600 dark:text-primary-100 dark:hover:text-mint-400">
                   {t('visitor.legal.privacy.title')}
                 </Link>
               </p>
             </form>
           </div>

            {/* Right Columns: Links */}
           <div className="grid min-w-0 flex-1 grid-cols-2 gap-8 sm:grid-cols-2 lg:grid-cols-4">
               {/* Solution */}
               <div>
                 <h3 className="mb-5 text-sm font-semibold text-primary-500 dark:text-white">{t('visitor.footer.servicesTitle')}</h3>
                 <ul className="space-y-3.5 text-sm text-primary-400 dark:text-primary-200">
                   <li><Link href="/carte" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.carteItem')}</Link></li>
                    <li><Link href="/sos" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.sosItem')}</Link></li>
                   <li><Link href="/premiers-soins" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.firstAidActs')}</Link></li>
                   <li><Link href="/maladies" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.maladiesItem')}</Link></li>
                   <li><Link href="/centres" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.healthCentres')}</Link></li>
                 </ul>
               </div>

               {/* Professionnels */}
               <div>
                 <h3 className="mb-5 text-sm font-semibold text-primary-500 dark:text-white">{t('visitor.footer.professionalsTitle')}</h3>
                 <ul className="space-y-3.5 text-sm text-primary-400 dark:text-primary-200">
                   <li><Link href="/medecins" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.doctorsItem')}</Link></li>
                   <li><Link href="/personnels" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.personnelItem')}</Link></li>
                   <li><Link href="/espace-etablissement" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.etablissementItem')}</Link></li>
                   <li><Link href="/register" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.joinUs')}</Link></li>
                 </ul>
               </div>

               {/* Découvrir */}
               <div>
                 <h3 className="mb-5 text-sm font-semibold text-primary-500 dark:text-white">{t('visitor.footer.learnTitle')}</h3>
                  <ul className="space-y-3.5 text-sm text-primary-400 dark:text-primary-200">
                    <li><Link href="/categories" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.medicalCategories')}</Link></li>
                    <li><Link href="/guide-utilisation" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.guide')}</Link></li>
                    <li><Link href="/faq" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.faqItem')}</Link></li>
                    <li><Link href="/a-propos" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.aboutItem')}</Link></li>
                    <li><Link href="/contact" className="transition-colors hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.search.pageContact')}</Link></li>
                  </ul>
               </div>

               {/* Contact */}
               <div>
                 <h3 className="mb-5 text-sm font-semibold text-primary-500 dark:text-white">{t('visitor.footer.contactTitle')}</h3>
                 <ul className="space-y-3.5 text-sm text-primary-400 dark:text-primary-200">
                   <li className="flex items-start gap-2">
                     <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                     <span>{t('visitor.footer.addressLine')}</span>
                   </li>
                   <li>
                     <a href={`mailto:${SUPPORT_EMAIL}`} className="inline-flex items-start gap-2 break-all transition-colors hover:text-mint-600 dark:hover:text-mint-400">
                       <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                       <span>{SUPPORT_EMAIL}</span>
                     </a>
                   </li>
                   <li>
                     <Link
                       href="/sos"
                       className="inline-flex items-center gap-2 font-semibold text-urgence-600 transition-colors hover:text-urgence-700 dark:text-urgence-400 dark:hover:text-urgence-300"
                     >
                       <Siren className="h-4 w-4 shrink-0" aria-hidden="true" />
                       {t('visitor.footer.sosItem')}
                     </Link>
                   </li>
                 </ul>
               </div>
           </div>
        </div>

        {/* Bottom bar: copyright + legal */}
        <div className="flex flex-col items-center justify-between gap-4 border-t border-primary-500/20 pt-6 dark:border-white/10 md:flex-row">
          {copyright}
          {legalLinks}
        </div>

      </div>
    </footer>
  )
}
