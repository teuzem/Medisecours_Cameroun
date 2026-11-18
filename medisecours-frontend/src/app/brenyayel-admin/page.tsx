'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { Loader2, LockKeyhole, Mail, ShieldAlert, ArrowRight } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import AuthLayout from '@/components/auth/AuthLayout'
import MfaChallenge from '@/components/security/MfaChallenge'
import { MFA_PENDING_STORAGE_KEY } from '@/contexts/AuthContext'

/**
 * Portail d'administration — volontairement absent de toute la navigation
 * (ni header, ni pied de page, ni plan du site). Diffusé uniquement aux
 * administrateurs qui en connaissent l'adresse.
 *
 * Seules les connexions d'administrateurs disposant d'une adresse du domaine
 * interne sont acceptées ; le backend le vérifie, pas seulement le client.
 */
export default function AdminPortalPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const router = useRouter()
  const { loginWithAdminPortal, completeMfaLogin } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [mfaChallenge, setMfaChallenge] = useState<any>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading) return
    setLoading(true)
    try {
      const result = await loginWithAdminPortal(email.trim().toLowerCase(), password)
      if (result?.status === 'mfa' && result.challenge) {
        setMfaChallenge(result.challenge)
        return
      }
      toast.success(t('visitor.adminLogin.success'))
      router.push('/admin')
    } catch (error: any) {
      const status = error?.response?.status
      if (status === 401 || status === 423) {
        toast.error(t('visitor.adminLogin.badCredentials'))
      } else if (status === 403) {
        toast.error(apiErrorMessage(error, t('visitor.adminLogin.badCredentials')))
      } else if (status === 429) {
        toast.error(t('visitor.adminLogin.tooManyAttempts'))
      } else {
        toast.error(apiErrorMessage(error, t('visitor.adminLogin.badCredentials')))
      }
    } finally {
      setLoading(false)
    }
  }

  if (mfaChallenge) {
    return (
      <AuthLayout
        title={t('security.challenge.title')}
        description={t('security.pageSubtitle')}
        variant="admin"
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
            await completeMfaLogin({ token: session.token, user: session.user })
            toast.success(t('visitor.adminLogin.success'))
            router.push('/admin')
          }}
        />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title={t('visitor.adminLogin.title')}
      description={t('visitor.adminLogin.description')}
      variant="admin"
    >
      <div className="mb-5 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="text-justify min-w-0">
          <p className="font-semibold">{t('visitor.adminLogin.restrictionNote')}</p>
          <p className="mt-1 text-amber-900/85 dark:text-amber-100/80">{t('visitor.adminLogin.domainHint')}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="admin-login-email" className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {t('visitor.adminLogin.emailLabel')}
          </label>
          <div className="relative mt-2">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="admin-login-email"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoFocus
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t('visitor.adminLogin.emailPlaceholder')}
              className="min-h-12 w-full rounded-lg border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
          </div>
        </div>

        <div>
          <label htmlFor="admin-login-password" className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {t('visitor.adminLogin.passwordLabel')}
          </label>
          <div className="relative mt-2">
            <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="admin-login-password"
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={t('visitor.adminLogin.passwordPlaceholder')}
              className="min-h-12 w-full rounded-lg border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0B1A33] px-4 text-sm font-semibold text-white transition hover:bg-[#16395F] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          {loading ? t('visitor.adminLogin.submitting') : t('visitor.adminLogin.submit')}
        </button>
      </form>
    </AuthLayout>
  )
}
