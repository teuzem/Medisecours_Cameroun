'use client'

import Link from 'next/link'
import { ArrowRight, MapPin, Phone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuthContext } from '../../contexts/AuthContext'
import { emergencyCallHref, EMERGENCY_NUMBER } from '../../config/firstAid'
import BrandLogo from './BrandLogo'
import { destinationForUser } from '@/lib/auth-routing'

export default function Footer({ compact = false }: { compact?: boolean }) {
  const { isAuthenticated, user } = useAuthContext()
  const { t } = useTranslation()
  const accountHref = user ? destinationForUser(user) : '/login'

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
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-primary-500 dark:text-primary-200" aria-label={t('visitor.footer.linksAria')}>
            <Link href="/premiers-soins" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.nav.firstAid')}</Link>
            <Link href="/centres" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.nav.centres')}</Link>
            <Link href="/medecins" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.nav.doctors')}</Link>
            <Link href="/guide-utilisation" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.guide')}</Link>
            <Link href="/sos" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.footer.sosItem')}</Link>
            <Link href="/confidentialite" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.legal.privacy.title')}</Link>
            <Link href="/mentions-legales" className="hover:text-mint-600 dark:hover:text-mint-400">{t('visitor.legal.mentions.title')}</Link>
          </nav>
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
              <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
            </Link>

            <Link
              href="/centres"
              className="group inline-flex min-h-12 min-w-0 items-center justify-center gap-2.5 border-2 border-primary-500 bg-white px-5 py-3 text-sm font-semibold text-primary-500 transition-colors hover:bg-primary-50 sm:px-8 sm:py-4 dark:border-white/25 dark:bg-transparent dark:text-white dark:hover:bg-white/10"
            >
              <MapPin className="h-4 w-4 shrink-0 text-mint-600 dark:text-mint-400" />
              <span className="min-w-0 break-words">{t('visitor.footer.findCentre')}</span>
            </Link>
          </div>
        </div>

        {/* --- BOTTOM SECTION: Newsletter & Links --- */}
        <div className="mb-12 flex min-w-0 flex-col gap-10 sm:mb-16 sm:gap-12 xl:flex-row xl:gap-32">
           {/* Left Column: Logo + Newsletter */}
           <div className="w-full min-w-0 xl:w-[380px] xl:shrink-0">
             {/* Logo */}
             <Link
               href="/"
               className="mb-8 inline-flex h-[88px] w-[232px] items-center"
               aria-label={t('visitor.nav.homeAria')}
             >
                  <BrandLogo size="lg" />
             </Link>
             
             <p className="text-sm leading-relaxed text-primary-400 dark:text-primary-200">
               {t('visitor.footer.tagline')}
             </p>
           </div>

            {/* Right Columns: Links */}
           <div className="grid min-w-0 flex-1 grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
               {/* Solution */}
               <div>
                 <h4 className="text-sm font-medium text-primary-500 dark:text-white mb-6">{t('visitor.footer.servicesTitle')}</h4>
                 <ul className="space-y-4 text-sm text-primary-400 dark:text-primary-200">
                   <li><Link href="/carte" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.carteItem')}</Link></li>
                    <li><Link href="/sos" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.sosItem')}</Link></li>
                   <li><Link href="/premiers-soins" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.firstAidActs')}</Link></li>
                   <li><Link href="/maladies" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.maladiesItem')}</Link></li>
                   <li><Link href="/centres" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.healthCentres')}</Link></li>
                 </ul>
               </div>

               {/* Professionnels */}
               <div>
                 <h4 className="text-sm font-medium text-primary-500 dark:text-white mb-6">{t('visitor.footer.professionalsTitle')}</h4>
                 <ul className="space-y-4 text-sm text-primary-400 dark:text-primary-200">
                   <li><Link href="/medecins" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.doctorsItem')}</Link></li>
                   <li><Link href="/personnel" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.personnelItem')}</Link></li>
                   <li><Link href="/espace-etablissement" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.etablissementItem')}</Link></li>
                   <li><Link href="/login" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.nav.login')}</Link></li>
                 </ul>
               </div>

               {/* Apprendre */}
               <div>
                 <h4 className="text-sm font-medium text-primary-500 dark:text-white mb-6">{t('visitor.footer.learnTitle')}</h4>
                  <ul className="space-y-4 text-sm text-primary-400 dark:text-primary-200">
                    <li><Link href="/maladies" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.medicalCategories')}</Link></li>
                    <li><Link href="/guide-utilisation" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.footer.guide')}</Link></li>
                    <li><Link href="/mentions-legales" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.legal.mentions.title')}</Link></li>
                    <li><Link href="/confidentialite" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.legal.privacy.title')}</Link></li>
                    <li><Link href="/conditions" className="hover:text-mint-600 dark:hover:text-mint-400 transition-colors">{t('visitor.legal.terms.title')}</Link></li>
                  </ul>
               </div>

               {/* Contact */}
               <div>
                 <h4 className="text-sm font-medium text-primary-500 dark:text-white mb-6">{t('visitor.footer.contactTitle')}</h4>
                 <ul className="space-y-4 text-sm text-primary-400 dark:text-primary-200">
                   <li>{t('visitor.footer.contactLine')}</li>
                   <li>
                     <a
                       href={emergencyCallHref()}
                       className="inline-flex items-center gap-2 font-semibold text-urgence-600 transition-colors hover:text-urgence-700 dark:text-urgence-400 dark:hover:text-urgence-300"
                     >
                       <Phone className="h-4 w-4" aria-hidden="true" />
                       {t('visitor.footer.emergencyItem', { number: EMERGENCY_NUMBER })}
                     </a>
                   </li>
                 </ul>
               </div>
           </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-8 border-t border-primary-500/20 dark:border-white/10 text-center">
           <p className="text-xs font-medium text-primary-400 dark:text-primary-200">
             © {new Date().getFullYear()} MediSecours+, {t('visitor.footer.rightsReserved')}
           </p>
        </div>

      </div>
    </footer>
  )
}
