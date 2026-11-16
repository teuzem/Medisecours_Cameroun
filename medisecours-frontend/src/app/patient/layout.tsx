'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Baby,
  Bell,
  Building2,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  FolderHeart,
  Heart,
  HeartPulse,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  ShieldCheck,
  Siren,
  Star,
  Syringe,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import BrandLogo from '@/components/layout/BrandLogo'
import DashboardFooter from '@/components/layout/DashboardFooter'
import DashboardProfileMenu from '@/components/layout/DashboardProfileMenu'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import UserAvatar from '@/components/ui/UserAvatar'
import { useAuth } from '@/hooks/useAuth'
import { destinationForUser } from '@/lib/auth-routing'
import { fetcher } from '@/lib/fetcher'
import { useMaternityAccess } from '@/lib/maternityAccess'
import { UNREAD_MESSAGES_KEY, UNREAD_NOTIFICATIONS_KEY } from '@/lib/keys'

type NavItem = {
  href: string
  key: string
  icon: LucideIcon
  exact?: boolean
  badge?: 'messages'
}

type NavGroup = {
  labelKey: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'patient.layout.groupeParcours',
    items: [
      { href: '/patient', key: 'tableauDeBord', icon: LayoutDashboard, exact: true },
      { href: '/patient/consultations', key: 'consultations', icon: CalendarClock },
      { href: '/patient/dossier', key: 'dossier', icon: FolderHeart },
      { href: '/patient/prescriptions', key: 'prescriptions', icon: ClipboardList },
      { href: '/patient/maternite', key: 'maternite', icon: Baby },
      { href: '/patient/vaccination-enfant', key: 'vaccinationEnfant', icon: Syringe },
    ],
  },
  {
    labelKey: 'patient.layout.groupeSante',
    items: [
      { href: '/patient/etablissements', key: 'etablissements', icon: Building2 },
      { href: '/patient/favoris', key: 'favoris', icon: Heart },
      { href: '/patient/avis', key: 'avis', icon: Star },
    ],
  },
  {
    labelKey: 'patient.layout.groupeCompte',
    items: [
      { href: '/patient/messages', key: 'messages', icon: MessageCircle, badge: 'messages' },
      { href: '/patient/notifications', key: 'notifications', icon: Bell },
      { href: '/patient/securite', key: 'securite', icon: ShieldCheck },
      { href: '/patient/parametres', key: 'parametres', icon: Settings },
    ],
  },
]

const PAGE_TITLES: Record<string, string> = {
  '/patient': 'tableauDeBord',
  '/patient/consultations': 'consultations',
  '/patient/dossier': 'dossier',
  '/patient/prescriptions': 'prescriptions',
  '/patient/maternite': 'maternite',
  '/patient/vaccination-enfant': 'vaccinationEnfant',
  '/patient/etablissements': 'etablissements',
  '/patient/favoris': 'favoris',
  '/patient/avis': 'avis',
  '/patient/messages': 'messages',
  '/patient/notifications': 'notifications',
  '/patient/securite': 'securite',
  '/patient/parametres': 'parametres',
}

function pageTitleKey(pathname: string): string {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname]
  const match = Object.keys(PAGE_TITLES)
    .filter((path) => path !== '/patient')
    .find((path) => pathname.startsWith(`${path}/`))
  return match ? PAGE_TITLES[match] : 'tableauDeBord'
}

