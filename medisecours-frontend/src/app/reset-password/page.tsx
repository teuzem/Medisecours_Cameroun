'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Circle,
  Clock3,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  LockKeyhole,
  RefreshCw,
  WifiOff,
} from 'lucide-react'
import AuthLayout from '../../components/auth/AuthLayout'
import { useToast } from '../../components/ui/Toast'
import api from '../../api/axios'
import { useBackendStatus } from '../../hooks/useBackendStatus'
import { useTranslation } from 'react-i18next'

import { apiErrorMessage } from '../../lib/apiError'

// Regex identique à la validation backend - force le même standard
const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/

type FieldErrors = {
  password?: string
  confirm?: string
  general?: string
}

type Status = 'form' | 'success' | 'expired'

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  )
}

/**
 * Réinitialisation du mot de passe via le lien reçu par email :
 *   https://<hôte>/reset-password?token=xxxxx
 */
function ResetPasswordForm() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { t } = useTranslation()
  const toast = useToast()
  const token = searchParams.get('token')
  const { backendStatus, checkBackend } = useBackendStatus()

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState<Status>('form')

  useEffect(() => {
    if (status !== 'success') return
    const timer = window.setTimeout(() => router.replace('/login'), 4000)
    return () => window.clearTimeout(timer)
  }, [status, router])

  const passwordChecks = [
    { label: t('visitor.register.pwMinLength'), valid: password.length >= 8 },
    { label: t('visitor.register.pwUppercase'), valid: /[A-Z]/.test(password) },
    { label: t('visitor.register.pwLowercase'), valid: /[a-z]/.test(password) },
    { label: t('visitor.register.pwDigit'), valid: /\d/.test(password) },
    { label: t('visitor.register.pwSymbol'), valid: /[\W_]/.test(password) },
  ]

  const validate = () => {
    const nextErrors: FieldErrors = {}
    if (!PASSWORD_PATTERN.test(password)) {
      nextErrors.password = t('visitor.resetPassword.pwCriteriaError')
    }
    if (confirm !== password) {
      nextErrors.confirm = t('visitor.resetPassword.pwMismatch')
    }
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!token) {
      setErrors({ general: t('visitor.resetPassword.missingToken') })
      return
    }
    if (!validate()) return
    if (backendStatus === 'down') {
      toast.error(t('visitor.login.backendDownDesc'))
      return
    }

    setLoading(true)
    try {
      await api.post('/api/auth/reset-password', { token, password })
      setStatus('success')
    } catch (err: unknown) {
      const errorStatus = (err as { response?: { status?: number } }).response?.status
      if (errorStatus === 404) {
        setErrors({ general: t('visitor.resetPassword.invalidToken') })
      } else if (errorStatus === 410) {
        setStatus('expired')
      } else if (errorStatus === 422) {
        setErrors({ password: t('visitor.resetPassword.pwSecurityError') })
      } else {
        setErrors({ general: apiErrorMessage(err, t('visitor.resetPassword.genericError')) })
      }
    } finally {
      setLoading(false)
    }
  }

  const resetErrors = (field: keyof FieldErrors) =>
    setErrors((current) => ({ ...current, [field]: undefined, general: undefined }))

  if (!token) {
    return (
      <AuthLayout
        title={t('visitor.resetPassword.invalidTokenTitle')}
        description={t('visitor.resetPassword.missingToken')}
        variant="account"
      >
        <div
          role="alert"
          className="flex flex-col items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-6 text-center dark:border-amber-900/60 dark:bg-amber-950/35"
        >
          <AlertCircle className="h-12 w-12 text-amber-600 dark:text-amber-300" aria-hidden="true" />
        </div>
        <div className="mt-6 space-y-3">
          <Link
            href="/forgot-password"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/25"
          >
            {t('visitor.resetPassword.newRequest')}
          </Link>
          <BackToLoginLink />
        </div>
      </AuthLayout>
    )
  }

  if (status === 'success') {
    return (
      <AuthLayout
        title={t('visitor.resetPassword.successTitle')}
        description={t('visitor.resetPassword.successMessage')}
        variant="account"
      >
        <div
          role="status"
          className="flex flex-col items-center gap-3 rounded-lg border border-mint-200 bg-mint-50 px-4 py-6 text-center dark:border-mint-500/20 dark:bg-mint-500/10"
        >
          <CheckCircle2 className="h-12 w-12 text-mint-600 dark:text-mint-300" aria-hidden="true" />
        </div>
        <Link
          href="/login"
          className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/25"
        >
          {t('visitor.resetPassword.login')}
        </Link>
      </AuthLayout>
    )
  }

  if (status === 'expired') {
    return (
      <AuthLayout
        title={t('visitor.resetPassword.expiredTitle')}
        description={t('visitor.resetPassword.expiredMessage')}
        variant="account"
      >
        <div
          role="alert"
          className="flex flex-col items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-6 text-center dark:border-amber-900/60 dark:bg-amber-950/35"
        >
          <Clock3 className="h-12 w-12 text-amber-600 dark:text-amber-300" aria-hidden="true" />
        </div>
        <div className="mt-6 space-y-3">
          <Link
            href="/forgot-password"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/25"
          >
            {t('visitor.resetPassword.newRequest')}
          </Link>
          <BackToLoginLink />
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title={t('visitor.resetPassword.title')}
      description={t('visitor.resetPassword.subtitle')}
      variant="account"
    >
      {backendStatus === 'down' && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 dark:border-red-500/25 dark:bg-red-500/10"
        >
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-300" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-red-900 dark:text-red-100">{t('visitor.login.backendDownTitle')}</p>
            <p className="mt-1 text-justify text-xs leading-5 text-red-700 dark:text-red-300 lg:text-left">{t('visitor.login.backendDownDesc')}</p>
          </div>
          <button
            type="button"
            onClick={() => void checkBackend()}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white transition hover:bg-red-700"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('visitor.login.backendDownRetry')}
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="reset-password" className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {t('visitor.resetPassword.newPasswordLabel')}
          </label>
          <div className="relative mt-2">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="reset-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
                if (errors.password) resetErrors('password')
              }}
              autoComplete="new-password"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'reset-password-error' : undefined}
              className="auth-field min-h-12 w-full rounded-lg border border-slate-200 bg-slate-50 py-3 pl-10 pr-12 text-sm text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 aria-invalid:border-red-500 aria-invalid:ring-4 aria-invalid:ring-red-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-mint-400 dark:focus:bg-slate-900 dark:aria-invalid:border-red-400"
              placeholder="••••••••"
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label={showPassword ? t('visitor.register.hidePasswordAria') : t('visitor.register.showPasswordAria')}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password ? (
            <p
              id="reset-password-error"
              role="alert"
              className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-red-700 dark:text-red-300"
            >
              <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{errors.password}</span>
            </p>
          ) : null}
          <div className="mt-2 grid gap-x-3 gap-y-1 sm:grid-cols-2" aria-label={t('visitor.register.pwCriteriaAria')}>
            {passwordChecks.map((check) => (
              <div
                key={check.label}
                className={`flex items-center gap-1.5 text-[11px] ${
                  check.valid ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                }`}
              >
                {check.valid ? (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Circle className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>{check.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="reset-confirm" className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {t('visitor.resetPassword.confirmLabel')}
          </label>
          <div className="relative mt-2">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="reset-confirm"
              type={showPassword ? 'text' : 'password'}
              value={confirm}
              onChange={(event) => {
                setConfirm(event.target.value)
                if (errors.confirm) resetErrors('confirm')
              }}
              onBlur={() => {
                if (confirm && confirm !== password) {
                  setErrors((current) => ({ ...current, confirm: t('visitor.resetPassword.pwMismatch') }))
                }
              }}
              autoComplete="new-password"
              aria-invalid={Boolean(errors.confirm)}
              aria-describedby={errors.confirm ? 'reset-confirm-error' : 'reset-confirm-hint'}
              className="auth-field min-h-12 w-full rounded-lg border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 aria-invalid:border-red-500 aria-invalid:ring-4 aria-invalid:ring-red-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-mint-400 dark:focus:bg-slate-900 dark:aria-invalid:border-red-400"
              placeholder="••••••••"
            />
          </div>
          {errors.confirm ? (
            <p
              id="reset-confirm-error"
              role="alert"
              className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-red-700 dark:text-red-300"
            >
              <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{errors.confirm}</span>
            </p>
          ) : (
            <p id="reset-confirm-hint" className="mt-1.5 text-justify text-[11px] leading-4 text-slate-500 dark:text-slate-400 lg:text-left">
              {t('visitor.resetPassword.confirmHint')}
            </p>
          )}
        </div>

        {errors.general && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{errors.general}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/25 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {loading ? t('visitor.resetPassword.updating') : t('visitor.resetPassword.submit')}
        </button>
      </form>

      <BackToLoginLink />

      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400">
        <LockKeyhole className="h-4 w-4" aria-hidden="true" />
        <span>{t('visitor.login.secureConnection')}</span>
      </div>
    </AuthLayout>
  )
}

function BackToLoginLink() {
  const { t } = useTranslation()
  return (
    <p className="mt-7 text-center text-sm text-slate-500 dark:text-slate-400">
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 font-semibold text-primary-500 hover:text-primary-700 dark:text-mint-400"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('visitor.resetPassword.backToLogin')}
      </Link>
    </p>
  )
}
