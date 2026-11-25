'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle, ArrowLeft, BadgeCheck, Building2, CalendarDays, Check, CheckCircle2,
  ClipboardList, Download, Eye, FileText, History, IdCard, Loader2, Mail, Phone,
  RefreshCw, Search, Send, ShieldCheck, Trash2, UserRound, X, XCircle,
} from 'lucide-react'
import api from '@/api/axios'
import DocumentPreviewModal from '@/components/documents/DocumentPreviewModal'
import DocumentDropzone from './DocumentDropzone'
import {
  CheckList, FieldLabel, OrderBadge, SectionCard, StatTile, StatusBadge, Timeline,
  fieldClass, formatDate, formatSize,
} from './ui'
import type { Checks } from './types'

export type PersonnelRole = 'manager' | 'admin' | 'personnel'

type Doc = {
  id: number
  type: string
  titre: string | null
  nom: string | null
  statut: string
  motif: string | null
  creeLe: string
  valideLe: string | null
  url: string
}

type EventItem = { id: number; action: string; detail: string; auteur: string; date: string; donnees: Record<string, unknown> }

type Dossier = {
  id: string
  nom: string
  prenom?: string
  email: string
  telephone?: string | null
  typePersonnel: string
  fonction?: string | null
  numeroOrdre?: string | null
  numeroOrdreNormalise?: string | null
  statutValidation: string
  validationMotif?: string | null
  commentaireAdmin?: string | null
  verificationOrdreStatut: string
  verificationOrdreReference?: string | null
  verificationOrdreAt?: string | null
  soumisAt?: string | null
  validatedAt?: string | null
  reviewedAt?: string | null
  createdAt?: string | null
  controles?: Checks
  documents?: Doc[]
  evenements?: EventItem[]
  etablissement?: { id: number; nom: string; ville?: string | null } | null
}

type ListItem = Pick<Dossier, 'id' | 'nom' | 'email' | 'typePersonnel' | 'fonction' | 'numeroOrdre' | 'statutValidation' | 'verificationOrdreStatut' | 'validationMotif' | 'soumisAt' | 'validatedAt' | 'createdAt' | 'etablissement'> & {
  documents: number
  telephone?: string | null
  prenom?: string
  numeroOrdreNormalise?: string | null
  commentaireAdmin?: string | null
  verificationOrdreAt?: string | null
  verificationOrdreReference?: string | null
  reviewedAt?: string | null
  controles?: Checks
  evenements?: EventItem[]
}

const DOC_TYPES = ['DIPLOME', 'ATTESTATION_FONCTION', 'CARMED', 'CERTIFICAT', 'AUTRE'] as const
const STATUSES = ['EN_ATTENTE', 'EN_REVUE', 'VALIDE', 'REJETE', 'SUSPENDU'] as const
const ORDER_RESULTS = ['VERIFIE', 'INTROUVABLE', 'NON_VERIFIE'] as const
const DECISIONS = ['VALIDE', 'REJETE', 'EN_REVUE', 'SUSPENDU'] as const

function errorText(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data
  return String(data?.error ?? data?.message ?? data?.detail ?? fallback)
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?'
}

