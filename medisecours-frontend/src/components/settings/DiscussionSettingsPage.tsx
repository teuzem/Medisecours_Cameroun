'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import SectionHeader from '../ui/SectionHeader'
import DiscussionSettingsPanel from './DiscussionSettingsPanel'

export default function DiscussionSettingsPage({ backHref }: { backHref: string }) {
  const { t } = useTranslation()

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      <Link
        href={backHref}
        className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-slate-500 transition hover:text-mint-600"
      >
        <ArrowLeft className="h-4 w-4" />
        {t('messaging.settings.back')}
      </Link>
      <SectionHeader
        title={t('messaging.settings.title')}
        description={t('messaging.settings.subtitle')}
      />
      <div className="mt-6">
        <DiscussionSettingsPanel />
      </div>
    </div>
  )
}
