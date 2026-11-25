'use client'

import {
  Activity, AlertTriangle, BarChart3, CheckCircle2, Database, Globe2,
  MapPin, ShieldCheck, Star,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useTranslation } from 'react-i18next'

type AdminData = {
  timeseries?: Array<{ date: string; label: string; utilisateurs: number; consultations: number; messages: number; avis: number }>
  geographie?: Array<{ region: string; centres: number }>
  funnel?: Array<{ statut: string; label: string; count: number }>
  avis?: { noteMoyenne?: number; total?: number; signales?: number; distribution?: Array<{ note: number; count: number }> }
  dataQuality?: { score?: number; checks?: Record<string, number>; issues?: string[] }
  systemHealth?: { api?: string; database?: string; websocket?: string; timestamp?: string }
  activityHeatmap?: Array<{ day: string; hour: number; count: number }>
  catalogue?: {
    maladiesCritiquesSansProtocole?: Array<{ nom: string }>
    sansSymptomes?: number
    sansTraitement?: number
    categoriesVides?: number
    urgencySansProtocole?: number
  }
  auditLog?: Array<{ action: string; username?: string; loggedAt?: string; objectClass?: string }>
}

function Panel({ title, icon: Icon, children }: { title: string; icon: any; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900/50">
      <h3 className="mb-4 flex items-center gap-2 text-[15px] font-semibold text-[#0F2C52] dark:text-white">
        <Icon className="h-4 w-4 shrink-0 text-mint-600 dark:text-mint-300" />{title}
      </h3>
      {children}
    </section>
  )
}

