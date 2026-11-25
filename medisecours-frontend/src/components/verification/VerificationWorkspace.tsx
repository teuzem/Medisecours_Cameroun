'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle, ArrowLeft, BadgeCheck, Building2, CalendarDays, Check, CheckCircle2,
  ClipboardCheck, Download, ExternalLink, Eye, FileCheck2, FileText, Fingerprint, History,
  IdCard, Loader2, Mail, Phone, Plus, RefreshCw, Search, Send, ShieldCheck,
  Trash2, UserRound, X, XCircle,
} from 'lucide-react'
import api from '@/api/axios'
import DocumentPreviewModal from '@/components/documents/DocumentPreviewModal'
import CatalogueSelect from '@/components/ui/CatalogueSelect'
import { useMedicalCatalogue } from '@/hooks/useMedicalCatalogue'
import DocumentDropzone from './DocumentDropzone'
import {
  CheckList, FieldLabel, OrderBadge, SectionCard, StatTile, StatusBadge, Timeline,
  fieldClass, formatDate, formatSize,
} from './ui'
import {
  DOCUMENT_TYPES, STATUSES, type Accreditation, type AccreditationDocument,
  type ContextResponse, type DetailResponse, type ListResponse, type VerificationContext,
  type VerificationRole,
} from './types'

const ORDER_RESULTS = ['VERIFIE', 'INTROUVABLE', 'NON_VERIFIE'] as const
const DECISIONS = ['VALIDE', 'REJETE', 'EN_REVUE', 'SUSPENDU'] as const
const DECISION_ICONS: Record<string, typeof Check> = {
  VALIDE: CheckCircle2, REJETE: XCircle, EN_REVUE: RefreshCw, SUSPENDU: ShieldCheck,
}
const DECISION_CONFIRM: Record<string, string> = {
  VALIDE: 'verification.review.approve', REJETE: 'verification.review.reject',
  EN_REVUE: 'verification.review.requestInfo', SUSPENDU: 'verification.review.suspend',
}

function errorText(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data
  return String(data?.error ?? data?.message ?? data?.detail ?? fallback)
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?'
}

