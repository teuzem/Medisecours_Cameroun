'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, Menu } from 'lucide-react'
import { SWRConfig } from 'swr'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import LoadingSpinner from '../../components/ui/LoadingSpinner'
import MedecinSidebar from '../../components/medecin/MedecinSidebar'
import MedecinHeader from '../../components/medecin/MedecinHeader'
import CallProvider from '../../components/messages/CallProvider'
import { NotificationProvider, useNotification } from '../../contexts/NotificationContext'
import { swrConfig } from '../../lib/fetcher'
import { destinationForUser } from '../../lib/auth-routing'

const PAGE_TITLE_KEYS: Record<string, string> = {
  '/medecin': 'layout.overview',
  '/medecin/patients': 'layout.patients',
  '/medecin/consultations': 'consultations.title',
  '/medecin/alertes': 'medecin.alertes.title',
  '/medecin/prescriptions': 'prescriptions.title',
  '/medecin/pharmacy': 'layout.pharmacy',
  '/medecin/messages': 'layout.messages',
  '/medecin/chat': 'layout.messages',
  '/medecin/rapports': 'layout.reports',
  '/medecin/notifications': 'layout.notifications',
  '/medecin/parametres': 'medecin.settings.title',
  '/medecin/securite': 'medecin.sidebar.security',
  '/medecin/avis': 'medecin.sidebar.patientReviews',
  '/medecin/guide-utilisation': 'medecin.sidebar.guide',
  '/medecin/profil': 'medecin.sidebar.profileTitle',
  '/medecin/verification': 'verification.nav.medecin',
  '/medecin/accreditations': 'verification.nav.medecin',
}

function MedecinShell({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const { notificationCount } = useNotification()
  const prev = useRef(pathname)

  useEffect(() => {
    if (prev.current !== pathname) {
      prev.current = pathname
      queueMicrotask(() => setMobileOpen(false))
    }
  }, [pathname])

  const pageTitle = pathname === '/medecin/profil'
    ? t('visitor.profil.titleDoctorPersonal', {
        specialite: (user as any)?.specialite || t('visitor.profil.specialityNotProvided'),
      })
    : t(PAGE_TITLE_KEYS[pathname] || 'layout.medecinSpace')
  const fullWidth = pathname === '/medecin/verification' || pathname === '/medecin/accreditations' || pathname === '/medecin/profil' || pathname === '/medecin/securite' || pathname === '/medecin/alertes' || pathname === '/medecin/consultations-presentielles'

  return (
    <div className="dashboard-theme dashboard-shell medecin-shell flex min-h-dvh">
      <aside className="medecin-sidebar-rail sticky top-0 hidden h-dvh w-[276px] shrink-0 flex-col overflow-hidden lg:flex">
        <MedecinSidebar setMobileOpen={setMobileOpen} />
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-[#06101F]/60 lg:hidden"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              className="medecin-drawer fixed bottom-0 left-0 top-0 z-50 w-[300px] lg:hidden"
            >
              <MedecinSidebar setMobileOpen={setMobileOpen} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <div className="medecin-mobile-header sticky top-0 z-30 flex h-[52px] items-center justify-between bg-[#0B1A33] px-2.5 text-white lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10"
              aria-label={t('medecin.openMenu')}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="truncate text-[13px] font-semibold">{pageTitle}</span>
          </div>
          <Link href="/medecin/notifications" className="relative flex h-9 w-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10" aria-label={t('medecin.sidebar.notifications')}>
            <Bell className="h-4 w-4" aria-hidden="true" />
            {notificationCount > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold">
                {notificationCount > 99 ? '99+' : notificationCount}
              </span>
            )}
          </Link>
        </div>

        <header className="medecin-desktop-header sticky top-0 z-30 hidden h-[65px] items-center justify-between border-b border-[#E7E4DD] bg-white px-4 shadow-none dark:border-white/10 dark:bg-[#0a1622] sm:px-6 lg:flex lg:px-8">
          <h1 className="max-w-[420px] shrink-0 truncate whitespace-nowrap font-display text-lg font-semibold text-[#0F2C52] dark:text-white">{pageTitle}</h1>
          <MedecinHeader />
        </header>

        <main className={`min-w-0 flex-1 ${fullWidth ? '' : 'px-4 sm:px-6 lg:px-8'}`}>{children}</main>
      </div>
    </div>
  )
}

export default function MedecinLayout({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isMedecin, mounted } = useAuth()
  const { t } = useTranslation()
  const router = useRouter()
  const pathname = usePathname()
  const isMessagingRoute = /\/messages(?:\/|$)|\/chat(?:\/|$)/.test(pathname ?? '')

  useEffect(() => {
    if (!mounted || isMedecin) return
    router.replace(isAuthenticated ? destinationForUser(user ?? {}) : '/login')
  }, [mounted, isMedecin, isAuthenticated, user, router])

  if (!mounted || !isMedecin) {
    return (
      <div className="dashboard-theme dashboard-shell flex min-h-dvh items-center justify-center">
        <LoadingSpinner label={t('medecin.loadingSpace')} />
      </div>
    )
  }

  // La messagerie est plein écran : on garde les providers mais pas la coque.
  return (
    <NotificationProvider>
      <SWRConfig value={swrConfig}>
        <CallProvider>
          {isMessagingRoute ? children : <MedecinShell>{children}</MedecinShell>}
        </CallProvider>
      </SWRConfig>
    </NotificationProvider>
  )
}
