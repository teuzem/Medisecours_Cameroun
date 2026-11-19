'use client'

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import Link from 'next/link'
import {
  AlertCircle,
  Baby,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Lock,
  Printer,
  Syringe,
  Weight,
} from 'lucide-react'
import useSWR from 'swr'
import { useAuth } from '../../../hooks/useAuth'
import { fetcher } from '../../../lib/fetcher'
import { PATIENT_VACCINATIONS_KEY } from '../../../lib/keys'
import PrintableEstablishmentHeader, { PrintableLegalFooter } from '../../../components/documents/PrintableEstablishmentHeader'
import GlassCard from '../../../components/ui/GlassCard'
import SectionHeader from '../../../components/ui/SectionHeader'
import { useToast } from '../../../components/ui/Toast'
import RemindersCard from '../../../components/reminders/RemindersCard'

type Dose = {
  id: number
  code: string
  label: string
  ageLabel: string
  ageJours: number
  datePrevue: string
  dateAdministration?: string | null
  statut: 'PREVUE' | 'ADMINISTREE'
  enRetard: boolean
  lot?: string | null
  siteAdministration?: string | null
}

type Enfant = {
  grossesseId: number
  naissance?: string | null
  sexe?: string | null
  poidsNaissanceGrams?: number | null
  apgarCinq?: number | null
  centre?: import('../../../lib/documentSeals').EstablishmentSeal | null
  doses: Dose[]
  dosesTotal: number
  dosesAdministrees: number
  progression: number
  prochaineDose?: Dose & { joursAvant: number } | null
  complet: boolean
}

function formatDate(value: string | null | undefined, locale: string) {
  if (!value) return '-'
  try {
    // Date seule (YYYY-MM-DD) = minuit local, pas minuit UTC (sinon décalage d'un jour).
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
    return date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
  } catch {
    return value
  }
}

