'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

import { useAuth } from '@/hooks/useAuth'
import RoleProfilePage from '@/components/profile/RoleProfilePage'

/**
 * Profil générique pour les rôles qui n'ont pas d'espace dédié.
 *
 * Les médecins ont leur propre page dans le tableau de bord : `/profil` ne
 * doit jamais afficher une seconde version de leur profil. Ils y sont
 * redirigés, ce qui sécurise aussi tous les liens anciens qui pointent encore
 * vers cette adresse.
 */
export default function ProfilPage() {
  const { user, mounted } = useAuth()
  const router = useRouter()
  const roles: string[] = Array.isArray(user?.roles) ? user.roles : []
  const isMedecin = roles.includes('ROLE_MEDECIN')

  useEffect(() => {
    if (!mounted || !isMedecin) return
    router.replace('/medecin/profil')
  }, [mounted, isMedecin, router])

  if (!mounted || isMedecin) return null
  if (roles.includes('ROLE_ETABLISSEMENT')) return <RoleProfilePage role="manager" />
  if (roles.includes('ROLE_ADMIN')) return <RoleProfilePage role="admin" />
  if (roles.includes('ROLE_PERSONNEL')) return <RoleProfilePage role="personnel" />

  return <RoleProfilePage role="patient" />
}
