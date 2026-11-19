'use client'

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Link from 'next/link'
import {
  AlertCircle,
  AlertTriangle,
  Baby,
  BellRing,
  Building2,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  HeartPulse,
  Info,
  Loader2,
  Printer,
  Lock,
  Stethoscope,
  Syringe,
  Weight,
} from 'lucide-react'
import useSWR from 'swr'
import { useAuth } from '../../../hooks/useAuth'
import { fetcher } from '../../../lib/fetcher'
import { PATIENT_MATERNITE_KEY } from '../../../lib/keys'
import PrintableEstablishmentHeader, { PrintableLegalFooter } from '../../../components/documents/PrintableEstablishmentHeader'
import GlassCard from '../../../components/ui/GlassCard'
import SectionHeader from '../../../components/ui/SectionHeader'
import { useToast } from '../../../components/ui/Toast'
import RemindersCard from '../../../components/reminders/RemindersCard'
import MaternityDeclarationCard from '../../../components/patient/MaternityDeclarationCard'

type AncContact = {
  numero: number
  sa: number
  dateAttendue: string
  joursAvant: number
  statut: 'done' | 'a_venir' | 'en_retard'
}

type Postnatale = {
  type: string
  label: string
  dateAttendue: string
  joursAvant: number
  statut: 'done' | 'a_venir' | 'en_retard'
  date?: string | null
}

type Declaration = {
  ddr: string | null
  dpa: string | null
  sa: number | null
  joursAvantDpa: number | null
  progression: number | null
  ancSchedule: AncContact[]
}

type Alerte = { code: string; label: string; severite: string }

type Grossesse = {
  id: number
  numero: string
  statut: 'SUIVI' | 'ACCOUCHEE' | 'CLOTUREE'
  ddr: string
  dpa: string
  sa: number
  joursAvantDpa: number
  progression: number
  parite: number
  antecedents: string[]
  risque: 'AUCUN' | 'MODERE' | 'ELEVE'
  notes?: string | null
  dateAccouchement?: string | null
  voieAccouchement?: string | null
  poidsNouveauNeGrams?: number | null
  apgarCinq?: number | null
  sexeNouveauNe?: string | null
  allaitementImmediat?: boolean | null
  centre?: import('../../../lib/documentSeals').EstablishmentSeal | null
  cpnCount: number
  derniereCpnDate?: string | null
  prochainRdv?: string | null
  ancSchedule: AncContact[]
  prochainContact?: AncContact | null
  alertes: Alerte[]
  postnatales: Postnatale[]
  vaccination?: {
    total: number
    administrees: number
    retards: number
    prochaine?: { id: number; code: string; label: string; datePrevue: string } | null
    complet: boolean
  } | null
}

function formatDate(value: string | null | undefined, locale: string, opts?: Intl.DateTimeFormatOptions) {
  if (!value) return '-'
  try {
    // Date seule (YYYY-MM-DD) = minuit local, pas minuit UTC (sinon décalage d'un jour).
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
    return date.toLocaleDateString(locale, opts ?? { day: 'numeric', month: 'long', year: 'numeric' })
  } catch {
    return value
  }
}

function googleCalendarUrl(title: string, date: string, details: string, location: string) {
  const start = new Date(`${date}T09:00:00`)
  const end = new Date(`${date}T10:00:00`)
  const fmt = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`
  }
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `MediSecours+ : ${title}`,
    dates: `${fmt(start)}/${fmt(end)}`,
    ctz: 'Africa/Douala',
    details,
    location,
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

const RISK_STYLE: Record<string, string> = {
  AUCUN: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200',
  MODERE: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200',
  ELEVE: 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200',
}

function RisqueBadge({ risque, t }: { risque: Grossesse['risque']; t: (k: string) => string }) {
  const label = risque === 'AUCUN'
    ? t('patient.maternite.riskNone')
    : risque === 'MODERE'
      ? t('patient.maternite.riskModerate')
      : t('patient.maternite.riskHigh')
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${RISK_STYLE[risque]}`}>
      {risque === 'ELEVE' ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> : <HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />}
      {t('patient.maternite.riskLabel')} : {label}
    </span>
  )
}

