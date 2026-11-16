'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import LoadingSpinner from '@/components/ui/LoadingSpinner'
import SecurityCenter from '@/components/security/SecurityCenter'
import { useAuth } from '@/hooks/useAuth'
import { destinationForUser } from '@/lib/auth-routing'

export default function EtablissementSecurityPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const pathname = usePathname()
  const { isAuthenticated, isEtablissement, isAdmin, mounted, user } = useAuth()

  const canAccess = isEtablissement || isAdmin

  useEffect(() => {
    if (!mounted) return
    if (!isAuthenticated) {
      router.replace(`/login?from=${encodeURIComponent(pathname)}`)
      return
    }
    if (!canAccess) {
      router.replace(destinationForUser(user ?? {}))
    }
  }, [mounted, isAuthenticated, canAccess, pathname, router, user])

  if (!mounted || !isAuthenticated || !canAccess) {
    return (
      <div className="dashboard-theme flex min-h-dvh items-center justify-center bg-[#F4F2EE]">
        <LoadingSpinner label={t('security.pageTitle')} />
      </div>
    )
  }

  return (
    <div className="dashboard-theme min-h-dvh bg-[#F4F2EE] dark:bg-[#0C1A2C]">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-end border-b border-[#E5E0D5] bg-[#FBFAF6]/95 px-4 backdrop-blur sm:px-6 dark:border-white/10 dark:bg-[#0C1A2C]/95">
        <Link
          href="/espace-etablissement"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#E3DED2] bg-white px-3 text-xs font-semibold text-[#132B45] transition hover:border-[#C9D2DE] dark:border-white/10 dark:bg-white/5 dark:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('security.backToDashboard')}
        </Link>
      </header>
      <main>
        <SecurityCenter backHref="/espace-etablissement" />
      </main>
    </div>
  )
}
