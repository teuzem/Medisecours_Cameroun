'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { ChevronRight, MessageCircle } from 'lucide-react'
import SectionHeader from '../../../components/ui/SectionHeader'
import SignatureSettings from '../../../components/medecin/SignatureSettings'
import PersonnelCouverture from './PersonnelCouverture'
import PersonnelIdentitySettings from './PersonnelIdentitySettings'

/**
 * Paramètres du personnel de santé : la signature numérique enregistrée
 * ici pré-remplit le pad de signature des soins réalisés et accompagne les
 * documents du circuit hospitalier (non-répudiation).
 */
export default function PersonnelParametresPage() {
  const { t } = useTranslation()

  return (
    <div className="w-full min-w-0 py-6">
      <SectionHeader
        title={t('personnel.parametres.titre')}
        description={t('personnel.parametres.description')}
      />
      <Link href="/personnel/parametres/discussions" className="mt-5 flex items-center gap-3 rounded-xl border border-slate-200 bg-white/70 p-4 transition hover:border-mint-500 dark:border-slate-700 dark:bg-slate-900/40">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mint-100 text-mint-700 dark:bg-mint-900/30 dark:text-mint-300"><MessageCircle className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200">{t('messaging.settings.title')}</span>
          <span className="block text-xs text-slate-400">{t('messaging.settings.subtitle')}</span>
        </span>
        <ChevronRight className="h-4 w-4 text-slate-400" />
      </Link>
      <div className="mt-5 space-y-5">
        <PersonnelCouverture />
        <PersonnelIdentitySettings />
        <SignatureSettings />
      </div>
    </div>
  )
}
