'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  LoaderCircle,
  LockKeyhole,
  Mail,
  RefreshCw,
  WifiOff,
} from 'lucide-react'
import AuthLayout from '../../components/auth/AuthLayout'
import { useToast } from '../../components/ui/Toast'
import api from '../../api/axios'
import { useBackendStatus } from '../../hooks/useBackendStatus'
import { useTranslation } from 'react-i18next'

import { apiErrorMessage } from '../../lib/apiError'

type FieldErrors = {
  email?: string
}

/**
 * Demande de réinitialisation de mot de passe.
 * Envoie un email contenant un lien vers /reset-password?token=xxx.
 * Le backend répond toujours un message générique (anti-énumération) :
 * on affiche donc l'écran de confirmation quoi qu'il arrive si le serveur accepte la requête.
 */
export default function ForgotPasswordPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const { backendStatus, checkBackend } = useBackendStatus()

  const validate = () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setErrors({ email: t('visitor.forgotPassword.invalidEmail') })
      return false
    }
    setErrors({})
    return true
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!validate()) return
    if (backendStatus === 'down') {
      toast.error(t('visitor.login.backendDownDesc'))
      return
    }

    setLoading(true)
    try {
      await api.post('/api/auth/forgot-password', { email: email.trim().toLowerCase() })
      setSent(true)
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } }).response?.status
      if (status === 429) {
        toast.error(t('visitor.forgotPassword.rateLimited'))
      } else {
        toast.error(apiErrorMessage(err, t('visitor.forgotPassword.genericError')))
      }
    } finally {
      setLoading(false)
    }
  }

  const handleUseAnotherEmail = () => {
    setSent(false)
    setEmail('')
    setErrors({})
  }

  return (
    <AuthLayout
      title={sent ? t('visitor.forgotPassword.sentTitle') : t('visitor.forgotPassword.title')}
      description={
        sent
          ? `${t('visitor.forgotPassword.sentSubtitle')} ${email.trim()}`
          : t('visitor.forgotPassword.description')
      }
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

      {!sent ? (
        <>
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div>
              <label htmlFor="forgot-email" className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {t('visitor.forgotPassword.emailLabel')}
              </label>
              <div className="relative mt-2">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    if (errors.email) setErrors({})
                  }}
                  onBlur={() => {
                    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) {
                      setErrors({ email: t('visitor.forgotPassword.invalidEmail') })
                    }
                  }}
                  autoComplete="email"
                  inputMode="email"
                  autoFocus
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'forgot-email-error' : 'forgot-email-hint'}
                  className="auth-field min-h-12 w-full rounded-lg border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 aria-invalid:border-red-500 aria-invalid:ring-4 aria-invalid:ring-red-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-mint-400 dark:focus:bg-slate-900 dark:aria-invalid:border-red-400"
                  placeholder={t('visitor.forgotPassword.emailPlaceholder')}
                />
              </div>
              {errors.email ? (
                <p
                  id="forgot-email-error"
                  role="alert"
                  className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{errors.email}</span>
                </p>
              ) : (
                <p id="forgot-email-hint" className="mt-1.5 text-justify text-[11px] leading-4 text-slate-500 dark:text-slate-400 lg:text-left">
                  {t('visitor.forgotPassword.emailHint')}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/25 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {loading ? t('visitor.forgotPassword.sending') : t('visitor.forgotPassword.sendLink')}
            </button>
          </form>

          <p className="mt-7 text-center text-sm text-slate-500 dark:text-slate-400">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 font-semibold text-primary-500 hover:text-primary-700 dark:text-mint-400"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('visitor.forgotPassword.backToLogin')}
            </Link>
          </p>
        </>
      ) : (
        <>
          <div
            role="status"
            className="flex items-start gap-3 rounded-lg border border-mint-200 bg-mint-50 px-4 py-4 text-sm leading-6 text-primary-800 dark:border-mint-500/20 dark:bg-mint-500/10 dark:text-mint-100"
          >
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-mint-600 dark:text-mint-300" aria-hidden="true" />
            <p className="text-justify lg:text-left">{t('visitor.forgotPassword.validityNote')}</p>
          </div>

          <div className="mt-6 space-y-3">
            <Link
              href="/login"
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/25"
            >
              {t('visitor.forgotPassword.backToLogin')}
            </Link>
            <button
              type="button"
              onClick={handleUseAnotherEmail}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-primary-500 hover:text-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:border-slate-700 dark:text-slate-200 dark:hover:border-mint-400 dark:hover:text-mint-300"
            >
              {t('visitor.forgotPassword.useAnotherEmail')}
            </button>
          </div>
        </>
      )}

      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400">
        <LockKeyhole className="h-4 w-4" aria-hidden="true" />
        <span>{t('visitor.login.secureConnection')}</span>
      </div>
    </AuthLayout>
  )
}
