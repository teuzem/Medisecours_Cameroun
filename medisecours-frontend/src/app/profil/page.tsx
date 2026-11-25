'use client'

import { useAuth } from '@/hooks/useAuth'
import RoleProfilePage from '@/components/profile/RoleProfilePage'
import UserProfilePage from '@/components/profile/UserProfilePage'

export default function ProfilPage() {
  const { user } = useAuth()
  const roles: string[] = Array.isArray(user?.roles) ? user.roles : []

  if (roles.includes('ROLE_ETABLISSEMENT')) return <RoleProfilePage role="manager" />
  if (roles.includes('ROLE_ADMIN')) return <RoleProfilePage role="admin" />
  if (roles.includes('ROLE_PERSONNEL')) return <RoleProfilePage role="personnel" />
  if (roles.includes('ROLE_MEDECIN')) return <UserProfilePage />

  return <RoleProfilePage role="patient" />
}
