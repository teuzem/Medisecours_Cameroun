'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  Ambulance,
  Archive,
  Baby,
  BedDouble,
  Bell,
  MessageCircle,
  BookOpen,
  CalendarDays,
  ClipboardList,
  CloudOff,
  FileText,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PenLine,
  ScanLine,
  Settings,
  Stethoscope,
  Syringe,
  Users,
  UserRound,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import SecurityShield from '@/components/security/SecurityShield'
import useSWR from 'swr'

import api from '@/api/axios'
import BrandLogo from '@/components/layout/BrandLogo'
import DashboardFooter from '@/components/layout/DashboardFooter'
import DashboardProfileMenu from '@/components/layout/DashboardProfileMenu'
import DashboardThemeToggle from '@/components/ui/DashboardThemeToggle'
import GlassCard from '@/components/ui/GlassCard'
import LanguageSwitcher from '@/components/ui/LanguageSwitcher'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { useToast } from '@/components/ui/Toast'
import VerifiedMark from '@/components/ui/VerifiedMark'
import { useAuth } from '@/hooks/useAuth'
import { usePhotoSrc } from '@/hooks/usePhotoSrc'
import { destinationForUser } from '@/lib/auth-routing'
import { fetcher } from '@/lib/fetcher'
import { UNREAD_NOTIFICATIONS_KEY } from '@/lib/keys'
import { useMessagingCounters } from '@/hooks/useMessagingCounters'

type NavItem = {
  href: string
  key: string
  icon: React.ComponentType<{ className?: string; strokeWidth?: number | string; 'aria-hidden'?: boolean | string }>
  types?: string[]
}

type NavGroup = {
  labelKey: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'personnel.layout.groupePilotage',
    items: [
      { href: '/personnel/tableau-de-bord', key: 'tableauDeBord', icon: LayoutDashboard },
      {
        href: '/personnel/suivi',
        key: 'suivi',
        icon: Gauge,
        types: ['RECEPTIONNISTE', 'INFIRMIER', 'AIDE_SOIGNANT'],
      },
    ],
  },
  {
    labelKey: 'personnel.layout.groupeParcours',
    items: [
      {
        href: '/personnel/accueil',
        key: 'accueil',
        icon: Users,
        types: ['RECEPTIONNISTE', 'INFIRMIER', 'AIDE_SOIGNANT'],
      },
      {
        href: '/personnel/dossiers',
        key: 'dossiers',
        icon: ClipboardList,
        types: ['RECEPTIONNISTE', 'INFIRMIER', 'AIDE_SOIGNANT', 'SAGE_FEMME', 'TECHNICIEN_LABO', 'MANIPULATEUR_RADIO', 'ARCHIVISTE'],
      },
      {
        href: '/personnel/orientations',
        key: 'orientations',
        icon: Stethoscope,
        types: ['RECEPTIONNISTE', 'INFIRMIER', 'AIDE_SOIGNANT', 'SAGE_FEMME'],
      },
      {
        href: '/personnel/soins',
        key: 'soins',
        icon: Activity,
        types: ['INFIRMIER', 'AIDE_SOIGNANT'],
      },
      {
        href: '/personnel/nursing',
        key: 'nursing',
        icon: ClipboardList,
        types: ['AIDE_SOIGNANT', 'INFIRMIER'],
      },
      {
        href: '/personnel/pharmacie',
        key: 'pharmacie',
        icon: Package,
        types: ['PHARMACIEN'],
      },
      {
        href: '/personnel/laboratoire',
        key: 'laboratoire',
        icon: FlaskConical,
        types: ['TECHNICIEN_LABO'],
      },
      {
        href: '/personnel/imagerie',
        key: 'imagerie',
        icon: ScanLine,
        types: ['MANIPULATEUR_RADIO'],
      },
      {
        href: '/personnel/maternite',
        key: 'maternite',
        icon: Baby,
        types: ['SAGE_FEMME'],
      },
      {
        href: '/personnel/vaccinations',
        key: 'vaccinations',
        icon: Syringe,
        types: ['SAGE_FEMME', 'INFIRMIER', 'AIDE_SOIGNANT'],
      },
      {
        href: '/personnel/archives',
        key: 'archives',
        icon: Archive,
        types: ['ARCHIVISTE'],
      },
      {
        href: '/personnel/hospitalisations',
        key: 'hospitalisations',
        icon: BedDouble,
        types: ['ARCHIVISTE'],
      },
      {
        href: '/personnel/horaires-visite',
        key: 'horairesVisite',
        icon: CalendarDays,
        types: ['ARCHIVISTE'],
      },
      {
        href: '/personnel/ambulance',
        key: 'ambulance',
        icon: Ambulance,
        types: ['AMBULANCIER'],
      },
    ],
  },
  {
    labelKey: 'personnel.layout.groupeTracabilite',
    items: [
      {
        href: '/personnel/documents',
        key: 'documents',
        icon: FileText,
        types: ['RECEPTIONNISTE', 'INFIRMIER', 'AIDE_SOIGNANT', 'SAGE_FEMME', 'TECHNICIEN_LABO', 'MANIPULATEUR_RADIO', 'ARCHIVISTE'],
      },
      { href: '/personnel/signatures', key: 'signatures', icon: PenLine },
    ],
  },
  {
    labelKey: 'personnel.layout.groupeCompte',
    items: [
      { href: '/personnel/verification', key: 'verification', icon: ClipboardList },
      { href: '/personnel/notifications', key: 'notifications', icon: Bell },
      { href: '/personnel/securite', key: 'securite', icon: SecurityShield },
      { href: '/personnel/parametres', key: 'parametres', icon: Settings },
      { href: '/personnel/profil', key: 'profil', icon: UserRound },
    ],
  },
]

