'use client'

import { useEffect } from 'react'
import { catchError, type ErrorInfo } from 'next/error'
import { AlertTriangle, RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

function PanelFallback({ error, reset }: { error: unknown; reset: () => void }) {
  const { t } = useTranslation()

  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100 sm:flex-row sm:items-center"
    >
      <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{t('common.boundaryPanelTitle')}</p>
        <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200">{t('common.boundaryPanelDesc')}</p>
      </div>
      <button
        type="button"
        onClick={reset}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white transition hover:bg-amber-700"
      >
        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
        {t('common.boundaryRetry')}
      </button>
    </div>
  )
}

// A broken widget must never take the whole dashboard down with it.
const PanelErrorBoundary = catchError((_props: Record<string, unknown>, { error, reset }: ErrorInfo) => (
  <PanelFallback error={error} reset={reset} />
))

export default PanelErrorBoundary
