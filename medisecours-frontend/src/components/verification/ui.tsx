'use client'

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle, AlertTriangle, Check, CheckCircle2, CircleDot, Clock3,
  FileCheck2, FileWarning, ShieldCheck, XCircle,
} from 'lucide-react'
import type { Checks, VerificationEvent } from './types'
import TooltipInfo from '../ui/TooltipInfo'

export function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date)
}

export function formatSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—'
  const units = ['o', 'Ko', 'Mo', 'Go']
  let value = bytes
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[index]}`
}

const statusStyles: Record<string, string> = {
  BROUILLON: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
  SOUMIS: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300',
  EN_REVUE: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300',
  VALIDE: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300',
  REJETE: 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300',
  SUSPENDU: 'border-slate-300 bg-slate-200 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-300',
}

const statusDots: Record<string, string> = {
  BROUILLON: 'bg-slate-400', SOUMIS: 'bg-amber-500', EN_REVUE: 'bg-sky-500',
  VALIDE: 'bg-emerald-500', REJETE: 'bg-red-500', SUSPENDU: 'bg-slate-500',
}

export function StatusBadge({ status, small = false }: { status: string; small?: boolean }) {
  const { t } = useTranslation()
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border font-semibold ${statusStyles[status] ?? statusStyles.BROUILLON} ${small ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${statusDots[status] ?? statusDots.BROUILLON}`} aria-hidden="true" />
      {t(`verification.status.${status}`, { defaultValue: status })}
    </span>
  )
}

export function OrderBadge({ status }: { status: string }) {
  const { t } = useTranslation()
  const style = status === 'VERIFIE'
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
    : status === 'INTROUVABLE'
      ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300'
      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
  const Icon = status === 'VERIFIE' ? ShieldCheck : status === 'INTROUVABLE' ? XCircle : Clock3
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[10px] font-semibold ${style}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {t(`verification.orderStatus.${status}`, { defaultValue: status })}
    </span>
  )
}

export function SectionCard({
  title, subtitle, icon, action, children, className = '', accent = 'navy',
}: {
  title: string
  subtitle?: string
  icon?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  accent?: 'navy' | 'mint' | 'amber'
}) {
  const ring = accent === 'mint'
    ? 'from-mint-400/20 via-transparent to-transparent'
    : accent === 'amber'
      ? 'from-amber-400/20 via-transparent to-transparent'
      : 'from-sky-400/20 via-transparent to-transparent'
  return (
    <section className={`relative overflow-hidden rounded-md border border-slate-200/80 bg-white/90 shadow-[0_10px_40px_-24px_rgba(15,44,82,0.35)] backdrop-blur-sm dark:border-white/10 dark:bg-slate-900/60 ${className}`}>
      <div className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r ${ring}`} aria-hidden="true" />
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-white/10">
        <div className="flex min-w-0 items-start gap-3">
          {icon ? (
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-[#0F2C52]/[0.06] text-[#0F2C52] dark:bg-white/10 dark:text-mint-300">
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[#0F2C52] dark:text-white">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-xs leading-5 text-slate-600 dark:text-slate-300">{subtitle}</p> : null}
          </div>
        </div>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  )
}

export function StatTile({ label, value, tone = 'navy' }: { label: string; value: string | number; tone?: 'navy' | 'mint' | 'amber' | 'red' | 'sky' }) {
  const tones: Record<string, string> = {
    navy: 'text-[#0F2C52]', mint: 'text-emerald-700',
    amber: 'text-amber-700', red: 'text-red-700',
    sky: 'text-sky-700',
  }
  return (
    <div className="rounded-sm border border-white/70 bg-white px-3 py-2.5 shadow-sm">
      <TooltipInfo text={label} className="w-full">
        <p className="truncate text-xs font-semibold text-slate-700">{label}</p>
      </TooltipInfo>
      <TooltipInfo text={value} className="mt-1 w-full">
        <p className={`text-3xl font-bold tabular-nums ${tones[tone]}`}>{value}</p>
      </TooltipInfo>
    </div>
  )
}

export function CheckList({ checks }: { checks?: Checks }) {
  const { t } = useTranslation()
  if (!checks) return null
  const groups = [
    { key: 'missing', values: checks.missing, icon: FileWarning, tone: 'text-amber-600 dark:text-amber-300' },
    { key: 'errors', values: checks.errors, icon: AlertCircle, tone: 'text-red-600 dark:text-red-300' },
    { key: 'warnings', values: checks.warnings, icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-300' },
  ]
  return (
    <div className="space-y-3">
      <div className={`flex items-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-semibold ${checks.ok
        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
        : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300'}`}>
        {checks.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
        {t(checks.ok ? 'verification.checks.ready' : 'verification.checks.incomplete')}
      </div>
      {groups.map(({ key, values, icon: Icon, tone }) => values.length > 0 ? (
        <div key={key}>
          <p className={`mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold ${tone}`}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />{t(`verification.checks.${key}`)}
          </p>
          <ul className="space-y-1">
            {values.map((value, index) => (
              <li key={`${value}-${index}`} className="flex items-start gap-2 rounded-sm bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-white/5 dark:text-slate-300">
                <CircleDot className="mt-0.5 h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
                <span className="min-w-0 break-words">{key === 'missing' ? t(`verification.docTypes.${value}`, { defaultValue: value }) : value}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null)}
      {checks.ok && checks.warnings.length === 0 ? (
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Check className="h-3.5 w-3.5 text-emerald-600" />{t('verification.checks.noIssue')}
        </p>
      ) : null}
    </div>
  )
}

export function Timeline({ events }: { events?: VerificationEvent[] }) {
  const { t } = useTranslation()
  if (!events || events.length === 0) {
    return <p className="text-xs text-slate-400">{t('verification.review.noEvents')}</p>
  }
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5 dark:border-white/10">
      {events.map((event) => (
        <li key={event.id} className="relative">
          <span className="absolute -left-[25px] top-1 flex h-3 w-3 items-center justify-center rounded-full border-2 border-white bg-mint-500 shadow-sm dark:border-slate-900" aria-hidden="true" />
          <p className="text-[11px] font-semibold text-[#0F2C52] dark:text-white">{event.action}</p>
          <p className="mt-0.5 text-[11px] leading-4 text-slate-600 dark:text-slate-300">{event.detail}</p>
          <p className="mt-1 text-[10px] text-slate-400">{formatDate(event.date, true)} · {event.auteur || t('verification.review.system')}</p>
        </li>
      ))}
    </ol>
  )
}

export function FieldLabel({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <span className="mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-slate-300">
      {children}
      {hint ? <span className="ml-1 font-normal text-slate-400">{hint}</span> : null}
    </span>
  )
}

export const fieldClass = 'h-11 w-full rounded-sm border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:ring-2 focus:ring-mint-500/15 dark:border-white/10 dark:bg-white/5 dark:text-white'
