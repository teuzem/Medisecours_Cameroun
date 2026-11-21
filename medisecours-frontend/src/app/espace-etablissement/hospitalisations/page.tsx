'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import HospitalisationsWorkspace from '@/components/hospitalisations/HospitalisationsWorkspace'
import { destinationForUser } from '@/lib/auth-routing'

export default function EtablissementHospitalisationsPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const { user, isAuthenticated, isAdmin, isEtablissement, mounted } = useAuth()

  useEffect(() => {
    if (!mounted) return
    if (!isAuthenticated) {
      router.replace('/login')
      return
    }
    if (!isEtablissement && !isAdmin) {
      router.replace(destinationForUser(user ?? {}))
    }
  }, [mounted, isAuthenticated, isEtablissement, isAdmin, router, user])

  if (!mounted || !isAuthenticated || (!isEtablissement && !isAdmin)) {
    return <main className="dashboard-theme flex min-h-dvh items-center justify-center bg-[#F4F2EE] text-sm text-[#35506B]">{t('hospitalisations.table.loading')}</main>
  }

  return (
    <main className="dashboard-theme min-h-dvh bg-[#F4F2EE] px-4 py-6 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <HospitalisationsWorkspace scope="etablissement" backHref="/espace-etablissement" />
      </div>
    </main>
  )
}