const ACCESS_RULES: Array<{ prefix: string; types?: string[] }> = NAV_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ prefix: item.href, types: item.types })),
)

function findPageKey(pathname: string): string | null {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (pathname === item.href || pathname.startsWith(`${item.href}/`)) return item.key
    }
  }
  return null
}

function PersonnelBrand({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation()

  return (
    <Link
      href="/"
      aria-label={t('personnel.profil.retourAccueil')}
      className={`inline-flex items-center transition hover:opacity-85 ${
        compact ? 'px-1 py-1' : 'px-1.5 py-1.5'
      }`}
    >
      <BrandLogo size={compact ? 'sm' : 'md'} priority variant="on-dark" />
    </Link>
  )
}

function Navigation({
  typePersonnel,
  pathname,
  onNavigate,
}: {
  typePersonnel?: string
  pathname: string
  onNavigate?: () => void
}) {
  const { t } = useTranslation()

  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label={t('personnel.layout.espace')}>
      {NAV_GROUPS.map((group) => {
        const items = group.items.filter((item) => !item.types || !typePersonnel || item.types.includes(typePersonnel))
        if (items.length === 0) return null

        return (
          <div key={group.labelKey} className="mb-5 last:mb-0">
            <p className="mb-2 px-3 text-[11px] font-medium text-white/40">
              {t(group.labelKey)}
            </p>
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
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
                      <span className="absolute left-0 top-2 bottom-2 w-[4px] rounded-r-full bg-emerald-300" aria-hidden="true" />
                    ) : null}
                    <Icon
                      className={`h-[16px] w-[16px] shrink-0 ${active ? 'text-emerald-300' : 'text-white/50 group-hover:text-white/80'}`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{t(`personnel.layout.${item.key}`)}</span>
                  </Link>
                )
              })}
            </div>
          </div>
        )
      })}
    </nav>
  )
}