function PatientBrand({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation()
  return (
    <Link
      href="/patient"
      aria-label={t('patient.layout.retourAccueil')}
      className={`inline-flex items-center transition hover:opacity-85 ${
        compact ? 'px-1 py-1' : 'px-1.5 py-1.5'
      }`}
    >
      <BrandLogo size={compact ? 'sm' : 'md'} priority variant="on-dark" />
    </Link>
  )
}

function PatientNavigation({
  pathname,
  unreadMessages,
  onNavigate,
  materniteEntitled = true,
  vaccinationsEntitled = true,
}: {
  pathname: string
  unreadMessages: number
  onNavigate?: () => void
  materniteEntitled?: boolean
  vaccinationsEntitled?: boolean
}) {
  const { t } = useTranslation()

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.href === '/patient/maternite') return materniteEntitled
      if (item.href === '/patient/vaccination-enfant') return vaccinationsEntitled
      return true
    }),
  })).filter((group) => group.items.length > 0)

  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label={t('patient.layout.espace')}>
      {visibleGroups.map((group) => (
        <div key={group.labelKey} className="mb-5 last:mb-0">
          <p className="mb-2 px-3 text-[11px] font-medium text-white/40">{t(group.labelKey)}</p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon
              const active = isActive(item.href, item.exact)
              const badge = item.badge === 'messages' ? unreadMessages : 0
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={`group relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition ${
                    active
                      ? 'bg-white/10 text-white'
                      : 'text-white/62 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {active ? (
                    <span
                      className="absolute bottom-2 left-0 top-2 w-[4px] rounded-r-full bg-mint-300"
                      aria-hidden="true"
                    />
                  ) : null}
                  <Icon
                    className={`h-[16px] w-[16px] shrink-0 ${active ? 'text-mint-300' : 'text-white/50 group-hover:text-white/80'}`}
                    strokeWidth={active ? 2.2 : 1.9}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{t(`patient.layout.${item.key}`)}</span>
                  {badge > 0 ? (
                    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  ) : null}
                  {active ? <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
                </Link>
              )
            })}
          </div>
        </div>
      ))}

      <Link
        href="/carte#sos"
        onClick={onNavigate}
        className="mt-2 flex min-h-10 items-center gap-3 rounded-lg border border-red-400/25 bg-red-500/10 px-3 text-[13px] font-semibold text-red-200 transition hover:bg-red-500/20"
      >
        <Siren className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{t('patient.layout.sos')}</span>
      </Link>
    </nav>
  )
}

function PatientAccount({
  name,
  photo,
  onLogout,
}: {
  name: string
  photo: string | null
  onLogout: () => void
}) {
  const { t } = useTranslation()

  return (
    <div className="border-t border-white/10 p-3">
      <Link
        href="/patient/parametres"
        className="mb-3 flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-white/55 transition hover:bg-white/[0.06] hover:text-white"
      >
        <LockKeyhole className="h-4 w-4" aria-hidden="true" />
        {t('patient.layout.confidentialite')}
      </Link>

      <div className="rounded-xl border border-white/10 bg-white/[0.06] p-3">
        <div className="flex items-center gap-2.5">
          <UserAvatar name={name} photo={photo} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-white">{name || t('patient.layout.espace')}</p>
            <p className="mt-0.5 truncate text-[11px] text-white/45">{t('patient.layout.comptePatient')}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/45 transition hover:bg-white/10 hover:text-white"
            aria-label={t('patient.layout.deconnexion')}
            title={t('patient.layout.deconnexion')}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}

function PatientShell({ children }: { children: React.ReactNode }) {
  const { user, logout, mounted } = useAuth()
  const { t } = useTranslation()
  const pathname = usePathname()
  const router = useRouter()
  const [mobileOpen, setMobileOpen] = useState(false)
  const { data: unread } = useSWR(UNREAD_MESSAGES_KEY, fetcher, {
    revalidateOnFocus: true,
  })
  const { data: unreadNotifications } = useSWR(UNREAD_NOTIFICATIONS_KEY, fetcher, {
    revalidateOnFocus: true,
  })
  const { materniteEntitled, vaccinationsEntitled } = useMaternityAccess()

  const unreadMessages = Number((unread as { unreadCount?: number })?.unreadCount ?? 0)
  const unreadNotifCount = Number((unreadNotifications as { unreadCount?: number })?.unreadCount ?? 0)
  const fullName = `${user?.prenom ?? ''} ${user?.nom ?? ''}`.replace(/\s+/g, ' ').trim()

  const previousPath = useRef(pathname)
  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname
      queueMicrotask(() => setMobileOpen(false))
    }
  }, [pathname])

  const title = useMemo(() => t(`patient.layout.${pageTitleKey(pathname)}`), [pathname, t])

  const handleLogout = async () => {
    await logout()
    router.replace('/login')
  }

  if (!mounted) {
    return (
      <div className="dashboard-theme dashboard-shell flex min-h-dvh items-center justify-center">
        <LoadingSpinner label={t('patient.layout.chargement')} />
      </div>
    )
  }

  return (
    <div className="dashboard-theme dashboard-shell flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-[276px] shrink-0 flex-col overflow-hidden bg-[#0B1A33] lg:flex">
        <div className="relative border-b border-white/10 px-4 py-5">
          <PatientBrand />
          <p className="mt-4 text-[11px] font-medium text-white/45">{t('patient.layout.espace')}</p>
          <div className="mt-1 flex items-center gap-2">
            <HeartPulse className="h-4 w-4 shrink-0 text-mint-300" aria-hidden="true" />
            <p className="min-w-0 truncate text-[13px] font-semibold text-white/90">
              {t('patient.layout.comptePatient')}
            </p>
          </div>
        </div>

        <PatientNavigation pathname={pathname} unreadMessages={unreadMessages} materniteEntitled={materniteEntitled} vaccinationsEntitled={vaccinationsEntitled} />
        <PatientAccount name={fullName} photo={user?.photoProfil ?? null} onLogout={() => void handleLogout()} />
      </aside>

      <AnimatePresence>
        {mobileOpen ? (
          <>
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-[#06101F]/60 lg:hidden"
              onClick={() => setMobileOpen(false)}
              aria-label={t('patient.layout.fermerMenu')}
            />
            <motion.aside
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              className="fixed inset-y-0 left-0 z-50 flex w-[300px] flex-col bg-[#0B1A33] lg:hidden"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
                <PatientBrand compact />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="grid h-9 w-9 place-items-center rounded-lg text-white/55 transition hover:bg-white/10 hover:text-white"
                  aria-label={t('patient.layout.fermerMenu')}
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <p className="px-5 pt-4 text-[11px] font-medium text-white/45">
                {t('patient.layout.espace')}
              </p>
              <PatientNavigation
                pathname={pathname}
                unreadMessages={unreadMessages}
                onNavigate={() => setMobileOpen(false)}
                materniteEntitled={materniteEntitled}
                vaccinationsEntitled={vaccinationsEntitled}
              />
              <PatientAccount name={fullName} photo={user?.photoProfil ?? null} onLogout={() => void handleLogout()} />
            </motion.aside>
          </>
        ) : null}
      </AnimatePresence>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[#E5E0D5] bg-[#FBFAF6]/92 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#51617A] transition hover:bg-[#EDE9DF] lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label={t('patient.layout.ouvrirMenu')}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#8A97A8]">{t('patient.layout.espace')}</p>
            <h1 className="truncate text-[15px] font-semibold text-[#132B45]">{title}</h1>
          </div>

          <div className="ml-auto flex items-center gap-2.5">
            <Link
              href="/patient/messages"
              className="relative grid h-9 w-9 place-items-center rounded-full border border-[#E3DED2] bg-white text-[#51617A] transition hover:border-[#C9D2DE] hover:text-[#1E3A5F]"
              aria-label={t('patient.layout.messages')}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {unreadMessages > 0 ? (
                <span className="absolute -right-1 -top-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-semibold leading-[18px] text-white">
                  {unreadMessages > 99 ? '99+' : unreadMessages}
                </span>
              ) : null}
            </Link>
            <Link
              href="/patient/notifications"
              className="relative grid h-9 w-9 place-items-center rounded-full border border-[#E3DED2] bg-white text-[#51617A] transition hover:border-[#C9D2DE] hover:text-[#1E3A5F]"
              aria-label={t('patient.layout.notifications')}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadNotifCount > 0 ? (
                <span className="absolute -right-1 -top-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-semibold leading-[18px] text-white">
                  {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                </span>
              ) : null}
            </Link>
            <DashboardProfileMenu
              name={fullName}
              avatarName={fullName}
              email={user?.email}
              photo={user?.photoProfil}
              roleLabel={t('patient.layout.comptePatient')}
              profileHref="/profil"
              settingsHref="/patient/parametres"
              securityHref="/patient/securite"
              guideHref="/guide-utilisation"
              onLogout={handleLogout}
              tone="sand"
            />
          </div>
        </header>

        <main className="min-w-0 flex-1">{children}</main>
        <DashboardFooter />
      </div>
    </div>
  )
}

export default function PatientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { user, isAuthenticated, mounted } = useAuth()
  const { t } = useTranslation()
  const router = useRouter()

  const isPatient = Boolean(user?.roles?.includes('ROLE_PATIENT'))

  useEffect(() => {
    if (!mounted) return
    if (!isAuthenticated) {
      router.replace(`/login?from=${encodeURIComponent(pathname)}`)
      return
    }
    if (!isPatient) {
      router.replace(destinationForUser(user ?? {}))
    }
  }, [isAuthenticated, isPatient, mounted, pathname, router, user])

  if (!mounted || !isAuthenticated || !isPatient) {
    return (
      <div className="dashboard-theme dashboard-shell flex min-h-dvh items-center justify-center">
        <LoadingSpinner label={t('patient.layout.chargement')} />
      </div>
    )
  }

  return <PatientShell>{children}</PatientShell>
}
