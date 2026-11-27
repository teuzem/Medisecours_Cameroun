'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { BookOpen, ChevronDown, LogOut, Settings, ShieldCheck, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import UserAvatar from '../ui/UserAvatar'
import VerifiedMark from '../ui/VerifiedMark'

type Tone = 'default' | 'sand'

const TONES: Record<Tone, {
  button: string
  panel: string
  name: string
  muted: string
  divider: string
  item: string
  itemIcon: string
}> = {
  default: {
    button:
      'border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] text-[var(--dashboard-text)] hover:border-[var(--dashboard-text-muted)]',
    panel: 'border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] text-[var(--dashboard-text)]',
    name: 'text-[var(--dashboard-text)]',
    muted: 'text-[var(--dashboard-text-muted)]',
    divider: 'border-[var(--dashboard-border)]',
    item: 'text-[var(--dashboard-text)] hover:bg-[var(--dashboard-surface-muted)]',
    itemIcon: 'text-[var(--dashboard-text-muted)]',
  },
  sand: {
    button: 'border-[#E3DED2] bg-white text-[#132B45] hover:border-[#C9D2DE]',
    panel: 'border-[#E3DED2] bg-[#FBFAF6] text-[#132B45]',
    name: 'text-[#132B45]',
    muted: 'text-[#6D7B8D]',
    divider: 'border-[#E8E3D8]',
    item: 'text-[#26384F] hover:bg-[#F1EDE3]',
    itemIcon: 'text-[#8A97A8]',
  },
}

/**
 * Menu de profil partagé par tous les tableaux de bord.
 *
 * Il affiche le compte réellement connecté (nom, email, rôle, photo servie par
 * l'API) et expose des actions fonctionnelles : profil, paramètres, guide et
 * déconnexion. Fermeture au clic extérieur, à Échap et au changement de page.
 */
export default function DashboardProfileMenu({
  name,
  avatarName,
  email,
  photo,
  roleLabel,
  verified = false,
  verifiedLabel,
  profileHref,
  settingsHref,
  securityHref,
  guideHref,
  onLogout,
  tone = 'default',
  showName = true,
  className = '',
}: {
  name?: string | null
  avatarName?: string | null
  email?: string | null
  photo?: string | null
  roleLabel?: string | null
  verified?: boolean
  verifiedLabel?: string
  profileHref: string
  settingsHref?: string
  securityHref?: string
  guideHref?: string
  onLogout: () => void | Promise<void>
  tone?: Tone
  showName?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const styles = TONES[tone]
  const displayName = (name ?? '').trim() || t('dashboard.profil.compte', 'Mon compte')
  const initialsName = avatarName || name || ''

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const close = () => setOpen(false)

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t('dashboard.profil.ouvrirMenu', 'Ouvrir le menu du profil')}
        className={`flex min-h-10 items-center gap-2 rounded-full border py-1 pl-1 pr-2.5 text-left transition ${styles.button}`}
      >
        <UserAvatar name={initialsName} photo={photo} size="sm" />
        {showName ? (
          <span className="hidden min-w-0 max-w-[140px] items-center gap-1.5 md:flex">
            <span className={`truncate text-xs font-semibold ${styles.name}`}>{displayName}</span>
            {verified ? (
              <VerifiedMark
                className="ml-0.5 inline-block h-3.5 w-3.5 shrink-0 align-[-0.1em]"
                label={verifiedLabel || t('dashboard.profil.verifie', 'Profil vérifié')}
              />
            ) : null}
          </span>
        ) : null}
        <ChevronDown
          className={`hidden h-3.5 w-3.5 shrink-0 transition-transform sm:block ${styles.muted} ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            id={menuId}
            role="menu"
            aria-label={t('dashboard.profil.menu', 'Menu du profil')}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className={`absolute right-0 top-full z-50 mt-2 w-72 origin-top-right overflow-hidden rounded-xl border shadow-xl shadow-slate-900/10 ${styles.panel}`}
          >
            <div className={`border-b px-4 py-4 ${styles.divider}`}>
              <div className="flex items-start gap-3">
                <UserAvatar name={initialsName} photo={photo} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className={`truncate text-sm font-semibold ${styles.name}`}>{displayName}</p>
                    {verified ? (
                      <VerifiedMark
                        className="ml-0.5 inline-block h-4 w-4 shrink-0 align-[-0.1em]"
                        label={verifiedLabel || t('dashboard.profil.verifie', 'Profil vérifié')}
                      />
                    ) : null}
                  </div>
                  {email ? <p className={`mt-0.5 truncate text-xs ${styles.muted}`}>{email}</p> : null}
                  {roleLabel ? (
                    <p className={`mt-1 truncate text-[11px] font-semibold ${styles.muted}`}>{roleLabel}</p>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="py-1.5">
              <Link
                href={profileHref}
                role="menuitem"
                onClick={close}
                className={`flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition ${styles.item}`}
              >
                <UserRound className={`h-4 w-4 shrink-0 ${styles.itemIcon}`} aria-hidden="true" />
                {t('dashboard.profil.monProfil', 'Mon profil')}
              </Link>
              {settingsHref && settingsHref !== profileHref ? (
                <Link
                  href={settingsHref}
                  role="menuitem"
                  onClick={close}
                  className={`flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition ${styles.item}`}
                >
                  <Settings className={`h-4 w-4 shrink-0 ${styles.itemIcon}`} aria-hidden="true" />
                  {t('dashboard.profil.parametres', 'Paramètres')}
                </Link>
              ) : null}
              {securityHref ? (
                <Link
                  href={securityHref}
                  role="menuitem"
                  onClick={close}
                  className={`flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition ${styles.item}`}
                >
                  <ShieldCheck className={`h-4 w-4 shrink-0 ${styles.itemIcon}`} aria-hidden="true" />
                  {t('dashboard.profil.securite', 'Sécurité')}
                </Link>
              ) : null}
              {guideHref ? (
                <Link
                  href={guideHref}
                  role="menuitem"
                  onClick={close}
                  className={`flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition ${styles.item}`}
                >
                  <BookOpen className={`h-4 w-4 shrink-0 ${styles.itemIcon}`} aria-hidden="true" />
                  {t('dashboard.profil.guide', "Guide d'utilisation")}
                </Link>
              ) : null}
            </div>

            <div className={`border-t py-1.5 ${styles.divider}`}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close()
                  void onLogout()
                }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-[#C2413A] transition hover:bg-[#FBEAE8]"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t('dashboard.profil.deconnexion', 'Se déconnecter')}
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
