'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft, Building2, CalendarDays, CheckCircle2, ChevronRight, ClipboardList,
  FileText, HeartPulse, History, Loader2, RefreshCw, Search, Send, Stethoscope,
  UserRound, XCircle,
} from 'lucide-react'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { useWebSocket } from '@/hooks/useWebSocket'
import { FieldLabel, SectionCard, StatTile, Timeline, fieldClass } from '../verification/ui'
import type { VerificationEvent } from '../verification/types'
import TooltipInfo from '../ui/TooltipInfo'

type Role = 'medecin' | 'patient' | 'personnel' | 'manager' | 'admin'

type Item = {
  id: number
  statut: string
  motif: string | null
  specialite: string | null
  serviceMedical?: string | null
  sourceOrientation?: string
  hospitalisationNumero?: string | null
  motifAbsence?: string | null
  priorite: string
  mode: string
  compteRendu: string | null
  createdAt: string | null
  dossierId: number | null
  etablissementId: number | null
  patient: { id: string; nom: string; telephone: string | null } | null
  medecin: { id: string; nom: string } | null
}

type Detail = {
  consultation: Item
  dossier: { id: number; numero: string; statut: string; nombreVisites: number } | null
  evenements: Array<{
    id: number; type: string; titre: string; details: Record<string, unknown> | null
    auteur: string; date: string
  }>
}

type DossierRow = { id: number; numero: string; patient?: { nom?: string; prenom?: string } | null }

const STATUT_COLOR: Record<string, string> = {
  OUVERTE: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300',
  EN_COURS: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300',
  TERMINEE: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300',
  ANNULEE: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
}

function dateLabel(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(d)
}