export default function AdminAdvancedPanel({ data }: { data?: AdminData }) {
  const { t } = useTranslation()
  if (!data) return null

  const timeseries = data.timeseries ?? []
  const geographie = [...(data.geographie ?? [])].sort((a, b) => b.centres - a.centres).slice(0, 8)
  const funnel = data.funnel ?? []
  const distribution = data.avis?.distribution ?? []
  const checks = Object.entries(data.dataQuality?.checks ?? {})
  const heatmap = data.activityHeatmap ?? []
  const maxHeat = Math.max(1, ...heatmap.map((cell) => cell.count))
  const audit = (data.auditLog ?? []).slice(0, 6)
  const catalogue = data.catalogue ?? {}

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {timeseries.length > 0 && (
        <Panel title={t('admin.dashboard.timeseriesTitle', { defaultValue: 'Activité dans le temps' })} icon={Activity}>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeseries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="adminActivity" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0F8A6D" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#0F8A6D" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8EDF3" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} minTickGap={24} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }} />
                <Area type="monotone" dataKey="consultations" stroke="#1E3A5F" strokeWidth={2} fill="url(#adminActivity)" />
                <Area type="monotone" dataKey="messages" stroke="#0F8A6D" strokeWidth={1.6} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      )}

      {geographie.length > 0 && (
        <Panel title={t('admin.dashboard.geographieTitle', { defaultValue: 'Couverture régionale' })} icon={MapPin}>
          <div className="space-y-2">
            {geographie.map((item) => (
              <div key={item.region} className="flex items-center gap-3">
                <span className="w-24 shrink-0 truncate text-xs font-medium text-slate-600 dark:text-slate-300">{item.region}</span>
                <span className="h-2 min-w-0 flex-1 rounded-sm bg-slate-100 dark:bg-white/10">
                  <span className="block h-2 rounded-sm bg-[#0F8A6D]" style={{ width: `${Math.max(3, (item.centres / Math.max(1, geographie[0].centres)) * 100)}%` }} />
                </span>
                <span className="w-8 shrink-0 text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-white">{item.centres}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {funnel.length > 0 && (
        <Panel title={t('admin.dashboard.funnelTitle', { defaultValue: 'Parcours des consultations' })} icon={BarChart3}>
          <div className="space-y-2">
            {funnel.map((item) => (
              <div key={item.statut} className="flex items-center gap-3 rounded-md border border-slate-100 px-3 py-2 dark:border-white/10">
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-700 dark:text-slate-200">{item.label || item.statut}</span>
                <span className="text-sm font-semibold tabular-nums text-[#0F2C52] dark:text-white">{item.count}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {distribution.length > 0 && (
        <Panel title={t('admin.dashboard.avisTitle', { defaultValue: 'Avis des patients' })} icon={Star}>
          <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span>{data.avis?.noteMoyenne?.toFixed(1)}/5</span>
            <span>{data.avis?.total} avis</span>
            <span className="text-red-600">{data.avis?.signales} signalés</span>
          </div>
          <div className="space-y-2">
            {distribution.map((item) => (
              <div key={item.note} className="flex items-center gap-3">
                <span className="w-8 shrink-0 text-xs font-semibold text-slate-500">{item.note} ★</span>
                <span className="h-2 min-w-0 flex-1 rounded-sm bg-slate-100 dark:bg-white/10">
                  <span className="block h-2 rounded-sm bg-amber-400" style={{ width: `${Math.max(3, (item.count / Math.max(1, ...distribution.map((d) => d.count))) * 100)}%` }} />
                </span>
                <span className="w-8 text-right text-xs tabular-nums text-slate-600 dark:text-slate-200">{item.count}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {checks.length > 0 && (
        <Panel title={t('admin.dashboard.dataQualityTitle', { defaultValue: 'Qualité des données' })} icon={ShieldCheck}>
          <div className="mb-4 flex items-center gap-3">
            <span className="font-display text-3xl font-semibold text-[#0F8A6D]">{data.dataQuality?.score}%</span>
            <span className="text-xs text-slate-500">{data.dataQuality?.issues?.length ?? 0} point(s) à corriger</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {checks.map(([key, value]) => (
              <div key={key} className="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 text-xs dark:bg-white/5">
                <span className="min-w-0 truncate text-slate-600 dark:text-slate-300">{key.replace(/([A-Z])/g, ' $1')}</span>
                <span className="shrink-0 font-semibold tabular-nums text-slate-800 dark:text-white">{value}</span>
              </div>
            ))}
          </div>
          {(data.dataQuality?.issues?.length ?? 0) > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-amber-700 dark:text-amber-300">
              {data.dataQuality!.issues!.slice(0, 4).map((issue, index) => (
                <li key={index} className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{issue}</li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {heatmap.length > 0 && (
        <Panel title={t('admin.dashboard.heatmapTitle', { defaultValue: 'Activité par heure' })} icon={Activity}>
          <div className="grid grid-cols-[auto_repeat(24,1fr)] gap-0.5 text-[9px]">
            {Array.from({ length: 7 }, (_, day) => (
              <div key={day} className="contents">
                <span className="pr-1 text-slate-400">{['D', 'L', 'M', 'M', 'J', 'V', 'S'][day]}</span>
                {Array.from({ length: 24 }, (_, hour) => {
                  const cell = heatmap.find((item) => String(item.day) === String(day) && Number(item.hour) === hour)
                  const intensity = (cell?.count ?? 0) / maxHeat
                  return <span key={hour} className="aspect-square rounded-[2px]" style={{ backgroundColor: `rgba(15,138,109,${0.08 + intensity * 0.85})` }} title={`${day} ${hour}h · ${cell?.count ?? 0}`} />
                })}
              </div>
            ))}
          </div>
        </Panel>
      )}

      {data.systemHealth && (
        <Panel title={t('admin.dashboard.systemTitle', { defaultValue: 'État du système' })} icon={Database}>
          <div className="flex flex-wrap gap-2">
            {Object.entries(data.systemHealth).filter(([key]) => key !== 'timestamp').map(([key, value]) => (
              <span key={key} className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />{key} · {String(value)}
              </span>
            ))}
          </div>
        </Panel>
      )}

      {(catalogue.sansSymptomes || catalogue.sansTraitement || catalogue.categoriesVides || catalogue.urgencySansProtocole || catalogue.maladiesCritiquesSansProtocole?.length) ? (
        <Panel title={t('admin.dashboard.catalogueTitle', { defaultValue: 'Catalogue médical' })} icon={Globe2}>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              ['Sans symptômes', catalogue.sansSymptomes],
              ['Sans traitement', catalogue.sansTraitement],
              ['Catégories vides', catalogue.categoriesVides],
              ['Urgences sans protocole', catalogue.urgencySansProtocole],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2 text-xs dark:border-white/10">
                <span className="text-slate-600 dark:text-slate-300">{label}</span>
                <span className="font-semibold tabular-nums text-slate-800 dark:text-white">{value ?? 0}</span>
              </div>
            ))}
          </div>
          {catalogue.maladiesCritiquesSansProtocole && catalogue.maladiesCritiquesSansProtocole.length > 0 && (
            <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">
              {catalogue.maladiesCritiquesSansProtocole.slice(0, 6).map((item) => item.nom).join(', ')}
            </p>
          )}
        </Panel>
      ) : null}

      {audit.length > 0 && (
        <Panel title={t('admin.dashboard.auditTitle', { defaultValue: 'Journal d’audit' })} icon={ShieldCheck}>
          <div className="divide-y divide-slate-100 dark:divide-white/10">
            {audit.map((item, index) => (
              <div key={`${item.loggedAt}-${index}`} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">{item.action} · {item.username ?? item.objectClass ?? ''}</span>
                <span className="shrink-0 text-slate-400">{item.loggedAt ? new Date(item.loggedAt).toLocaleString() : ''}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  )
}
