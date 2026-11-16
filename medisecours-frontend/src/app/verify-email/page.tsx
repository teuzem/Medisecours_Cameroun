'use client'

import { useEffect, useState, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  LoaderCircle,
} from 'lucide-react'
import AuthLayout from '../../components/auth/AuthLayout'
import api from '../../api/axios'
import { useAuth } from '../../hooks/useAuth'
import { destinationForUser } from '../../lib/auth-routing'
import { useTranslation } from 'react-i18next'

type Status = 'loading' | 'success' | 'error'

/**
 * Confirmation d'adresse email via le lien reçu par email :
 *   https://<hôte>/verify-email?token=xxxxx
 */
export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailContent />
    </Suspense>
  )
}

function VerifyEmailContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { t } = useTranslation()
  const { updateUser, user, isAuthenticated } = useAuth()
  const token = searchParams.get('token')
  const target = isAuthenticated && user ? destinationForUser(user) : '/login'

  const [status, setStatus] = useState<Status>(() => (token ? 'loading' : 'error'))
  const [message, setMessage] = useState(() =>
    token ? '' : t('visitor.verifyEmail.missingToken'),
  )

  useEffect(() => {
    if (status !== 'success') return
    const timer = window.setTimeout(() => router.replace(target), 3000)
    return () => window.clearTimeout(timer)
  }, [status, target, router])

  useEffect(() => {
    if (!token) return

    let cancelled = false
    api
      .get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then((res) => {
        if (cancelled) return
        if (res.data?.user) {
          updateUser({ ...(user ?? {}), ...res.data.user, emailVerified: true })
        }
        setStatus('success')
        setMessage(t('visitor.verifyEmail.successMessage'))
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const errorStatus = (err as { response?: { status?: number } }).response?.status
        setMessage(
          errorStatus === 404 || errorStatus === 410
            ? t('visitor.verifyEmail.invalidToken')
            : t('visitor.verifyEmail.genericError'),
        )
        setStatus('error')
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  if (status === 'loading') {
    return (
      <AuthLayout
        title={t('visitor.verifyEmail.loadingTitle')}
        description={t('visitor.verifyEmail.loading')}
        variant="account"
      >
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-10 dark:border-slate-700 dark:bg-slate-900"
        >
          <LoaderCircle className="h-10 w-10 animate-spin text-primary-500 dark:text-mint-400" aria-hidden="true" />
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('visitor.verifyEmail.loading')}</p>
        </div>
      </AuthLayout>
    )
  }

  if (status === 'success') {
    return (
      <AuthLayout
        title={t('visitor.verifyEmail.successTitle')}
        description={message}
        variant="account"
      >
        <div
          role="status"
          className="flex flex-col items-center gap-3 rounded-lg border border-mint-200 bg-mint-50 px-4 py-6 text-center dark:border-mint-500/20 dark:bg-mint-500/10"
        >
          <CheckCircle2 className="h-12 w-12 text-mint-600 dark:text-mint-300" aria-hidden="true" />
          <p className="text-xs text-primary-700 dark:text-mint-200">{t('visitor.verifyEmail.redirecting')}</p>
        </div>
        <Link
          href={target}
          className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/25"
        >
          {isAuthenticated ? t('visitor.verifyEmail.goHome') : t('visitor.verifyEmail.login')}
        </Link>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title={t('visitor.verifyEmail.invalidTitle')}
      description={message}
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
          href="/login"
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/25"
        >
          {t('visitor.verifyEmail.login')}
        </Link>
        <Link
          href="/"
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-primary-500 hover:text-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:border-slate-700 dark:text-slate-200 dark:hover:border-mint-400 dark:hover:text-mint-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('visitor.verifyEmail.backHome')}
        </Link>
      </div>
    </AuthLayout>
  )
}
