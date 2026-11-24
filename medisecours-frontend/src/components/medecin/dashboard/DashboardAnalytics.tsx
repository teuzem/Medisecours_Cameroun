'use client'

import React, { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, ReferenceLine,
  Tooltip as RechartsTooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
  BarChart, Bar,
} from 'recharts'
import { Download } from 'lucide-react'
import type { DashboardData, StatutConsultation } from '../../../types/api'

const NAVY = '#1E3A5F'
const MINT = '#0F8A6D'
const AMBER = '#F59E0B'

const STATUS_COLORS: Record<string, string> = {
  OUVERTE: MINT,
  EN_COURS: AMBER,
  TERMINEE: '#10B981',
  ANNULEE: '#EF4444',
}

const STATUS_LABEL_KEYS: Record<string, string> = {
  OUVERTE: 'medecin.dashboard.status.open',
  EN_COURS: 'medecin.dashboard.status.inProgress',
  TERMINEE: 'medecin.dashboard.status.finished',
  ANNULEE: 'medecin.dashboard.status.cancelled',
}

const PRESCRIPTION_STATUS_LABEL_KEYS: Record<string, string> = {
  BROUILLON: 'medecin.dashboard.prescriptions.draft',
  SIGNEE: 'medecin.dashboard.prescriptions.signed',
  TRANSMISE: 'medecin.dashboard.prescriptions.sent',
  ANNULEE: 'medecin.dashboard.prescriptions.cancelled',
  EXPIREE: 'medecin.dashboard.prescriptions.expired',
  REMPLACEE: 'medecin.dashboard.prescriptions.replaced',
}

const PERIODS = [7, 30, 90, 365] as const
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
const WEEKDAY_LABEL_KEYS = [
  'medecin.dayShort.dimanche', 'medecin.dayShort.lundi', 'medecin.dayShort.mardi',
  'medecin.dayShort.mercredi', 'medecin.dayShort.jeudi', 'medecin.dayShort.vendredi',
  'medecin.dayShort.samedi',
]

function buildCsv(rows: string[][]): string {
  return rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';')).join('\n')
}

