'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  ArrowRight,
  CheckCircle2,
  Home,
  Mail,
  MailCheck,
  TriangleAlert,
  Unplug,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'

type Action = 'confirm' | 'unsubscribe'
type Status = 'loading' | 'success' | 'invalid' | 'error'

export default function NewsletterContent() {
  const { t } = useTranslation()
  const searchParams = useSearchParams()
  const actionParam = searchParams.get('action')
  const token = searchParams.get('token') ?? ''
  const action: Action | null = actionParam === 'confirm' || actionParam === 'unsubscribe' ? actionParam : null

  const [status, setStatus] = useState<Status>(() => (!action || !token ? 'invalid' : 'loading'))
  const [retryNonce, setRetryNonce] = useState(0)

  useEffect(() => {
    if (!action || !token) return

    let cancelled = false
    api
      .get(`/api/newsletter/${action}`, { params: { token } })
      .then(() => {
        if (!cancelled) setStatus('success')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const statusCode = (error as { response?: { status?: number } })?.response?.status
        setStatus(statusCode === 400 || statusCode === 404 || statusCode === 410 ? 'invalid' : 'error')
      })

    return () => {
      cancelled = true
    }
  }, [action, token, retryNonce])

  const retry = useCallback(() => {
    setStatus('loading')
    setRetryNonce((nonce) => nonce + 1)
  }, [])

  const card = (() => {
    if (status === 'loading') {
      return {
        icon: <Mail className="h-7 w-7 animate-pulse text-primary-400" aria-hidden="true" />,
        title: t('visitor.newsletter.loading'),
        body: null as string | null,
        tone: 'neutral' as const,
      }
    }

    if (status === 'success' && action === 'confirm') {
      return {
        icon: <MailCheck className="h-7 w-7 text-mint-700 dark:text-mint-300" strokeWidth={1.6} aria-hidden="true" />,
        title: t('visitor.newsletter.confirmTitle'),
        body: t('visitor.newsletter.confirmDesc'),
        tone: 'success' as const,
      }
    }

    if (status === 'success' && action === 'unsubscribe') {
      return {
        icon: <CheckCircle2 className="h-7 w-7 text-mint-700 dark:text-mint-300" strokeWidth={1.6} aria-hidden="true" />,
        title: t('visitor.newsletter.unsubscribeTitle'),
        body: t('visitor.newsletter.unsubscribeDesc'),
        extra: t('visitor.newsletter.resubscribe'),
        tone: 'success' as const,
      }
    }

    if (status === 'error') {
      return {
        icon: <Unplug className="h-7 w-7 text-urgence-600 dark:text-urgence-400" strokeWidth={1.6} aria-hidden="true" />,
        title: t('visitor.newsletter.errorTitle'),
        body: null as string | null,
        tone: 'error' as const,
      }
    }

    // Ni action reconnue, ni token, ni confirmation : état générique « lien invalide ».
    return {
      icon: <TriangleAlert className="h-7 w-7 text-primary-400 dark:text-primary-200" strokeWidth={1.6} aria-hidden="true" />,
      title: action === null && !token ? t('visitor.footer.newsletterTitle') : t('visitor.newsletter.invalidTitle'),
      body: action === null && !token ? t('visitor.newsletter.noActionDesc') : t('visitor.newsletter.invalidDesc'),
      tone: 'neutral' as const,
    }
  })()

  return (
    <div className="ms-page flex flex-1 items-center justify-center px-5 py-16 sm:py-24">
      <div className="w-full max-w-lg border border-primary-500/15 bg-white p-8 text-center shadow-[var(--shadow-lift)] dark:border-white/10 dark:bg-white/5 sm:p-10">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-md bg-[var(--color-ms-100)] dark:bg-white/10">
          {card.icon}
        </span>

        <h1 className="ms-display mt-6 text-2xl sm:text-3xl">{card.title}</h1>
        {card.body && <p className="mt-3 text-sm leading-7 text-primary-400 dark:text-primary-200">{card.body}</p>}
        {'extra' in card && card.extra && (
          <p className="mt-2 text-xs text-primary-400 dark:text-primary-300">{card.extra}</p>
        )}

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          {status === 'success' && action === 'confirm' && (
            <Link
              href="/premiers-soins"
              className="group inline-flex h-12 w-full items-center justify-center gap-2 bg-primary-500 px-6 text-sm font-bold text-white transition-colors hover:bg-primary-600 dark:bg-mint-500 dark:text-primary-900 dark:hover:bg-mint-400 sm:w-auto"
            >
              {t('visitor.newsletter.confirmCta')}
              <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </Link>
          )}
          {status === 'error' && (
            <button
              type="button"
              onClick={retry}
              className="inline-flex h-12 w-full items-center justify-center gap-2 border-2 border-primary-500 px-6 text-sm font-bold text-primary-600 transition-colors hover:bg-primary-500 hover:text-white dark:border-white/25 dark:text-white dark:hover:bg-white/10 sm:w-auto"
            >
              {t('visitor.newsletter.retry')}
            </button>
          )}
          {status !== 'loading' && (
            <Link
              href="/"
              className="inline-flex h-12 w-full items-center justify-center gap-2 text-sm font-semibold text-primary-500 underline underline-offset-4 hover:text-mint-700 dark:text-primary-100 dark:hover:text-mint-400 sm:w-auto"
            >
              <Home size={16} aria-hidden="true" />
              {t('visitor.newsletter.unsubscribeCta')}
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
