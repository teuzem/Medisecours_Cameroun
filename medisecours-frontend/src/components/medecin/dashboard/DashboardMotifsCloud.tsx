'use client'

import { useTranslation } from 'react-i18next'

export default function DashboardMotifsCloud({ motifsCount }: { motifsCount: { motif: string; count: number }[] }) {
  const { t } = useTranslation()
  const rows = (motifsCount ?? []).slice(0, 6)
  const max = rows[0]?.count ?? 1

  return (
    <section className="rounded-md border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900/60">
      <h3 className="text-[15px] font-semibold text-[#0F2C52] dark:text-white">{t('medecin.dashboard.motifs.title')}</h3>
      <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{t('medecin.dashboard.motifs.subtitle')}</p>

      {rows.length === 0 ? (
        <div className="flex h-[200px] items-center justify-center text-sm text-slate-400">{t('medecin.dashboard.motifs.noData')}</div>
      ) : (
        <ol className="mt-4 space-y-3">
          {rows.map((item, index) => (
            <li key={item.motif}>
              <div className="mb-1 flex items-baseline gap-2 text-xs">
                <span className="w-4 shrink-0 tabular-nums text-slate-400">{String(index + 1).padStart(2, '0')}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-slate-700 dark:text-slate-200" title={item.motif}>{item.motif}</span>
                <span className="shrink-0 tabular-nums text-slate-500">{t('medecin.dashboard.motifs.count', { count: item.count })}</span>
              </div>
              <div className="ml-6 h-1.5 w-[calc(100%-1.5rem)] rounded-sm bg-slate-100 dark:bg-white/10">
                <div className="h-1.5 rounded-sm bg-[#1E3A5F] dark:bg-mint-400" style={{ width: `${Math.max(4, Math.round((item.count / max) * 100))}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