const SEVERITE_STYLE: Record<string, string> = {
  CRITIQUE: 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200',
  ELEVE: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200',
  MODERE: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-200',
}

export default function PatientMaternitePage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const { isAuthenticated } = useAuth()
  const toast = useToast()
  const [activeId, setActiveId] = useState<number | null>(null)

  const { data, isLoading, error } = useSWR<{ grossesses: Grossesse[]; declared?: boolean; declaration?: Declaration | null }>(
    isAuthenticated ? PATIENT_MATERNITE_KEY : null,
    fetcher,
    { revalidateOnFocus: true, shouldRetryOnError: false },
  )

  const grossesses = useMemo(() => data?.grossesses ?? [], [data])
  const declaration = data?.declaration ?? null
  const accessDenied = Boolean((error as { response?: { status?: number } } | null | undefined)?.response?.status === 403)
  const current = useMemo(() => {
    if (activeId !== null) return grossesses.find((g) => g.id === activeId) ?? grossesses[0] ?? null
    return grossesses.find((g) => g.statut === 'SUIVI') ?? grossesses.find((g) => g.statut === 'ACCOUCHEE') ?? grossesses[0] ?? null
  }, [grossesses, activeId])

  const libererCalendrier = (contact: AncContact) => {
    const title = t('patient.maternite.contactCalendarTitle', { numero: contact.numero })
    const details = t('patient.maternite.contactCalendarDetails', {
      sa: contact.sa,
      numero: contact.numero,
    })
    const url = googleCalendarUrl(title, contact.dateAttendue, details, current?.centre?.nom ?? 'MediSecours+')
    window.open(url, '_blank', 'noopener,noreferrer')
    toast.success(t('patient.maternite.calendarOpened'))
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#1E3A5F]" aria-label={t('patient.maternite.loading')} />
      </div>
    )
  }

  if (error) {
    if (accessDenied) {
      return (
        <div className="mx-auto w-full max-w-[720px] px-4 py-8 sm:px-6 lg:px-8">
          <SectionHeader title={t('patient.maternite.title')} description={t('patient.maternite.subtitle')} />
          <GlassCard className="mt-4 p-6 text-center">
            <Lock className="mx-auto h-7 w-7 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-semibold text-slate-800 dark:text-slate-100">
              {t('patient.maternite.lockedTitle')}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">
              {t('patient.maternite.lockedDesc')}
            </p>
          </GlassCard>
          <div className="mt-4">
            <MaternityDeclarationCard />
          </div>
        </div>
      )
    }
    return (
      <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
        <SectionHeader title={t('patient.maternite.title')} description={t('patient.maternite.subtitle')} />
        <GlassCard className="mt-4 p-6 text-center">
          <AlertCircle className="mx-auto h-6 w-6 text-red-500" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{t('patient.maternite.loadError')}</p>
        </GlassCard>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        title={t('patient.maternite.title')}
        description={t('patient.maternite.subtitle')}
        large
        action={current && current.statut === 'ACCOUCHEE' ? (
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#E3DED2] bg-white px-3 text-xs font-semibold text-[#1E3A5F] transition hover:bg-[#F1F4F7]"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            {t('patient.maternite.printSummary')}
          </button>
        ) : undefined}
      />

      {grossesses.length === 0 ? (
        declaration ? (
          /* Patiente ayant déclaré sa grossesse, sans dossier de suivi ouvert par la sage-femme */
          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <div className="space-y-4 xl:col-span-2">
              <GlassCard className="relative overflow-hidden p-6">
                <div
                  className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full bg-mint-100/60 blur-3xl dark:bg-mint-500/10"
                  aria-hidden="true"
                />
                <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.maternite.declaredTitle')}</p>
                {declaration.sa !== null ? (
                  <>
                    <h2 className="mt-1 font-display text-3xl font-bold text-[#0F2C52] dark:text-white">
                      {t('patient.maternite.saShort', { weeks: declaration.sa })}
                    </h2>
                    <p className="mt-1 text-xs text-[#51617A] dark:text-slate-300">
                      {declaration.dpa ? t('patient.maternite.dpaLabel', { date: formatDate(declaration.dpa, locale) }) : null}
                      {declaration.joursAvantDpa !== null
                        ? declaration.joursAvantDpa >= 0
                          ? ` · ${t('patient.maternite.daysBeforeDpa', { count: declaration.joursAvantDpa })}`
                          : ` · ${t('patient.maternite.dpaPassed')}`
                        : ''}
                    </p>
                    <div className="mt-5">
                      <div className="flex items-center justify-between text-[11px] font-medium text-[#8A97A8]">
                        <span>{declaration.ddr ? t('patient.maternite.ddrLabel', { date: formatDate(declaration.ddr, locale) }) : null}</span>
                        <span>{declaration.progression ?? 0}%</span>
                      </div>
                      <div
                        className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[#EDE9DF] dark:bg-white/10"
                        role="progressbar"
                        aria-valuenow={declaration.progression ?? 0}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={t('patient.maternite.progression')}
                      >
                        <div
                          className="h-full rounded-full bg-[#0E7A5F] transition-all duration-700"
                          style={{ width: `${declaration.progression ?? 0}%` }}
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="mt-3 text-sm leading-6 text-[#4A5568] dark:text-slate-300">{t('patient.maternite.declaredNoDdr')}</p>
                )}
                <div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs leading-5 text-sky-900 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-100">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t('patient.maternite.declaredFollowUpPending')}</span>
                </div>
                <Link
                  href="/patient/etablissements"
                  className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-900 px-4 text-sm font-semibold text-white transition hover:bg-primary-800"
                >
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  {t('patient.maternite.findEstablishment')}
                </Link>
              </GlassCard>

              {declaration.ancSchedule.length > 0 ? (
                <GlassCard className="p-6">
                  <h3 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">{t('patient.maternite.ancTitle')}</h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('patient.maternite.ancSubtitle')}</p>
                  <ol className="mt-4 space-y-2">
                    {declaration.ancSchedule.map((contact) => {
                      const isLate = contact.statut === 'en_retard'
                      return (
                        <li
                          key={contact.numero}
                          className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${
                            isLate
                              ? 'border-amber-200 bg-amber-50/60 dark:border-amber-500/15 dark:bg-amber-500/5'
                              : 'border-slate-100 bg-white dark:border-white/5 dark:bg-slate-900/40'
                          }`}
                        >
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-slate-300 text-[9px] font-bold text-slate-400 dark:border-white/20">
                            {contact.numero}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-800 dark:text-slate-100">
                              {t('patient.maternite.contactLabel', { numero: contact.numero, sa: contact.sa })}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDate(contact.dateAttendue, locale)}
                              {contact.statut === 'a_venir'
                                ? ` · ${contact.joursAvant === 0 ? t('patient.maternite.today') : t('patient.maternite.inDays', { count: contact.joursAvant })}`
                                : ` · ${t('patient.maternite.overdueDays', { count: Math.abs(contact.joursAvant) })}`}
                            </p>
                          </div>
                          {contact.statut !== 'done' ? (
                            <button
                              type="button"
                              onClick={() => libererCalendrier(contact)}
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#1E3A5F] transition hover:bg-[#EAF0F7] dark:text-mint-200 dark:hover:bg-white/5"
                              title={t('patient.maternite.addToCalendar')}
                              aria-label={t('patient.maternite.addToCalendar')}
                            >
                              <CalendarPlus className="h-5 w-5" aria-hidden="true" />
                            </button>
                          ) : null}
                        </li>
                      )
                    })}
                  </ol>
                </GlassCard>
              ) : null}
            </div>

            <div className="space-y-4">
              <MaternityDeclarationCard />
              <GlassCard className="p-5">
                <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
                  <ClipboardList className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                  {t('patient.maternite.omsTitle')}
                </h3>
                <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('patient.maternite.omsIntro')}</p>
                <ul className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {[12, 20, 26, 30, 34, 36, 38, 40].map((sa) => (
                    <li key={sa} className="flex items-center justify-between border-b border-slate-100 py-1.5 last:border-0 dark:border-white/5">
                      <span>{t('patient.maternite.contactAt', { sa })}</span>
                      <span className="text-slate-400">CPN{[12, 20, 26, 30, 34, 36, 38, 40].indexOf(sa) + 1}</span>
                    </li>
                  ))}
                </ul>
              </GlassCard>
            </div>
          </div>
        ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-5">
          <GlassCard className="p-6 lg:col-span-3">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF0F7] text-[#1E3A5F]">
                <Baby className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-base font-semibold text-[#0F2C52] dark:text-white">{t('patient.maternite.emptyTitle')}</h2>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-[#4A5568] dark:text-slate-300">{t('patient.maternite.emptyDesc')}</p>
            <ol className="mt-4 space-y-3 text-sm text-[#374151] dark:text-slate-200">
              {[1, 2, 3].map((n) => (
                <li key={n} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-900 text-[11px] font-bold text-white">{n}</span>
                  <span>{t(`patient.maternite.emptyStep${n}`)}</span>
                </li>
              ))}
            </ol>
            <Link
              href="/patient/etablissements"
              className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-900 px-4 text-sm font-semibold text-white transition hover:bg-primary-800"
            >
              <Building2 className="h-4 w-4" aria-hidden="true" />
              {t('patient.maternite.findEstablishment')}
            </Link>
          </GlassCard>
          <GlassCard className="p-6 lg:col-span-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ClipboardList className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
              {t('patient.maternite.omsTitle')}
            </h3>
            <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('patient.maternite.omsIntro')}</p>
            <ul className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              {[12, 20, 26, 30, 34, 36, 38, 40].map((sa) => (
                <li key={sa} className="flex items-center justify-between border-b border-slate-100 py-1.5 last:border-0 dark:border-white/5">
                  <span>{t('patient.maternite.contactAt', { sa })}</span>
                  <span className="text-slate-400">CPN{[12, 20, 26, 30, 34, 36, 38, 40].indexOf(sa) + 1}</span>
                </li>
              ))}
            </ul>
          </GlassCard>
        </div>
        )
      ) : (
        <>
          {/* Sélecteur de grossesse si plusieurs */}
          {grossesses.length > 1 ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {grossesses.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveId(g.id)}
                  className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
                    (current?.id ?? null) === g.id
                      ? 'border-primary-900 bg-primary-900 text-white dark:border-mint-600 dark:bg-mint-700'
                      : 'border-[#E3DED2] bg-white text-[#51617A] hover:border-[#C9D2DE]'
                  }`}
                >
                  {g.statut === 'ACCOUCHEE'
                    ? t('patient.maternite.tabDelivered', { date: formatDate(g.dateAccouchement, locale, { month: 'short', year: 'numeric' }) })
                    : t('patient.maternite.tabCurrent')}
                </button>
              ))}
            </div>
          ) : null}

          {current ? (
            <div className="mt-4 grid gap-4 xl:grid-cols-3">
              {/* Colonne principale */}
              <div className="space-y-4 xl:col-span-2">
                {/* En-tête grossesse */}
                <GlassCard className="relative overflow-hidden p-6">
                  <div
                    className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full bg-mint-100/60 blur-3xl dark:bg-mint-500/10"
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.maternite.currentTitle')}</p>
                      <h2 className="mt-1 font-display text-3xl font-bold text-[#0F2C52] dark:text-white">
                        {t('patient.maternite.saShort', { weeks: current.sa })}
                      </h2>
                      <p className="mt-1 text-xs text-[#51617A] dark:text-slate-300">
                        {t('patient.maternite.dpaLabel', { date: formatDate(current.dpa, locale) })}
                        {current.joursAvantDpa >= 0
                          ? ` · ${t('patient.maternite.daysBeforeDpa', { count: current.joursAvantDpa })}`
                          : ` · ${t('patient.maternite.dpaPassed')}`}
                      </p>
                    </div>
                    <RisqueBadge risque={current.risque} t={t} />
                  </div>
                  <div className="mt-5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[#8A97A8]">
                      <span>{t('patient.maternite.ddrLabel', { date: formatDate(current.ddr, locale) })}</span>
                      <span>{current.progression}%</span>
                    </div>
                    <div
                      className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[#EDE9DF] dark:bg-white/10"
                      role="progressbar"
                      aria-valuenow={current.progression}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={t('patient.maternite.progression')}
                    >
                      <div
                        className="h-full rounded-full bg-[#0E7A5F] transition-all duration-700"
                        style={{ width: `${current.progression}%` }}
                      />
                    </div>
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div className="rounded-lg bg-[#F8F7F2] p-3 dark:bg-white/5">
                      <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.maternite.pariteShort')}</p>
                      <p className="mt-1 text-base font-bold text-[#0F2C52] dark:text-white">{current.parite}</p>
                    </div>
                    <div className="rounded-lg bg-[#F8F7F2] p-3 dark:bg-white/5">
                      <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.maternite.cpnShort')}</p>
                      <p className="mt-1 text-base font-bold text-[#0F2C52] dark:text-white">{current.cpnCount}</p>
                    </div>
                    <div className="col-span-2 rounded-lg bg-[#F8F7F2] p-3 dark:bg-white/5">
                      <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.maternite.centre')}</p>
                      <p className="mt-1 truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{current.centre?.nom ?? '-'}</p>
                    </div>
                  </div>
                </GlassCard>

                {/* Alertes cliniques */}
                {current.alertes.length > 0 ? (
                  <div className="space-y-2">
                    {current.alertes.map((alerte) => (
                      <div
                        key={alerte.code}
                        className={`flex items-start gap-3 rounded-xl border p-3 text-xs leading-5 ${SEVERITE_STYLE[alerte.severite] ?? SEVERITE_STYLE.MODERE}`}
                        role="alert"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{alerte.label}</span>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* Calendrier ANC OMS 2016 */}
                {current.statut === 'SUIVI' ? (
                  <GlassCard className="p-6">
                    <h3 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">{t('patient.maternite.ancTitle')}</h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('patient.maternite.ancSubtitle')}</p>
                    <ol className="mt-4 space-y-2">
                      {current.ancSchedule.map((contact) => {
                        const icon = contact.statut === 'done'
                          ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                          : contact.statut === 'en_retard'
                            ? <AlertCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                            : <span className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[9px] font-bold text-slate-400 dark:border-white/20">{contact.numero}</span>
                        return (
                          <li
                            key={contact.numero}
                            className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${
                              contact.statut === 'done'
                                ? 'border-emerald-100 bg-emerald-50/50 dark:border-emerald-500/10 dark:bg-emerald-500/5'
                                : contact.statut === 'en_retard'
                                  ? 'border-amber-200 bg-amber-50/60 dark:border-amber-500/15 dark:bg-amber-500/5'
                                  : 'border-slate-100 bg-white dark:border-white/5 dark:bg-slate-900/40'
                            }`}
                          >
                            <span className="shrink-0">{icon}</span>
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-slate-800 dark:text-slate-100">
                                {t('patient.maternite.contactLabel', { numero: contact.numero, sa: contact.sa })}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {formatDate(contact.dateAttendue, locale)}
                                {contact.statut === 'a_venir'
                                  ? ` · ${contact.joursAvant === 0 ? t('patient.maternite.today') : t('patient.maternite.inDays', { count: contact.joursAvant })}`
                                  : contact.statut === 'en_retard'
                                    ? ` · ${t('patient.maternite.overdueDays', { count: Math.abs(contact.joursAvant) })}`
                                    : ` · ${t('patient.maternite.done')}`}
                              </p>
                            </div>
                            {contact.statut !== 'done' ? (
                              <button
                                type="button"
                                onClick={() => libererCalendrier(contact)}
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#1E3A5F] transition hover:bg-[#EAF0F7] dark:text-mint-200 dark:hover:bg-white/5"
                                title={t('patient.maternite.addToCalendar')}
                                aria-label={t('patient.maternite.addToCalendar')}
                              >
                                <CalendarPlus className="h-5 w-5" aria-hidden="true" />
                              </button>
                            ) : null}
                          </li>
                        )
                      })}
                    </ol>
                    {current.prochainContact ? (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0F2C52] p-4 text-white">
                        <div>
                          <p className="text-[11px] font-semibold text-mint-300">{t('patient.maternite.nextContactTitle')}</p>
                          <p className="mt-1 text-sm font-bold">
                            {t('patient.maternite.contactLabel', { numero: current.prochainContact.numero, sa: current.prochainContact.sa })}
                            {' '}· {formatDate(current.prochainContact.dateAttendue, locale)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => current.prochainContact && libererCalendrier(current.prochainContact)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-mint-400 px-3 text-xs font-bold text-[#0B3B2E] transition hover:bg-mint-300"
                        >
                          <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                          {t('patient.maternite.addToCalendar')}
                        </button>
                      </div>
                    ) : (
                      <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-center text-xs font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
                        {t('patient.maternite.allContactsDone')}
                      </p>
                    )}
                  </GlassCard>
                ) : null}

                {/* Post-natal : CPON */}
                {current.postnatales.length > 0 ? (
                  <GlassCard className="p-6">
                    <h3 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">{t('patient.maternite.postnatalTitle')}</h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('patient.maternite.postnatalSubtitle')}</p>
                    <ol className="mt-4 grid gap-2 sm:grid-cols-2">
                      {current.postnatales.map((visite) => (
                        <li
                          key={visite.type}
                          className={`rounded-xl border p-3 text-xs ${
                            visite.statut === 'done'
                              ? 'border-emerald-100 bg-emerald-50/50 dark:border-emerald-500/10 dark:bg-emerald-500/5'
                              : visite.statut === 'en_retard'
                                ? 'border-amber-200 bg-amber-50/60 dark:border-amber-500/15 dark:bg-amber-500/5'
                                : 'border-slate-100 bg-white dark:border-white/5 dark:bg-slate-900/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-100">{t('patient.maternite.postnatalVisit', { label: visite.label })}</span>
                            {visite.statut === 'done'
                              ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                              : <span className="text-[11px] font-medium text-slate-500">{visite.joursAvant === 0 ? t('patient.maternite.today') : visite.statut === 'en_retard' ? t('patient.maternite.overdueDays', { count: Math.abs(visite.joursAvant) }) : t('patient.maternite.inDays', { count: visite.joursAvant })}</span>}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {visite.statut === 'done'
                              ? t('patient.maternite.postnatalDone', { date: formatDate(visite.date, locale) })
                              : formatDate(visite.dateAttendue, locale)}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </GlassCard>
                ) : null}
              </div>

              {/* Colonne latérale */}
              <div className="space-y-4">
                {/* Enfant né */}
                {current.statut === 'ACCOUCHEE' && current.dateAccouchement ? (
                  <GlassCard className="p-5">
                    <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
                      <Baby className="h-4 w-4 text-mint-600" aria-hidden="true" />
                      {t('patient.maternite.newbornTitle')}
                    </h3>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-[#F8F7F2] p-2.5 dark:bg-white/5">
                        <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.maternite.birthDate')}</p>
                        <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">{formatDate(current.dateAccouchement, locale)}</p>
                      </div>
                      <div className="rounded-lg bg-[#F8F7F2] p-2.5 dark:bg-white/5">
                        <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.maternite.newbornSex')}</p>
                        <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">
                          {current.sexeNouveauNe === 'M' ? t('patient.maternite.sexMale') : current.sexeNouveauNe === 'F' ? t('patient.maternite.sexFemale') : '-'}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F8F7F2] p-2.5 dark:bg-white/5">
                        <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.maternite.newbornWeight')}</p>
                        <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">
                          {current.poidsNouveauNeGrams ? t('patient.maternite.grams', { count: current.poidsNouveauNeGrams }) : '-'}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F8F7F2] p-2.5 dark:bg-white/5">
                        <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.maternite.apgar')}</p>
                        <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">{current.apgarCinq ?? '-'} / 10</p>
                      </div>
                    </div>
                    <Link
                      href="/patient/vaccination-enfant"
                      className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-mint-200 bg-mint-50 p-3 text-xs font-semibold text-primary-800 transition hover:bg-mint-100 dark:border-primary-500/20 dark:bg-primary-500/10 dark:text-mint-200"
                    >
                      <span className="flex items-center gap-2">
                        <Syringe className="h-4 w-4" aria-hidden="true" />
                        {t('patient.maternite.vaccinationLink')}
                      </span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    {current.vaccination ? (
                      <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {t('patient.maternite.dosesDone', { done: current.vaccination.administrees, total: current.vaccination.total })}
                        {current.vaccination.retards > 0 ? ` · ${t('patient.maternite.dosesLate', { count: current.vaccination.retards })}` : ''}
                      </div>
                    ) : null}
                  </GlassCard>
                ) : null}

                {/* Vaccination rappels */}
                <RemindersCard />

                {/* Antécédents */}
                <GlassCard className="p-5">
                  <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
                    <ClipboardList className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                    {t('patient.maternite.antecedents')}
                  </h3>
                  {current.antecedents.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t('patient.maternite.antecedentsEmpty')}</p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {current.antecedents.map((item) => (
                        <span key={item} className="rounded-full border border-[#E3DED2] bg-white px-2.5 py-1 text-[11px] font-medium text-[#51617A] dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                          {item}
                        </span>
                      ))}
                    </div>
                  )}
                  {current.notes ? (
                    <>
                      <h4 className="mt-4 flex items-center gap-2 text-[11px] font-semibold text-[#8A97A8]">
                        <Info className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('patient.maternite.midwifeNotes')}
                      </h4>
                      <p className="mt-1.5 whitespace-pre-line text-xs leading-5 text-slate-600 dark:text-slate-300">{current.notes}</p>
                    </>
                  ) : null}
                  {current.prochainRdv ? (
                    <p className="mt-4 flex items-center gap-2 rounded-lg bg-[#F0F7F4] p-2.5 text-[11px] font-semibold text-[#0E7A5F] dark:bg-mint-500/10 dark:text-mint-300">
                      <Stethoscope className="h-4 w-4" aria-hidden="true" />
                      {t('patient.maternite.nextAppointment', { date: formatDate(current.prochainRdv, locale) })}
                    </p>
                  ) : null}
                </GlassCard>

                {/* Poids / vigilance */}
                <GlassCard className="p-5">
                  <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
                    <Weight className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                    {t('patient.maternite.vigilanceTitle')}
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-[11px] leading-5 text-slate-600 dark:text-slate-300">
                    {[1, 2, 3, 4].map((n) => (
                      <li key={n} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0E7A5F]" aria-hidden="true" />
                        {t(`patient.maternite.vigilance${n}`)}
                      </li>
                    ))}
                  </ul>
                </GlassCard>
              </div>
            </div>
          ) : null}
        </>
      )}

      {/* Rappels globaux (toutes grossesses) */}
      <div className="mt-4 flex items-center gap-2 text-[11px] text-[#8A97A8]">
        <BellRing className="h-4 w-4" aria-hidden="true" />
        {t('patient.maternite.reminderNote')}
      </div>

      {/* Synthèse imprimable (A4) - visible uniquement à l'impression */}
      {current ? (
        <>
          <style>{'@media print { body * { visibility: hidden !important; } .print-synthese, .print-synthese * { visibility: visible !important; } .print-synthese { position: absolute; inset: 0; display: block !important; padding: 10mm; font-family: Georgia, "Times New Roman", serif; color: #111827; font-size: 11px; } @page { size: A4; margin: 8mm; } } @media screen { .print-synthese { display: none !important; } }'}</style>
          <div className="print-synthese" aria-hidden="true">
            <PrintableEstablishmentHeader
              seal={current.centre ?? null}
              overline={t('patient.maternite.printOverline')}
              reference={current.numero}
            />
            <h1 style={{ fontSize: 20, margin: '4px 0 2px' }}>{t('patient.maternite.printSyntheseTitle')}</h1>
            <p style={{ fontSize: 10, color: '#5D6C80', margin: 0 }}>
              {t('patient.maternite.printDossier')} <strong>{current.numero}</strong> · {t('patient.maternite.printEdited')} {formatDate(new Date().toISOString(), locale)}
            </p>

            <div style={{ borderTop: '1px solid #D8D3C8', margin: '10px 0' }} />
            <h2 style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#0F2C52', margin: '0 0 6px' }}>{t('patient.maternite.printGeneral')}</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10.5 }}>
              <tbody>
                {[
                  [t('patient.maternite.printDdr'), formatDate(current.ddr, locale)],
                  [t('patient.maternite.printDpa'), formatDate(current.dpa, locale)],
                  [t('patient.maternite.printTerm'), `${current.sa} SA`],
                  [t('patient.maternite.printProgress'), `${current.progression} %`],
                  [t('patient.maternite.printParite'), String(current.parite)],
                  [t('patient.maternite.printRisk'), current.risque === 'AUCUN' ? t('patient.maternite.riskNone') : current.risque === 'MODERE' ? t('patient.maternite.riskModerate') : t('patient.maternite.riskHigh')],
                  [t('patient.maternite.printAntecedents'), current.antecedents.length ? current.antecedents.join(', ') : t('patient.maternite.printNone')],
                  [t('patient.maternite.printCpn'), String(current.cpnCount)],
                  [t('patient.maternite.printLastCpn'), current.derniereCpnDate ? formatDate(current.derniereCpnDate, locale) : '-'],
                ].map(([label, value]) => (
                  <tr key={label as string}>
                    <td style={{ padding: '3px 8px 3px 0', color: '#5D6C80', borderBottom: '1px solid #EEECE6' }}>{label}</td>
                    <td style={{ padding: '3px 0', borderBottom: '1px solid #EEECE6' }}><strong>{value}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>

            {current.statut === 'ACCOUCHEE' ? (
              <>
                <h2 style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#0F2C52', margin: '14px 0 6px' }}>{t('patient.maternite.printAccouchement')}</h2>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10.5 }}>
                  <tbody>
                    {[
                      [t('patient.maternite.printAccouchementDate'), current.dateAccouchement ? formatDate(current.dateAccouchement, locale) : '-'],
                      [t('patient.maternite.printVoie'), current.voieAccouchement ?? '-'],
                      [t('patient.maternite.printNewbornSex'), current.sexeNouveauNe === 'M' ? t('patient.maternite.sexMale') : current.sexeNouveauNe === 'F' ? t('patient.maternite.sexFemale') : '-'],
                      [t('patient.maternite.printNewbornWeight'), current.poidsNouveauNeGrams ? `${current.poidsNouveauNeGrams} g` : '-'],
                      [t('patient.maternite.printApgar'), current.apgarCinq != null ? `${current.apgarCinq}/10` : '-'],
                      [t('patient.maternite.printBreastfeeding'), current.allaitementImmediat == null ? '-' : current.allaitementImmediat ? t('patient.maternite.yes') : t('patient.maternite.no')],
                    ].map(([label, value]) => (
                      <tr key={label as string}>
                        <td style={{ padding: '3px 8px 3px 0', color: '#5D6C80', borderBottom: '1px solid #EEECE6' }}>{label}</td>
                        <td style={{ padding: '3px 0', borderBottom: '1px solid #EEECE6' }}><strong>{value}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : null}

            {current.postnatales.length ? (
              <>
                <h2 style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#0F2C52', margin: '14px 0 6px' }}>{t('patient.maternite.printCpon')}</h2>
                <ul style={{ margin: 0, padding: 0, listStyle: 'none', fontSize: 10.5 }}>
                  {current.postnatales.map((visite) => (
                    <li key={visite.type} style={{ padding: '3px 0', borderBottom: '1px solid #EEECE6' }}>
                      <strong>{visite.label}</strong> · {visite.statut === 'done' ? t('patient.maternite.printDoneOn', { date: visite.date ? formatDate(visite.date, locale) : '' }) : visite.statut === 'a_venir' ? t('patient.maternite.printTodo') : t('patient.maternite.printOverdue')}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}

            {current.vaccination ? (
              <>
                <h2 style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#0F2C52', margin: '14px 0 6px' }}>{t('patient.maternite.printVaccination')}</h2>
                <p style={{ margin: 0, fontSize: 10.5 }}>
                  {t('patient.maternite.printDosesDone', { done: current.vaccination.administrees, total: current.vaccination.total })}
                  {current.vaccination.retards > 0 ? ` · ${t('patient.maternite.printLate', { count: current.vaccination.retards })}` : ''}
                </p>
              </>
            ) : null}

            <PrintableLegalFooter reference={current.numero} />
          </div>
        </>
      ) : null}
    </div>
  )
}
