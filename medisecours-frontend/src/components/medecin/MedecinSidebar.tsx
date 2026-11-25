'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import SecurityShield from '../security/SecurityShield'
import {
  BadgeCheck,
  BarChart3,
  Bell,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Pill,
  Settings,
  Siren,
  Stethoscope,
  Users,
  Video,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import UserAvatar from '../ui/UserAvatar'
import BrandLogo from '../layout/BrandLogo'
import { useNotification } from '../../contexts/NotificationContext'

type NavGroup = {
  labelKey: string
  items: Array<{ href: string; labelKey: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number | string; 'aria-hidden'?: boolean | string }>; exact?: boolean; badge?: string }>
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'medecin.sidebar.workspace',
    items: [
      { href: '/medecin', labelKey: 'medecin.sidebar.overview', icon: LayoutDashboard, exact: true },
      { href: '/medecin/consultations', labelKey: 'medecin.sidebar.consultations', icon: CalendarClock, badge: 'consultations' },
      { href: '/medecin/consultations-presentielles', labelKey: 'consultationFlow.nav.medecin', icon: Stethoscope },
      { href: '/medecin/alertes', labelKey: 'medecin.sidebar.sosAlerts', icon: Siren },
    ],
  },
  {
    labelKey: 'medecin.sidebar.medicalTracking',
    items: [
      { href: '/medecin/patients', labelKey: 'medecin.sidebar.myPatients', icon: Users },
      { href: '/medecin/teleconsultation', labelKey: 'teleconsultation.nav.medecin', icon: Video },
      { href: '/medecin/rapports', labelKey: 'medecin.sidebar.reports', icon: BarChart3 },
    ],
  },
  {
    labelKey: 'medecin.sidebar.communication',
    items: [
      { href: '/medecin/messages', labelKey: 'medecin.sidebar.messages', icon: MessageCircle, badge: 'unread' },
      { href: '/medecin/notifications', labelKey: 'medecin.sidebar.notifications', icon: Bell, badge: 'notifications' },
    ],
  },
  {
    labelKey: 'medecin.sidebar.resources',
    items: [
      { href: '/medecin/prescriptions', labelKey: 'medecin.sidebar.prescriptions', icon: ClipboardCheck },
      { href: '/medecin/pharmacy', labelKey: 'medecin.sidebar.pharmacy', icon: Pill },
      { href: '/medecin/avis', labelKey: 'medecin.sidebar.patientReviews', icon: MessageCircle },
      { href: '/medecin/guide-utilisation', labelKey: 'medecin.sidebar.guide', icon: Stethoscope },
    ],
  },
  {
    labelKey: 'medecin.sidebar.account',
    items: [
      { href: '/medecin/verification', labelKey: 'verification.nav.medecin', icon: BadgeCheck },
      { href: '/medecin/profil', labelKey: 'medecin.sidebar.profileTitle', icon: Users },
      { href: '/medecin/securite', labelKey: 'medecin.sidebar.security', icon: SecurityShield },
      { href: '/medecin/parametres', labelKey: 'medecin.sidebar.settings', icon: Settings },
    ],
  },
]

/** Navigation du tableau de bord médecin. Même grammaire visuelle que celle
 *  du patient : navy profond, groupe aérés, barre d'état active, badges
 *  discrets. Le bloc d'aide inactif a été retiré ; le guide et le profil sont
 *  de vraies entrées de navigation. */
export default function MedecinSidebar({ setMobileOpen }: { setMobileOpen?: (open: boolean) => void }) {
  const pathname = usePathname()
  const router = useRouter()
  const { user, logout } = useAuth()
  const { unreadCount, pendingConsultationCount, notificationCount } = useNotification()
  const { t } = useTranslation()

  const onMessages = pathname.startsWith('/medecin/messages') || pathname.startsWith('/medecin/chat')
  const displayUnread = onMessages ? 0 : unreadCount
  const isActive = (href: string, exact?: boolean) => exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)

  const badgeFor = (type?: string) => {
    const value = type === 'consultations' ? pendingConsultationCount
      : type === 'unread' ? displayUnread
        : type === 'notifications' ? notificationCount : 0
    if (!value) return null
    return (
      <span className="min-w-5 shrink-0 rounded-full bg-red-500 px-1.5 py-0.5 text-center text-[11px] font-semibold text-white">
        {value > 99 ? '99+' : value}
      </span>
    )
  }

  const fullName = `${user?.prenom ?? ''} ${user?.nom ?? ''}`.replace(/\s+/g, ' ').trim()

  return (
    <aside className="flex h-full flex-col bg-[#0B1A33] text-white">
      <Link href="/medecin" className="flex h-[84px] shrink-0 items-center px-5" onClick={() => setMobileOpen?.(false)}>
        <BrandLogo size="md" priority variant="on-dark" />
      </Link>

      <nav aria-label={t('medecin.sidebar.professionalSpace')} className="mt-2 flex-1 overflow-y-auto px-3 pb-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.labelKey} className="mb-5 last:mb-0">
            <p className="mb-2 px-3 text-[11px] font-medium text-white/40">{t(group.labelKey)}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon
                const active = isActive(item.href, item.exact)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen?.(false)}
                    aria-current={active ? 'page' : undefined}
                    className={`group relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition ${
                      active ? 'bg-white/10 text-white' : 'text-white/62 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {active && <span className="absolute bottom-2 left-0 top-2 w-[4px] rounded-r-full bg-mint-300" aria-hidden="true" />}
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-mint-300' : 'text-white/50 group-hover:text-white/80'}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
                    {badgeFor(item.badge)}
                    {active && <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.06] p-3">
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar name={fullName} photo={user?.photoProfil} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-white">Dr {fullName}</p>
              <p className="truncate text-[11px] text-white/45">{user?.specialite || t('medecin.sidebar.doctorRole')}</p>
            </div>
            <Link
              href="/medecin/profil"
              onClick={() => setMobileOpen?.(false)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
              aria-label={t('medecin.sidebar.profileTitle')}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <button
            type="button"
            onClick={() => { logout(); router.push('/login') }}
            className="mt-3 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[12px] font-medium text-white/60 transition hover:bg-red-500/10 hover:text-red-200"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" /> {t('medecin.sidebar.logout')}
          </button>
        </div>
      </div>
    </aside>
  )
}