export default function PersonnelVerificationWorkspace({ role }: { role: PersonnelRole }) {
  const { t } = useTranslation()
  const isReview = role !== 'personnel'

  const [items, setItems] = useState<ListItem[]>([])
  const [comptes, setComptes] = useState<Record<string, number>>({})
  const [centreNom, setCentreNom] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Dossier | null>(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [registerResult, setRegisterResult] = useState('VERIFIE')
  const [registerReference, setRegisterReference] = useState('')
  const [decision, setDecision] = useState('VALIDE')
  const [motif, setMotif] = useState('')
  const [commentaire, setCommentaire] = useState('')
  const [confirmDecision, setConfirmDecision] = useState(false)
  const [previewDoc, setPreviewDoc] = useState<Doc | null>(null)
  const [confirmDoc, setConfirmDoc] = useState<{ id: number; decision: 'VALIDE' | 'REJETE' } | null>(null)
  const [docMotif, setDocMotif] = useState('')

  const baseUrl = role === 'manager' ? '/api/etablissement/verification-personnel'
    : role === 'admin' ? '/api/admin/verification-personnel' : '/api/personnel/verification'

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 260)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!isReview) return
    const deepLink = new URLSearchParams(window.location.search).get('dossier')
    if (deepLink) setSelectedId(deepLink)
  }, [isReview])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      if (!isReview) {
        const { data } = await api.get<{ personnel: Dossier }>(baseUrl)
        setDetail(data.personnel ?? null)
        setSelectedId(data.personnel?.id ?? null)
        setComptes({})
      } else {
        const { data } = await api.get<{ personnel: ListItem[]; comptes?: Record<string, number>; centreNom?: string }>(baseUrl, {
          params: { q: debouncedQuery || undefined, statut: statusFilter || undefined },
        })
        const rows = Array.isArray(data?.personnel) ? data.personnel : []
        setItems(rows)
        setComptes(data?.comptes ?? {})
        setCentreNom(data?.centreNom ?? null)
        setSelectedId((current) => (current && rows.some((row) => row.id === current) ? current : rows[0]?.id ?? null))
      }
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.loadError')) })
    } finally {
      setLoading(false)
    }
  }, [baseUrl, debouncedQuery, isReview, statusFilter, t])

  useEffect(() => { void load() }, [load, reloadKey])

  const loadDetail = useCallback(async (id: string) => {
    if (!isReview) return
    setDetailLoading(true)
    try {
      const { data } = await api.get<{ personnel: Dossier }>(`${baseUrl}/${id}`)
      setDetail(data.personnel ?? null)
      setRegisterResult(data.personnel?.verificationOrdreStatut === 'VERIFIE' ? 'VERIFIE'
        : ORDER_RESULTS.includes(data.personnel?.verificationOrdreStatut as (typeof ORDER_RESULTS)[number])
          ? data.personnel!.verificationOrdreStatut : 'VERIFIE')
      setRegisterReference(data.personnel?.verificationOrdreReference ?? '')
      setMotif(data.personnel?.validationMotif ?? '')
      setCommentaire(data.personnel?.commentaireAdmin ?? '')
      setDecision('VALIDE')
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.loadError')) })
    } finally {
      setDetailLoading(false)
    }
  }, [baseUrl, isReview, t])

  useEffect(() => {
    if (selectedId === null) { setDetail(null); return }
    if (isReview) void loadDetail(selectedId)
  }, [selectedId, isReview, loadDetail, reloadKey])

  const current: Dossier | null = detail
    ?? (items.find((item) => item.id === selectedId) as unknown as Dossier | undefined)
    ?? null
  const editable = !isReview && current?.statutValidation !== 'VALIDE'
  const stats = useMemo(() => ({
    total: Object.values(comptes).reduce((sum, value) => sum + value, 0) || (isReview ? items.length : 1),
    attente: comptes.EN_ATTENTE ?? (current?.statutValidation === 'EN_ATTENTE' ? 1 : 0),
    enRevue: comptes.EN_REVUE ?? 0,
    valides: comptes.VALIDE ?? (current?.statutValidation === 'VALIDE' ? 1 : 0),
    alertes: (comptes.REJETE ?? 0) + (comptes.SUSPENDU ?? 0),
  }), [comptes, items.length, isReview, current?.statutValidation])

  const refresh = () => setReloadKey((key) => key + 1)

  const uploadDocument = async (file: File, type: string, onProgress: (percent: number) => void) => {
    const form = new FormData()
    form.append('type', type)
    form.append('file', file)
    const url = isReview && current ? `${baseUrl}/${current.id}/documents` : '/api/personnel/verification/documents'
    await api.post(url, form, { onUploadProgress: (event) => {
      if (event.total) onProgress(Math.round((event.loaded * 100) / event.total))
    } })
    setMessage({ ok: true, text: t('verification.toast.uploaded') })
    refresh()
  }

  const removeDocument = async (id: number) => {
    setBusy(true)
    try {
      await api.delete(`/api/personnel/verification/documents/${id}`)
      setMessage({ ok: true, text: t('personnelVerification.toast.deleted') })
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const submitDossier = async () => {
    setBusy(true)
    try {
      await api.post('/api/personnel/verification/submit')
      setMessage({ ok: true, text: t('personnelVerification.toast.submitted') })
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const recordRegister = async () => {
    if (!current) return
    setBusy(true)
    try {
      await api.post(`${baseUrl}/${current.id}/onmc`, { resultat: registerResult, reference: registerReference || null })
      setMessage({ ok: true, text: t('verification.toast.checked') })
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const applyDecision = async () => {
    if (!current) return
    setBusy(true)
    try {
      await api.post(`${baseUrl}/${current.id}/decision`, { decision, motif: motif || null, commentaire: commentaire || null })
      setMessage({ ok: true, text: t('verification.toast.decided') })
      setConfirmDecision(false)
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const applyDocDecision = async () => {
    if (!confirmDoc) return
    setBusy(true)
    try {
      await api.post(`/api/personnel/documents/${confirmDoc.id}/decision`, {
        decision: confirmDoc.decision, motif: docMotif || null,
      })
      setMessage({ ok: true, text: t('verification.toast.decided') })
      setConfirmDoc(null)
      setDocMotif('')
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const downloadDocument = async (doc: Doc) => {
    try {
      const { data } = await api.get(doc.url, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([data]))
      const link = document.createElement('a')
      link.href = url
      link.download = doc.titre || doc.nom || 'piece'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    }
  }

  const dashboardHref = role === 'manager' ? '/espace-etablissement'
    : role === 'admin' ? '/admin' : '/personnel/tableau-de-bord'

  return (
    <div className="w-full space-y-3 p-0">
      <section className="relative overflow-hidden rounded-none bg-gradient-to-br from-[#0F2C52] via-[#123B63] to-[#0F2C52] px-4 py-5 text-white sm:px-6">
        <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-mint-400/15 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-3xl space-y-4">
            <Link href={dashboardHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/80 transition hover:text-white">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />{t('personnelVerification.action.backDashboard')}
            </Link>
            <div className="flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-white/15 bg-white/10 text-mint-300">
                <BadgeCheck className="h-7 w-7" aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t(`personnelVerification.title.${role}`)}</h1>
                <p className="mt-1 text-sm leading-6 text-white/85 sm:text-base">{t(`personnelVerification.subtitle.${role}`)}</p>
              </div>
            </div>
            <p className="text-sm leading-6 text-white/80 sm:text-base">{t(`personnelVerification.intro.${role}`)}</p>
            {centreNom ? (
              <p className="inline-flex items-center gap-2 rounded-sm border border-white/15 bg-white/[0.07] px-3 py-1.5 text-sm font-medium text-white/90">
                <Building2 className="h-4 w-4 text-mint-300" aria-hidden="true" />{centreNom}
              </p>
            ) : null}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[520px] sm:grid-cols-5">
            <StatTile label={t('verification.common.total')} value={stats.total} tone="navy" />
            <StatTile label={t('verification.status.EN_ATTENTE')} value={stats.attente} tone="amber" />
            <StatTile label={t('verification.status.EN_REVUE')} value={stats.enRevue} tone="sky" />
            <StatTile label={t('verification.status.VALIDE')} value={stats.valides} tone="mint" />
            <StatTile label={t('verification.common.alerts')} value={stats.alertes} tone="red" />
          </div>
        </div>
      </section>

      {message ? (
        <div className={`flex items-start justify-between gap-3 rounded-sm border px-4 py-3 text-sm font-medium ${message.ok
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
          : 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300'}`}>
          <span className="flex items-start gap-2">
            {message.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}{message.text}
          </span>
          <button type="button" onClick={() => setMessage(null)} aria-label={t('verification.action.close')}><X className="h-4 w-4" /></button>
        </div>
      ) : null}

      <div className={`grid items-start gap-3 ${isReview ? 'xl:grid-cols-[380px_minmax(0,1fr)]' : ''}`}>
        {isReview ? (
          <aside className="space-y-3 xl:sticky xl:top-4">
            <SectionCard title={t('personnelVerification.common.dossiers')} subtitle={`${items.length} ${t('personnelVerification.common.personnel').toLowerCase()}`}
              icon={<ClipboardList className="h-4 w-4" aria-hidden="true" />}
              action={<button type="button" onClick={refresh} aria-label={t('personnelVerification.action.refresh')}
                className="flex h-8 w-8 items-center justify-center rounded-sm border border-slate-200 text-slate-500 transition hover:border-mint-300 hover:text-[#0F2C52] dark:border-white/10 dark:hover:text-white">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('verification.list.searchPlaceholder')} className={`${fieldClass} pl-9`} />
              </div>
              <label className="mt-3 block">
                <span className="sr-only">{t('verification.list.filterTitle')}</span>
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={fieldClass}>
                  <option value="">{t('verification.common.all')}</option>
                  {STATUSES.map((status) => <option key={status} value={status}>{t(`verification.status.${status}`)}</option>)}
                </select>
              </label>
              <div className="mt-3 max-h-[540px] space-y-2 overflow-y-auto pr-1">
                {loading ? <div className="flex justify-center py-10 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
                  : items.length === 0 ? <p className="rounded-sm border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-white/10">{t('verification.list.empty')}</p>
                    : items.map((item) => (
                      <button key={item.id} type="button" onClick={() => setSelectedId(item.id)}
                        className={`w-full rounded-sm border p-3 text-left transition ${item.id === selectedId
                          ? 'border-mint-300 bg-mint-50/70 dark:border-mint-500/40 dark:bg-mint-500/10'
                          : 'border-slate-200 bg-white hover:border-mint-200 hover:bg-slate-50/70 dark:border-white/10 dark:bg-white/5'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{item.nom}</p>
                          <StatusBadge status={item.statutValidation} small />
                        </div>
                        <p className="mt-1 truncate text-[11px] text-slate-600 dark:text-slate-300">
                          {t(`personnel.layout.poste.${item.typePersonnel}`, { defaultValue: item.typePersonnel })}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                          <span className="inline-flex items-center gap-1"><IdCard className="h-3 w-3" />{item.numeroOrdre || '—'}</span>
                          <span className="inline-flex items-center gap-1"><FileText className="h-3 w-3" />{item.documents}</span>
                          <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" />{formatDate(item.soumisAt ?? item.createdAt)}</span>
                        </div>
                      </button>
                    ))}
              </div>
            </SectionCard>
          </aside>
        ) : null}

        <div className="min-w-0 space-y-3">
          {!current ? (
            <div className="flex min-h-[380px] flex-col items-center justify-center rounded-sm border border-dashed border-slate-300 bg-white/60 p-10 text-center dark:border-white/10 dark:bg-white/5">
              <FileText className="h-8 w-8 text-slate-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-[#0F2C52] dark:text-white">{t('verification.review.noSelection')}</p>
            </div>
          ) : (
            <>
              <SectionCard
                title={current.nom}
                subtitle={current.email}
                icon={<UserRound className="h-4 w-4" aria-hidden="true" />}
                action={<div className="flex flex-wrap items-center gap-2">
                  <OrderBadge status={current.verificationOrdreStatut} />
                  <StatusBadge status={current.statutValidation} />
                </div>}>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0F2C52] to-[#1D5580] text-xs font-semibold text-white">{initials(current.nom)}</span>
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">{t('personnelVerification.common.personnel')}</p>
                      <p className="truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{current.nom}</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-slate-500">{t('personnelVerification.common.typePersonnel')}</p>
                    <p className="mt-1 truncate text-sm font-semibold text-[#0F2C52] dark:text-white">
                      {t(`personnel.layout.poste.${current.typePersonnel}`, { defaultValue: current.typePersonnel })}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-slate-500">{t('personnelVerification.common.numeroOrdre')}</p>
                    <p className="mt-1 text-sm font-semibold text-[#0F2C52] dark:text-white">{current.numeroOrdre || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-slate-500">{t('personnelVerification.common.soumisLe')}</p>
                    <p className="mt-1 text-sm font-semibold text-[#0F2C52] dark:text-white">{formatDate(current.soumisAt, true)}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-white/10 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5"><Mail className="h-4 w-4" />{current.email}</span>
                  {current.telephone ? <span className="inline-flex items-center gap-1.5"><Phone className="h-4 w-4" />{current.telephone}</span> : null}
                  {current.etablissement ? <span className="inline-flex items-center gap-1.5"><Building2 className="h-4 w-4" />{current.etablissement.nom}</span> : null}
                  {current.fonction ? <span className="inline-flex items-center gap-1.5"><UserRound className="h-4 w-4" />{current.fonction}</span> : null}
                  {detailLoading ? <span className="inline-flex items-center gap-1.5 text-sky-600"><Loader2 className="h-4 w-4 animate-spin" />…</span> : null}
                </div>
                {current.validationMotif ? (
                  <p className="mt-3 rounded-sm border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
                    <span className="font-semibold">{t('personnelVerification.common.motif')} : </span>{current.validationMotif}
                  </p>
                ) : null}
                {current.commentaireAdmin ? (
                  <p className="mt-2 rounded-sm border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                    <span className="font-semibold">{t('verification.review.comment')} : </span>{current.commentaireAdmin}
                  </p>
                ) : null}
              </SectionCard>

              <div className="grid gap-3 lg:grid-cols-2">
                <SectionCard title={t('verification.checks.title')} subtitle={t('verification.checks.hint')}
                  icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />} accent="mint">
                  <CheckList checks={current.controles} />
                  {!isReview && editable ? (
                    <button type="button" disabled={busy || !current.controles?.ok} onClick={() => void submitDossier()}
                      className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-[#0F8A6D] px-4 text-sm font-semibold text-white transition hover:bg-[#0c775e] disabled:opacity-50">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{t('personnelVerification.action.submit')}
                    </button>
                  ) : null}
                </SectionCard>

                <SectionCard title={t('personnelVerification.checks.title')} icon={<Building2 className="h-4 w-4" aria-hidden="true" />}>
                  <dl className="grid gap-3 sm:grid-cols-2">
                    {[
                      [t('personnelVerification.common.typePersonnel'), t(`personnel.layout.poste.${current.typePersonnel}`, { defaultValue: current.typePersonnel })],
                      [t('personnelVerification.common.fonction'), current.fonction || '—'],
                      [t('personnelVerification.common.etablissement'), current.etablissement?.nom || '—'],
                      [t('personnelVerification.common.registered'), formatDate(current.createdAt)],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-sm bg-slate-50 px-3 py-2 dark:bg-white/5">
                        <dt className="text-[11px] font-semibold text-slate-500">{label}</dt>
                        <dd className="mt-0.5 truncate text-sm font-medium text-slate-800 dark:text-white">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </SectionCard>
              </div>

              <SectionCard title={t('verification.docs.title')} subtitle={t('verification.docs.count_other', { count: current.documents?.length ?? 0 })}
                icon={<FileText className="h-4 w-4" aria-hidden="true" />}>
                {current.documents?.length ? (
                  <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {current.documents.map((doc) => (
                      <div key={doc.id} className={`rounded-sm border p-3 ${doc.statut === 'REJETE'
                        ? 'border-red-200 bg-red-50/50 dark:border-red-500/25 dark:bg-red-500/5'
                        : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/5'}`}>
                        <div className="flex items-start gap-2.5">
                          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm ${doc.statut === 'VALIDE' ? 'bg-emerald-500 text-white' : 'bg-[#0F2C52]/[0.07] text-[#0F2C52] dark:bg-white/10 dark:text-mint-300'}`}>
                            <FileText className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-800 dark:text-white">{t(`personnelVerification.docTypes.${doc.type}`, { defaultValue: doc.type })}</p>
                            <p className="truncate text-[11px] text-slate-500" title={doc.titre || ''}>{doc.titre || doc.nom || '—'}</p>
                            <p className="mt-0.5 text-[10px] text-slate-400">{formatDate(doc.creeLe)}</p>
                          </div>
                        </div>
                        {doc.motif ? <p className="mt-2 rounded-sm bg-red-100/70 px-2 py-1 text-[11px] text-red-700 dark:bg-red-500/10 dark:text-red-300">{doc.motif}</p> : null}
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 dark:border-white/10">
                          <button type="button" onClick={() => setPreviewDoc(doc)}
                            className="inline-flex min-h-7 items-center gap-1.5 rounded-sm border border-slate-200 px-2 text-[11px] font-semibold text-slate-600 transition hover:border-mint-300 hover:text-emerald-700 dark:border-white/10 dark:text-slate-300">
                            <Eye className="h-3 w-3" />{t('verification.docs.preview')}
                          </button>
                          <button type="button" onClick={() => void downloadDocument(doc)}
                            className="inline-flex min-h-7 items-center gap-1.5 rounded-sm border border-slate-200 px-2 text-[11px] font-semibold text-slate-600 transition hover:border-mint-300 hover:text-emerald-700 dark:border-white/10 dark:text-slate-300">
                            <Download className="h-3 w-3" />{t('verification.docs.download')}
                          </button>
                          {isReview && doc.statut !== 'VALIDE' ? (
                            <div className="ml-auto flex gap-1">
                              <button type="button" disabled={busy} onClick={() => { setConfirmDoc({ id: doc.id, decision: 'VALIDE' }); setDocMotif('') }}
                                className="flex h-7 w-7 items-center justify-center rounded-sm border border-emerald-200 text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50">
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" disabled={busy} onClick={() => { setConfirmDoc({ id: doc.id, decision: 'REJETE' }); setDocMotif('') }}
                                className="flex h-7 w-7 items-center justify-center rounded-sm border border-red-200 text-red-600 transition hover:bg-red-50 disabled:opacity-50">
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : null}
                          {!isReview && editable ? (
                            <button type="button" disabled={busy} onClick={() => void removeDocument(doc.id)}
                              className="ml-auto flex h-7 w-7 items-center justify-center rounded-sm text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-sm border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-white/10">{t('verification.docs.empty')}</p>
                )}
                {editable ? (
                  <div className="mt-5 border-t border-slate-100 pt-5 dark:border-white/10">
                    <DocumentDropzone
                      existingTypes={(current.documents ?? []).map((doc) => doc.type)}
                      types={DOC_TYPES}
                      requiredTypes={['DIPLOME', 'CARMED']}
                      maxBytes={3_145_728}
                      onUpload={uploadDocument}
                      onUploaded={refresh}
                    />
                  </div>
                ) : null}
              </SectionCard>

              {isReview ? (
                <div className="grid gap-3 lg:grid-cols-2">
                  <SectionCard title={t('verification.review.registerTitle')} subtitle={t('verification.review.registerHint')}
                    icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />} accent="mint">
                    {current.verificationOrdreAt ? (
                      <p className="mb-3 flex items-start gap-2 rounded-sm border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                        {t('personnelVerification.review.registerDone', { date: formatDate(current.verificationOrdreAt, true), who: current.verificationOrdreReference || '—' })}
                      </p>
                    ) : null}
                    <FieldLabel>{t('verification.review.registerResult')}</FieldLabel>
                    <div className="grid grid-cols-3 gap-1.5">
                      {ORDER_RESULTS.map((result) => (
                        <button key={result} type="button" onClick={() => setRegisterResult(result)}
                          className={`min-h-9 rounded-sm border px-1.5 text-[11px] font-semibold transition ${registerResult === result
                            ? 'border-[#0F2C52] bg-[#0F2C52] text-white dark:border-mint-400 dark:bg-mint-500/20 dark:text-mint-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-mint-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'}`}>
                          {t(`verification.orderStatus.${result}`)}
                        </button>
                      ))}
                    </div>
                    <div className="mt-3">
                      <FieldLabel>{t('verification.review.reference')}</FieldLabel>
                      <input value={registerReference} onChange={(event) => setRegisterReference(event.target.value)} placeholder={t('verification.review.referencePlaceholder')} className={fieldClass} />
                    </div>
                    <button type="button" disabled={busy} onClick={() => void recordRegister()}
                      className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm border border-[#0F2C52] px-4 text-sm font-semibold text-[#0F2C52] transition hover:bg-[#0F2C52] hover:text-white disabled:opacity-50 dark:border-mint-400 dark:text-mint-200">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}{t('verification.review.registerSave')}
                    </button>
                  </SectionCard>

                  <SectionCard title={t('verification.review.decisionTitle')} subtitle={t('personnelVerification.review.decisionHint')}
                    icon={<BadgeCheck className="h-4 w-4" aria-hidden="true" />} accent="amber">
                    <FieldLabel>{t('verification.review.decisionLabel')}</FieldLabel>
                    <div className="grid grid-cols-2 gap-1.5">
                      {DECISIONS.map((item) => (
                        <button key={item} type="button" onClick={() => setDecision(item)}
                          className={`min-h-9 rounded-sm border px-2 text-[11px] font-semibold transition ${decision === item
                            ? 'border-[#0F2C52] bg-[#0F2C52] text-white dark:border-mint-400 dark:bg-mint-500/20 dark:text-mint-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-mint-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'}`}>
                          {t(`verification.status.${item}`)}
                        </button>
                      ))}
                    </div>
                    <div className="mt-3 space-y-3">
                      <div>
                        <FieldLabel>{t('verification.review.motif')}</FieldLabel>
                        <textarea value={motif} onChange={(event) => setMotif(event.target.value)} rows={2} placeholder={t('verification.review.motifPlaceholder')} className="w-full resize-none rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                      </div>
                      <div>
                        <FieldLabel>{t('verification.review.comment')}</FieldLabel>
                        <textarea value={commentaire} onChange={(event) => setCommentaire(event.target.value)} rows={2} placeholder={t('verification.review.commentPlaceholder')} className="w-full resize-none rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                      </div>
                    </div>
                    {decision === 'VALIDE' && !current.controles?.ok ? (
                      <p className="mt-3 flex items-start gap-1.5 rounded-sm bg-amber-50 px-2.5 py-2 text-[11px] leading-4 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{t('personnelVerification.review.validateBlocked')}
                      </p>
                    ) : null}
                    <button type="button" disabled={busy || (decision === 'VALIDE' && !current.controles?.ok) || (['REJETE', 'EN_REVUE'].includes(decision) && !motif.trim())}
                      onClick={() => setConfirmDecision(true)}
                      className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-[#0F8A6D] px-4 text-sm font-semibold text-white transition hover:bg-[#0c775e] disabled:cursor-not-allowed disabled:opacity-50">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{t('verification.review.decide')}
                    </button>
                  </SectionCard>
                </div>
              ) : null}

              <SectionCard title={t('verification.review.dossierHistory')} icon={<History className="h-4 w-4" aria-hidden="true" />}>
                <Timeline events={current.evenements} />
              </SectionCard>
            </>
          )}
        </div>
      </div>

      <DocumentPreviewModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        src={previewDoc?.url ?? null}
        fileName={previewDoc?.titre || previewDoc?.nom || null}
        title={previewDoc ? t(`personnelVerification.docTypes.${previewDoc.type}`, { defaultValue: previewDoc.type }) : undefined}
      />

      {confirmDecision ? (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#06182c]/60 p-4 backdrop-blur-sm" onClick={() => setConfirmDecision(false)}>
          <div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-sm border border-slate-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-slate-900" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-sm bg-[#0F2C52]/[0.07] text-[#0F2C52] dark:bg-white/10 dark:text-mint-300"><BadgeCheck className="h-5 w-5" /></span>
                <div>
                  <p className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t(`verification.status.${decision}`)}</p>
                  <p className="text-xs text-slate-500">{current?.nom}</p>
                </div>
              </div>
              <button type="button" onClick={() => setConfirmDecision(false)} aria-label={t('verification.action.close')}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            {motif ? <p className="mt-3 rounded-sm bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">{motif}</p> : null}
            <div className="mt-5 flex gap-2">
              <button type="button" disabled={busy} onClick={() => void applyDecision()}
                className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-sm bg-[#0F8A6D] px-4 text-sm font-semibold text-white transition hover:bg-[#0c775e] disabled:opacity-50">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{t('verification.review.decide')}
              </button>
              <button type="button" onClick={() => setConfirmDecision(false)}
                className="inline-flex min-h-10 items-center justify-center rounded-sm border border-slate-200 px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-300">
                {t('verification.action.cancel')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmDoc ? (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#06182c]/60 p-4 backdrop-blur-sm" onClick={() => setConfirmDoc(null)}>
          <div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-sm border border-slate-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-slate-900" onClick={(event) => event.stopPropagation()}>
            <p className="text-sm font-semibold text-[#0F2C52] dark:text-white">
              {t(`verification.status.${confirmDoc.decision}`)} · {t('verification.docs.title')}
            </p>
            {confirmDoc.decision === 'REJETE' ? (
              <textarea value={docMotif} onChange={(event) => setDocMotif(event.target.value)} rows={3} placeholder={t('verification.review.motifPlaceholder')} className="mt-3 w-full resize-none rounded-sm border border-slate-200 px-3 py-2 text-sm outline-none dark:border-white/10 dark:bg-white/5 dark:text-white" />
            ) : null}
            <div className="mt-5 flex gap-2">
              <button type="button" disabled={busy || (confirmDoc.decision === 'REJETE' && !docMotif.trim())} onClick={() => void applyDocDecision()}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm bg-[#0F8A6D] px-4 text-sm font-semibold text-white transition hover:bg-[#0c775e] disabled:opacity-50">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{t('verification.review.decide')}
              </button>
              <button type="button" onClick={() => setConfirmDoc(null)} className="inline-flex min-h-10 items-center justify-center rounded-sm border border-slate-200 px-4 text-sm font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">
                {t('verification.action.cancel')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
