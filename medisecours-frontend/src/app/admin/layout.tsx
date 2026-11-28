'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BadgeCheck,
  BedDouble,
  BookOpen,
  Building2,
  ClipboardCheck,
  Clock3,
  Flag,
  HeartPulse,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Siren,
  LifeBuoy,
  Star,
  Stethoscope,
  UserCheck,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import SecurityShield from '@/components/security/SecurityShield'
import { useAuth } from '../../hooks/useAuth'
import api from '../../api/axios'
import useSWR from 'swr'
import { fetcher } from '../../lib/fetcher'
import { useMessagingCounters } from '../../hooks/useMessagingCounters'
import LoadingSpinner from '../../components/ui/LoadingSpinner'
import NotificationBell from '../../components/ui/NotificationBell'
import DashboardThemeToggle from '../../components/ui/DashboardThemeToggle'
import LanguageSwitcher from '../../components/ui/LanguageSwitcher'
import DashboardProfileMenu from '../../components/layout/DashboardProfileMenu'
import UserAvatar from '../../components/ui/UserAvatar'
import GlobalSearch from '../../components/search/GlobalSearch'
import { destinationForUser } from '../../lib/auth-routing'

function SidebarBlock({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`dashboard-panel rounded-lg border ${className}`}>
      {children}
    </div>
  )
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { t, i18n } = useTranslation()
  const { user, isAuthenticated, isAdmin, isSuperAdmin, mounted, logout } = useAuth()
  const pathname = usePathname()
  const router = useRouter()

  const NAV_GROUPS = [
    {
      label: t('admin.layout.navPrincipal'),
      items: [{ href: '/admin', label: t('admin.layout.navOverview'), icon: LayoutDashboard, exact: true }],
    },
    {
      label: t('admin.layout.navGestion'),
      items: [
        { href: '/admin/utilisateurs', label: t('admin.layout.navUtilisateurs'), icon: Users },
        { href: '/admin/medecins', label: t('admin.layout.navMedecins'), icon: Stethoscope, badge: 'pending' },
        { href: '/admin/verification', label: t('verification.nav.admin'), icon: BadgeCheck },
        { href: '/admin/verification-personnel', label: t('personnelVerification.nav.admin'), icon: UserCheck },
        { href: '/admin/consultations', label: t('consultationFlow.nav.admin'), icon: Stethoscope },
        { href: '/admin/centres', label: t('admin.layout.navCentres'), icon: Building2 },
        ...(isSuperAdmin ? [{ href: '/admin/promotions', label: t('admin.layout.navPromotions'), icon: ShieldCheck }] : []),
      ],
    },
    {
      label: t('admin.layout.navPilotage'),
      items: [
        { href: '/admin/sos', label: t('admin.layout.navSos'), icon: Siren, badge: 'sos' },
        { href: '/admin/hospitalisations', label: t('hospitalisations.nav.admin'), icon: BedDouble },
        { href: '/admin/teleconsultation', label: t('teleconsultation.nav.admin'), icon: Video },
        { href: '/admin/teleconsultation/finance', label: t('teleconsultation.wallet.title'), icon: Wallet },
        { href: '/admin/horaires-visite', label: t('admin.layout.navVisitingHours'), icon: Clock3 },
      ],
    },
    {
      label: t('admin.layout.navContenu'),
      items: [
        { href: '/admin/catalogue', label: t('admin.layout.navCatalogue'), icon: BookOpen },
        { href: '/admin/protocoles', label: t('admin.layout.navProtocoles'), icon: ClipboardCheck },
        { href: '/admin/signalements', label: t('admin.layout.navSignalements'), icon: Flag, badge: 'reports' },
        { href: '/admin/demandes-contact', label: t('admin.layout.navDemandes'), icon: LifeBuoy },
        { href: '/admin/equipe', label: t('admin.layout.navEquipe'), icon: Users },
        { href: '/admin/avis-etablissements', label: t('admin.layout.navAvisEtablissements'), icon: Star },
        { href: '/admin/parametres', label: t('admin.layout.navParametres'), icon: Settings },
        { href: '/admin/securite', label: t('admin.layout.navSecurite'), icon: SecurityShield },
      ],
    },
  ]

  const PAGE_META: Record<string, { title: string; subtitle: string }> = {
    '/admin': {
      title: t('admin.layout.pageMeta.overviewTitle'),
      subtitle: t('admin.layout.pageMeta.overviewSubtitle'),
    },
    '/admin/utilisateurs': {
      title: t('admin.layout.pageMeta.utilisateursTitle'),
      subtitle: t('admin.layout.pageMeta.utilisateursSubtitle'),
    },
    '/admin/medecins': {
      title: t('admin.layout.pageMeta.medecinsTitle'),
      subtitle: t('admin.layout.pageMeta.medecinsSubtitle'),
    },
    '/admin/verification': {
      title: t('verification.title.admin'),
      subtitle: t('verification.subtitle.admin'),
    },
    '/admin/verification-personnel': {
      title: t('personnelVerification.title.admin'),
      subtitle: t('personnelVerification.subtitle.admin'),
    },
    '/admin/consultations': {
      title: t('consultationFlow.title.admin'),
      subtitle: t('consultationFlow.subtitle.admin'),
    },
    '/admin/accreditations': {
      title: t('verification.title.admin'),
      subtitle: t('verification.subtitle.admin'),
    },
    '/admin/centres': {
      title: t('admin.layout.pageMeta.centresTitle'),
      subtitle: t('admin.layout.pageMeta.centresSubtitle'),
    },
    '/admin/promotions': {
      title: t('admin.layout.pageMeta.promotionsTitle'),
      subtitle: t('admin.layout.pageMeta.promotionsSubtitle'),
    },
    '/admin/catalogue': {
      title: t('admin.layout.pageMeta.catalogueTitle'),
      subtitle: t('admin.layout.pageMeta.catalogueSubtitle'),
    },
    '/admin/protocoles': {
      title: t('admin.layout.pageMeta.protocolesTitle'),
      subtitle: t('admin.layout.pageMeta.protocolesSubtitle'),
    },
    '/admin/signalements': {
      title: t('admin.layout.pageMeta.signalementsTitle'),
      subtitle: t('admin.layout.pageMeta.signalementsSubtitle'),
    },
    '/admin/demandes-contact': {
      title: t('admin.layout.pageMeta.demandesTitle'),
      subtitle: t('admin.layout.pageMeta.demandesSubtitle'),
    },
    '/admin/equipe': {
      title: t('admin.layout.navEquipe'),
      subtitle: t('admin.layout.pageMeta.equipeSubtitle'),
    },
    '/admin/avis-etablissements': {
      title: t('admin.layout.pageMeta.avisEtablissementsTitle'),
      subtitle: t('admin.layout.pageMeta.avisEtablissementsSubtitle'),
    },
    '/admin/sos': {
      title: t('admin.layout.pageMeta.sosTitle'),
      subtitle: t('admin.layout.pageMeta.sosSubtitle'),
    },
    '/admin/hospitalisations': {
      title: t('hospitalisations.page.adminTitle'),
      subtitle: t('hospitalisations.page.adminSubtitle'),
    },
    '/admin/teleconsultation': {
      title: t('teleconsultation.nav.admin'),
      subtitle: t('teleconsultation.subtitle'),
    },
    '/admin/horaires-visite': {
      title: t('admin.layout.pageMeta.visitingHoursTitle'),
      subtitle: t('admin.layout.pageMeta.visitingHoursSubtitle'),
    },
    '/admin/parametres': {
      title: t('admin.layout.pageMeta.parametresTitle'),
      subtitle: t('admin.layout.pageMeta.parametresSubtitle'),
    },
    '/admin/securite': {
      title: t('admin.layout.pageMeta.securiteTitle'),
      subtitle: t('admin.layout.pageMeta.securiteSubtitle'),
    },
  }
  const fullWidth = pathname === '/admin/verification' || pathname === '/admin/accreditations'
    || pathname === '/admin/verification-personnel' || pathname === '/admin/consultations'
  const [mobileOpen, setMobileOpen] = useState(false)
  const [now, setNow] = useState(new Date())
  const counters = useMessagingCounters()
  const [pendingCount, setPendingCount] = useState(0)
  const [reportCount, setReportCount] = useState(0)

  useEffect(() => {
    if (!mounted || isAdmin) return
    router.replace(isAuthenticated ? destinationForUser(user ?? {}) : '/login')
  }, [mounted, isAdmin, isAuthenticated, user, router])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    api.get('/api/admin/stats')
      .then((res) => setPendingCount(res.data?.utilisateurs?.medecinsEnAttente ?? 0))
      .catch(() => {})
    api.get('/api/admin/signalements/stats')
      .then((res) => setReportCount(res.data?.nouveaux ?? 0))
      .catch(() => {})
  }, [])

  // Alertes SOS ouvertes : la caserne nationale doit voir le compteur depuis
  // n'importe quelle page d'administration, pas seulement du centre de contrôle.
  const { data: sosOuvertes } = useSWR<{ ouvertes: number }>(
    '/api/admin/sos/alertes?jours=1&limit=1',
    fetcher,
    { refreshInterval: 60000, dedupingInterval: 0, shouldRetryOnError: false }
  )
  const openSosCount = sosOuvertes?.ouvertes ?? 0

  if (!mounted || !isAdmin) {
    return (
      <div className="dashboard-theme dashboard-shell min-h-screen flex items-center justify-center">
        <LoadingSpinner label={t('admin.layout.loading')} />
      </div>
    )
  }

  const pageMeta = PAGE_META[pathname] || {
    title: t('admin.layout.fallbackTitle'),
    subtitle: t('admin.layout.fallbackSubtitle'),
  }
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href))
  const fullName = [user?.prenom, user?.nom].filter(Boolean).join(' ') || 'Administrateur'

  const sidebarContent = (
    <SidebarBlock className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 py-5">
        <Link href="/admin" className="flex items-center gap-3" onClick={() => setMobileOpen(false)}>
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0f2418] text-white">
            <HeartPulse className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-base font-semibold tracking-tight text-[#162117]">MediSecours</p>
            <p className="text-[11px] font-medium text-[#7a8577]">{t('admin.layout.adminConsole')}</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="md:hidden rounded-full border border-[#dde3d8] p-2 text-[#556254]"
          aria-label={t('admin.layout.closeMenu')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-4 pb-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-2 pb-2 text-[11px] font-semibold text-slate-500">{group.label}</p>
            <div className="space-y-1.5">
              {group.items.map(({ href, label, icon: Icon, exact, badge }: { href: string; label: string; icon: any; exact?: boolean; badge?: string }) => {
                const active = isActive(href, exact)
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-sm transition ${
                      active
                        ? 'bg-[#0f2418] text-white'
                        : 'text-[#5d675b] hover:bg-[#edf1ea] hover:text-[#162117]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${active ? 'bg-white/10' : 'bg-white text-[#5f6d5e]'}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="font-medium">{label}</span>
                    </span>
                    {badge === 'pending' && pendingCount > 0 && (
                      <span className={`min-w-[24px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold ${active ? 'bg-mint-500 text-primary-900' : 'bg-primary-800 text-white'}`}>
                        {pendingCount}
                      </span>
                    )}
                    {badge === 'reports' && reportCount > 0 && (
                      <span className={`min-w-[24px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold ${active ? 'bg-red-300 text-red-950' : 'bg-red-600 text-white'}`}>
                        {reportCount}
                      </span>
                    )}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-4 px-4 pb-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#243124]">
            <LifeBuoy className="h-4 w-4 text-mint-500" />
            {t('admin.layout.assistantAdmin')}
          </div>
          <div className="rounded-full border border-[#cfe3cb] bg-white px-3 py-2 text-xs text-[#7b8677]">
            {t('admin.layout.assistantHint')}
          </div>
          <div className="mt-3 flex gap-2">
            <span className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-[#4c584c]">{t('admin.layout.audit')}</span>
            <span className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-[#4c584c]">{t('admin.layout.support')}</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center gap-3">
            <UserAvatar
              name={fullName}
              photo={user?.photoProfil}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#172216]">{fullName}</p>
              <p className="truncate text-xs text-[#7d877a]">{user?.email}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Link
              href="/admin/parametres"
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center gap-2 rounded-full bg-[#edf3ea] px-3 py-2 text-xs font-semibold text-[#334032] transition hover:bg-[#e5ede1]"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              {t('admin.layout.support')}
            </Link>
            <button
              type="button"
              onClick={() => {
                logout()
                router.push('/')
              }}
              className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold text-[#7c5b5b] transition hover:bg-[#f9ecec]"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t('admin.layout.logout')}
            </button>
          </div>
        </div>
      </div>
    </SidebarBlock>
  )

  return (
    <div className="dashboard-theme dashboard-shell min-h-screen p-3 sm:p-5 md:pl-0">
      <div className="flex min-h-[calc(100vh-1.5rem)] gap-4 lg:gap-5">
        <aside className="hidden w-[292px] shrink-0 md:block md:sticky md:top-5 md:self-start md:max-h-[calc(100vh-2.5rem)] md:overflow-y-auto">
          <SidebarBlock className="flex h-full flex-col md:rounded-l-none md:border-l-0">
            <div className="flex items-center justify-between px-5 py-5">
              <Link href="/admin" className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0f2418] text-white">
                  <HeartPulse className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-display text-base font-semibold tracking-tight text-[#162117]">MediSecours</p>
                  <p className="text-[11px] font-medium text-[#7a8577]">{t('admin.layout.adminConsole')}</p>
                </div>
              </Link>
            </div>

            <nav className="flex-1 space-y-5 overflow-y-auto px-4 pb-4">
              {NAV_GROUPS.map((group) => (
                <div key={group.label}>
                  <p className="px-2 pb-2 text-[11px] font-semibold text-slate-500">{group.label}</p>
                  <div className="space-y-1.5">
                    {group.items.map(({ href, label, icon: Icon, exact, badge }: { href: string; label: string; icon: any; exact?: boolean; badge?: string }) => {
                      const active = isActive(href, exact)
                      return (
                        <Link
                          key={href}
                          href={href}
                          className={`flex items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-sm transition ${
                            active
                              ? 'bg-[#0f2418] text-white'
                              : 'text-[#5d675b] hover:bg-[#edf1ea] hover:text-[#162117]'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${active ? 'bg-white/10' : 'bg-white text-[#5f6d5e]'}`}>
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="font-medium">{label}</span>
                          </span>
                          {badge === 'pending' && pendingCount > 0 && (
                            <span className={`min-w-[24px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold ${active ? 'bg-mint-500 text-primary-900' : 'bg-primary-800 text-white'}`}>
                              {pendingCount}
                            </span>
                          )}
{badge === 'sos' && openSosCount > 0 && (
                            <span className={`min-w-[24px] animate-pulse rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold ${active ? 'bg-red-300 text-red-950' : 'bg-red-600 text-white'}`}>
                              {openSosCount}
                            </span>
                          )}
                          {badge === 'reports' && reportCount > 0 && (
                            <span className={`min-w-[24px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold ${active ? 'bg-red-300 text-red-950' : 'bg-red-600 text-white'}`}>
                              {reportCount}
                            </span>
                          )}
                        </Link>
                      )
                    })}
                  </div>
                </div>
              ))}
            </nav>

            <div className="space-y-4 px-4 pb-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#243124]">
                  <LifeBuoy className="h-4 w-4 text-mint-500" />
                  {t('admin.layout.assistantAdmin')}
                </div>
                <div className="rounded-full border border-[#cfe3cb] bg-white px-3 py-2 text-xs text-[#7b8677]">
                  {t('admin.layout.assistantHint')}
                </div>
                <div className="mt-3 flex gap-2">
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-[#4c584c]">{t('admin.layout.audit')}</span>
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-[#4c584c]">{t('admin.layout.support')}</span>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
                <div className="flex items-center gap-3">
                  <UserAvatar
                    name={fullName}
                    photo={user?.photoProfil}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#172216]">{fullName}</p>
                    <p className="truncate text-xs text-[#7d877a]">{user?.email}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <Link
                    href="/admin/parametres"
                    className="inline-flex items-center gap-2 rounded-full bg-[#edf3ea] px-3 py-2 text-xs font-semibold text-[#334032] transition hover:bg-[#e5ede1]"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    {t('admin.layout.support')}
                  </Link>
                  <button
                    type="button"
                    onClick={() => { logout(); router.push('/') }}
                    className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold text-[#7c5b5b] transition hover:bg-[#f9ecec]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {t('admin.layout.logout')}
                  </button>
                </div>
              </div>
            </div>
          </SidebarBlock>
        </aside>

        <AnimatePresence>
          {mobileOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-40 bg-primary-900/40 md:hidden"
                onClick={() => setMobileOpen(false)}
              />
              <motion.aside
                initial={{ x: -320 }}
                animate={{ x: 0 }}
                exit={{ x: -320 }}
                transition={{ type: 'tween', duration: 0.22 }}
                className="fixed inset-y-3 left-3 z-50 w-[292px] md:hidden"
              >
                {sidebarContent}
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <div className="flex min-w-0 flex-1 flex-col">
          <SidebarBlock className={`flex flex-col ${fullWidth ? '!rounded-none !border-0 !bg-transparent' : ''}`}>
            <header className="border-b border-[#e7ebe3] px-4 py-4 sm:px-6">
              <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    className="mt-0.5 rounded-full border border-[#dde3d8] bg-white p-2 text-[#566255] md:hidden"
                    onClick={() => setMobileOpen(true)}
                    aria-label={t('admin.layout.openMenu')}
                  >
                    <Menu className="h-4 w-4" />
                  </button>

                  <div className="hidden h-12 w-12 items-center justify-center rounded-full border border-[var(--dashboard-border)] bg-[var(--dashboard-surface-muted)] sm:flex">
                    <UserAvatar
                      name={fullName}
                      photo={user?.photoProfil}
                      size="md"
                      className="h-10 w-10"
                    />
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-[#172216] sm:text-base">
                      {pathname === '/admin' ? t('admin.layout.welcome', { name: user?.prenom || 'Admin' }) : pageMeta.title}
                    </p>
                    <p className="mt-1 text-xs text-[#7b8677] sm:text-sm">{pageMeta.subtitle}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end xl:self-auto">
                  <div className="hidden rounded-full border border-[#dfe5db] bg-white px-3 py-2 text-xs font-medium capitalize text-[#6a7667] sm:flex">
                    {now.toLocaleDateString(i18n.language?.startsWith('en') ? 'en-US' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                  </div>
                  <GlobalSearch />
                  <DashboardThemeToggle />
                  <LanguageSwitcher />
                  <NotificationBell count={counters.unreadNotifications} href="/notifications" badgeColor="#10B981" dotColor="#10B981" />
                  <DashboardProfileMenu
                    name={fullName}
                    avatarName={fullName}
                    email={user?.email}
                    photo={user?.photoProfil}
                    roleLabel={t('admin.layout.adminConsole')}
                    profileHref="/admin/profil"
                    settingsHref="/admin/parametres"
                    securityHref="/admin/securite"
                    guideHref="/guide-utilisation"
                    onLogout={async () => {
                      await logout()
                      router.push('/')
                    }}
                  />
                </div>
              </div>
            </header>

            <main className={`min-h-0 flex-1 overflow-y-auto ${fullWidth ? '' : 'py-5 sm:py-6'}`}>
              {children}
            </main>
          </SidebarBlock>
        </div>
      </div>
    </div>
  )
}
