'use client'

import { FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Loader2, LockKeyhole, Mail, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import AuthLayout from '@/components/auth/AuthLayout'
import MfaChallenge from '@/components/security/MfaChallenge'
import { MFA_PENDING_STORAGE_KEY } from '@/contexts/AuthContext'
import type { MfaChallengePayload } from '@/lib/security'
import { destinationForUser, isAdminPortalRequiredError } from '@/lib/auth-routing'

/**
 * Connexion du personnel de santé.
 *
 * Même architecture visuelle que toutes les interfaces de connexion
 * (AuthLayout variant="personnel") : panneau photo contextualisé,
 * identifiants du compte ouvert par l'établissement.
 */
export default function PersonnelConnexionPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const router = useRouter()
  const { user, isAuthenticated, isPersonnel, mounted, login, completeMfaLogin } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [mfaChallenge, setMfaChallenge] = useState<MfaChallengePayload | null>(null)

  // Un personnel déjà connecté n'a rien à faire sur cette page : il part
  // directement sur son espace de travail.
  useEffect(() => {
    if (!mounted || !isAuthenticated) return
    if (isPersonnel) {
      router.replace('/personnel/tableau-de-bord')
      return
    }
    router.replace(destinationForUser(user ?? {}))
  }, [mounted, isAuthenticated, isPersonnel, router, user])

  if (mounted && isAuthenticated) {
    return null
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading) return
    setError('')
    if (!email.trim() || !password) return
    setLoading(true)
    try {
      const result = await login(email.trim().toLowerCase(), password)
      if (result?.status === 'mfa' && result.challenge) {
        setMfaChallenge(result.challenge)
        return
      }
      router.replace(destinationForUser(result?.user ?? {}))
    } catch (caught: any) {
      setError(isAdminPortalRequiredError(caught)
        ? t('personnel.portail.connexion.adminPortalRequired')
        : apiErrorMessage(caught, t('personnel.portail.connexion.erreur')))
    } finally {
      setLoading(false)
    }
  }

  if (mfaChallenge) {
    return (
      <AuthLayout
        title={t('security.challenge.title')}
        description={t('security.pageSubtitle')}
        variant="personnel"
      >
        <MfaChallenge
          challenge={mfaChallenge}
          firstStep="password"
          onCancel={() => {
            try {
              sessionStorage.removeItem(MFA_PENDING_STORAGE_KEY)
            } catch {
              // sessionStorage indisponible : ignoré
            }
            setMfaChallenge(null)
          }}
          onVerified={async (session) => {
            try {
              await completeMfaLogin({ token: session.token, user: session.user }, { allowAdmin: false })
            } catch (caught) {
              if (isAdminPortalRequiredError(caught)) {
                toast.error(t('personnel.portail.connexion.adminPortalRequired'))
                setMfaChallenge(null)
                setError(t('personnel.portail.connexion.adminPortalRequired'))
                return
              }
              throw caught
            }
            toast.success(t('visitor.login.successWelcome'))
            router.replace(destinationForUser(session.user as { roles?: string[] }))
          }}
        />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title={t('personnel.portail.connexion.titre')}
      description={t('personnel.portail.connexion.intro')}
      variant="personnel"
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="portail-email" className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {t('personnel.portail.connexion.email')}
          </label>
          <div className="relative mt-2">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="portail-email"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoFocus
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t('personnel.portail.connexion.emailPlaceholder')}
              className="min-h-12 w-full rounded-lg border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="portail-password" className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {t('personnel.portail.connexion.motDePasse')}
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-primary-500 underline-offset-2 hover:underline dark:text-primary-200"
            >
              {t('personnel.portail.connexion.oublie')}
            </Link>
          </div>
          <div className="relative mt-2">
            <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="portail-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={t('personnel.portail.connexion.motDePassePlaceholder')}
              className="min-h-12 w-full rounded-lg border border-slate-200 bg-slate-50 py-3 pl-10 pr-11 text-sm text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label={
                showPassword
                  ? t('personnel.portail.connexion.masquer')
                  : t('personnel.portail.connexion.afficher')
              }
            >
              {showPassword
                ? <EyeOff className="h-4 w-4" aria-hidden="true" />
                : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {error ? (
          <p className="text-justify rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300 lg:text-left">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0B1A33] px-4 text-sm font-semibold text-white transition hover:bg-[#16395F] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading
            ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          {loading
            ? t('personnel.portail.connexion.chargement')
            : t('personnel.portail.connexion.seConnecter')}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
        {t('personnel.portail.connexion.pasDeCompte')}{' '}
        <Link
          href="/personnel/inscription"
          className="font-semibold text-primary-500 underline underline-offset-2 hover:text-primary-600 dark:text-primary-200"
        >
          {t('personnel.portail.connexion.creerCompte')}
        </Link>
      </p>
    </AuthLayout>
  )
}
