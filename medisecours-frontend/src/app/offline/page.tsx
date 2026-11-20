'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { RefreshCw, WifiOff, Home } from 'lucide-react'

export default function OfflinePage() {
  const { t } = useTranslation()
  return (
    <main className="dashboard-theme flex min-h-dvh items-center justify-center bg-[#F6F3EC] p-6 dark:bg-[#0C1A2C]">
      <div className="w-full max-w-md rounded-xl border border-[#E7E4DC] bg-white p-8 text-center shadow-[0_6px_0_#0C1A2C] dark:border-white/10 dark:bg-[#142C4A]">
        <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-xl bg-[#E7F7F0] text-[#14735A] dark:bg-mint-500/10">
          <WifiOff className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-bold text-[#0F2C52] dark:text-white">
          {t('pwa.offline.title', 'Pas de connexion')}
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#6B7280] dark:text-white/60">
          {t('pwa.offline.desc', 'Vérifiez votre connexion, puis réessayez. Les pages déjà ouvertes restent disponibles hors ligne.')}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-[#10B981] px-4 text-sm font-bold text-[#06271C] hover:bg-[#34D399]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t('pwa.offline.retry', 'Réessayer')}
        </button>
        <Link href="/" className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border-2 border-[#0F2C52] px-4 text-sm font-bold text-[#0F2C52] hover:bg-[#F3F4F6] dark:border-white/20 dark:text-white">
          <Home className="h-4 w-4" aria-hidden="true" />
          {t('pwa.offline.home', "Retour à l'accueil")}
        </Link>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#14735A] dark:text-emerald-300">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/caduceus.svg" width={16} height={16} alt="" />
          {t('pwa.offline.footer', 'MediSecours+, les premiers gestes qui sauvent')}
        </p>
      </div>
    </main>
  )
}
