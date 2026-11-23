'use client'

import { createContext, useContext, useCallback, useEffect, useState, type ReactNode } from 'react'
import api, { lastRefreshFailedTransiently, refreshSession, setAccessToken } from '../api/axios'
import { deviceSignalHeaders } from '../lib/deviceFingerprint'
import { isMfaChallenge } from '../lib/security'
import { adminPortalRequiredError, isAdminProfile } from '../lib/auth-routing'

const AuthContext = createContext<any>(null)

export const MFA_PENDING_STORAGE_KEY = 'medisecours_mfa_pending'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null)
  const [user, setUser] = useState<any>(null)
  const [mounted, setMounted] = useState(false)

  const persist = useCallback((newToken: string, newUser: any) => {
    setAccessToken(newToken)
    setToken(newToken)
    setUser(newUser)
  }, [])

  useEffect(() => {
    let active = true
    let timer: number | undefined
    // Retry once on a network/server failure and keep `mounted` false until it
    // settles, otherwise guards redirect a logged-in user to /login.
    refreshSession().then((session) => {
      if (!active) return
      if (session) {
        persist(session.token, session.user)
        setMounted(true)
        return
      }
      if (!lastRefreshFailedTransiently()) {
        setMounted(true)
        return
      }
      timer = window.setTimeout(() => {
        if (!active) return
        refreshSession().then((retried) => {
          if (!active) return
          if (retried) persist(retried.token, retried.user)
          setMounted(true)
        })
      }, 1500)
    })
    return () => {
      active = false
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [persist])

  const persistPendingChallenge = useCallback((challenge: unknown, firstStep: 'password' | 'google') => {
    try {
      sessionStorage.setItem(MFA_PENDING_STORAGE_KEY, JSON.stringify({ challenge, firstStep }))
    } catch {
      // sessionStorage indisponible (navigation privée) : le défi reste en mémoire locale
    }
  }, [])

  const clearPendingChallenge = useCallback(() => {
    try {
      sessionStorage.removeItem(MFA_PENDING_STORAGE_KEY)
    } catch {
      // ignoré
    }
  }, [])

  const loginWithAdminPortal = useCallback(async (email: string, password: string) => {
    const { data } = await api.post('/api/auth/admin-login', { email, password })
    if (isMfaChallenge(data)) {
      persistPendingChallenge(data, 'password')
      return { status: 'mfa' as const, challenge: data }
    }
    persist(data.token, data.user)
    return { status: 'ok' as const, user: data.user }
  }, [persist, persistPendingChallenge])

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await api.post('/api/auth/login', { email, password }, {
      headers: await deviceSignalHeaders(),
    })
    if (isMfaChallenge(data)) {
      persistPendingChallenge(data, 'password')
      return { status: 'mfa' as const, challenge: data }
    }
    // Les formulaires patient, médecin, personnel et établissement ne
    // mémorisent jamais une session d'administration.
    if (isAdminProfile(data.user)) {
      throw adminPortalRequiredError()
    }
    persist(data.token, data.user)
    return { status: 'ok' as const, user: data.user }
  }, [persist, persistPendingChallenge])

  const loginWithGoogle = useCallback(async (googleIdToken: string) => {
    const { data } = await api.post('/api/auth/google', { googleIdToken }, {
      headers: await deviceSignalHeaders(),
    })
    if (isMfaChallenge(data)) {
      persistPendingChallenge(data, 'google')
      return { status: 'mfa' as const, challenge: data }
    }
    if (isAdminProfile(data.user)) {
      throw adminPortalRequiredError()
    }
    persist(data.token, data.user)
    return { status: 'ok' as const, user: data.user }
  }, [persist, persistPendingChallenge])

  const completeMfaLogin = useCallback(async (
    session: { token: string; user: any },
    options?: { allowAdmin?: boolean },
  ) => {
    // Le portail admin appelle sans option ; les formulaires grand public
    // passent allowAdmin: false, y compris après MFA ou passkey.
    if (options?.allowAdmin === false && isAdminProfile(session.user)) {
      throw adminPortalRequiredError()
    }
    clearPendingChallenge()
    persist(session.token, session.user)
  }, [persist, clearPendingChallenge])

  const register = useCallback(async (payload: any, config?: { timeout?: number }) => {
    const { data } = await api.post('/api/auth/register', payload, config)
    return data
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout')
    } finally {
      setAccessToken(null)
      setToken(null)
      setUser(null)
    }
  }, [])

  const updateUser = useCallback((newUser: any) => {
    setUser(newUser)
  }, [])

  const isAuthenticated = Boolean(token)
  const isAdmin = Boolean(user?.roles?.includes('ROLE_ADMIN'))
  const isSuperAdmin = Boolean(user?.roles?.includes('ROLE_SUPER_ADMIN'))
  const isMedecin = Boolean(user?.roles?.includes('ROLE_MEDECIN'))
  const isEtablissement = Boolean(user?.roles?.includes('ROLE_ETABLISSEMENT'))
  const isPersonnel = Boolean(user?.roles?.includes('ROLE_PERSONNEL'))

  return (
    <AuthContext.Provider
      value={{ user, token, isAuthenticated, isAdmin, isSuperAdmin, isMedecin, isEtablissement, isPersonnel, mounted, login, loginWithGoogle, loginWithAdminPortal, completeMfaLogin, register, logout, updateUser }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuthContext() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuthContext doit être utilisé dans un AuthProvider')
  return ctx
}
