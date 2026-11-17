'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  Baby,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Printer,
  Search,
  ShieldCheck,
  Syringe,
  Users,
} from 'lucide-react'
import useSWR, { mutate as globalMutate } from 'swr'
import api from '../../../api/axios'
import GlassCard from '../../../components/ui/GlassCard'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import Modal from '../../../components/ui/Modal'
import { useToast } from '../../../components/ui/Toast'
import { apiErrorMessage } from '../../../lib/apiError'
import PrintableEstablishmentHeader, { PrintableLegalFooter } from '../../../components/documents/PrintableEstablishmentHeader'
import RappelsPatients from '../../../components/personnel/RappelsPatients'
import RemindersCard from '../../../components/reminders/RemindersCard'

type Dose = {
  id: number
  grossesseId: number
  enfant: string
  sexe?: string | null
  naissance?: string | null
  ageMois?: number | null
  mere?: string | null
  vaccinCode: string
  vaccinLabel: string
  ageLabel: string
  datePrevue: string
  joursAvant: number
  enRetard: boolean
}

type Tableau = {
  duJour: number
  retards: number
  cetteSemaine: number
  administreesMois: number
  enfantsSuivis: number
}

type CarnetDose = {
  id: number
  code: string
  label: string
  ageLabel: string
  ageJours: number
  datePrevue: string
  dateAdministration?: string | null
  statut: 'PREVUE' | 'ADMINISTREE'
  enRetard: boolean
  joursAvant: number
  lot?: string | null
  siteAdministration?: string | null
  notes?: string | null
}

type Carnet = {
  grossesseId: number
  enfant: string
  sexe?: string | null
  naissance?: string | null
  poidsNaissanceGrams?: number | null
  apgarCinq?: number | null
  mere: string
  dossierId?: number | null
  doses: CarnetDose[]
  dosesAdministrees: number
  dosesTotal: number
}

const PLANNING_KEY = '/api/personnel/vaccinations/planning'
const TABLEAU_KEY = '/api/personnel/vaccinations/tableau'

type Filtre = 'tous' | 'jour' | 'retard' | 'aVenir'

