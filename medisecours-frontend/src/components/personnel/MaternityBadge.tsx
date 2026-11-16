'use client'

import { Baby, Heart } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export type MaternityFlag = {
  enceinte?: boolean | null
  mereBebe?: boolean | null
  dpa?: string | null
  dateAccouchement?: string | null
  ddr?: string | null
  statutGrossesse?: string | null
} | null | undefined

/**
 * Marquage maternité pour la réception : « Femme enceinte » (déclaration
 * patiente ou suivi ouvert) et « Mère de bébé » (accouchement enregistré
 * dans les 24 derniers mois). Affiché à côté du nom du patient et dans le
 * panneau d'admission.
 */
export default function MaternityBadges({ flag, compact = false }: { flag: MaternityFlag; compact?: boolean }) {
  const { t } = useTranslation()
  if (!flag?.enceinte && !flag?.mereBebe) return null

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {flag.enceinte ? (
        <span
          className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
          title={t('personnel.maternite.enceinteCallout')}
        >
          <Heart className="h-3 w-3" aria-hidden="true" fill="currentColor" />
          {!compact && t('personnel.maternite.femmeEnceinte')}
        </span>
      ) : null}
      {flag.mereBebe ? (
        <span
          className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300"
          title={t('personnel.maternite.mereCallout')}
        >
          <Baby className="h-3 w-3" aria-hidden="true" />
          {!compact && t('personnel.maternite.mereDeBebe')}
        </span>
      ) : null}
    </span>
  )
}

/**
 * Encart d'alerte maternité affiché dans le formulaire d'admission :
 * l'équipe oriente la patiente vers le circuit maternité.
 */
export function MaternityCallout({ flag }: { flag: MaternityFlag }) {
  const { t } = useTranslation()
  if (!flag?.enceinte && !flag?.mereBebe) return null

  return (
    <div
      role="status"
      className="mt-4 space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-xs leading-5 text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200"
    >
      {flag.enceinte ? (
        <p className="flex items-start gap-2">
          <Heart className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" fill="currentColor" />
          <span>{t('personnel.maternite.enceinteCallout')}</span>
        </p>
      ) : null}
      {flag.mereBebe ? (
        <p className="flex items-start gap-2">
          <Baby className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('personnel.maternite.mereCallout')}</span>
        </p>
      ) : null}
    </div>
  )
}