function downloadCsv(content: string, fileName: string) {
  const blob = new Blob([`\ufeff${content}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function AnalyticsCard({
  title,
  story,
  children,
}: {
  title: string
  story: string
  children: React.ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-md border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900/60">
      <div className="mb-4">
        <h3 className="text-[15px] font-semibold text-[#0F2C52] dark:text-white">{title}</h3>
        <p className="mt-1 text-[13px] leading-5 text-slate-500 dark:text-slate-400">{story}</p>
      </div>
      <div className="min-h-[210px] flex-1">{children}</div>
    </section>
  )
}

function InsightTile({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900/60">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</p>
      <p className="mt-2 truncate text-[17px] font-semibold text-[#0F2C52] dark:text-white" title={value}>{value}</p>
    </div>
  )
}

export default function DashboardAnalytics({
  data,
  period,
  onPeriodChange,
}: {
  data: DashboardData | undefined
  period: number
  onPeriodChange: (period: number) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const [exporting, setExporting] = useState(false)

  const timeline = useMemo(() => {
    const rows = Array.isArray(data?.timeline) ? data!.timeline! : []
    return rows.map((point) => ({
      date: new Date(point.date).toLocaleDateString(locale, { day: '2-digit', month: 'short' }),
      consultations: point.count,
    }))
  }, [data, locale])

  const peak = useMemo(() => {
    const rows = Array.isArray(data?.timeline) ? data!.timeline! : []
    return rows.reduce<{ date: string; count: number } | null>((best, point) => {
      if (!best || point.count > best.count) {
        return { date: new Date(point.date).toLocaleDateString(locale, { day: 'numeric', month: 'short' }), count: point.count }
      }
      return best
    }, null)
  }, [data, locale])

  const statusData = useMemo(() => {
    const counts = data?.statusCounts ?? {}
    return Object.keys(counts)
      .map((key) => ({
        name: t(STATUS_LABEL_KEYS[key] || key),
        value: counts[key as StatutConsultation] || 0,
        color: STATUS_COLORS[key] || '#94A3B8',
      }))
      .filter((item) => item.value > 0)
  }, [data, t])

  const hourly = useMemo(() => (data?.hourlyDistribution ?? []).map((count, hour) => ({
    heure: `${String(hour).padStart(2, '0')}h`,
    count,
    peak: hour === (data?.hourlyDistribution ?? []).indexOf(Math.max(...(data?.hourlyDistribution ?? [0]))),
  })), [data])

  const peakHour = useMemo(() => hourly.find((point) => point.peak && point.count > 0) ?? null, [hourly])

  const weekday = useMemo(() => {
    const dist = data?.weekdayDistribution ?? []
    const max = Math.max(...dist, 0)
    return WEEKDAY_ORDER.map((dow) => ({
      jour: t(WEEKDAY_LABEL_KEYS[dow] || String(dow)),
      count: dist[dow] ?? 0,
      peak: (dist[dow] ?? 0) === max && max > 0,
    }))
  }, [data, t])

  const peakWeekday = useMemo(() => weekday.find((point) => point.peak) ?? null, [weekday])

  const prescriptions = useMemo(() => {
    const counts = data?.prescriptionsByStatut ?? {}
    return Object.keys(counts)
      .map((key) => ({ statut: t(PRESCRIPTION_STATUS_LABEL_KEYS[key] || key), count: counts[key] || 0 }))
      .filter((item) => item.count > 0)
  }, [data, t])

  const facilities = useMemo(
    () => (data?.etablissementBreakdown ?? []).map((item) => ({ nom: item.nom, count: item.count })),
    [data],
  )
  const topFacility = facilities[0] ?? null

  const blood = useMemo(() => Object.keys(data?.bloodDistribution ?? {}).map((key) => ({
    groupe: key,
    patients: data?.bloodDistribution?.[key] ?? 0,
  })), [data])

  const ratings = useMemo(() => {
    const dist = data?.ratingsDistribution ?? {}
    return [5, 4, 3, 2, 1].map((star) => ({ etoiles: `${star} ★`, avis: dist[star] || 0 }))
  }, [data])

  const kpis = data?.kpisPeriode
  const comparaison = data?.comparaison
  const total = kpis?.consultations ?? 0
  const hasPrevious = (comparaison?.totalPeriodePrecedente ?? 0) > 0

  const hasData = useMemo(() => timeline.some((d) => d.consultations > 0)
    || statusData.length > 0 || hourly.some((d) => d.count > 0) || prescriptions.length > 0
    || facilities.length > 0 || blood.some((d) => d.patients > 0) || ratings.some((d) => d.avis > 0),
  [timeline, statusData, hourly, prescriptions, facilities, blood, ratings])

  const average = period > 0 ? Math.round((total / period) * 10) / 10 : 0

  const exportCsv = () => {
    if (!data || exporting) return
    setExporting(true)
    try {
      const rows: string[][] = [[t('medecin.dashboard.analytics.csvMetric'), t('medecin.dashboard.analytics.csvValue')]]
      rows.push([t('medecin.dashboard.analytics.consultations'), String(total)])
      rows.push([t('medecin.dashboard.status.finished'), String(kpis?.terminees ?? 0)])
      rows.push([t('medecin.dashboard.analytics.newPrescriptions'), String(kpis?.nouvellesPrescriptions ?? 0)])
      rows.push([t('medecin.dashboard.analytics.distinctPatients'), String(kpis?.patientsDistinct ?? 0)])
      rows.push([])
      rows.push([t('medecin.dashboard.analytics.hourLabel'), t('medecin.dashboard.analytics.consultations')])
      hourly.forEach((item) => rows.push([item.heure, String(item.count)]))
      rows.push([])
      rows.push([t('medecin.dashboard.analytics.weekdayLabel'), t('medecin.dashboard.analytics.consultations')])
      weekday.forEach((item) => rows.push([item.jour, String(item.count)]))
      rows.push([])
      rows.push([t('medecin.dashboard.analytics.etablissementLabel'), t('medecin.dashboard.analytics.consultations')])
      facilities.forEach((item) => rows.push([item.nom, String(item.count)]))
      downloadCsv(buildCsv(rows), `medisecours-rapport-${period}j.csv`)
    } finally {
      setExporting(false)
    }
  }

  if (!data) return null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-slate-900" role="group" aria-label={t('medecin.dashboard.analytics.periodLabel')}>
          {PERIODS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onPeriodChange(value)}
              aria-pressed={period === value}
              className={`min-h-9 rounded px-3 text-xs font-semibold transition ${
                period === value ? 'bg-[#0F2C52] text-white' : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-white/5'
              }`}
            >
              {t('medecin.dashboard.analytics.periodDays', { count: value })}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={exporting}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200"
        >
          <Download className="h-3.5 w-3.5" />
          {t('medecin.dashboard.analytics.exportCsv')}
        </button>
      </div>

      <p className="text-[13px] text-slate-500 dark:text-slate-400">
        {t('medecin.dashboard.analytics.periodIntro', { count: total, days: period })}
        {!hasPrevious ? ` · ${t('medecin.dashboard.analytics.noComparison')}` : ''}
      </p>

      {!hasData ? (
        <section className="rounded-md border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-slate-900/60">
          <p className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('medecin.dashboard.analytics.emptyPeriodTitle')}</p>
          <p className="mt-1 max-w-xl text-[13px] leading-6 text-slate-500 dark:text-slate-400">
            {t('medecin.dashboard.analytics.noActivityStory')}
          </p>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <InsightTile
              title={t('medecin.dashboard.analytics.insightPeakDayTitle')}
              value={peak && peak.count > 0
                ? t('medecin.dashboard.analytics.insightPeakDayValue', { date: peak.date, count: peak.count })
                : t('medecin.dashboard.analytics.noData')}
            />
            <InsightTile
              title={t('medecin.dashboard.analytics.insightAverageTitle')}
              value={t('medecin.dashboard.analytics.insightAverageValue', { value: average })}
            />
            <InsightTile
              title={t('medecin.dashboard.analytics.insightPeakHourTitle')}
              value={peakHour
                ? t('medecin.dashboard.analytics.insightPeakHourValue', { hour: peakHour.heure, count: peakHour.count })
                : t('medecin.dashboard.analytics.noData')}
            />
            <InsightTile
              title={t('medecin.dashboard.analytics.insightTopFacilityTitle')}
              value={topFacility
                ? t('medecin.dashboard.analytics.insightTopFacilityValue', { name: topFacility.nom, count: topFacility.count })
                : t('medecin.dashboard.analytics.noData')}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <AnalyticsCard
              title={t('medecin.dashboard.analytics.evolution')}
              story={peak && peak.count > 0
                ? t('medecin.dashboard.analytics.timelineStory', { total, date: peak.date, peak: peak.count })
                : t('medecin.dashboard.analytics.noActivityStory')}
            >
              {timeline.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline} margin={{ top: 12, right: 12, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="consultationArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={NAVY} stopOpacity={0.24} />
                        <stop offset="100%" stopColor={NAVY} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8EDF3" />
                    <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} dy={8} minTickGap={28} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} allowDecimals={false} />
                    <RechartsTooltip contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    {average > 0 && <ReferenceLine y={average} stroke={MINT} strokeDasharray="4 4" />}
                    <Area type="monotone" dataKey="consultations" name={t('medecin.dashboard.analytics.consultations')}
                      stroke={NAVY} strokeWidth={2} fill="url(#consultationArea)" animationDuration={900} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">{t('medecin.dashboard.analytics.noRecentData')}</div>
              )}
            </AnalyticsCard>

            <AnalyticsCard title={t('medecin.dashboard.analytics.byStatus')} story={t('medecin.dashboard.analytics.statusLegend')}>
              {statusData.length > 0 ? (
                <div className="flex h-full flex-col items-center gap-3 sm:flex-row">
                  <div className="relative h-[190px] w-[190px] shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={statusData} cx="50%" cy="50%" innerRadius={58} outerRadius={84} paddingAngle={3} dataKey="value" animationDuration={900}>
                          {statusData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                        </Pie>
                        <RechartsTooltip contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-2xl font-semibold text-[#0F2C52] dark:text-white">{statusData.reduce((sum, item) => sum + item.value, 0)}</span>
                      <span className="text-[11px] text-slate-500">{t('medecin.dashboard.analytics.total')}</span>
                    </div>
                  </div>
                  <ul className="w-full space-y-2">
                    {statusData.map((item) => (
                      <li key={item.name} className="flex items-center gap-2 text-xs">
                        <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: item.color }} />
                        <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">{item.name}</span>
                        <span className="font-semibold tabular-nums text-[#0F2C52] dark:text-white">{item.value}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">{t('medecin.dashboard.analytics.noData')}</div>
              )}
            </AnalyticsCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <AnalyticsCard
              title={t('medecin.dashboard.analytics.hourlyTitle')}
              story={peakHour ? t('medecin.dashboard.analytics.hourlyStory', { hour: peakHour.heure, count: peakHour.count }) : t('medecin.dashboard.analytics.noData')}
            >
              {hourly.some((d) => d.count > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourly} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8EDF3" />
                    <XAxis dataKey="heure" axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#94A3B8' }} interval={2} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} allowDecimals={false} />
                    <RechartsTooltip cursor={{ fill: '#F1F5F9' }} contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="count" name={t('medecin.dashboard.analytics.consultations')} maxBarSize={18} animationDuration={900}>
                      {hourly.map((item) => <Cell key={item.heure} fill={item.peak ? AMBER : NAVY} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="flex h-full items-center justify-center text-sm text-slate-400">{t('medecin.dashboard.analytics.noData')}</div>}
            </AnalyticsCard>

            <AnalyticsCard
              title={t('medecin.dashboard.analytics.weekdayTitle')}
              story={peakWeekday ? t('medecin.dashboard.analytics.weekdayStory', { day: peakWeekday.jour, count: peakWeekday.count }) : t('medecin.dashboard.analytics.noData')}
            >
              {weekday.some((d) => d.count > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekday} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8EDF3" />
                    <XAxis dataKey="jour" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} allowDecimals={false} />
                    <RechartsTooltip cursor={{ fill: '#F1F5F9' }} contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="count" name={t('medecin.dashboard.analytics.consultations')} maxBarSize={38} animationDuration={900}>
                      {weekday.map((item) => <Cell key={item.jour} fill={item.peak ? MINT : NAVY} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="flex h-full items-center justify-center text-sm text-slate-400">{t('medecin.dashboard.analytics.noData')}</div>}
            </AnalyticsCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <AnalyticsCard title={t('medecin.dashboard.analytics.prescriptionsTitle')} story={t('medecin.dashboard.analytics.prescriptionsSub')}>
              {prescriptions.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={prescriptions} layout="vertical" margin={{ top: 4, right: 24, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E8EDF3" />
                    <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} allowDecimals={false} />
                    <YAxis type="category" dataKey="statut" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#64748B' }} width={96} />
                    <RechartsTooltip cursor={{ fill: '#F1F5F9' }} contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="count" name={t('medecin.dashboard.analytics.prescriptions')} fill={NAVY} maxBarSize={18} animationDuration={900} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="flex h-full items-center justify-center text-sm text-slate-400">{t('medecin.dashboard.analytics.noData')}</div>}
            </AnalyticsCard>

            <AnalyticsCard title={t('medecin.dashboard.analytics.etablissementTitle')} story={t('medecin.dashboard.analytics.facilityShare')}>
              {facilities.length > 0 ? (
                <ul className="space-y-3 pt-1">
                  {facilities.map((item) => {
                    const share = total > 0 ? Math.round((item.count / total) * 100) : 0
                    return (
                      <li key={item.nom}>
                        <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                          <span className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-200">{item.nom}</span>
                          <span className="shrink-0 tabular-nums text-slate-500">
                            {item.count} · {t('medecin.dashboard.analytics.shareOfTotal', { percent: share })}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-sm bg-slate-100 dark:bg-white/10">
                          <div className="h-1.5 rounded-sm" style={{ width: `${share}%`, background: NAVY }} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : <div className="flex h-full items-center justify-center text-sm text-slate-400">{t('medecin.dashboard.analytics.noData')}</div>}
            </AnalyticsCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <AnalyticsCard title={t('medecin.dashboard.analytics.bloodProfile')} story={t('medecin.dashboard.analytics.patientsDistribution')}>
              {blood.some((item) => item.patients > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={blood} layout="vertical" margin={{ top: 4, right: 24, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E8EDF3" />
                    <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} allowDecimals={false} />
                    <YAxis type="category" dataKey="groupe" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748B' }} width={48} />
                    <RechartsTooltip cursor={{ fill: '#F1F5F9' }} contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="patients" name={t('medecin.dashboard.analytics.patients')} fill={MINT} maxBarSize={18} animationDuration={900} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="flex h-full items-center justify-center text-sm text-slate-400">{t('medecin.dashboard.analytics.noData')}</div>}
            </AnalyticsCard>

            <AnalyticsCard title={t('medecin.dashboard.analytics.satisfaction')} story={t('medecin.dashboard.analytics.reviewsDistribution')}>
              {ratings.some((item) => item.avis > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ratings} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8EDF3" />
                    <XAxis dataKey="etoiles" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#64748B' }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94A3B8' }} allowDecimals={false} />
                    <RechartsTooltip cursor={{ fill: '#F1F5F9' }} contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="avis" name={t('medecin.dashboard.analytics.reviews')} fill={AMBER} maxBarSize={40} animationDuration={900} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="flex h-full items-center justify-center text-sm text-slate-400">{t('medecin.dashboard.analytics.noReviews')}</div>}
            </AnalyticsCard>
          </div>
        </>
      )}
    </div>
  )
}
