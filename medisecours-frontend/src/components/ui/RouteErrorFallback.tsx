'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle, Home, RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export default function RouteErrorFallback({
  error,
  retry,
  homeHref = '/',
}: {
  error: Error & { digest?: string }
  retry: () => void
  homeHref?: string
}) {
  const { t } = useTranslation()

  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="flex min-h-[60dvh] w-full items-center justify-center bg-[#FBFAF6] px-6 py-16 dark:bg-slate-950">
      <div role="alert" className="w-full max-w-lg rounded-2xl border border-[#E4DED0] bg-white p-8 text-center dark:border-white/10 dark:bg-slate-900">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-xl font-semibold text-[#0F2C52] dark:text-white">{t('common.boundaryPageTitle')}</h1>
        <p className="mt-2 text-sm leading-6 text-[#6B7C93] dark:text-slate-400">{t('common.boundaryPageDesc')}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#0F2C52] px-5 text-sm font-semibold text-white transition hover:bg-[#142B44]"
          >
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            {t('common.boundaryRetry')}
          </button>
          <Link
            href={homeHref}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#E4DED0] px-5 text-sm font-semibold text-[#0F2C52] transition hover:bg-[#F3F0E8] dark:border-white/10 dark:text-white dark:hover:bg-slate-800"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            {t('common.boundaryHome')}
          </Link>
        </div>
      </div>
    </div>
  )
}
