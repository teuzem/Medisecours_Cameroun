'use client'

import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Sun, Moon, MessageCircle, UserCircle, LogOut, Home, MapPin, Cross, Users, ChevronDown, LayoutDashboard, Bell, Stethoscope, Activity, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { useUnreadCount } from '@/hooks/useUnreadCount'
import { useMessagingCounters } from '@/hooks/useMessagingCounters'
import { useNotification } from '@/contexts/NotificationContext'
import { useTheme } from '@/hooks/useTheme'
import { resolveImgPath } from '@/lib/config'
import { destinationForUser } from '@/lib/auth-routing'
import LanguageSwitcher from '../ui/LanguageSwitcher'
import BrandLogo from './BrandLogo'
import BreadcrumbBar from './BreadcrumbBar'
import GlobalSearch from '../search/GlobalSearch'
import styles from './Navbar.module.css'

function ConversationAware({ children }: { children: (inConversation: boolean) => ReactNode }) {
  const searchParams = useSearchParams()
  return children(Boolean(searchParams.get('conversation')))
}

export default function Navbar({ breadcrumb = true, showMobileBar = true }: { breadcrumb?: boolean; showMobileBar?: boolean }) {
  const { dark, toggleTheme } = useTheme()
  const { mounted, isAuthenticated, user, isAdmin, isMedecin, isPersonnel, logout } = useAuth()
  const { t } = useTranslation()
  const pathname = usePathname()
  const router = useRouter()
  const { unreadCount: legacyUnreadCount } = useUnreadCount()
  const counters = useMessagingCounters()
  const unreadCount = counters.unreadMessages || legacyUnreadCount
  const { notificationCount: contextNotificationCount } = useNotification()
  const notificationCount = counters.unreadNotifications || contextNotificationCount
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const signedIn = mounted && isAuthenticated
  const staffHome = user ? destinationForUser(user) : '/'
  const isStaff = staffHome !== '/' && staffHome !== '/patient'
  // Le compte patient a aussi droit à son tableau de bord rapide dans le menu.
  const isPatientAccount = staffHome === '/patient'
  const accountHref = isStaff || isPatientAccount ? staffHome : '/profil'
  const accountLabel = isStaff || isPatientAccount ? t('visitor.nav.myDashboard') : t('visitor.nav.myProfile')
  const messagesHref = isMedecin ? '/medecin/messages' : isPersonnel ? '/chat' : isAuthenticated && staffHome === '/patient' ? '/patient/messages' : '/messages'
  const notificationsHref = isMedecin ? '/medecin/notifications' : '/notifications'
  const profileHref = isMedecin ? '/medecin/profil' : isPersonnel ? '/personnel/profil' : '/profil'
  const fullName = [user?.prenom, user?.nom].filter(Boolean).join(' ')
  // Salutation adaptée à l'heure locale, affichée dans le menu compte — jamais de retour à la ligne, même pour un nom très long.
  const hours = new Date().getHours()
  const greeting = hours >= 18 || hours < 5 ? t('visitor.nav.greetEvening') : hours >= 12 ? t('visitor.nav.greetAfternoon') : t('visitor.nav.greetMorning')
  const greetingLine = signedIn ? `${greeting}, ${fullName || accountLabel}` : ''
  const active = (href: string) => href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)

  useEffect(() => {
    if (!menuOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', escape)
    }
  }, [menuOpen])

  const links = [
    { href: '/', label: t('messaging.dashboard', 'Dashboard'), icon: UserRound, count: 0 },
    { href: '/personnels', label: t('visitor.nav.professionnels'), icon: Users, count: 0 },
    { href: '/carte', label: t('visitor.nav.centres'), icon: MapPin, count: 0 },
    ...(signedIn && !isAdmin ? [
      { href: messagesHref, label: t('visitor.nav.messaging'), icon: MessageCircle, count: unreadCount },
      { href: notificationsHref, label: t('visitor.nav.notifications', { defaultValue: 'Notifications' }), icon: Bell, count: notificationCount },
    ] : [
      { href: '/medecins', label: t('visitor.nav.doctors'), icon: Stethoscope, count: 0 },
      { href: '/premiers-soins', label: t('visitor.nav.firstAid'), icon: Cross, count: 0 },
    ]),
  ]

  const navigation = (mobile = false) => (
    <nav className={mobile ? styles.mobileNav : styles.links} aria-label={t('visitor.nav.navigation', { defaultValue: 'Navigation principale' })}>
      {links.map(({ href, label, icon: Icon, count }) => (
        <Link key={href} href={href} className={styles.navLink} aria-current={active(href) ? 'page' : undefined}>
          <span className={styles.navIcon}>
            <Icon size={22} strokeWidth={active(href) ? 2.2 : 1.7} aria-hidden="true" />
            {count > 0 && <span className={styles.badge}>{count > 99 ? '99+' : count}</span>}
          </span>
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  )

  return (
    <>
      <header id="app-topbar" className={styles.header}>
        <div className={styles.inner}>
          <Link href="/" className={styles.logo} aria-label={t('visitor.nav.homeAria')}><BrandLogo size="sm" priority /></Link>
          <GlobalSearch />
          {navigation()}
          <div ref={menuRef} className={styles.account} onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false)
          }}>
            <button ref={menuButtonRef} type="button" className={styles.accountButton} aria-expanded={menuOpen} aria-controls="account-navigation" onClick={() => setMenuOpen(!menuOpen)}>
              <span className={styles.avatar}>
                {signedIn && user?.photoProfil ? <img src={resolveImgPath(user.photoProfil)} alt="" /> : <UserCircle size={25} aria-hidden="true" />}
              </span>
              <span className={styles.accountLabel}>{signedIn ? t('visitor.nav.you', { defaultValue: 'Vous' }) : t('visitor.nav.account', { defaultValue: 'Compte' })}<ChevronDown size={12} aria-hidden="true" /></span>
            </button>
            {menuOpen && <div id="account-navigation" className={styles.dropdown}>
              {signedIn ? <>
                <strong title={greetingLine}>{greetingLine}</strong>
                <Link href={accountHref} onClick={() => setMenuOpen(false)}><LayoutDashboard size={17} aria-hidden="true" />{accountLabel}</Link>
                <Link href={profileHref} onClick={() => setMenuOpen(false)}><UserRound size={17} aria-hidden="true" />{t('visitor.nav.myProfile')}</Link>
                {!isAdmin && <Link href={messagesHref} onClick={() => setMenuOpen(false)}><MessageCircle size={17} aria-hidden="true" />{t('visitor.nav.messaging')}</Link>}
              </> : <Link href="/login" onClick={() => setMenuOpen(false)}><UserCircle size={17} aria-hidden="true" />{t('visitor.nav.login')}</Link>}
              <Link href="/medecins" onClick={() => setMenuOpen(false)}><Stethoscope size={17} aria-hidden="true" />{t('visitor.nav.doctors')}</Link>
              <Link href="/premiers-soins" onClick={() => setMenuOpen(false)}><Cross size={17} aria-hidden="true" />{t('visitor.nav.firstAid')}</Link>
              <Link href="/maladies" onClick={() => setMenuOpen(false)}><Activity size={17} aria-hidden="true" />{t('visitor.nav.orientation')}</Link>
              <button type="button" onClick={toggleTheme}>{dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}{t('visitor.nav.toggleTheme')}</button>
              <div className={styles.language}><LanguageSwitcher /></div>
              {signedIn && <button type="button" onClick={() => { setMenuOpen(false); logout(); router.push('/') }}><LogOut size={17} aria-hidden="true" />{t('visitor.nav.logout')}</button>}
            </div>}
          </div>
          <Link className={styles.workspace} href={signedIn ? accountHref : '/login'}><LayoutDashboard size={19} aria-hidden="true" /><span>{signedIn ? accountLabel : t('visitor.nav.login')}</span></Link>
        </div>
      </header>
      <div className={styles.spacer} />
      {breadcrumb && <BreadcrumbBar />}
      {showMobileBar ? <Suspense fallback={null}><ConversationAware>{(inConversation) => !inConversation && <div className={styles.mobileBar}>{navigation(true)}</div>}</ConversationAware></Suspense> : null}
    </>
  )
}