export default function ConsultationFlowWorkspace({ role }: { role: Role }) {
  const { t } = useTranslation()
  const router = useRouter()
  const { user, token } = useAuth()

  const [items, setItems] = useState<Item[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [dossiers, setDossiers] = useState<DossierRow[]>([])
  const [dossierId, setDossierId] = useState<number | null>(null)
  const [specialite, setSpecialite] = useState('Médecine générale')
  const [service, setService] = useState('')
  const [motif, setMotif] = useState('')
  const [priorite, setPriorite] = useState('NORMALE')
  const [compteRendu, setCompteRendu] = useState('')
  const [hospitalService, setHospitalService] = useState('')
  const [diagnostic, setDiagnostic] = useState('')
  const [absenceMotif, setAbsenceMotif] = useState('')
  const [context, setContext] = useState<{
    etablissementActifId: number | null; etablissementActifNom: string | null
    serviceActif: string | null; services: Array<{ id: number; nom: string; code: string }>
    etablissements: Array<{ id: number; etablissementId: number; nom: string; serviceMedical?: string | null }>
    specialites: string[]
  } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string> = {}
      if (filter) params.statut = filter
      const { data } = await api.get<{ consultations: Item[] }>('/api/consultations-presentielles', { params })
      const rows = Array.isArray(data?.consultations) ? data.consultations : []
      setItems(rows)
      setSelectedId((current) => (current && rows.some((r) => r.id === current) ? current : rows[0]?.id ?? null))
    } catch {
      setMessage({ ok: false, text: t('consultationFlow.toast.error') })
    } finally {
      setLoading(false)
    }
  }, [filter, t])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const id = Number(params.get('id'))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (id > 0) setSelectedId(id)
    const d = Number(params.get('dossier'))
    if (d > 0) setDossierId(d)
  }, [])

  useEffect(() => {
    if (role === 'medecin') {
      api.get('/api/medecin/contexte').then(({ data }) => setContext(data)).catch(() => setContext(null))
    }
    if (role === 'personnel') {
      api.get<{ dossiers: DossierRow[] }>('/api/personnel/dossiers?q=')
        .then(({ data }) => setDossiers(Array.isArray(data?.dossiers) ? data.dossiers : []))
        .catch(() => setDossiers([]))
    }
  }, [role])

  const loadDetail = useCallback(async (id: number) => {
    try {
      const { data } = await api.get<Detail>(`/api/consultations-presentielles/${id}`)
      setDetail(data)
      setCompteRendu(data.consultation?.compteRendu ?? '')
      setSpecialite(data.consultation?.specialite ?? 'Médecine générale')
    } catch {
      setDetail(null)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (selectedId !== null) void loadDetail(selectedId)
  }, [selectedId, loadDetail])

  // Temps réel : arrivée, hospitalisation et absence des autres écrans
  // rechargent la liste et le détail sélectionné sans action manuelle.
  useWebSocket(user?.id || '', token || '', {
    onConsultationCreated: () => void load(),
    onConsultationAccepted: (payload: any) => { void load(); if (payload?.id && payload.id === selectedId) void loadDetail(payload.id) },
    onConsultationArrived: (payload: any) => { void load(); if (payload?.id && payload.id === selectedId) void loadDetail(payload.id) },
    onConsultationHospitalisee: (payload: any) => { void load(); if (payload?.id && payload.id === selectedId) void loadDetail(payload.id) },
    onConsultationCancelled: (payload: any) => { void load(); if (payload?.id && payload.id === selectedId) void loadDetail(payload.id) },
    onConsultationClosed: (payload: any) => { void load(); if (payload?.id && payload.id === selectedId) void loadDetail(payload.id) },
  })

  const run = useCallback(async (action: () => Promise<void>, success: string) => {
    setBusy(true)
    try {
      await action()
      setMessage({ ok: true, text: success })
      await load()
      if (selectedId !== null) await loadDetail(selectedId)
    } catch (error) {
      const data = (error as { response?: { data?: { detail?: string; message?: string } } })?.response?.data
      setMessage({ ok: false, text: data?.detail || data?.message || t('consultationFlow.toast.error') })
    } finally {
      setBusy(false)
    }
  }, [load, loadDetail, selectedId, t])

  const refer = () => {
    if (!dossierId) return
    void run(async () => {
      await api.post(`/api/personnel/dossiers/${dossierId}/orienter-consultation`, {
        specialite, service, motif: motif || t('consultationFlow.defaults.referMotif'), priorite,
      })
      setMotif('')
    }, t('consultationFlow.toast.referred'))
  }

  const take = (id: number) => void run(async () => {
    await api.post(`/api/consultations-presentielles/${id}/prendre`)
  }, t('consultationFlow.toast.taken'))

  const finish = (id: number) => void run(async () => {
    await api.post(`/api/consultations-presentielles/${id}/terminer`, { compteRendu })
  }, t('consultationFlow.toast.finished'))

  const absent = (id: number) => void run(async () => {
    await api.post(`/api/consultations-presentielles/${id}/absent`, {
      motif: absenceMotif.trim() || t('consultationFlow.defaults.absentMotif'),
    })
    setAbsenceMotif('')
  }, t('consultationFlow.toast.absent'))

  const arrival = (id: number) => void run(async () => {
    await api.post(`/api/consultations-presentielles/${id}/arrivee`)
  }, t('consultationFlow.toast.arrived'))

  const hospitalize = (id: number) => void run(async () => {
    await api.post(`/api/consultations-presentielles/${id}/hospitaliser`, {
      motif: diagnostic.trim() || t('consultationFlow.defaults.hospitalMotif'),
      serviceId: hospitalService ? Number(hospitalService) : null,
      diagnostic: diagnostic.trim() || null,
    })
    setDiagnostic('')
  }, t('consultationFlow.toast.hospitalized'))

  const switchContext = async (affiliationId: number, service?: string) => {
    try {
      const { data } = await api.patch(`/api/medecin/affiliations/${affiliationId}/actif`, service ? { service } : {})
      setContext((current) => current ? { ...current, ...data } : current)
      setMessage({ ok: true, text: t('consultationFlow.toast.context') })
      await load()
    } catch {
      setMessage({ ok: false, text: t('consultationFlow.toast.error') })
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((c) => [c.patient?.nom, c.motif, c.specialite, c.dossierId]
      .some((value) => String(value ?? '').toLowerCase().includes(q)))
  }, [items, query])

  const current = detail?.consultation ?? items.find((i) => i.id === selectedId) ?? null
  const counts = {
    OUVERTE: items.filter((i) => i.statut === 'OUVERTE').length,
    EN_COURS: items.filter((i) => i.statut === 'EN_COURS').length,
    TERMINEE: items.filter((i) => i.statut === 'TERMINEE').length,
    ANNULEE: items.filter((i) => i.statut === 'ANNULEE').length,
  }
  const dashboardHref = role === 'medecin' ? '/medecin' : role === 'patient' ? '/patient'
    : role === 'personnel' ? '/personnel/tableau-de-bord' : role === 'manager' ? '/espace-etablissement' : '/admin'

  const timeline: VerificationEvent[] = (detail?.evenements ?? []).map((event) => ({
    id: event.id,
    action: event.type,
    detail: event.titre,
    auteur: event.auteur,
    date: event.date,
    donnees: (event.details ?? {}) as Record<string, unknown>,
  }))

  return (
    <div className="w-full space-y-3 p-0">
      <section className="relative overflow-hidden rounded-none bg-gradient-to-br from-[#0F2C52] via-[#123B63] to-[#0F2C52] px-4 py-5 text-white">
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-3xl space-y-4">
            <Link href={dashboardHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/80 transition hover:text-white">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />{t('consultationFlow.action.refresh')}
            </Link>
            <div className="flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-white/15 bg-white/10 text-mint-300">
                <Stethoscope className="h-7 w-7" />
              </span>
              <div>
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t(`consultationFlow.title.${role}`)}</h1>
                <p className="mt-1 text-sm leading-6 text-white/85 sm:text-base">{t(`consultationFlow.subtitle.${role}`)}</p>
              </div>
            </div>
            <p className="text-sm leading-6 text-white/80 sm:text-base">{t(`consultationFlow.intro.${role}`)}</p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[520px] sm:grid-cols-4">
            <StatTile label={t('consultationFlow.stats.open')} value={counts.OUVERTE} tone="amber" />
            <StatTile label={t('consultationFlow.stats.progress')} value={counts.EN_COURS} tone="sky" />
            <StatTile label={t('consultationFlow.stats.done')} value={counts.TERMINEE} tone="mint" />
            <StatTile label={t('consultationFlow.stats.cancelled')} value={counts.ANNULEE} tone="red" />
          </div>
        </div>
      </section>

      {message ? (
        <div className={`flex items-start justify-between gap-3 rounded-sm border px-4 py-3 text-sm font-medium ${message.ok
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
          : 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300'}`}>
          <span className="flex items-start gap-2">{message.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4" /> : <XCircle className="mt-0.5 h-4 w-4" />}{message.text}</span>
          <button type="button" onClick={() => setMessage(null)} aria-label={t('consultationFlow.action.close')}><XCircle className="h-4 w-4" /></button>
        </div>
      ) : null}

      <div className="grid items-start gap-3 xl:grid-cols-[400px_minmax(0,1fr)]">
        <aside className="space-y-3 xl:sticky xl:top-4">
          {role === 'medecin' && context ? (
            <SectionCard title={t('consultationFlow.context.title')} icon={<Building2 className="h-4 w-4" />} accent="mint">
              <FieldLabel>{t('consultationFlow.context.facility')}</FieldLabel>
              <select value={context.etablissementActifId ?? ''} onChange={(event) => void switchContext(Number(event.target.value))} className={fieldClass}>
                {context.etablissements.map((entry) => (
                  <option key={entry.id} value={entry.etablissementId}>{entry.nom}{entry.serviceMedical ? ` · ${entry.serviceMedical}` : ''}</option>
                ))}
              </select>
              <div className="mt-3">
                <FieldLabel hint={t('consultationFlow.context.serviceHint')}>{t('consultationFlow.context.service')}</FieldLabel>
                <select value={context.serviceActif ?? ''} onChange={(event) => {
                  const entry = context.etablissements.find((e) => e.etablissementId === context.etablissementActifId)
                  if (entry) void switchContext(entry.id, event.target.value)
                }} className={fieldClass}>
                  <option value="">—</option>
                  {context.services.map((service) => <option key={service.id} value={service.nom}>{service.nom}</option>)}
                  {context.specialites.map((specialite) => <option key={specialite} value={specialite}>{specialite}</option>)}
                </select>
              </div>
            </SectionCard>
          ) : null}

          {role === 'personnel' ? (
            <SectionCard title={t('consultationFlow.action.refer')} icon={<Send className="h-4 w-4" />} accent="amber">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('consultationFlow.list.search')} className={`${fieldClass} pl-9`} />
              </div>
              <div className="mt-3">
                <FieldLabel>{t('consultationFlow.fields.dossier')}</FieldLabel>
                <select value={dossierId ?? ''} onChange={(event) => setDossierId(Number(event.target.value) || null)} className={fieldClass}>
                  <option value="">—</option>
                  {dossiers.filter((d) => !query || `${d.numero} ${d.patient?.nom ?? ''} ${d.patient?.prenom ?? ''}`.toLowerCase().includes(query.toLowerCase()))
                    .map((d) => <option key={d.id} value={d.id}>{d.numero} · {d.patient?.prenom ?? ''} {d.patient?.nom ?? ''}</option>)}
                </select>
              </div>
              <div className="mt-3"><FieldLabel>{t('consultationFlow.fields.specialite')}</FieldLabel>
                <input value={specialite} onChange={(event) => setSpecialite(event.target.value)} className={fieldClass} />
              </div>
              <div className="mt-3"><FieldLabel>{t('consultationFlow.fields.service')}</FieldLabel>
                <input value={service} onChange={(event) => setService(event.target.value)} className={fieldClass} placeholder={t('consultationFlow.defaults.specialites')} />
              </div>
              <div className="mt-3"><FieldLabel>{t('consultationFlow.fields.priorite')}</FieldLabel>
                <select value={priorite} onChange={(event) => setPriorite(event.target.value)} className={fieldClass}>
                  {['NORMALE', 'URGENTE', 'CRITIQUE'].map((value) => <option key={value} value={value}>{t(`consultationFlow.priority.${value}`)}</option>)}
                </select>
              </div>
              <div className="mt-3"><FieldLabel>{t('consultationFlow.fields.motif')}</FieldLabel>
                <textarea value={motif} onChange={(event) => setMotif(event.target.value)} rows={3} className={`${fieldClass} h-auto resize-none py-2`} />
              </div>
              <button type="button" disabled={busy || !dossierId} onClick={refer}
                className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-[#0F8A6D] px-4 text-xs font-semibold text-white transition hover:bg-[#0c775e] disabled:opacity-50">
                <Send className="h-4 w-4" />{t('consultationFlow.action.refer')}
              </button>
            </SectionCard>
          ) : null}

          <SectionCard
            title={t('consultationFlow.list.title')}
            subtitle={`${filtered.length} consultations`}
            icon={<ClipboardList className="h-4 w-4" />}
            action={<button type="button" onClick={() => void load()} aria-label={t('consultationFlow.action.refresh')}
              className="flex h-8 w-8 items-center justify-center rounded-sm border border-slate-200 text-slate-500 transition hover:border-mint-300 dark:border-white/10">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('consultationFlow.list.search')} className={`${fieldClass} pl-9`} />
            </div>
            <label className="mt-3 block">
              <select value={filter} onChange={(event) => setFilter(event.target.value)} className={fieldClass}>
                <option value="">{t('consultationFlow.list.all')}</option>
                {['OUVERTE', 'EN_COURS', 'TERMINEE', 'ANNULEE'].map((s) => <option key={s} value={s}>{t(`consultationFlow.status.${s}`)}</option>)}
              </select>
            </label>
            <div className="mt-3 max-h-[560px] space-y-2 overflow-y-auto pr-1">
              {loading ? <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
                : filtered.length === 0 ? <p className="rounded-sm border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-white/10">{t('consultationFlow.list.empty')}</p>
                  : filtered.map((c) => (
                    <button key={c.id} type="button" onClick={() => setSelectedId(c.id)}
                      className={`w-full rounded-sm border p-3 text-left transition ${selectedId === c.id
                        ? 'border-mint-300 bg-mint-50/70 dark:border-mint-500/40 dark:bg-mint-500/10'
                        : 'border-slate-200 bg-white hover:border-mint-200 dark:border-white/10 dark:bg-white/5'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <TooltipInfo text={c.patient?.nom || `Consultation #${c.id}`} className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{c.patient?.nom || `Consultation #${c.id}`}</p>
                        </TooltipInfo>
                        <span className={`shrink-0 rounded-sm border px-2 py-0.5 text-[10px] font-semibold ${STATUT_COLOR[c.statut] ?? STATUT_COLOR.OUVERTE}`}>
                          {t(`consultationFlow.status.${c.statut}`)}
                        </span>
                      </div>
                      <TooltipInfo text={`${c.specialite || '—'} · ${c.motif || '—'}`} className="mt-1 w-full">
                        <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">{c.specialite || '—'} · {c.motif || '—'}</p>
                      </TooltipInfo>
                      <p className="mt-2 flex flex-wrap items-center gap-x-3 text-[10px] text-slate-500">
                        <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" />{dateLabel(c.createdAt)}</span>
                        {c.dossierId ? <span className="inline-flex items-center gap-1"><FileText className="h-3 w-3" />#{c.dossierId}</span> : null}
                      </p>
                    </button>
                  ))}
            </div>
          </SectionCard>
        </aside>

        <div className="min-w-0 space-y-3">
          {!current ? (
            <div className="flex min-h-[380px] flex-col items-center justify-center rounded-sm border border-dashed border-slate-300 bg-white/60 p-10 text-center dark:border-white/10 dark:bg-white/5">
              <HeartPulse className="h-9 w-9 text-mint-500" />
              <p className="mt-3 text-sm font-semibold text-[#0F2C52] dark:text-white">{t('consultationFlow.detail.noSelection')}</p>
            </div>
          ) : (
            <>
              <SectionCard
                title={`${current.patient?.nom || 'Patient'} · ${current.specialite || 'Consultation'}`}
                subtitle={current.motif}
                icon={<UserRound className="h-4 w-4" />}
                action={<span className={`rounded-sm border px-2.5 py-1 text-[11px] font-semibold ${STATUT_COLOR[current.statut] ?? STATUT_COLOR.OUVERTE}`}>
                  {t(`consultationFlow.status.${current.statut}`)}
                </span>}
              >
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
                  {[
                    [t('consultationFlow.fields.patient'), current.patient?.nom || '—'],
                    [t('consultationFlow.fields.doctor'), current.medecin?.nom || '—'],
                    [t('consultationFlow.fields.priorite'), t(`consultationFlow.priority.${current.priorite}`)],
                    [t('consultationFlow.fields.service'), current.serviceMedical || '—'],
                    [t('consultationFlow.fields.source'), current.sourceOrientation || '—'],
                    [t('consultationFlow.fields.created'), dateLabel(current.createdAt)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-sm bg-slate-50 px-3 py-2 dark:bg-white/5" title={`${label} : ${value}`}>
                      <p className="text-[11px] font-semibold text-slate-500">{label}</p>
                      <TooltipInfo text={value} className="mt-0.5 w-full">
                        <p className="truncate text-sm font-semibold text-slate-800 dark:text-white">{value}</p>
                      </TooltipInfo>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
                  {current.dossierId ? (
                    <Link href={role === 'patient' ? `/patient/dossier?dossier=${current.dossierId}` : `/personnel/dossiers?dossier=${current.dossierId}`}
                      className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:border-mint-300 dark:border-white/10 dark:text-slate-300">
                      <FileText className="h-4 w-4" />{t('consultationFlow.action.openDossier')}
                    </Link>
                  ) : null}
                  {(role === 'personnel' || role === 'manager') && current.statut === 'OUVERTE' ? (
                    <button type="button" disabled={busy} onClick={() => arrival(current.id)}
                      className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-sky-300 bg-sky-50 px-3 text-xs font-semibold text-sky-800 transition hover:bg-sky-100 disabled:opacity-50 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
                      <CheckCircle2 className="h-4 w-4" />{t('consultationFlow.action.arrival')}
                    </button>
                  ) : null}
                  {(role === 'medecin' || role === 'manager' || role === 'admin')
                    && ['EN_COURS', 'TERMINEE'].includes(current.statut) && !current.hospitalisationNumero ? (
                    <button type="button" disabled={busy} onClick={() => hospitalize(current.id)}
                      className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                      <Building2 className="h-4 w-4" />{t('consultationFlow.action.hospitalize')}
                    </button>
                  ) : null}
                  {current.hospitalisationNumero ? (
                    <span className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                      <Building2 className="h-4 w-4" />{current.hospitalisationNumero}
                    </span>
                  ) : null}
                  {role === 'medecin' && current.statut === 'OUVERTE' && !current.medecin ? (
                    <button type="button" disabled={busy} onClick={() => take(current.id)}
                      className="inline-flex min-h-9 items-center gap-2 rounded-sm bg-[#0F8A6D] px-4 text-xs font-semibold text-white transition hover:bg-[#0c775e] disabled:opacity-50">
                      <Stethoscope className="h-4 w-4" />{t('consultationFlow.action.take')}
                    </button>
                  ) : null}
                  {role === 'medecin' && current.statut === 'EN_COURS' && current.medecin?.id ? (
                    <>
                      <input value={absenceMotif} onChange={(event) => setAbsenceMotif(event.target.value)}
                        placeholder={t('consultationFlow.defaults.absentMotif')}
                        className={`${fieldClass} w-56 text-xs`} />
                      <button type="button" disabled={busy} onClick={() => absent(current.id)}
                        className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-amber-300 px-3 text-xs font-semibold text-amber-800 transition hover:bg-amber-50 disabled:opacity-50">
                        <XCircle className="h-4 w-4" />{t('consultationFlow.action.absent')}
                      </button>
                    </>
                  ) : null}
                </div>
                {(role === 'medecin' || role === 'manager' || role === 'admin')
                  && ['EN_COURS', 'TERMINEE'].includes(current.statut) && !current.hospitalisationNumero ? (
                  <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2 dark:border-white/10">
                    <label className="space-y-1">
                      <FieldLabel>{t('consultationFlow.fields.service')}</FieldLabel>
                      <select value={hospitalService} onChange={(event) => setHospitalService(event.target.value)} className={fieldClass}>
                        <option value="">{t('consultationFlow.defaults.noService')}</option>
                        {(context.services ?? []).map((item) => (
                          <option key={item.id} value={item.id}>{item.nom}</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <FieldLabel>{t('consultationFlow.fields.diagnostic')}</FieldLabel>
                      <input value={diagnostic} onChange={(event) => setDiagnostic(event.target.value)}
                        placeholder={t('consultationFlow.fields.diagnostic')} className={fieldClass} />
                    </label>
                  </div>
                ) : null}
              </SectionCard>

              {['EN_COURS', 'TERMINEE'].includes(current.statut) ? (
                <SectionCard title={t('consultationFlow.fields.compteRendu')} icon={<ClipboardList className="h-4 w-4" />} accent="mint">
                  {role === 'medecin' && current.statut === 'EN_COURS' ? (
                    <>
                      <textarea value={compteRendu} onChange={(event) => setCompteRendu(event.target.value)} rows={7}
                        placeholder={t('consultationFlow.fields.compteRendu')}
                        className={`${fieldClass} min-h-[160px] resize-none py-3`} />
                      <button type="button" disabled={busy || !compteRendu.trim()} onClick={() => finish(current.id)}
                        className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-sm bg-[#0F2C52] px-4 text-sm font-semibold text-white transition hover:bg-[#0a2444] disabled:opacity-50">
                        <CheckCircle2 className="h-4 w-4" />{t('consultationFlow.action.finish')}
                      </button>
                    </>
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-600 dark:text-slate-300">
                      {current.compteRendu || t('consultationFlow.detail.noReport')}
                    </p>
                  )}
                </SectionCard>
              ) : null}

              {current.statut === 'ANNULEE' && current.motifAbsence ? (
                <SectionCard title={t('consultationFlow.fields.motifAbsence', 'Motif d’absence')} icon={<XCircle className="h-4 w-4" />}>
                  <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-600 dark:text-slate-300">
                    {current.motifAbsence}
                  </p>
                </SectionCard>
              ) : null}

              <SectionCard title={t('consultationFlow.detail.report')} icon={<History className="h-4 w-4" />}>
                {detail?.dossier ? (
                  <p className="mb-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {detail.dossier.numero} · {detail.dossier.statut} · {detail.dossier.nombreVisites} visites
                  </p>
                ) : null}
                <Timeline events={timeline} />
              </SectionCard>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
