'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle, ArrowLeft, BellRing, Building2, Car, CheckCircle2, ChevronRight,
  Clock3, ExternalLink, HeartPulse, History, Loader2, MapPin, MessageCircle,
  Navigation, Phone, RefreshCw, Route, ShieldAlert, Siren, Stethoscope, Users, XCircle,
} from 'lucide-react'
import api from '@/api/axios'
import { useSosFeed } from '@/hooks/useSosFeed'
import { useNotification } from '@/contexts/NotificationContext'
import {
  avancerIntervention, cloturerAlerte, duree, etapeSuivante, messageErreur,
  type AlerteSos, type SosTraceRow,
} from '@/lib/sosWorkflow'
import { FieldLabel, SectionCard, StatTile, Timeline, fieldClass } from '../verification/ui'
import TooltipInfo from '../ui/TooltipInfo'
import SosMap from './SosMap'
import { SosPreuve } from './SosPreuve'
import type { VerificationEvent } from '../verification/types'

type Role = 'medecin' | 'ambulancier'

type Nearby = {
  id: number
  nom: string
  ville: string | null
  telephone: string | null
  distanceKm: number | null
  latitude: number | null
  longitude: number | null
  itineraire: string
}

function coords(sos: AlerteSos | null): { lat: number; lng: number } | null {
  if (!sos) return null
  const lat = Array.isArray(sos.latitude) ? Number(sos.latitude[0]) : Number(sos.latitude)
  const lng = Array.isArray(sos.longitude) ? Number(sos.longitude[1]) : Number(sos.longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat, lng }
}

function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation()
  const map: Record<string, string> = {
    EN_COURS: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300',
    VERIFIEE: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300',
    EN_PRISE_EN_CHARGE: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300',
    TRAITEE: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
    CLOTUREE: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
    FRAUDULEUSE: 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300',
  }
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] font-semibold ${map[status] ?? map.EN_COURS}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" aria-hidden="true" />
      {t(`sosOperations.status.${status}`, { defaultValue: status })}
    </span>
  )
}