function AccountPanel({
  profil,
  user,
  photo,
  onLogout,
}: {
  profil: any
  user: any
  photo: string | null
  onLogout: () => void
}) {
  const { t } = useTranslation()
  const typePersonnel = profil?.typePersonnel as string | undefined
  const fullName = `${user?.prenom ?? ''} ${user?.nom ?? ''}`.replace(/\s+/g, ' ').trim()
  const initials = `${user?.prenom?.[0] ?? ''}${user?.nom?.[0] ?? ''}`.toUpperCase() || 'PS'

  return (
    <div className="border-t border-white/10 p-3">
      <Link
        href="/guide-utilisation"
        className="mb-3 flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-white/55 transition hover:bg-white/[0.06] hover:text-white"
      >
        <BookOpen className="h-4 w-4" aria-hidden="true" />
        {t('personnel.layout.guide')}
      </Link>

      <div className="rounded-xl border border-white/10 bg-white/[0.06] p-3">
        <div className="flex items-center gap-2.5">
          <Link
            href="/personnel/parametres"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg transition hover:opacity-90"
          >
            <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border border-white/25 bg-emerald-500/20 text-sm font-semibold text-emerald-100">
              {photo ? (
                <img src={photo} alt={fullName} className="h-full w-full object-cover" />
              ) : (
                <span className="grid h-full w-full place-items-center">{initials}</span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-white">{fullName || t('personnel.layout.espace')}</p>
              <p className="mt-0.5 truncate text-[11px] text-white/45">
                {typePersonnel ? t(`personnel.layout.poste.${typePersonnel}`) : ''}
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={onLogout}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/45 transition hover:bg-white/10 hover:text-white"
            aria-label={t('personnel.layout.deconnexion')}
            title={t('personnel.layout.deconnexion')}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}

function PersonnelShell({ children }: { children: React.ReactNode }) {
  const { user, logout, mounted } = useAuth()
  const { t, i18n } = useTranslation()
  const pathname = usePathname()
  const router = useRouter()
  const toast = useToast()
  const fullWidth = pathname === '/personnel/profil' || pathname === '/personnel/securite' || pathname === '/personnel/ambulance' || pathname === '/personnel/orientations'
  const [mobileOpen, setMobileOpen] = useState(false)
  const [profil, setProfil] = useState<any>(null)
  const [profilLoaded, setProfilLoaded] = useState(false)
  const [profilError, setProfilError] = useState(false)
  const { src: photo } = usePhotoSrc(profil?.user?.photoProfil ?? user?.photoProfil)
  const { data: unreadNotifs } = useSWR(UNREAD_NOTIFICATIONS_KEY, fetcher, {
    revalidateOnFocus: true,
  })
  const counters = useMessagingCounters()
  const unreadNotifications = counters.unreadNotifications || Number((unreadNotifs as { unreadCount?: number })?.unreadCount ?? 0)

  useEffect(() => {
    if (!mounted) return
    let active = true
    api
      .get('/api/personnel/moi')
      .then((res) => {
        if (active) setProfil(res.data)
      })
      .catch(() => {
        if (active) {
          setProfil(null)
          setProfilError(true)
        }
      })
      .finally(() => {
        if (active) setProfilLoaded(true)
      })
    return () => {
      active = false
    }
  }, [mounted])

  const statut = profil?.statutValidation
  const estValide = statut === 'VALIDE'
  const typePersonnel = profil?.typePersonnel as string | undefined

  useEffect(() => {
    if (profilLoaded && statut === 'REJETE') {
      toast.error(t('personnel.attente.rejeteTitre'))
    }
  }, [profilLoaded, statut, toast, t])

  useEffect(() => {
    if (!profilLoaded || !typePersonnel) return
    const rule = ACCESS_RULES.find(
      (entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`),
    )
    if (rule?.types && !rule.types.includes(typePersonnel)) {
      toast.error(t('personnel.layout.accesRefuse'))
      router.replace('/personnel/tableau-de-bord')
    }
  }, [pathname, profilLoaded, router, t, toast, typePersonnel])

  const handleLogout = async () => {
    await logout()
    router.replace('/personnel/connexion')
  }

  const previousPath = useRef(pathname)
  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname
      queueMicrotask(() => setMobileOpen(false))
    }
  }, [pathname])

  const today = useMemo(() => {
    const locale = i18n.language?.startsWith('en') ? 'en-GB' : 'fr-FR'
    return new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })
  }, [i18n.language])

  if (!mounted || (!profilLoaded && !profilError)) {
    return (
      <div className="dashboard-theme dashboard-shell flex min-h-dvh items-center justify-center">
        <LoadingSpinner label={t('personnel.layout.chargement')} />
      </div>
    )
  }

  if (profilError) {
    return (
      <div className="dashboard-theme dashboard-shell flex min-h-dvh items-center justify-center p-4">
        <GlassCard className="w-full max-w-lg p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 dark:bg-amber-500/10">
            <CloudOff className="h-7 w-7 text-amber-600" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-semibold text-[#0F2C52] dark:text-white">
            {t('personnel.layout.erreurProfil')}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#6B7280] dark:text-[#9CA3AF]">
            {t('personnel.layout.erreurProfilAide')}
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#0F2C52] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#16395F] dark:bg-mint-600 dark:hover:bg-mint-500"
            >
              {t('personnel.attente.actualiser')}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-[#E5E7EB] px-4 py-2.5 text-sm font-semibold text-[#6B7280] hover:bg-[#F3F4F6] dark:border-white/10 dark:text-[#9CA3AF] dark:hover:bg-white/5"
            >
              {t('personnel.attente.deconnexion')}
            </button>
          </div>
        </GlassCard>
      </div>
    )
  }

  const verificationOpen = pathname === '/personnel/verification'

  if (!estValide && !verificationOpen) {
    return (
      <div className="dashboard-theme dashboard-shell flex min-h-dvh items-center justify-center p-4">
        <GlassCard className="w-full max-w-lg p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 dark:bg-amber-500/10">
            <ClipboardList className="h-7 w-7 text-amber-600" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-semibold text-[#0F2C52] dark:text-white">
            {statut === 'REJETE' ? t('personnel.attente.rejeteTitre') : t('personnel.attente.titre')}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#6B7280] dark:text-[#9CA3AF]">
            {t('personnel.attente.intro', {
              etablissement: profil?.etablissement?.nom ?? t('personnel.layout.sansEtablissement'),
            })}
          </p>
          {profil?.validationMotif ? (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">
              {t('personnel.attente.motif')} : {profil.validationMotif}
            </p>
          ) : null}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#0F2C52] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#16395F] dark:bg-mint-600 dark:hover:bg-mint-500"
            >
              {t('personnel.attente.actualiser')}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-[#E5E7EB] px-4 py-2.5 text-sm font-semibold text-[#6B7280] hover:bg-[#F3F4F6] dark:border-white/10 dark:text-[#9CA3AF] dark:hover:bg-white/5"
            >
              {t('personnel.attente.deconnexion')}
            </button>
          </div>
          <Link
            href="/personnel/verification"
            className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg bg-[#0F8A6D] px-4 text-sm font-semibold text-white transition hover:bg-[#0c775e]"
          >
            {t('personnel.attente.deposerNouvellesPieces')}
          </Link>
        </GlassCard>
      </div>
    )
  }

  const pageKey = findPageKey(pathname)
  const pageTitle = pathname === '/personnel/profil'
    ? t('visitor.profil.titlePersonnelPersonal', {
        fonction: profil?.user?.fonction || user?.fonction || t('visitor.profil.notProvided'),
      })
    : pageKey
      ? t(`personnel.layout.${pageKey}`)
      : t('personnel.layout.espace')
  const deniedRule = ACCESS_RULES.find(
    (entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`),
  )
  const accesRefusePage = Boolean(deniedRule?.types && typePersonnel && !deniedRule.types.includes(typePersonnel))

  if (accesRefusePage) {
    return (
      <div className="dashboard-theme dashboard-shell flex min-h-dvh items-center justify-center p-4">
        <GlassCard className="w-full max-w-lg p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 dark:bg-red-500/10">
            <ClipboardList className="h-7 w-7 text-red-600" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-semibold text-[#0F2C52] dark:text-white">
            {t('personnel.layout.accesRefuseTitre')}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#6B7280] dark:text-[#9CA3AF]">
            {t('personnel.layout.accesRefuseDetail', { page: pageTitle })}
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link
              href="/personnel/tableau-de-bord"
              className="rounded-lg bg-[#0F2C52] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#16395F] dark:bg-mint-600 dark:hover:bg-mint-500"
            >
              {t('personnel.layout.accesRefuseRetour')}
            </Link>
          </div>
        </GlassCard>
      </div>
    )
  }
  const fullName = `${profil?.user?.prenom ?? user?.prenom ?? ''} ${profil?.user?.nom ?? user?.nom ?? ''}`
    .replace(/\s+/g, ' ')
    .trim()
  const etablissementVerifie = profil?.etablissement?.verificationStatut === 'VERIFIE'

  return (
    <div className="dashboard-theme dashboard-shell flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-[276px] shrink-0 flex-col overflow-hidden bg-[#0B1A33] lg:flex">
        <div className="relative border-b border-white/10 px-4 py-5">
          <PersonnelBrand />
          <p className="mt-4 text-[11px] font-medium text-white/45">
            {t('personnel.layout.espace')}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <p className="min-w-0 truncate text-[13px] font-semibold text-white/90">
              {profil?.etablissement?.nom ?? t('personnel.layout.sansEtablissement')}
              {etablissementVerifie ? (
                <VerifiedMark
                  className="ml-1 inline-block h-3.5 w-3.5 shrink-0 align-[-0.1em]"
                  label={t('personnel.layout.etablissementVerifie')}
                />
              ) : null}
            </p>
          </div>
        </div>

        <Navigation typePersonnel={typePersonnel} pathname={pathname} />
        <AccountPanel profil={profil} user={user} photo={photo} onLogout={() => void handleLogout()} />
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
              aria-label={t('personnel.layout.fermerMenu')}
            />
            <motion.aside
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              className="fixed inset-y-0 left-0 z-50 flex w-[300px] flex-col bg-[#0B1A33] lg:hidden"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
                <PersonnelBrand compact />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="grid h-9 w-9 place-items-center rounded-lg text-white/55 transition hover:bg-white/10 hover:text-white"
                  aria-label={t('personnel.layout.fermerMenu')}
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <p className="px-5 pt-4 text-[11px] font-medium text-white/45">
                {t('personnel.layout.espace')}
              </p>
              <Navigation typePersonnel={typePersonnel} pathname={pathname} onNavigate={() => setMobileOpen(false)} />
              <AccountPanel profil={profil} user={user} photo={photo} onLogout={() => void handleLogout()} />
            </motion.aside>
          </>
        ) : null}
      </AnimatePresence>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <header className="dashboard-panel sticky top-0 z-30 flex h-16 items-center gap-3 border-b px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--dashboard-text-muted)] transition-colors hover:bg-[var(--dashboard-surface-muted)] lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label={t('personnel.layout.ouvrirMenu')}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="min-w-0">
            <p className="text-xs text-[var(--dashboard-text-muted)]">
              {t('personnel.layout.espace')}
            </p>
            <h1 className="truncate text-[15px] font-semibold text-[var(--dashboard-text)]">{pageTitle}</h1>
          </div>

          <div className="ml-auto flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] px-3 py-1.5 text-xs text-[var(--dashboard-text-muted)] xl:inline-flex">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="">{today}</span>
            </span>
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" aria-hidden="true" />
              {t('personnel.layout.enLigne')}
            </span>
            <Link
              href="/personnel/chat"
              className="relative grid h-9 w-9 place-items-center rounded-full border border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] text-[var(--dashboard-text-muted)] transition hover:text-[var(--dashboard-text)]"
              aria-label={t('messaging.title')}
              title={t('messaging.title')}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {counters.unreadMessages > 0 ? (
                <span className="absolute -right-1 -top-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-[#25D366] px-1 text-[10px] font-semibold leading-[18px] text-white">
                  {counters.unreadMessages > 99 ? '99+' : counters.unreadMessages}
                </span>
              ) : null}
            </Link>
            <Link
              href="/personnel/notifications"
              className="relative grid h-9 w-9 place-items-center rounded-full border border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] text-[var(--dashboard-text-muted)] transition hover:text-[var(--dashboard-text)]"
              aria-label={t('personnel.layout.notifications')}
              title={t('personnel.layout.notifications')}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadNotifications > 0 ? (
                <span className="absolute -right-1 -top-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-[18px] text-white">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              ) : null}
            </Link>
            <DashboardThemeToggle />
            <LanguageSwitcher />
            <DashboardProfileMenu
              name={fullName}
              avatarName={fullName}
              email={profil?.user?.email ?? user?.email}
              photo={profil?.user?.photoProfil ?? user?.photoProfil}
              roleLabel={typePersonnel ? t(`personnel.layout.poste.${typePersonnel}`) : t('personnel.layout.espace')}
              verified={estValide}
              verifiedLabel={t('dashboard.profil.verifie')}
              profileHref="/personnel/profil"
              settingsHref="/personnel/parametres"
              securityHref="/personnel/securite"
              guideHref="/guide-utilisation"
              onLogout={() => void handleLogout()}
            />
          </div>
        </header>

        <main className={`flex-1 pb-6 ${fullWidth ? 'px-1.5 sm:px-2.5 lg:px-3' : 'px-4 sm:px-6 lg:px-8'}`}>{children}</main>
        <DashboardFooter />
      </div>
    </div>
  )
}

export default function PersonnelLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { user, isAuthenticated, isPersonnel, mounted } = useAuth()
  const { t } = useTranslation()
  const router = useRouter()

  const isPublicProfile = /^\/personnel\/[0-9a-fA-F-]{36}$/.test(pathname)
  // Pages d'authentification du personnel : connexion et inscription sont
  // publiques (elles utilisent AuthLayout), comme la racine du portail.
  const isAuthPage =
    pathname === '/personnel/connexion' || pathname === '/personnel/inscription'
  const isPublicRoot = pathname === '/personnel' || isPublicProfile || isAuthPage
  const isMessagingRoute = /\/messages(?:\/|$)|\/chat(?:\/|$)/.test(pathname ?? '')

  useEffect(() => {
    if (isPublicRoot || !mounted) return
    if (!isAuthenticated) {
      router.replace('/personnel/connexion')
      return
    }
    if (!isPersonnel) {
      router.replace(destinationForUser(user ?? {}))
    }
  }, [isPublicRoot, mounted, isAuthenticated, isPersonnel, pathname, router, user])

  if (isPublicRoot) {
    return children
  }

  // La messagerie est plein écran : ni sidebar personnel, ni footer.
  if (isMessagingRoute && mounted && isAuthenticated && isPersonnel) {
    return children
  }

  if (!mounted || !isAuthenticated || !isPersonnel) {
    return (
      <div className="dashboard-theme dashboard-shell flex min-h-dvh items-center justify-center">
        <LoadingSpinner label={t('personnel.layout.chargement')} />
      </div>
    )
  }

  return <PersonnelShell>{children}</PersonnelShell>
}