function googleCalendarUrl(title: string, date: string, details: string, location: string) {
  const start = new Date(`${date}T09:00:00`)
  const end = new Date(`${date}T10:00:00`)
  const pad = (n: number) => String(n).padStart(2, '0')
  const fmt = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`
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

export default function PatientVaccinationEnfantPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const { isAuthenticated } = useAuth()
  const toast = useToast()

  const { data, isLoading, error } = useSWR<{ enfants: Enfant[] }>(
    isAuthenticated ? PATIENT_VACCINATIONS_KEY : null,
    fetcher,
    { revalidateOnFocus: true, shouldRetryOnError: false },
  )

  const accessDenied = Boolean((error as { response?: { status?: number } } | null | undefined)?.response?.status === 403)

  const enfants = useMemo(() => data?.enfants ?? [], [data])

  const addToCalendar = (enfant: Enfant, dose: Enfant['prochaineDose']) => {
    if (!dose) return
    const title = t('patient.vaccination.calendarDoseTitle', { label: dose.label })
    const details = t('patient.vaccination.calendarDoseDetails', { label: dose.label, ageLabel: dose.ageLabel })
    const url = googleCalendarUrl(title, dose.datePrevue, details, enfant.centre?.nom ?? 'MediSecours+')
    window.open(url, '_blank', 'noopener,noreferrer')
    toast.success(t('patient.vaccination.calendarOpened'))
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#1E3A5F]" aria-label={t('patient.vaccination.loading')} />
      </div>
    )
  }

  if (error) {
    if (accessDenied) {
      return (
        <div className="mx-auto w-full max-w-[720px] px-4 py-8 sm:px-6 lg:px-8">
          <SectionHeader title={t('patient.vaccination.title')} description={t('patient.vaccination.subtitle')} />
          <GlassCard className="mt-4 p-6 text-center">
            <Lock className="mx-auto h-7 w-7 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-semibold text-slate-800 dark:text-slate-100">
              {t('patient.vaccination.lockedTitle')}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">
              {t('patient.vaccination.lockedDesc')}
            </p>
            <Link
              href="/patient/parametres"
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-900 px-4 text-sm font-semibold text-white transition hover:bg-primary-800"
            >
              {t('patient.vaccination.goToSettings')}
            </Link>
          </GlassCard>
        </div>
      )
    }
    return (
      <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
        <SectionHeader title={t('patient.vaccination.title')} description={t('patient.vaccination.subtitle')} />
        <GlassCard className="mt-4 p-6 text-center">
          <AlertCircle className="mx-auto h-6 w-6 text-red-500" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{t('patient.vaccination.loadError')}</p>
        </GlassCard>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        title={t('patient.vaccination.title')}
        description={t('patient.vaccination.subtitle')}
        large
        action={enfants.length > 0 ? (
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#E3DED2] bg-white px-3 text-xs font-semibold text-[#1E3A5F] transition hover:bg-[#F1F4F7]"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            {t('patient.vaccination.printCarnet')}
          </button>
        ) : undefined}
      />

      {enfants.length === 0 ? (
        <GlassCard className="mt-6 p-8 text-center">
          <Baby className="mx-auto h-10 w-10 text-[#9DB8CE]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-base font-semibold text-[#0F2C52] dark:text-white">{t('patient.vaccination.emptyTitle')}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#4A5568] dark:text-slate-300">{t('patient.vaccination.emptyDesc')}</p>
          <Link
            href="/patient/etablissements"
            className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-900 px-4 text-sm font-semibold text-white transition hover:bg-primary-800"
          >
            {t('patient.vaccination.findEstablishment')}
          </Link>
        </GlassCard>
      ) : (
        enfants.map((enfant) => (
          <div key={enfant.grossesseId} className="mt-5 grid gap-4 xl:grid-cols-3">
            {/* En-tête enfant */}
            <div className="space-y-4">
              <GlassCard className="relative overflow-hidden p-6">
                <div
                  className="pointer-events-none absolute -right-8 -top-12 h-36 w-36 rounded-full bg-mint-100/60 blur-3xl dark:bg-mint-500/10"
                  aria-hidden="true"
                />
                <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.vaccination.childLabel')}</p>
                <h2 className="mt-1 font-display text-xl font-bold text-[#0F2C52] dark:text-white">
                  {enfant.sexe === 'M' ? t('patient.vaccination.boy') : enfant.sexe === 'F' ? t('patient.vaccination.girl') : t('patient.vaccination.childLabel')}
                </h2>
                <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-[#F8F7F2] p-2.5 dark:bg-white/5">
                    <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.vaccination.birthDate')}</p>
                    <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">{formatDate(enfant.naissance, locale)}</p>
                  </div>
                  <div className="rounded-lg bg-[#F8F7F2] p-2.5 dark:bg-white/5">
                    <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.vaccination.weightAtBirth')}</p>
                    <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">
                      {enfant.poidsNaissanceGrams ? t('patient.vaccination.grams', { count: enfant.poidsNaissanceGrams }) : '-'}
                    </p>
                  </div>
                  <div className="col-span-2 rounded-lg bg-[#F8F7F2] p-2.5 dark:bg-white/5">
                    <p className="text-[11px] font-semibold text-[#8A97A8]">{t('patient.vaccination.centre')}</p>
                    <p className="mt-0.5 truncate font-semibold text-slate-800 dark:text-slate-100">{enfant.centre?.nom ?? '-'}</p>
                  </div>
                </div>
                {/* Progression */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#8A97A8]">
                    <span>{t('patient.vaccination.dosesDone', { done: enfant.dosesAdministrees, total: enfant.dosesTotal })}</span>
                    <span>{enfant.progression}%</span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[#EDE9DF] dark:bg-white/10" role="progressbar" aria-valuenow={enfant.progression} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-[#0E7A5F] transition-all duration-700" style={{ width: `${enfant.progression}%` }} />
                  </div>
                </div>
                {enfant.complet ? (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    {t('patient.vaccination.completeTitle')}
                  </div>
                ) : enfant.prochaineDose ? (
                  <div className="mt-4 rounded-xl bg-[#0F2C52] p-4 text-white">
                    <p className="text-[11px] font-semibold text-mint-300">{t('patient.vaccination.nextDoseTitle')}</p>
                    <p className="mt-1 text-sm font-bold">{enfant.prochaineDose.label}</p>
                    <p className="mt-0.5 text-[11px] text-white/70">
                      {t('patient.vaccination.ageLabel', { age: enfant.prochaineDose.ageLabel })} · {formatDate(enfant.prochaineDose.datePrevue, locale)}
                      {enfant.prochaineDose.enRetard ? ` · ${t('patient.vaccination.overdue', { count: Math.abs(enfant.prochaineDose.joursAvant) })}` : ` · ${t('patient.vaccination.inDays', { count: enfant.prochaineDose.joursAvant })}`}
                    </p>
                    <button
                      type="button"
                      onClick={() => addToCalendar(enfant, enfant.prochaineDose ?? null)}
                      className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-mint-400 px-3 text-xs font-bold text-[#0B3B2E] transition hover:bg-mint-300"
                    >
                      <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                      {t('patient.vaccination.addToCalendar')}
                    </button>
                  </div>
                ) : null}
              </GlassCard>
              <RemindersCard />
            </div>

            {/* Tableau des doses */}
            <GlassCard className="p-4 sm:p-5 xl:col-span-2">
              <h3 className="flex items-center gap-2 px-1 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
                <Syringe className="h-4 w-4 text-[#0E7A5F]" aria-hidden="true" />
                {t('patient.vaccination.scheduleTitle')}
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-wide text-[#8A97A8]">
                      <th className="border-b border-[#EDE9DF] py-2 pr-2 font-semibold dark:border-white/10">{t('patient.vaccination.colDose')}</th>
                      <th className="border-b border-[#EDE9DF] py-2 pr-2 font-semibold dark:border-white/10">{t('patient.vaccination.colAge')}</th>
                      <th className="border-b border-[#EDE9DF] py-2 pr-2 font-semibold dark:border-white/10">{t('patient.vaccination.colDue')}</th>
                      <th className="border-b border-[#EDE9DF] py-2 font-semibold dark:border-white/10">{t('patient.vaccination.colStatus')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enfant.doses.map((dose) => {
                      const done = dose.statut === 'ADMINISTREE'
                      const late = !done && dose.enRetard
                      return (
                        <tr
                          key={dose.id}
                          className={done
                            ? 'text-slate-500 dark:text-slate-400'
                            : late
                              ? 'bg-amber-50/60 text-amber-900 dark:bg-amber-500/5 dark:text-amber-100'
                              : 'text-slate-700 dark:text-slate-200'}
                        >
                          <td className="border-b border-[#F3F1EA] py-2.5 pr-2 font-semibold dark:border-white/5">
                            {dose.label}
                            {done && dose.dateAdministration ? (
                              <span className="block text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                                {t('patient.vaccination.administeredOn', { date: formatDate(dose.dateAdministration, locale) })}
                                {dose.lot ? ` · ${t('patient.vaccination.batch', { lot: dose.lot })}` : ''}
                              </span>
                            ) : null}
                          </td>
                          <td className="border-b border-[#F3F1EA] py-2.5 pr-2 dark:border-white/5">{dose.ageLabel}</td>
                          <td className="border-b border-[#F3F1EA] py-2.5 pr-2 dark:border-white/5">{formatDate(dose.datePrevue, locale)}</td>
                          <td className="border-b border-[#F3F1EA] py-2.5 dark:border-white/5">
                            {done ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('patient.vaccination.statusDone')}
                              </span>
                            ) : late ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('patient.vaccination.statusLate')}
                              </span>
                            ) : (
                              <span className="font-medium text-slate-500 dark:text-slate-400">{t('patient.vaccination.statusUpcoming')}</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 flex items-start gap-2 px-1 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[#0E7A5F]" aria-hidden="true" />
                {t('patient.vaccination.guardianNote')}
              </p>
              <p className="mt-1.5 px-1 text-[11px] leading-5 text-slate-400 dark:text-slate-500">{t('patient.vaccination.offlineNote')}</p>
            </GlassCard>
          </div>
        ))
      )}

      {/* Carnet imprimable (impression uniquement) */}
      {enfants.length > 0 ? (
        <>
          <style>{'@media print { body * { visibility: hidden !important; } .print-carnet, .print-carnet * { visibility: visible !important; } .print-carnet { position: absolute; inset: 0; display: block !important; padding: 10mm; font-family: Georgia, "Times New Roman", serif; color: #111; font-size: 11px; } @page { size: A4; margin: 8mm; } } @media screen { .print-carnet { display: none !important; } }'}</style>
          {enfants.map((enfant) => (
            <div key={`print-${enfant.grossesseId}`} className="print-carnet">
              <PrintableEstablishmentHeader
                seal={enfant.centre ?? null}
                overline={t('patient.vaccination.printSubtitle')}
                reference={`VAC-${String(enfant.grossesseId).padStart(6, '0')}`}
              />
              <h1 style={{ fontSize: 18, margin: '4px 0 8px' }}>{t('patient.vaccination.printTitle')}</h1>
              <p><strong>{t('patient.vaccination.printEnfant')} :</strong> {enfant.sexe === 'M' ? t('patient.vaccination.boy') : enfant.sexe === 'F' ? t('patient.vaccination.girl') : t('patient.vaccination.childLabel')} · <strong>{t('patient.vaccination.printNeLe')} :</strong> {formatDate(enfant.naissance, locale)} · <strong>{t('patient.vaccination.printPoids')} :</strong> {enfant.poidsNaissanceGrams ? `${enfant.poidsNaissanceGrams} g` : '-'} · <strong>{t('patient.vaccination.printApgar')} :</strong> {enfant.apgarCinq ?? '-'}/10</p>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
                <thead>
                  <tr>
                    {[t('patient.vaccination.printDose'), t('patient.vaccination.printAge'), t('patient.vaccination.printDatePrevue'), t('patient.vaccination.printDateAdmin'), t('patient.vaccination.printLot'), t('patient.vaccination.printVisa')].map((h) => (
                      <th key={h} style={{ border: '1px solid #999', padding: '4px 6px', background: '#EDEFF3', textAlign: 'left' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {enfant.doses.map((dose) => (
                    <tr key={`print-dose-${dose.id}`}>
                      <td style={{ border: '1px solid #999', padding: '4px 6px' }}>{dose.label}</td>
                      <td style={{ border: '1px solid #999', padding: '4px 6px' }}>{dose.ageLabel}</td>
                      <td style={{ border: '1px solid #999', padding: '4px 6px' }}>{formatDate(dose.datePrevue, locale)}</td>
                      <td style={{ border: '1px solid #999', padding: '4px 6px' }}>{dose.dateAdministration ? formatDate(dose.dateAdministration, locale) : ''}</td>
                      <td style={{ border: '1px solid #999', padding: '4px 6px' }}>{dose.lot ?? ''}</td>
                      <td style={{ border: '1px solid #999', padding: '4px 6px' }}>&nbsp;</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={{ marginTop: 16, fontSize: 9, color: '#555' }}>{t('patient.vaccination.printFooter', { date: new Date().toLocaleDateString(locale) })}</p>
              <PrintableLegalFooter reference={`VAC-${String(enfant.grossesseId).padStart(6, '0')}`} />
            </div>
          ))}
        </>
      ) : null}
    </div>
  )
}