export default function PersonnelVaccinationsPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const toast = useToast()

  const [filtre, setFiltre] = useState<Filtre>('tous')
  const [query, setQuery] = useState('')
  const [administrerFor, setAdministrerFor] = useState<Dose | null>(null)
  const [reporterFor, setReporterFor] = useState<Dose | null>(null)
  const [carnetFor, setCarnetFor] = useState<number | null>(null)
  const [carnet, setCarnet] = useState<Carnet | null>(null)
  const [carnetLoading, setCarnetLoading] = useState(false)
  const [busy, setBusy] = useState(false)

  const [dateAdministration, setDateAdministration] = useState(() => new Date().toISOString().slice(0, 10))
  const [lot, setLot] = useState('')
  const [site, setSite] = useState('')
  const [notes, setNotes] = useState('')
  const [nouvelleDate, setNouvelleDate] = useState('')

  const { data: tableau } = useSWR<Tableau>(TABLEAU_KEY, (url: string) => api.get(url).then((r) => r.data), { refreshInterval: 30000 })
  const { data: planning, isLoading, isValidating } = useSWR<{ doses: Dose[]; total: number }>(
    `${PLANNING_KEY}?horizon=30&retards=120`,
    (url: string) => api.get(url).then((r) => r.data),
    { refreshInterval: 20000, revalidateOnFocus: true },
  )

  const doses = useMemo(() => planning?.doses ?? [], [planning])

  const filtered = useMemo(() => {
    let list = doses
    if (filtre === 'jour') list = list.filter((d) => d.joursAvant === 0)
    else if (filtre === 'retard') list = list.filter((d) => d.enRetard)
    else if (filtre === 'aVenir') list = list.filter((d) => d.joursAvant > 0)

    const q = query.trim().toLowerCase()
    if (q) {
      list = list.filter((d) =>
        `${d.enfant} ${d.mere ?? ''} ${d.vaccinCode} ${d.vaccinLabel}`.toLowerCase().includes(q),
      )
    }
    return list
  }, [doses, filtre, query])

  const formatDate = useCallback(
    (value: string | null | undefined) => {
      if (!value) return '-'
      try {
        return new Date(`${value}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
      } catch {
        return value
      }
    },
    [locale],
  )

  const relative = useCallback(
    (d: Dose) => {
      if (d.joursAvant === 0) return t('personnel.vaccinations.today')
      if (d.enRetard) return t('personnel.vaccinations.lateBy', { count: Math.abs(d.joursAvant) })
      return t('personnel.vaccinations.inDays', { count: d.joursAvant })
    },
    [t],
  )

  const refreshAll = useCallback(async () => {
    await globalMutate(TABLEAU_KEY)
    await globalMutate((key: string) => typeof key === 'string' && key.startsWith(PLANNING_KEY))
  }, [])

  const openCarnet = async (grossesseId: number) => {
    setCarnetFor(grossesseId)
    setCarnet(null)
    setCarnetLoading(true)
    try {
      const res = await api.get(`/api/personnel/vaccinations/grossesse/${grossesseId}`)
      setCarnet(res.data as Carnet)
    } catch (err) {
      toast.error(apiErrorMessage(err, t('personnel.commun.erreur')))
    } finally {
      setCarnetLoading(false)
    }
  }

  const administrer = async () => {
    if (!administrerFor) return
    setBusy(true)
    try {
      await api.post(`/api/personnel/vaccinations/${administrerFor.id}/administrer`, {
        dateAdministration,
        lot: lot.trim() || undefined,
        siteAdministration: site.trim() || undefined,
        notes: notes.trim() || undefined,
      })
      toast.success(t('personnel.vaccinations.administrerOk'))
      setAdministrerFor(null)
      setLot('')
      setSite('')
      setNotes('')
      setDateAdministration(new Date().toISOString().slice(0, 10))
      await refreshAll()
    } catch (err) {
      toast.error(apiErrorMessage(err, t('personnel.commun.erreur')))
    } finally {
      setBusy(false)
    }
  }

  const reporter = async () => {
    if (!reporterFor || !nouvelleDate) return
    setBusy(true)
    try {
      await api.patch(`/api/personnel/vaccinations/${reporterFor.id}/reporter`, { datePrevue: nouvelleDate })
      toast.success(t('personnel.vaccinations.reporterOk'))
      setReporterFor(null)
      await refreshAll()
    } catch (err) {
      toast.error(apiErrorMessage(err, t('personnel.commun.erreur')))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    // Lien direct depuis la fiche maternité : /personnel/vaccinations?grossesse=123
    const params = new URLSearchParams(window.location.search)
    const grossesseParam = params.get('grossesse')
    const grossesseId = grossesseParam ? Number(grossesseParam) : NaN
    if (!Number.isFinite(grossesseId) || grossesseId <= 0) return undefined
    const timer = window.setTimeout(() => {
      void openCarnet(grossesseId)
    }, 0)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const kpis = [
    { icon: Syringe, label: t('personnel.vaccinations.duJour'), value: tableau?.duJour ?? 0, tone: 'text-[#1E3A5F] bg-[#EAF0F7] dark:bg-white/5 dark:text-emerald-300' },
    { icon: AlertCircle, label: t('personnel.vaccinations.retards'), value: tableau?.retards ?? 0, tone: 'text-red-600 bg-red-50 dark:bg-red-500/10' },
    { icon: CalendarClock, label: t('personnel.vaccinations.cetteSemaine'), value: tableau?.cetteSemaine ?? 0, tone: 'text-sky-600 bg-sky-50 dark:bg-sky-500/10' },
    { icon: ShieldCheck, label: t('personnel.vaccinations.administreesMois'), value: tableau?.administreesMois ?? 0, tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10' },
    { icon: Baby, label: t('personnel.vaccinations.enfantsSuivis'), value: tableau?.enfantsSuivis ?? 0, tone: 'text-violet-600 bg-violet-50 dark:bg-violet-500/10' },
  ]

  return (
    <div className="py-4 sm:py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#0F2C52] dark:text-white">{t('personnel.vaccinations.titre')}</h2>
          <p className="mt-1 max-w-2xl text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.vaccinations.intro')}</p>
        </div>
        {isValidating ? <Loader2 className="h-4 w-4 animate-spin text-[#9CA3AF]" aria-label={t('personnel.commun.actualiser')} /> : null}
      </div>

      {/* KPIs du service */}
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-[#E5E7EB] bg-white p-3 dark:border-white/10 dark:bg-white/5">
            <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${kpi.tone}`}>
              <kpi.icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className="mt-2 text-xl font-bold tabular-nums text-[#0F2C52] dark:text-white">{kpi.value}</p>
            <p className="text-[11px] font-medium text-[#8A9BAE] dark:text-white/50">{kpi.label}</p>
          </div>
        ))}
      </div>

      {/* Rappels patient (doses EPI en retard/approches) : relance manuelle idempotente */}
      <RappelsPatients types={['VACCIN']} maxVisible={5} className="mt-4" />
      <RemindersCard className="mt-4" />

      {/* Filtres + recherche */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t('personnel.vaccinations.filtrer')}>
          {(['tous', 'jour', 'retard', 'aVenir'] as Filtre[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filtre === key}
              onClick={() => setFiltre(key)}
              className={`min-h-8 rounded-full border px-3 text-xs font-semibold transition ${
                filtre === key
                  ? 'border-[#0F2C52] bg-[#0F2C52] text-white dark:border-mint-600 dark:bg-mint-700'
                  : 'border-[#E5E7EB] bg-white text-[#51617A] hover:border-[#C9D2DE] dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
              }`}
            >
              {t(`personnel.vaccinations.filtre.${key}`)}
            </button>
          ))}
        </div>
        <label className="relative block sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('personnel.vaccinations.rechercher')}
            className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F2C52] focus:outline-none dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
          />
        </label>
      </div>

      {/* File de vaccination */}
      <GlassCard className="mt-3 overflow-hidden p-0">
        {isLoading ? (
          <div className="py-10"><LoadingSpinner /></div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-[#111827] dark:text-white">{t('personnel.vaccinations.aucune')}</p>
            <p className="mt-1 text-xs text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.vaccinations.aucuneAide')}</p>
          </div>
        ) : (
          <ul className="divide-y divide-[#F3F4F6] dark:divide-white/5">
            {filtered.map((dose) => (
              <li key={dose.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${dose.enRetard ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/10' : 'bg-mint-50 text-primary-700 dark:bg-mint-500/10 dark:text-mint-300'}`}>
                  <Syringe className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[#111827] dark:text-white">{dose.vaccinLabel}</p>
                    <span className="rounded-full bg-[#EAF0F7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1E3A5F] dark:bg-white/10 dark:text-slate-200">{dose.vaccinCode}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                    <button
                      type="button"
                      onClick={() => openCarnet(dose.grossesseId)}
                      className="font-semibold text-[#1E3A5F] underline decoration-dotted underline-offset-2 hover:text-[#315FD6] dark:text-mint-200"
                    >
                      {dose.enfant}{dose.sexe === 'M' ? ` (${t('personnel.vaccinations.sexeM')})` : dose.sexe === 'F' ? ` (${t('personnel.vaccinations.sexeF')})` : ''}
                    </button>
                    {dose.naissance ? ` · ${t('personnel.vaccinations.neLe', { date: formatDate(dose.naissance) })}` : ''}
                    {typeof dose.ageMois === 'number' ? ` · ${t('personnel.vaccinations.ageMois', { count: dose.ageMois })}` : ''}
                  </p>
                  {dose.mere ? <p className="mt-0.5 text-[11px] text-[#9CA3AF] dark:text-white/40">{t('personnel.vaccinations.mere')} : {dose.mere}</p> : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <div className="text-right">
                    <p className={`text-xs font-semibold ${dose.enRetard ? 'text-amber-700 dark:text-amber-300' : 'text-[#374151] dark:text-slate-200'}`}>
                      {relative(dose)}
                    </p>
                    <p className="text-[11px] text-[#9CA3AF]">{formatDate(dose.datePrevue)} · {dose.ageLabel}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => { setAdministrerFor(dose); setDateAdministration(new Date().toISOString().slice(0, 10)); setLot(''); setSite(''); setNotes('') }}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-mint-600 px-3 text-[11px] font-semibold text-white transition hover:bg-mint-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('personnel.vaccinations.administrer')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setReporterFor(dose); setNouvelleDate(dose.datePrevue) }}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-2.5 text-[11px] font-semibold text-[#51617A] transition hover:bg-[#F3F4F6] dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                    >
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('personnel.vaccinations.reporter')}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {/* Administrer : lot, site, observations */}
      <Modal isOpen={Boolean(administrerFor)} onClose={() => setAdministrerFor(null)} title={t('personnel.vaccinations.administrerTitre')}>
        <div className="space-y-4">
          <p className="text-sm text-[#374151] dark:text-slate-200">
            {administrerFor?.vaccinLabel} · {administrerFor?.enfant}
            {administrerFor?.mere ? ` · ${t('personnel.vaccinations.mere')} : ${administrerFor.mere}` : ''}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="vaccin-date" className="mb-1.5 block text-xs font-semibold text-[#374151] dark:text-slate-300">
                {t('personnel.vaccinations.dateAdministration')}
              </label>
              <input
                id="vaccin-date"
                type="date"
                value={dateAdministration}
                onChange={(e) => setDateAdministration(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="vaccin-lot" className="mb-1.5 block text-xs font-semibold text-[#374151] dark:text-slate-300">
                {t('personnel.vaccinations.lot')}
              </label>
              <input
                id="vaccin-lot"
                type="text"
                value={lot}
                onChange={(e) => setLot(e.target.value)}
                placeholder={t('personnel.vaccinations.lotHint')}
                className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="vaccin-site" className="mb-1.5 block text-xs font-semibold text-[#374151] dark:text-slate-300">
                {t('personnel.vaccinations.site')}
              </label>
              <input
                id="vaccin-site"
                type="text"
                value={site}
                onChange={(e) => setSite(e.target.value)}
                placeholder={t('personnel.vaccinations.siteHint')}
                className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="vaccin-notes" className="mb-1.5 block text-xs font-semibold text-[#374151] dark:text-slate-300">
                {t('personnel.vaccinations.notes')}
              </label>
              <textarea
                id="vaccin-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdministrerFor(null)}
              className="min-h-10 rounded-lg border border-[#E5E7EB] px-4 text-sm font-semibold text-[#6B7280] hover:bg-[#F3F4F6] dark:border-white/10 dark:text-slate-300"
            >
              {t('personnel.commun.annuler')}
            </button>
            <button
              type="button"
              onClick={administrer}
              disabled={busy || !dateAdministration}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-mint-600 px-4 text-sm font-semibold text-white hover:bg-mint-500 disabled:opacity-60"
            >
              {busy ? <LoadingSpinner size="sm" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
              {t('personnel.vaccinations.confirmer')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Reporter */}
      <Modal isOpen={Boolean(reporterFor)} onClose={() => setReporterFor(null)} title={t('personnel.vaccinations.reporterTitre')}>
        <div className="space-y-4">
          <p className="text-sm text-[#374151] dark:text-slate-200">{reporterFor?.vaccinLabel} · {reporterFor?.enfant}</p>
          <div>
            <label htmlFor="vaccin-nouvelle-date" className="mb-1.5 block text-xs font-semibold text-[#374151] dark:text-slate-300">
              {t('personnel.vaccinations.nouvelleDate')}
            </label>
            <input
              id="vaccin-nouvelle-date"
              type="date"
              value={nouvelleDate}
              onChange={(e) => setNouvelleDate(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReporterFor(null)}
              className="min-h-10 rounded-lg border border-[#E5E7EB] px-4 text-sm font-semibold text-[#6B7280] hover:bg-[#F3F4F6] dark:border-white/10 dark:text-slate-300"
            >
              {t('personnel.commun.annuler')}
            </button>
            <button
              type="button"
              onClick={reporter}
              disabled={busy || !nouvelleDate}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0F2C52] px-4 text-sm font-semibold text-white hover:bg-[#16395F] disabled:opacity-60"
            >
              {busy ? <LoadingSpinner size="sm" /> : <CalendarClock className="h-4 w-4" aria-hidden="true" />}
              {t('personnel.vaccinations.confirmerReport')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Carnet vaccinal de l'enfant */}
      <Modal isOpen={carnetFor !== null} onClose={() => setCarnetFor(null)} title={t('personnel.vaccinations.carnetTitre')} size="xl">
        {carnetLoading || !carnet ? (
          <div className="py-8"><LoadingSpinner /></div>
        ) : (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#0F2C52] dark:text-white">
                  {carnet.enfant}{carnet.sexe === 'M' ? ` (${t('personnel.vaccinations.sexeM')})` : carnet.sexe === 'F' ? ` (${t('personnel.vaccinations.sexeF')})` : ''}
                </p>
                <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  {carnet.naissance ? t('personnel.vaccinations.neLe', { date: formatDate(carnet.naissance) }) : ''}
                  {carnet.poidsNaissanceGrams ? ` · ${t('personnel.vaccinations.poidsNaissance', { count: carnet.poidsNaissanceGrams })}` : ''}
                  {carnet.apgarCinq !== null && carnet.apgarCinq !== undefined ? ` · Apgar 5min ${carnet.apgarCinq}/10` : ''}
                </p>
                <p className="mt-0.5 text-xs text-[#9CA3AF]">{t('personnel.vaccinations.mere')} : {carnet.mere}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[#EAF0F7] px-3 py-1 text-[11px] font-bold text-[#1E3A5F] dark:bg-white/10 dark:text-slate-200">
                  {t('personnel.vaccinations.dosesDone', { done: carnet.dosesAdministrees, total: carnet.dosesTotal })}
                </span>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#1E3A5F] transition hover:bg-[#EAF0F7] dark:text-mint-200 dark:hover:bg-white/5"
                  aria-label={t('personnel.vaccinations.printCarnet')}
                  title={t('personnel.vaccinations.printCarnet')}
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <ul className="mt-4 divide-y divide-[#F3F4F6] dark:divide-white/5">
              {carnet.doses.map((dose) => {
                const done = dose.statut === 'ADMINISTREE'
                const late = !done && dose.enRetard
                return (
                  <li key={dose.id} className="flex items-center gap-3 py-2 text-xs">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${done ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : late ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' : 'bg-slate-100 text-slate-400 dark:bg-white/5'}`}>
                      {done ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <span className="text-[9px] font-bold">{dose.ageLabel.split(' ')[0]}</span>}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-[#111827] dark:text-slate-100">{dose.label}</span>
                    <span className="shrink-0 tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">{formatDate(dose.datePrevue)}</span>
                    <span className={`shrink-0 font-semibold ${done ? 'text-emerald-700 dark:text-emerald-300' : late ? 'text-amber-700 dark:text-amber-300' : 'text-slate-400'}`}>
                      {done ? t('personnel.vaccinations.statusDone') : late ? t('personnel.vaccinations.statusLate') : t('personnel.vaccinations.statusUpcoming')}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </Modal>

      {/* Carnet imprimable (A4) */}
      {carnet ? (
        <>
          <style>{'@media print { body * { visibility: hidden !important; } .print-carnet, .print-carnet * { visibility: visible !important; } .print-carnet { position: absolute; inset: 0; display: block !important; padding: 8mm; font-family: Georgia, "Times New Roman", serif; font-size: 10px; color: #111; } @page { size: A4; margin: 8mm; } } @media screen { .print-carnet { display: none !important; } }'}</style>
          <div className="print-carnet">
            <PrintableEstablishmentHeader
              overline={t('personnel.vaccinations.printSubtitle')}
              reference={`VAC-${String(carnet.grossesseId).padStart(6, '0')}`}
              lieu="Cameroun"
            />
            <h1 style={{ fontSize: 17, margin: '10px 0 0 0' }}>{t('personnel.vaccinations.printTitle')}</h1>
            <p><strong>{t('personnel.vaccinations.printEnfant')} :</strong> {carnet.sexe === 'M' ? 'Garçon' : carnet.sexe === 'F' ? 'Fille' : t('personnel.vaccinations.printEnfant')} · <strong>{t('personnel.vaccinations.printNeLe')} :</strong> {formatDate(carnet.naissance)} · <strong>{t('personnel.vaccinations.printPoids')} :</strong> {t('personnel.vaccinations.birthGrams', { count: carnet.poidsNaissanceGrams ?? 0 })} · <strong>{t('personnel.vaccinations.printApgar')} :</strong> {carnet.apgarCinq ?? '-'}/10</p>
            <p><strong>{t('personnel.vaccinations.printMere')} :</strong> {carnet.mere}</p>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9.5 }}>
              <thead>
                <tr>
                  {[t('personnel.vaccinations.printDose'), t('personnel.vaccinations.printAge'), t('personnel.vaccinations.printDatePrevue'), t('personnel.vaccinations.printDateAdmin'), t('personnel.vaccinations.printLot'), t('personnel.vaccinations.printVisa')].map((h) => (
                    <th key={h} style={{ border: '1px solid #999', padding: '4px 5px', background: '#EDEFF3', textAlign: 'left' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {carnet.doses.map((dose) => (
                  <tr key={`print-${dose.id}`}>
                    <td style={{ border: '1px solid #999', padding: '4px 5px' }}>{dose.label}</td>
                    <td style={{ border: '1px solid #999', padding: '4px 5px' }}>{dose.ageLabel}</td>
                    <td style={{ border: '1px solid #999', padding: '4px 5px' }}>{formatDate(dose.datePrevue)}</td>
                    <td style={{ border: '1px solid #999', padding: '4px 5px' }}>{dose.dateAdministration ? formatDate(dose.dateAdministration) : ''}</td>
                    <td style={{ border: '1px solid #999', padding: '4px 5px' }}>{dose.lot ?? ''}</td>
                    <td style={{ border: '1px solid #999', padding: '4px 5px' }}>&nbsp;</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ marginTop: 12, fontSize: 8.5, color: '#555' }}>{t('personnel.vaccinations.printFooter', { date: new Date().toLocaleDateString(locale) })}</p>
            <PrintableLegalFooter reference={`VAC-${String(carnet.grossesseId).padStart(6, '0')}`} />
          </div>
        </>
      ) : null}
    </div>
  )
}