export default function VerificationWorkspace({ role }: { role: VerificationRole }) {
  const { t } = useTranslation()
  const { specialities } = useMedicalCatalogue()
  const review = role !== 'medecin'

  const [items, setItems] = useState<Accreditation[]>([])
  const [comptes, setComptes] = useState<Record<string, number>>({})
  const [centreNom, setCentreNom] = useState<string | null>(null)
  const [validatedSpecialties, setValidatedSpecialties] = useState<string[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [detail, setDetail] = useState<DetailResponse | null>(null)
  const [doctorContext, setDoctorContext] = useState<ContextResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [creating, setCreating] = useState(false)
  const [newSpecialty, setNewSpecialty] = useState('')
  const [newNumber, setNewNumber] = useState('')
  const [newAttestation, setNewAttestation] = useState('DEFINITIVE')
  const [newIssued, setNewIssued] = useState('')
  const [newExpires, setNewExpires] = useState('')
  const [editing, setEditing] = useState(false)

  const [registerResult, setRegisterResult] = useState<string>('VERIFIE')
  const [registerReference, setRegisterReference] = useState('')
  const [decision, setDecision] = useState<string>('VALIDE')
  const [motif, setMotif] = useState('')
  const [commentaire, setCommentaire] = useState('')
  const [confirmDecision, setConfirmDecision] = useState(false)

  const [previewDoc, setPreviewDoc] = useState<AccreditationDocument | null>(null)

  const listUrl = role === 'medecin' ? '/api/medecin/accreditations'
    : role === 'admin' ? '/api/admin/accreditations' : '/api/etablissement/accreditations'
  const detailUrl = role === 'admin' ? '/api/admin/accreditations'
    : role === 'etablissement' ? '/api/etablissement/accreditations' : null

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 260)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const deepLink = Number(params.get('dossier'))
    if (Number.isFinite(deepLink) && deepLink > 0) setSelectedId(deepLink)
  }, [])

  const loadList = useCallback(async () => {
    setLoading(true)
    try {
      const [{ data }, contextData] = await Promise.all([
        api.get<ListResponse>(listUrl, {
          params: role === 'medecin' ? undefined : { q: debouncedQuery || undefined, statut: statusFilter || undefined },
        }),
        role === 'medecin' ? api.get<ContextResponse>('/api/medecin/contexte') : Promise.resolve(null),
      ])
      const rows = Array.isArray(data?.accreditations) ? data.accreditations : []
      setItems(rows)
      setComptes(data?.comptes ?? {})
      setCentreNom(data?.centreNom ?? null)
      setValidatedSpecialties(data?.specialites ?? [])
      if (contextData?.data) setDoctorContext(contextData.data)
      setSelectedId((current) => (current && rows.some((row) => row.id === current) ? current : rows[0]?.id ?? null))
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.loadError')) })
    } finally {
      setLoading(false)
    }
  }, [listUrl, role, debouncedQuery, statusFilter, t])

  useEffect(() => { void loadList() }, [loadList, reloadKey])

  const loadDetail = useCallback(async (id: number) => {
    if (!detailUrl) return
    setDetailLoading(true)
    try {
      const { data } = await api.get<DetailResponse>(`${detailUrl}/${id}`)
      setDetail(data)
      const orderStatus = data.accreditation?.verificationOrdreStatut
      setRegisterResult(ORDER_RESULTS.includes(orderStatus as (typeof ORDER_RESULTS)[number]) ? orderStatus! : 'VERIFIE')
      setRegisterReference(data.accreditation?.verificationOrdreReference ?? '')
      setMotif(data.accreditation?.motifRejet ?? '')
      setCommentaire(data.accreditation?.commentaireAdmin ?? '')
      setDecision('VALIDE')
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.loadError')) })
    } finally {
      setDetailLoading(false)
    }
  }, [detailUrl, t])

  useEffect(() => {
    if (selectedId === null) { setDetail(null); return }
    if (detailUrl) void loadDetail(selectedId)
    else setDetail(null)
  }, [selectedId, detailUrl, loadDetail, reloadKey])

  const selected = useMemo(() => detail?.accreditation ?? items.find((item) => item.id === selectedId) ?? null, [detail, items, selectedId])
  const medecin = detail?.medecin ?? selected?.medecin ?? (role === 'medecin' && selected ? {
    id: '', nom: selected.specialite, email: '', telephone: '', numeroOrdre: selected.numeroOrdre ?? null,
    specialites: validatedSpecialties,
  } : null)
  const editable = role === 'medecin' && ['BROUILLON', 'REJETE', 'EN_REVUE'].includes(selected?.statut ?? '')

  const context: VerificationContext | null = detail?.contexte ?? (doctorContext ? {
    specialites: doctorContext.specialites ?? [],
    specialite: null,
    numeroOrdre: null,
    etablissementActifId: doctorContext.etablissementActifId,
    dossiers: items.map((item) => ({
      id: item.id, specialite: item.specialite, statut: item.statut,
      numeroOrdre: item.numeroOrdre ?? null,
      verificationOrdreStatut: item.verificationOrdreStatut,
      soumisAt: item.soumisAt, documents: item.documents?.length ?? 0,
    })),
    structures: (doctorContext.etablissements ?? []).map((entry) => ({
      id: entry.id, statut: 'ACCEPTEE', fonction: entry.fonction, salle: null, teleconsultation: false,
      etablissementId: entry.etablissementId, etablissementNom: entry.nom,
      etablissementVille: entry.ville, actif: entry.etablissementId === doctorContext.etablissementActifId,
    })),
    comptes,
  } : null)

  const stats = useMemo(() => ({
    total: comptes ? Object.values(comptes).reduce((sum, value) => sum + value, 0) : items.length,
    Soumis: comptes.SOUMIS ?? 0,
    EnRevue: comptes.EN_REVUE ?? 0,
    Valides: comptes.VALIDE ?? 0,
    Alertes: (comptes.REJETE ?? 0) + (comptes.SUSPENDU ?? 0),
  }), [comptes, items.length])

  const refresh = () => setReloadKey((key) => key + 1)

  const createFile = async () => {
    if (!newSpecialty.trim()) return
    setBusy(true)
    try {
      await api.post('/api/medecin/accreditations', {
        specialite: newSpecialty,
        numeroOrdre: newNumber || null,
        typeAttestation: newAttestation,
        dateDelivrance: newIssued || null,
        dateExpiration: newExpires || null,
      })
      setMessage({ ok: true, text: t('verification.toast.created') })
      setCreating(false)
      setNewSpecialty(''); setNewNumber(''); setNewIssued(''); setNewExpires(''); setNewAttestation('DEFINITIVE')
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const saveFile = async () => {
    if (!selected || !medecin) return
    setBusy(true)
    try {
      await api.patch(`/api/medecin/accreditations/${selected.id}`, {
        numeroOrdre: medecin.numeroOrdre ?? null,
        typeAttestation: selected.typeAttestation ?? 'DEFINITIVE',
        dateDelivrance: selected.dateDelivrance ?? null,
        dateExpiration: selected.dateExpiration ?? null,
      })
      setMessage({ ok: true, text: t('verification.toast.updated') })
      setEditing(false)
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const uploadDocument = async (file: File, type: string, onProgress: (percent: number) => void) => {
    if (!selected) return
    const form = new FormData()
    form.append('type', type)
    form.append('file', file)
    await api.post(`/api/medecin/accreditations/${selected.id}/documents`, form, {
      onUploadProgress: (event) => {
        if (event.total) onProgress(Math.round((event.loaded * 100) / event.total))
      },
    })
    setMessage({ ok: true, text: t('verification.toast.uploaded') })
    refresh()
  }

  const removeDocument = async (id: number) => {
    setBusy(true)
    try {
      await api.delete(`/api/medecin/accreditations/documents/${id}`)
      setMessage({ ok: true, text: t('verification.toast.deleted') })
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const submitFile = async () => {
    if (!selected) return
    setBusy(true)
    try {
      await api.post(`/api/medecin/accreditations/${selected.id}/submit`)
      setMessage({ ok: true, text: t('verification.toast.submitted') })
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const switchFacility = async (affiliationId: number) => {
    setBusy(true)
    try {
      await api.patch(`/api/medecin/affiliations/${affiliationId}/actif`)
      setMessage({ ok: true, text: t('verification.toast.updated') })
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const recordRegister = async () => {
    if (!selected || !detailUrl) return
    setBusy(true)
    try {
      await api.post(`${detailUrl}/${selected.id}/onmc`, { resultat: registerResult, reference: registerReference || null })
      setMessage({ ok: true, text: t('verification.toast.checked') })
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const applyDecision = async () => {
    if (!selected || !detailUrl) return
    setBusy(true)
    try {
      await api.post(`${detailUrl}/${selected.id}/decision`, {
        decision, motif: motif || null, commentaire: commentaire || null,
      })
      setMessage({ ok: true, text: t('verification.toast.decided') })
      setConfirmDecision(false)
      refresh()
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    } finally {
      setBusy(false)
    }
  }

  const downloadDocument = async (doc: AccreditationDocument) => {
    try {
      const { data } = await api.get(doc.url, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([data], { type: doc.mime || 'application/octet-stream' }))
      const link = document.createElement('a')
      link.href = url
      link.download = doc.nom
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t('verification.toast.actionError')) })
    }
  }

  const dashboardHref = role === 'medecin' ? '/medecin' : role === 'admin' ? '/admin' : '/espace-etablissement'

  return (
    <div className="w-full space-y-3 p-0">
      <section className="relative overflow-hidden rounded-none bg-gradient-to-br from-[#0F2C52] via-[#123B63] to-[#0F2C52] px-4 py-5 text-white shadow-none sm:px-6">
        <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-mint-400/15 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-sky-400/10 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-3xl space-y-4">
            <Link href={dashboardHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/80 transition hover:text-white">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />{t('verification.action.backDashboard')}
            </Link>
            <div className="flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-white/15 bg-white/10 text-mint-300 backdrop-blur-sm">
                <BadgeCheck className="h-7 w-7" aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t(`verification.title.${role}`)}</h1>
                <p className="mt-1 text-sm leading-6 text-white/85 sm:text-base">{t(`verification.subtitle.${role}`)}</p>
              </div>
            </div>
            <p className="text-sm leading-6 text-white/80 sm:text-base">{t(`verification.intro.${role}`)}</p>
            {centreNom ? (
              <p className="inline-flex items-center gap-2 rounded-sm border border-white/15 bg-white/[0.07] px-3 py-1.5 text-sm font-medium text-white/90">
                <Building2 className="h-4 w-4 text-mint-300" aria-hidden="true" />{centreNom}
              </p>
            ) : null}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[420px] sm:grid-cols-5">
            <StatTile label={t('verification.common.total')} value={stats.total} tone="navy" />
            <StatTile label={t('verification.status.SOUMIS')} value={stats.Soumis} tone="amber" />
            <StatTile label={t('verification.status.EN_REVUE')} value={stats.EnRevue} tone="sky" />
            <StatTile label={t('verification.status.VALIDE')} value={stats.Valides} tone="mint" />
            <StatTile label={t('verification.common.alerts')} value={stats.Alertes} tone="red" />
          </div>
        </div>
      </section>

      {message ? (
        <div className={`flex items-start justify-between gap-3 rounded-sm border px-4 py-3 text-xs font-medium ${message.ok
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
          : 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300'}`}>
          <span className="flex items-start gap-2">
            {message.ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
            {message.text}
          </span>
          <button type="button" onClick={() => setMessage(null)} aria-label={t('verification.action.close')}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="grid items-start gap-3 xl:grid-cols-[380px_minmax(0,1fr)]">
        <aside className="space-y-3 xl:sticky xl:top-4">
          <SectionCard
            title={t('verification.list.title')}
            subtitle={t('verification.list.count_other', { count: items.length })}
            icon={<ClipboardCheck className="h-4 w-4" aria-hidden="true" />}
            action={<button type="button" onClick={refresh} aria-label={t('verification.action.refresh')}
              className="flex h-8 w-8 items-center justify-center rounded-sm border border-slate-200 text-slate-500 transition hover:border-mint-300 hover:text-[#0F2C52] dark:border-white/10 dark:hover:text-white">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input value={query} onChange={(event) => setQuery(event.target.value)}
                placeholder={t('verification.list.searchPlaceholder')}
                className={`${fieldClass} pl-9`} />
            </div>
            <label className="mt-3 block">
              <span className="sr-only">{t('verification.list.filterTitle')}</span>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={fieldClass}>
                <option value="">{t('verification.common.all')}</option>
                {STATUSES.map((status) => <option key={status} value={status}>{t(`verification.status.${status}`)}</option>)}
              </select>
            </label>

            <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto pr-1">
              {loading ? (
                <div className="flex items-center justify-center py-10 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /></div>
              ) : items.length === 0 ? (
                <p className="rounded-sm border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-white/10">
                  {t('verification.list.empty')}
                </p>
              ) : items.map((item) => {
                const active = item.id === selectedId
                return (
                  <button key={item.id} type="button" onClick={() => setSelectedId(item.id)}
                    className={`w-full rounded-sm border p-3 text-left transition ${active
                      ? 'border-mint-300 bg-mint-50/70 shadow-[0_8px_24px_-16px_rgba(15,138,109,0.8)] dark:border-mint-500/40 dark:bg-mint-500/10'
                      : 'border-slate-200 bg-white hover:border-mint-200 hover:bg-slate-50/70 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 truncate text-[13px] font-semibold text-[#0F2C52] dark:text-white">{item.specialite}</p>
                      <StatusBadge status={item.statut} small />
                    </div>
                    {review && item.medecin ? (
                      <p className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                        <UserRound className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />{item.medecin.nom}
                      </p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                      <span className="inline-flex items-center gap-1"><IdCard className="h-3 w-3" aria-hidden="true" />{item.numeroOrdre || '—'}</span>
                      <span className="inline-flex items-center gap-1"><FileText className="h-3 w-3" aria-hidden="true" />{item.documents?.length ?? 0}</span>
                      <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" aria-hidden="true" />{formatDate(item.soumisAt ?? item.createdAt)}</span>
                    </div>
                  </button>
                )
              })}
            </div>

            {role === 'medecin' ? (
              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-white/10">
                {!creating ? (
                  <button type="button" onClick={() => setCreating(true)}
                    className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm border border-dashed border-mint-400 bg-mint-50/50 px-3 text-xs font-semibold text-emerald-800 transition hover:bg-mint-100 dark:border-mint-500/40 dark:bg-mint-500/10 dark:text-mint-200">
                    <Plus className="h-4 w-4" aria-hidden="true" />{t('verification.medecin.createTitle')}
                  </button>
                ) : (
                  <div className="space-y-3 rounded-sm border border-slate-200 bg-slate-50/60 p-3 dark:border-white/10 dark:bg-white/5">
                    <div>
                      <FieldLabel>{t('verification.medecin.specialtyLabel')}</FieldLabel>
                      <CatalogueSelect value={newSpecialty} onChange={setNewSpecialty} options={specialities} placeholder={t('verification.docs.selectType')} />
                    </div>
                    <div>
                      <FieldLabel>{t('verification.medecin.numberLabel')}</FieldLabel>
                      <input value={newNumber} onChange={(event) => setNewNumber(event.target.value)} className={fieldClass} placeholder="1234/2024" />
                      <p className="mt-1 text-[10px] leading-4 text-slate-400">{t('verification.medecin.numberHint')}</p>
                    </div>
                    <div>
                      <FieldLabel>{t('verification.medecin.typeLabel')}</FieldLabel>
                      <select value={newAttestation} onChange={(event) => setNewAttestation(event.target.value)} className={fieldClass}>
                        <option value="DEFINITIVE">{t('verification.medecin.definitive')}</option>
                        <option value="PROVISOIRE">{t('verification.medecin.provisional')}</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <FieldLabel>{t('verification.medecin.issuedLabel')}</FieldLabel>
                        <input type="date" value={newIssued} onChange={(event) => setNewIssued(event.target.value)} className={fieldClass} />
                      </div>
                      <div>
                        <FieldLabel>{t('verification.medecin.expiresLabel')}</FieldLabel>
                        <input type="date" value={newExpires} onChange={(event) => setNewExpires(event.target.value)} className={fieldClass} />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy || !newSpecialty.trim()} onClick={() => void createFile()}
                        className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-sm bg-[#0F2C52] px-3 text-[11px] font-semibold text-white transition hover:bg-[#0a2444] disabled:opacity-50">
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}{t('verification.action.create')}
                      </button>
                      <button type="button" onClick={() => setCreating(false)}
                        className="inline-flex min-h-9 items-center justify-center rounded-sm border border-slate-200 px-3 text-[11px] font-semibold text-slate-600 transition hover:bg-white dark:border-white/10 dark:text-slate-300">
                        {t('verification.action.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </SectionCard>
        </aside>

        <div className="min-w-0 space-y-3">
          {!selected ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-white/60 p-10 text-center dark:border-white/10 dark:bg-white/5">
              <span className="flex h-14 w-14 items-center justify-center rounded-md bg-[#0F2C52]/[0.06] text-[#0F2C52] dark:bg-white/10 dark:text-mint-300">
                <FileCheck2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="mt-4 text-sm font-semibold text-[#0F2C52] dark:text-white">{t('verification.review.noSelection')}</p>
            </div>
          ) : (
            <>
              <SectionCard
                title={review ? `${selected.specialite} · ${medecin?.nom ?? ''}` : selected.specialite}
                subtitle={review ? medecin?.email : t('verification.medecin.editableHint')}
                icon={<IdCard className="h-4 w-4" aria-hidden="true" />}
                action={<div className="flex flex-wrap items-center gap-2">
                  <OrderBadge status={selected.verificationOrdreStatut} />
                  <StatusBadge status={selected.statut} />
                </div>}
              >
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0F2C52] to-[#1D5580] text-xs font-semibold text-white">
                      {initials(medecin?.nom ?? selected.specialite)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wide text-slate-400">{t(role === 'medecin' ? 'verification.common.specialty' : 'verification.common.doctor')}</p>
                      <p className="truncate text-xs font-semibold text-[#0F2C52] dark:text-white">{medecin?.nom ?? t('verification.common.noData')}</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-slate-400">{t('verification.common.number')}</p>
                    {editing ? (
                      <input value={medecin?.numeroOrdre ?? ''} onChange={(event) => setDetail((current) => current ? {
                        ...current, medecin: { ...current.medecin, numeroOrdre: event.target.value },
                      } : current)} className="mt-1 h-9 w-full rounded-sm border border-slate-200 px-2 text-xs dark:border-white/10 dark:bg-white/5 dark:text-white" />
                    ) : (
                      <p className="mt-1 truncate text-xs font-semibold text-[#0F2C52] dark:text-white">{selected.numeroOrdre || '—'}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-slate-400">{t('verification.medecin.typeLabel')}</p>
                    {editing ? (
                      <select value={selected.typeAttestation ?? 'DEFINITIVE'}
                        onChange={(event) => setDetail((current) => current ? {
                          ...current, accreditation: { ...current.accreditation, typeAttestation: event.target.value },
                        } : current)}
                        className="mt-1 h-9 w-full rounded-sm border border-slate-200 px-2 text-xs dark:border-white/10 dark:bg-white/5 dark:text-white">
                        <option value="DEFINITIVE">{t('verification.medecin.definitive')}</option>
                        <option value="PROVISOIRE">{t('verification.medecin.provisional')}</option>
                      </select>
                    ) : (
                      <p className="mt-1 text-xs font-semibold text-[#0F2C52] dark:text-white">
                        {t(`verification.medecin.${(selected.typeAttestation ?? 'DEFINITIVE').toLowerCase()}`, { defaultValue: selected.typeAttestation })}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-slate-400">{t('verification.common.submittedAt')}</p>
                    <p className="mt-1 text-xs font-semibold text-[#0F2C52] dark:text-white">{formatDate(selected.soumisAt, true)}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-white/10">
                  {medecin?.email ? <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" aria-hidden="true" />{medecin.email}</span> : null}
                  {medecin?.telephone ? <span className="inline-flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{medecin.telephone}</span> : null}
                  {selected.dateDelivrance ? <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />{t('verification.medecin.issuedLabel')} : {formatDate(selected.dateDelivrance)}</span> : null}
                  {selected.dateExpiration ? <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />{t('verification.medecin.expiresLabel')} : {formatDate(selected.dateExpiration)}</span> : null}
                  {detailLoading ? <span className="inline-flex items-center gap-1.5 text-sky-600"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />…</span> : null}
                </div>
                {selected.motifRejet ? (
                  <div className="mt-3 rounded-sm border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
                    <span className="font-semibold">{t('verification.review.motif')} : </span>{selected.motifRejet}
                  </div>
                ) : null}
                {selected.commentaireAdmin ? (
                  <div className="mt-2 rounded-sm border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                    <span className="font-semibold">{t('verification.review.comment')} : </span>{selected.commentaireAdmin}
                  </div>
                ) : null}
                {editing ? (
                  <button type="button" disabled={busy} onClick={() => void saveFile()}
                    className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-sm bg-[#0F2C52] px-4 text-[11px] font-semibold text-white transition hover:bg-[#0a2444] disabled:opacity-50">
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{t('verification.action.save')}
                  </button>
                ) : null}
              </SectionCard>

              <div className="grid gap-3 lg:grid-cols-2">
                <SectionCard title={t('verification.checks.title')} subtitle={t('verification.checks.hint')}
                  icon={<Fingerprint className="h-4 w-4" aria-hidden="true" />} accent="mint">
                  <CheckList checks={selected.controles} />
                  {role === 'medecin' ? (
                    <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 dark:border-white/10">
                      {!editable ? (
                        <p className="rounded-sm bg-slate-50 px-3 py-2.5 text-[11px] text-slate-500 dark:bg-white/5 dark:text-slate-400">
                          {t('verification.medecin.lockedHint')}
                        </p>
                      ) : (
                        <div className="rounded-sm border border-mint-200 bg-mint-50/50 p-3 dark:border-mint-500/25 dark:bg-mint-500/10">
                          <p className="text-xs font-semibold text-emerald-800 dark:text-mint-200">{t('verification.medecin.submitTitle')}</p>
                          <p className="mt-1 text-[11px] leading-4 text-emerald-800/75 dark:text-mint-200/70">{t('verification.medecin.submitHint')}</p>
                          <button type="button" disabled={busy || !selected.controles?.ok} onClick={() => void submitFile()}
                            className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-sm bg-[#0F8A6D] px-4 text-[11px] font-semibold text-white transition hover:bg-[#0c775e] disabled:opacity-50">
                            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}{t('verification.action.submit')}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : null}
                </SectionCard>

                <SectionCard title={t('verification.context.title')} subtitle={t('verification.context.hint')}
                  icon={<Building2 className="h-4 w-4" aria-hidden="true" />}>
                  <p className="mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">{t('verification.context.validatedSpecialties')}</p>
                  {context?.specialites?.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {context.specialites.map((specialty) => (
                        <span key={specialty} className="inline-flex items-center gap-1 rounded-sm border border-mint-200 bg-mint-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800 dark:border-mint-500/25 dark:bg-mint-500/10 dark:text-mint-200">
                          <Check className="h-3 w-3" aria-hidden="true" />{specialty}
                        </span>
                      ))}
                    </div>
                  ) : <p className="text-[11px] text-slate-400">{t('verification.context.noSpecialties')}</p>}

                  <div className="mt-4 border-t border-slate-100 pt-3 dark:border-white/10">
                    <p className="mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">{t('verification.context.structures')}</p>
                    {context?.structures?.length ? (
                      <div className="space-y-1.5">
                        {context.structures.slice(0, 6).map((structure) => (
                          <div key={structure.id} className="flex items-center justify-between gap-2 rounded-sm bg-slate-50 px-2.5 py-2 dark:bg-white/5">
                            <div className="min-w-0">
                              <p className="truncate text-[11px] font-semibold text-slate-800 dark:text-white">{structure.etablissementNom ?? '—'}</p>
                              <p className="truncate text-[10px] text-slate-500">
                                {[structure.fonction, structure.etablissementVille, structure.statut].filter(Boolean).join(' · ')}
                              </p>
                            </div>
                            {structure.actif ? (
                              <span className="shrink-0 rounded-sm bg-emerald-500/15 px-2 py-0.5 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                                {t('verification.common.active')}
                              </span>
                            ) : role === 'medecin' && structure.statut === 'ACCEPTEE' ? (
                              <button type="button" disabled={busy} onClick={() => void switchFacility(structure.id)}
                                className="shrink-0 rounded-sm border border-slate-200 px-2 py-0.5 text-[9px] font-semibold text-slate-600 transition hover:border-mint-300 hover:text-emerald-700 disabled:opacity-50 dark:border-white/10 dark:text-slate-300">
                                {t('verification.action.switchActive')}
                              </button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : <p className="text-[11px] text-slate-400">{t('verification.context.noStructures')}</p>}
                    {role === 'medecin' ? <p className="mt-2 text-[10px] leading-4 text-slate-400">{t('verification.context.switchHint')}</p> : null}
                  </div>

                  {review && context?.dossiers?.length ? (
                    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-white/10">
                      <p className="mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">{t('verification.context.allDossiers')}</p>
                      <div className="space-y-1.5">
                        {context.dossiers.map((dossier) => (
                          <button key={dossier.id} type="button" disabled={dossier.id === selected.id}
                            onClick={() => setSelectedId(dossier.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-2 text-left text-[11px] transition ${dossier.id === selected.id
                              ? 'bg-[#0F2C52] text-white' : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'}`}>
                            <span className="min-w-0 truncate font-medium">{dossier.specialite}</span>
                            <span className="shrink-0 text-[9px] opacity-80">{t(`verification.status.${dossier.statut}`)} · {dossier.documents}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </SectionCard>
              </div>

              <SectionCard
                title={t('verification.docs.title')}
                subtitle={t('verification.docs.count_other', { count: selected.documents?.length ?? 0 })}
                icon={<FileCheck2 className="h-4 w-4" aria-hidden="true" />}
              >
                {selected.documents?.length ? (
                  <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {selected.documents.map((doc) => (
                      <div key={doc.id} className={`group relative rounded-sm border p-3 transition ${doc.statut === 'VALIDE'
                        ? 'border-slate-200 bg-white hover:border-mint-300 hover:shadow-sm dark:border-white/10 dark:bg-white/5'
                        : 'border-red-200 bg-red-50/50 dark:border-red-500/25 dark:bg-red-500/5'}`}>
                        <div className="flex items-start gap-2.5">
                          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm ${doc.statut === 'VALIDE' ? 'bg-[#0F2C52]/[0.07] text-[#0F2C52] dark:bg-white/10 dark:text-mint-300' : 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300'}`}>
                            {doc.statut === 'VALIDE' ? <FileText className="h-4 w-4" aria-hidden="true" /> : <XCircle className="h-4 w-4" aria-hidden="true" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[11px] font-semibold text-slate-800 dark:text-white" title={doc.nom}>
                              {t(`verification.docTypes.${doc.type}`, { defaultValue: doc.type })}
                            </p>
                            <p className="truncate text-[10px] text-slate-500" title={doc.nom}>{doc.nom}</p>
                            <p className="mt-0.5 text-[9px] text-slate-400">{formatSize(doc.taille)} · {formatDate(doc.creeLe)}</p>
                          </div>
                        </div>
                        {doc.statut !== 'VALIDE' && doc.note ? (
                          <p className="mt-2 rounded-sm bg-red-100/70 px-2 py-1 text-[10px] text-red-700 dark:bg-red-500/10 dark:text-red-300">{doc.note}</p>
                        ) : null}
                        <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-100 pt-2 dark:border-white/10">
                          <button type="button" onClick={() => setPreviewDoc(doc)}
                            className="inline-flex min-h-7 items-center gap-1.5 rounded-sm border border-slate-200 px-2 text-[10px] font-semibold text-slate-600 transition hover:border-mint-300 hover:text-emerald-700 dark:border-white/10 dark:text-slate-300">
                            <Eye className="h-3 w-3" aria-hidden="true" />{t('verification.docs.preview')}
                          </button>
                          <button type="button" onClick={() => void downloadDocument(doc)}
                            className="inline-flex min-h-7 items-center gap-1.5 rounded-sm border border-slate-200 px-2 text-[10px] font-semibold text-slate-600 transition hover:border-mint-300 hover:text-emerald-700 dark:border-white/10 dark:text-slate-300">
                            <Download className="h-3 w-3" aria-hidden="true" />{t('verification.docs.download')}
                          </button>
                          {editable ? (
                            <button type="button" disabled={busy} onClick={() => void removeDocument(doc.id)}
                              className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-sm text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-500/10">
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-sm border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-white/10">
                    {t('verification.docs.empty')}
                  </p>
                )}

                {editable ? (
                  <div className="mt-5 border-t border-slate-100 pt-5 dark:border-white/10">
                    <DocumentDropzone
                      existingTypes={(selected.documents ?? []).map((doc) => doc.type)}
                      onUpload={uploadDocument}
                      onUploaded={refresh}
                    />
                  </div>
                ) : null}
              </SectionCard>

              {review ? (
                <div className="grid gap-3 lg:grid-cols-2">
                  <SectionCard title={t('verification.review.registerTitle')} subtitle={t('verification.review.registerHint')}
                    icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />} accent="mint">
                    {selected.verificationOrdreAt ? (
                      <p className="mb-3 flex items-start gap-2 rounded-sm border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[11px] text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {t('verification.review.registerDone', { date: formatDate(selected.verificationOrdreAt, true), who: selected.verificationOrdreReference || '—' })}
                      </p>
                    ) : null}
                    <a href="https://onmc.app/tableau_de_lordre" target="_blank" rel="noreferrer"
                      className="mb-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0F2C52] underline decoration-mint-400 underline-offset-4 transition hover:text-emerald-700 dark:text-mint-300">
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />{t('verification.review.registerLink')}
                    </a>
                    <FieldLabel>{t('verification.review.registerResult')}</FieldLabel>
                    <div className="grid grid-cols-3 gap-1.5">
                      {ORDER_RESULTS.map((result) => (
                        <button key={result} type="button" onClick={() => setRegisterResult(result)}
                          className={`min-h-9 rounded-sm border px-1.5 text-[10px] font-semibold transition ${registerResult === result
                            ? 'border-[#0F2C52] bg-[#0F2C52] text-white dark:border-mint-400 dark:bg-mint-500/20 dark:text-mint-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-mint-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'}`}>
                          {t(`verification.orderStatus.${result}`)}
                        </button>
                      ))}
                    </div>
                    <div className="mt-3">
                      <FieldLabel>{t('verification.review.reference')}</FieldLabel>
                      <input value={registerReference} onChange={(event) => setRegisterReference(event.target.value)}
                        placeholder={t('verification.review.referencePlaceholder')} className={fieldClass} />
                    </div>
                    <button type="button" disabled={busy} onClick={() => void recordRegister()}
                      className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm border border-[#0F2C52] px-4 text-xs font-semibold text-[#0F2C52] transition hover:bg-[#0F2C52] hover:text-white disabled:opacity-50 dark:border-mint-400 dark:text-mint-200 dark:hover:bg-mint-500/15">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                      {t('verification.review.registerSave')}
                    </button>
                  </SectionCard>

                  <SectionCard title={t('verification.review.decisionTitle')} subtitle={t('verification.review.decisionHint')}
                    icon={<BadgeCheck className="h-4 w-4" aria-hidden="true" />} accent="amber">
                    <FieldLabel>{t('verification.review.decisionLabel')}</FieldLabel>
                    <div className="grid grid-cols-2 gap-1.5">
                      {DECISIONS.map((item) => {
                        const Icon = DECISION_ICONS[item]
                        const active = decision === item
                        return (
                          <button key={item} type="button" onClick={() => setDecision(item)}
                            className={`flex min-h-9 items-center justify-center gap-1.5 rounded-sm border px-2 text-[10px] font-semibold transition ${active
                              ? 'border-[#0F2C52] bg-[#0F2C52] text-white dark:border-mint-400 dark:bg-mint-500/20 dark:text-mint-200'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-mint-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'}`}>
                            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{t(DECISION_CONFIRM[item])}</span>
                          </button>
                        )
                      })}
                    </div>
                    <div className="mt-3 space-y-3">
                      <div>
                        <FieldLabel>{t('verification.review.motif')}</FieldLabel>
                        <textarea value={motif} onChange={(event) => setMotif(event.target.value)} rows={2}
                          placeholder={t('verification.review.motifPlaceholder')}
                          className="w-full resize-none rounded-sm border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none transition focus:border-mint-500 focus:ring-2 focus:ring-mint-500/15 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                      </div>
                      <div>
                        <FieldLabel>{t('verification.review.comment')}</FieldLabel>
                        <textarea value={commentaire} onChange={(event) => setCommentaire(event.target.value)} rows={2}
                          placeholder={t('verification.review.commentPlaceholder')}
                          className="w-full resize-none rounded-sm border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none transition focus:border-mint-500 focus:ring-2 focus:ring-mint-500/15 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                      </div>
                    </div>
                    {decision === 'VALIDE' && selected.verificationOrdreStatut !== 'VERIFIE' ? (
                      <p className="mt-3 flex items-start gap-1.5 rounded-sm bg-amber-50 px-2.5 py-2 text-[10px] leading-4 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />{t('verification.review.validateBlocked')}
                      </p>
                    ) : null}
                    <button type="button" disabled={busy || (decision === 'VALIDE' && selected.verificationOrdreStatut !== 'VERIFIE') || (['REJETE', 'EN_REVUE'].includes(decision) && !motif.trim())}
                      onClick={() => setConfirmDecision(true)}
                      className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-[#0F8A6D] px-4 text-xs font-semibold text-white transition hover:bg-[#0c775e] disabled:cursor-not-allowed disabled:opacity-50">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                      {t('verification.review.decide')}
                    </button>
                  </SectionCard>
                </div>
              ) : null}

              <SectionCard title={t('verification.review.dossierHistory')} icon={<History className="h-4 w-4" aria-hidden="true" />}>
                <Timeline events={selected.evenements} />
              </SectionCard>
            </>
          )}
        </div>
      </div>

      <DocumentPreviewModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        src={previewDoc?.url ?? null}
        fileName={previewDoc?.nom ?? null}
        mimeType={previewDoc?.mime ?? null}
        title={previewDoc ? t(`verification.docTypes.${previewDoc.type}`, { defaultValue: previewDoc.nom }) : undefined}
      />

      {confirmDecision ? createPortal(
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#06182c]/60 p-4 backdrop-blur-sm" onClick={() => setConfirmDecision(false)}>
          <div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-sm border border-slate-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-slate-900" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-sm bg-[#0F2C52]/[0.07] text-[#0F2C52] dark:bg-white/10 dark:text-mint-300">
                  <BadgeCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t(DECISION_CONFIRM[decision])}</p>
                  <p className="text-[11px] text-slate-500">{selected?.specialite} · {medecin?.nom}</p>
                </div>
              </div>
              <button type="button" onClick={() => setConfirmDecision(false)} aria-label={t('verification.action.close')}>
                <X className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </button>
            </div>
            {motif ? <p className="mt-3 rounded-sm bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-white/5 dark:text-slate-300">{motif}</p> : null}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => void applyDecision()}
                className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-sm bg-[#0F8A6D] px-4 text-xs font-semibold text-white transition hover:bg-[#0c775e] disabled:opacity-50">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{t('verification.review.decide')}
              </button>
              <button type="button" onClick={() => setConfirmDecision(false)}
                className="inline-flex min-h-10 items-center justify-center rounded-sm border border-slate-200 px-4 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">
                {t('verification.action.cancel')}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </div>
  )
}