function GravityBadge({ gravite }: { gravite: string }) {
  const { t } = useTranslation()
  const map: Record<string, string> = {
    LEGERE: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
    URGENTE: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300',
    CRITIQUE: 'border-red-300 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300',
  }
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] font-semibold ${map[gravite] ?? map.LEGERE}`}>
      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
      {t(`sosOperations.gravity.${gravite}`, { defaultValue: gravite })}
    </span>
  )
}

export default function SosOperationsWorkspace({ role }: { role: Role }) {
  const { t } = useTranslation()
  const router = useRouter()
  const url = role === 'medecin' ? '/api/medecin/sos' : '/api/ambulancier/sos'
  const { ouvertes, mesPrises, stats, loading, erreur, rafraichir: refresh } = useSosFeed(url)
  const { subscribeToSos } = useNotification()

  const [tab, setTab] = useState<'ouvertes' | 'miennes'>('ouvertes')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [traces, setTraces] = useState<SosTraceRow[]>([])
  const [nearby, setNearby] = useState<Nearby[]>([])
  const [routeUrl, setRouteUrl] = useState<string | null>(null)
  const [conversationId, setConversationId] = useState<number | null>(null)
  const [admission, setAdmission] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [availability, setAvailability] = useState<{ sosAlertesActive: boolean; enService: boolean } | null>(null)
  const [triageForm, setTriageForm] = useState<Record<string, string>>({})
  const [specialite, setSpecialite] = useState('REANIMATION')
  const [specialMotif, setSpecialMotif] = useState('')
  const [deteriorationNote, setDeteriorationNote] = useState('')
  const [handoverNote, setHandoverNote] = useState('')

  const list = tab === 'ouvertes' ? ouvertes : mesPrises
  const selected = list.find((item) => item.id === selectedId) ?? list[0] ?? null
  const peutRelayer = Boolean(selected)
    && ['EN_COURS', 'VERIFIEE'].includes(selected!.statut)
    && !selected!.prisEnChargePar
  const position = coords(selected)
  const nextStep = selected ? etapeSuivante(selected) : null

  useEffect(() => {
    setSelectedId(null)
  }, [tab])

  useEffect(() => {
    if (!selected) { setTraces([]); setNearby([]); setRouteUrl(null); setConversationId(null); return }
    setRouteUrl(null)
    setConversationId(null)
    setAdmission(null)
    setTriageForm(selected.signesVitaux ?? {})
    setSpecialite(selected.specialiteRequise ?? 'REANIMATION')
    setSpecialMotif('')
    setDeteriorationNote('')
    setHandoverNote('')
    api.get(`/api/sos/${selected.id}/traces`)
      .then(({ data }) => setTraces(Array.isArray(data?.traces) ? data.traces : []))
      .catch(() => setTraces([]))
    api.get(`/api/sos/${selected.id}/etablissements-proches?limit=5`)
      .then(({ data }) => setNearby(Array.isArray(data?.etablissements) ? data.etablissements : []))
      .catch(() => setNearby([]))
  }, [selected?.id])

  useEffect(() => subscribeToSos(() => { void refresh() }), [subscribeToSos, refresh])

  useEffect(() => {
    api.get('/api/me/disponibilite')
      .then(({ data }) => setAvailability({
        sosAlertesActive: Boolean(data?.sosAlertesActive), enService: Boolean(data?.enService),
      }))
      .catch(() => setAvailability(null))
  }, [])

  const toggleAvailability = async () => {
    const key = role === 'medecin' ? 'sosAlertesActive' : 'enService'
    try {
      const { data } = await api.patch('/api/me/disponibilite', { [key]: !(availability?.[key] ?? false) })
      setAvailability({ sosAlertesActive: Boolean(data?.sosAlertesActive), enService: Boolean(data?.enService) })
      await refresh()
    } catch (error) {
      setMessage({ ok: false, text: messageErreur(error, t('sosOperations.toast.error')) })
    }
  }

  const run = useCallback(async (action: () => Promise<void>, success: string) => {
    setBusy(true)
    try {
      await action()
      setMessage({ ok: true, text: success })
      await refresh()
    } catch (error) {
      setMessage({ ok: false, text: messageErreur(error, t('sosOperations.toast.error')) })
    } finally {
      setBusy(false)
    }
  }, [refresh, t])

  const take = () => selected && run(async () => {
    await api.post(`/api/sos/${selected.id}/prise-en-charge`)
  }, t('sosOperations.toast.taken'))

  const advance = (etape: 'DEPART' | 'SUR_PLACE' | 'TRANSPORT') => selected && run(async () => {
    await avancerIntervention(selected.id, etape)
  }, t('sosOperations.toast.advanced'))

  const close = () => selected && run(async () => {
    await cloturerAlerte(selected.id)
  }, t('sosOperations.toast.closed'))

  const sendRoute = async () => {
    if (!selected) return
    const { data } = await api.post(`/api/sos/${selected.id}/envoyer-itineraire`)
    setRouteUrl(data?.url ?? null)
    setConversationId(data?.conversationId ?? null)
  }

  const relay = () => selected && run(async () => {
    await api.post(`/api/sos/${selected.id}/relayer-proches`)
  }, t('sosOperations.toast.relayed'))

  const admit = () => selected && run(async () => {
    const { data } = await api.post(`/api/sos/${selected.id}/admettre`, {
      etablissementId: selected.etablissement?.id ?? nearby[0]?.id ?? null,
    })
    setAdmission(data?.hospitalisation?.numero ?? null)
  }, t('sosOperations.toast.admitted'))

  const saveTriage = () => selected && run(async () => {
    await api.post(`/api/sos/${selected.id}/triage-clinique`, triageForm)
  }, t('sosOperations.toast2.triage'))

  const requestTeam = () => selected && run(async () => {
    await api.post(`/api/sos/${selected.id}/equipe-specialisee`, {
      specialite, motif: specialMotif || 'Geste technique urgent avant transport',
    })
  }, t('sosOperations.toast2.team'))

  const teamOnSite = () => selected && run(async () => {
    await api.post(`/api/sos/${selected.id}/equipe-specialisee/sur-place`)
  }, t('sosOperations.toast2.onSite'))

  const reportDeterioration = () => selected && run(async () => {
    await api.post(`/api/sos/${selected.id}/deterioration`, {
      signes: triageForm, note: deteriorationNote || 'Détérioration observée pendant le transport',
    })
  }, t('sosOperations.toast2.deterioration'))

  const handover = () => selected && run(async () => {
    await api.post(`/api/sos/${selected.id}/remise-ambulance`, { note: handoverNote })
  }, t('sosOperations.toast2.handover'))

  const openChat = async () => {
    if (!selected) return
    try {
      const { data } = await api.post('/api/conversations/for-context', { type: 'SOS', sosId: selected.id })
      setConversationId(data?.conversation?.id ?? null)
      setMessage({ ok: true, text: t('sosOperations.toast.chat') })
      const base = role === 'medecin' ? '/medecin/messages' : '/personnel/chat'
      router.push(`${base}?conversation=${data?.conversation?.id ?? ''}`)
    } catch (error) {
      setMessage({ ok: false, text: messageErreur(error, t('sosOperations.toast.error')) })
    }
  }

  const sirens = useMemo(() => [...ouvertes, ...mesPrises].filter((item) => item.sireneActive).length, [ouvertes, mesPrises])
  const handled = stats?.traitees ?? 0
  const dashboardHref = role === 'medecin' ? '/medecin' : '/personnel/tableau-de-bord'
  const fallbackRoute = position
    ? `https://www.google.com/maps/dir/?api=1&destination=${position.lat},${position.lng}&travelmode=driving`
    : null

  const timeline: VerificationEvent[] = traces.map((trace) => ({
    id: trace.id,
    action: t(`sos.trace.${trace.action}`, { defaultValue: trace.action }),
    detail: typeof trace.details === 'object' && trace.details !== null
      ? Object.entries(trace.details).map(([key, value]) => `${key}: ${String(value)}`).join(' · ')
      : '',
    auteur: trace.auteur ? `${trace.auteur.prenom ?? ''} ${trace.auteur.nom ?? ''}`.trim() : 'Système',
    date: trace.createdAt,
    donnees: (trace.details ?? {}) as Record<string, unknown>,
  }))

  return (
    <div className="w-full space-y-3 p-0">
      <section className="relative overflow-hidden rounded-none bg-gradient-to-br from-[#3B0A12] via-[#7F1726] to-[#2A0810] px-4 py-5 text-white">
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-red-400/20 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-3xl space-y-4">
            <Link href={dashboardHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/80 transition hover:text-white">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />{t('sosOperations.action.refresh')}
            </Link>
            <div className="flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-white/15 bg-white/10 text-red-200">
                {role === 'medecin' ? <Stethoscope className="h-7 w-7" /> : <Siren className="h-7 w-7" />}
              </span>
              <div>
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t(`sosOperations.title.${role}`)}</h1>
                <p className="mt-1 text-sm leading-6 text-white/85 sm:text-base">{t(`sosOperations.subtitle.${role}`)}</p>
              </div>
            </div>
            <p className="text-sm leading-6 text-white/80 sm:text-base">{t(`sosOperations.intro.${role}`)}</p>
            <div className="flex flex-wrap items-center gap-3">
              <p className={`inline-flex items-center gap-2 rounded-sm border px-3 py-1.5 text-sm font-semibold ${sirens > 0
                ? 'border-red-300/40 bg-red-500/25 text-white' : 'border-white/15 bg-white/[0.07] text-white/80'}`}>
                <BellRing className="h-4 w-4" />{sirens > 0 ? `${t('sosOperations.siren.active')} · ${sirens}` : t('sosOperations.siren.inactive')}
              </p>
              {availability ? (
                <button type="button" onClick={() => void toggleAvailability()}
                  className={`inline-flex min-h-9 items-center gap-2 rounded-sm border px-3 text-sm font-semibold transition ${(role === 'medecin' ? availability.sosAlertesActive : availability.enService)
                    ? 'border-emerald-300 bg-emerald-500/20 text-emerald-100' : 'border-white/20 bg-white/[0.06] text-white/70'}`}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {(role === 'medecin' ? availability.sosAlertesActive : availability.enService) ? t('sosOperations.action.available') : t('sosOperations.action.unavailable')}
                </button>
              ) : null}
            </div>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[520px] sm:grid-cols-4">
            <StatTile label={t('sosOperations.stats.open')} value={ouvertes.length} tone="red" />
            <StatTile label={t('sosOperations.stats.mine')} value={mesPrises.length} tone="sky" />
            <StatTile label={t('sosOperations.stats.sirens')} value={sirens} tone="amber" />
            <StatTile label={t('sosOperations.stats.handled')} value={handled} tone="mint" />
          </div>
        </div>
      </section>

      {message ? (
        <div className={`flex items-start justify-between gap-3 rounded-sm border px-4 py-3 text-sm font-medium ${message.ok
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
          : 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300'}`}>
          <span className="flex items-start gap-2">
            {message.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4" /> : <XCircle className="mt-0.5 h-4 w-4" />}{message.text}
          </span>
          <button type="button" onClick={() => setMessage(null)} aria-label={t('verification.action.close')}><XCircle className="h-4 w-4" /></button>
        </div>
      ) : null}

      <div className="grid items-start gap-3 xl:grid-cols-[400px_minmax(0,1fr)]">
        <aside className="space-y-3 xl:sticky xl:top-4">
          <SectionCard
            title={t(`sosOperations.nav.${role}`)}
            subtitle={`${ouvertes.length + mesPrises.length} alertes`}
            icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
            accent="amber"
            action={<button type="button" onClick={() => void refresh()} aria-label={t('sosOperations.action.refresh')}
              className="flex h-8 w-8 items-center justify-center rounded-sm border border-slate-200 text-slate-500 transition hover:border-red-300 hover:text-red-700 dark:border-white/10 dark:hover:text-white">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>}
          >
            <div className="mb-3 grid grid-cols-2 gap-1.5">
              {(['ouvertes', 'miennes'] as const).map((key) => (
                <button key={key} type="button" onClick={() => setTab(key)}
                  className={`min-h-9 rounded-sm border text-xs font-semibold transition ${tab === key
                    ? 'border-[#7F1726] bg-[#7F1726] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-red-200 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'}`}>
                  {t(`sosOperations.tabs.${key}`)} · {key === 'ouvertes' ? ouvertes.length : mesPrises.length}
                </button>
              ))}
            </div>
            <div className="max-h-[620px] space-y-2 overflow-y-auto pr-1">
              {loading ? <div className="flex justify-center py-10 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
                : list.length === 0 ? <p className="rounded-sm border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-white/10">—</p>
                  : list.map((sos) => (
                    <button key={sos.id} type="button" onClick={() => setSelectedId(sos.id)}
                      className={`w-full rounded-sm border p-3 text-left transition ${selected?.id === sos.id
                        ? 'border-red-300 bg-red-50/70 dark:border-red-500/40 dark:bg-red-500/10'
                        : 'border-slate-200 bg-white hover:border-red-200 hover:bg-slate-50/60 dark:border-white/10 dark:bg-white/5'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{sos.nom || `SOS #${sos.id}`}</p>
                        <GravityBadge gravite={sos.gravite} />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <StatusBadge status={sos.statut} />
                        {sos.sireneActive ? <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-500/15 dark:text-red-300"><BellRing className="h-3 w-3" />Sirène active</span> : null}
                      </div>
                      <p className="mt-2 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">{sos.description || '—'}</p>
                      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                        <span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{duree(sos.createdAt)}</span>
                        {sos.etablissement ? <span className="inline-flex items-center gap-1"><Building2 className="h-3 w-3" />{sos.etablissement.nom}</span> : null}
                      </p>
                    </button>
                  ))}
            </div>
          </SectionCard>
        </aside>

        <div className="min-w-0 space-y-3">
          {!selected ? (
            <div className="flex min-h-[380px] flex-col items-center justify-center rounded-sm border border-dashed border-slate-300 bg-white/60 p-10 text-center dark:border-white/10 dark:bg-white/5">
              <HeartPulse className="h-9 w-9 text-red-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-[#0F2C52] dark:text-white">{t('sosOperations.detail.noSelection')}</p>
              {erreur ? <p className="mt-2 text-xs text-red-600">{t('sosOperations.toast.error')}</p> : null}
            </div>
          ) : (
            <>
              <SectionCard
                title={`${selected.nom || 'SOS'} · #${selected.id}`}
                subtitle={selected.description}
                icon={<HeartPulse className="h-4 w-4" aria-hidden="true" />}
                accent="amber"
                action={<div className="flex flex-wrap items-center gap-2"><GravityBadge gravite={selected.gravite} /><StatusBadge status={selected.statut} /></div>}
              >
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    [t('sosOperations.detail.patient'), selected.nom || '—'],
                    [t('sosOperations.detail.created'), duree(selected.createdAt) || '—'],
                    [t('sosOperations.detail.facility'), selected.etablissement?.nom || '—'],
                    [t('sosOperations.detail.role'), selected.priseEnChargeType || '—'],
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
                  {selected.telephone ? (
                    <a href={`tel:${selected.telephone}`} className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:border-mint-300 hover:text-emerald-700 dark:border-white/10 dark:text-slate-300">
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />{t('sosOperations.action.call')}
                    </a>
                  ) : null}
                  <button type="button" disabled={busy} onClick={() => void openChat()}
                    className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:border-mint-300 hover:text-emerald-700 disabled:opacity-50 dark:border-white/10 dark:text-slate-300">
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />{t('sosOperations.action.chat')}
                  </button>
                  <button type="button" disabled={busy} onClick={() => void run(sendRoute, t('sosOperations.toast.route'))}
                    className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:border-mint-300 hover:text-emerald-700 disabled:opacity-50 dark:border-white/10 dark:text-slate-300">
                    <Route className="h-3.5 w-3.5" aria-hidden="true" />{t('sosOperations.action.sendRoute')}
                  </button>
                  <a href={routeUrl || fallbackRoute || '#'} target="_blank" rel="noreferrer"
                    className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-mint-300 bg-mint-50 px-3 text-xs font-semibold text-emerald-800 transition hover:bg-mint-100 dark:border-mint-500/30 dark:bg-mint-500/10 dark:text-mint-200">
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />{t('sosOperations.detail.itinerary')}
                  </a>
                </div>
                {admission ? (
                  <p className="mt-3 flex items-center gap-2 rounded-sm border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />{admission}
                  </p>
                ) : null}
              </SectionCard>

              <div className="grid gap-3 lg:grid-cols-2">
                <SectionCard title={t('sosOperations.detail.evidence')} icon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}>
                  <SosPreuve preuve={selected.preuvePhoto} type={selected.preuveType} />
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-sm bg-slate-50 px-3 py-2 dark:bg-white/5">
                      <p className="text-[11px] font-semibold text-slate-500">{t('sosOperations.detail.steps')}</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-800 dark:text-white">{nextStep ? t(`sosOperations.action.${nextStep === 'DEPART' ? 'depart' : nextStep === 'SUR_PLACE' ? 'arrive' : 'transport'}`) : '—'}</p>
                    </div>
                    <div className="rounded-sm bg-slate-50 px-3 py-2 dark:bg-white/5">
                      <p className="text-[11px] font-semibold text-slate-500">{t('sosOperations.siren.hint')}</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-800 dark:text-white">{selected.sireneActive ? t('sosOperations.siren.active') : t('sosOperations.siren.inactive')}</p>
                    </div>
                  </div>
                </SectionCard>

                <SectionCard title={t('sosOperations.detail.map')} icon={<MapPin className="h-4 w-4" aria-hidden="true" />}>
                  {position ? <SosMap latitude={position.lat} longitude={position.lng} libelle={selected.etablissement?.nom || selected.nom} sireneActive={selected.sireneActive} statut={selected.statut} />
                    : <p className="rounded-sm border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-white/10">—</p>}
                </SectionCard>
              </div>

              <SectionCard
                title={t('sosOperations.triage.title')}
                subtitle={t('sosOperations.triage.hint')}
                icon={<HeartPulse className="h-4 w-4" aria-hidden="true" />}
                accent="amber"
              >
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-sm border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                    <ShieldAlert className="h-3.5 w-3.5" />{t('sosOperations.triage.level')} · {selected.triageNiveau || 'ROUGE'}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {t('sosOperations.triage.source')} : {selected.triageSource === 'HUMAIN' ? t('sosOperations.triage.human') : t('sosOperations.triage.auto')}
                  </span>
                  {selected.preuveQualite ? (
                    <span className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] font-semibold ${selected.preuveQualite === 'SUFFISANTE'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
                      : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300'}`}>
                      {t('sosOperations.triage.quality')} : {selected.preuveQualite}
                    </span>
                  ) : null}
                </div>
                {selected.recommandations?.length ? (
                  <ul className="mb-3 space-y-1 rounded-sm bg-red-50/60 px-3 py-2 text-[11px] text-red-800 dark:bg-red-500/10 dark:text-red-300">
                    {selected.recommandations.map((item) => <li key={item} className="flex items-start gap-1.5"><CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />{item}</li>)}
                  </ul>
                ) : <p className="mb-3 text-[11px] text-slate-500">{t('sosOperations.triage.none')}</p>}
                <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
                  {[
                    ['conscience', ['CONSCIENT', 'CONFUS', 'INCONSCIENT']],
                    ['respiration', ['NORMALE', 'DIFFICILE', 'ARRET']],
                    ['saignement', ['AUCUN', 'LEGER', 'HEMORRAGIE']],
                    ['douleur', ['AUCUNE', 'MODEREE', 'SEVERE']],
                    ['mobilisation', ['NORMALE', 'DOULOUREUSE', 'IMPOSSIBLE']],
                  ].map(([key, options]) => (
                    <label key={key as string}>
                      <span className="mb-1.5 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {t(`sosOperations.triage.${key as string}`)}
                      </span>
                      <select value={triageForm[key as string] ?? ''} onChange={(event) => setTriageForm((current) => ({ ...current, [key as string]: event.target.value }))} className={fieldClass}>
                        <option value="">—</option>
                        {(options as string[]).map((value) => (
                          <option key={value} value={value}>{t(`sosOperations.signes.${value}`)}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <button type="button" disabled={busy || Object.keys(triageForm).length === 0} onClick={() => void saveTriage()}
                  className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-sm bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#0a2444] disabled:opacity-50">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t('sosOperations.triage.save')}
                </button>

                <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 dark:border-white/10 lg:grid-cols-2">
                  <div>
                    <FieldLabel>{t('sosOperations.triage.specialty')}</FieldLabel>
                    <select value={specialite} onChange={(event) => setSpecialite(event.target.value)} className={fieldClass}>
                      {['REANIMATION', 'CHIRURGIE', 'OBSTETRIQUE', 'CARDIOLOGIE', 'NEONATOLOGIE', 'NEUROLOGIE'].map((value) => (
                        <option key={value} value={value}>{t(`sosOperations.specialites.${value}`)}</option>
                      ))}
                    </select>
                    <textarea value={specialMotif} onChange={(event) => setSpecialMotif(event.target.value)} rows={2} placeholder={t('sosOperations.triage.motif')} className={`${fieldClass} mt-2 h-auto resize-none py-2`} />
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" disabled={busy} onClick={() => void requestTeam()}
                        className="inline-flex min-h-9 items-center gap-2 rounded-sm bg-[#7F1726] px-3 text-[11px] font-semibold text-white transition hover:bg-[#68111e] disabled:opacity-50">
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />{t('sosOperations.triage.requestTeam')}
                      </button>
                      {selected.besoinEquipeSpecialisee && !selected.equipeSpecialiseeSurPlaceAt ? (
                        <button type="button" disabled={busy} onClick={() => void teamOnSite()}
                          className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-emerald-300 px-3 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />{t('sosOperations.triage.teamOnSite')}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div>
                    <FieldLabel>{t('sosOperations.triage.deterioration')}</FieldLabel>
                    <textarea value={deteriorationNote} onChange={(event) => setDeteriorationNote(event.target.value)} rows={2} placeholder={t('sosOperations.triage.note')} className={`${fieldClass} resize-none py-2`} />
                    <button type="button" disabled={busy} onClick={() => void reportDeterioration()}
                      className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-sm border border-red-300 px-3 text-[11px] font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{t('sosOperations.triage.deterioration')}
                    </button>
                    {selected.equipeSpecialiseeSurPlaceAt && !selected.remiseAmbulanceAt ? (
                      <div className="mt-3">
                        <FieldLabel>{t('sosOperations.triage.handover')}</FieldLabel>
                        <textarea value={handoverNote} onChange={(event) => setHandoverNote(event.target.value)} rows={2} className={`${fieldClass} resize-none py-2`} />
                        <button type="button" disabled={busy} onClick={() => void handover()}
                          className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-sm border border-slate-300 px-3 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300">
                          <Route className="h-3.5 w-3.5" aria-hidden="true" />{t('sosOperations.triage.handover')}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </SectionCard>

              <SectionCard title={t('sosOperations.nearby.title')} icon={<Building2 className="h-4 w-4" aria-hidden="true" />}>
                {nearby.length === 0 ? <p className="text-xs text-slate-500">{t('sosOperations.nearby.empty')}</p> : (
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {nearby.map((centre) => (
                      <div key={centre.id} className="rounded-sm border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 truncate text-xs font-semibold text-slate-800 dark:text-white">{centre.nom}</p>
                          {centre.distanceKm !== null ? <span className="shrink-0 text-[10px] font-semibold text-emerald-700">{centre.distanceKm} {t('sosOperations.nearby.distance')}</span> : null}
                        </div>
                        <p className="mt-1 truncate text-[11px] text-slate-500">{[centre.ville, centre.telephone].filter(Boolean).join(' · ') || '—'}</p>
                        <div className="mt-2 flex items-center gap-2">
                          <a href={centre.itineraire} target="_blank" rel="noreferrer" className="inline-flex min-h-7 items-center gap-1.5 rounded-sm border border-slate-200 px-2 text-[11px] font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />{t('sosOperations.detail.itinerary')}
                          </a>
                          <button type="button" disabled={busy || !peutRelayer} onClick={() => void run(async () => {
                            await api.post(`/api/sos/${selected.id}/relayer-proches`, { etablissementId: centre.id })
                          }, t('sosOperations.toast.relayed'))}
                            className="inline-flex min-h-7 items-center gap-1.5 rounded-sm border border-red-200 px-2 text-[11px] font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50">
                            <ChevronRight className="h-3 w-3" aria-hidden="true" />{t('sosOperations.nearby.relay')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <button type="button" disabled={busy || !peutRelayer} onClick={() => void run(async () => {
                  await api.post(`/api/sos/${selected.id}/relayer-proches`)
                }, t('sosOperations.toast.relayed'))}
                  className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-sm bg-[#7F1726] px-4 text-xs font-semibold text-white transition hover:bg-[#68111e] disabled:opacity-50">
                  <Car className="h-4 w-4" aria-hidden="true" />{t('sosOperations.action.relay')}
                </button>
              </SectionCard>

              <SectionCard title={t('sosOperations.detail.timeline')} icon={<History className="h-4 w-4" aria-hidden="true" />}>
                <Timeline events={timeline} />
              </SectionCard>

              <SectionCard title={t('sosOperations.detail.steps')} icon={<HeartPulse className="h-4 w-4" aria-hidden="true" />}>
                <div className="flex flex-wrap items-center gap-2">
                  {!selected.patientEmbarqueAt && !selected.departAt && (
                    <button type="button" disabled={busy || selected.statut !== 'EN_PRISE_EN_CHARGE'} onClick={() => void advance('DEPART')}
                      className="inline-flex min-h-10 items-center gap-2 rounded-sm bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#0a2444] disabled:opacity-50">
                      <Car className="h-4 w-4" aria-hidden="true" />{t('sosOperations.action.depart')}
                    </button>
                  )}
                  {selected.departAt && !selected.arriveeAt && (
                    <button type="button" disabled={busy} onClick={() => void advance('SUR_PLACE')}
                      className="inline-flex min-h-10 items-center gap-2 rounded-sm bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#0a2444] disabled:opacity-50">
                      <MapPin className="h-4 w-4" aria-hidden="true" />{t('sosOperations.action.arrive')}
                    </button>
                  )}
                  {selected.arriveeAt && !selected.patientEmbarqueAt && (
                    <button type="button" disabled={busy} onClick={() => void advance('TRANSPORT')}
                      className="inline-flex min-h-10 items-center gap-2 rounded-sm bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#0a2444] disabled:opacity-50">
                      <HeartPulse className="h-4 w-4" aria-hidden="true" />{t('sosOperations.action.transport')}
                    </button>
                  )}
                  {selected.statut === 'VERIFIEE' && !selected.prisEnChargePar && (
                    <button type="button" disabled={busy || String(selected.habilitation ?? '').endsWith('_requise')} onClick={() => void take()}
                      className="inline-flex min-h-10 items-center gap-2 rounded-sm bg-[#0F8A6D] px-4 text-xs font-semibold text-white transition hover:bg-[#0c775e] disabled:opacity-50">
                      <Stethoscope className="h-4 w-4" aria-hidden="true" />{t('sosOperations.action.take')}
                    </button>
                  )}
                  {selected.patientEmbarqueAt && selected.statut === 'EN_PRISE_EN_CHARGE' ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => void admit()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-sm border border-emerald-300 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                        <Building2 className="h-4 w-4" aria-hidden="true" />{t('sosOperations.action.admit')}
                      </button>
                      <button type="button" disabled={busy} onClick={() => void close()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-sm border border-slate-300 px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t('sosOperations.action.close')}
                      </button>
                    </>
                  ) : null}
                </div>
              </SectionCard>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
