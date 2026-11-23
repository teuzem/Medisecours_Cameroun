'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle, BadgeCheck, CheckCircle2, ExternalLink, FileText,
  Loader2, RefreshCw, RotateCcw, Search, ShieldCheck, X,
} from 'lucide-react'

import api from '@/api/axios'
import DocumentPreviewModal from '@/components/documents/DocumentPreviewModal'

type AccreditationDocument = {
  id: number
  type: string
  nom: string
  mime: string
  taille: number
  statut: string
  note: string | null
  url: string
}

type VerificationEvent = {
  id: number
  action: string
  detail: string
  auteur: string
  date: string
  donnees: Record<string, unknown>
}

type Detail = {
  id: number
  specialite: string
  numeroOrdre: string | null
  statut: string
  verificationOrdreStatut: string
  verificationOrdreReference: string | null
  verificationOrdreAt: string | null
  motifRejet: string | null
  soumisAt: string | null
  reviewedAt: string | null
  controles: { missing: string[]; errors: string[]; warnings: string[]; ok: boolean }
  documents: AccreditationDocument[]
  evenements: VerificationEvent[]
}

type ListItem = {
  id: number
  specialite: string
  numeroOrdre: string | null
  statut: string
  verificationOrdreStatut: string
  soumisAt: string | null
  medecin: { id: string; nom: string; email: string; telephone: string | null; specialites: string[] } | null
}

type MedecinDetail = {
  nom: string
  email: string
  telephone: string | null
  specialites: string[]
  verificationIdentiteComplete: boolean
}

type Message = { type: 'ok' | 'err'; texte: string }

const STATUT_CLASSE: Record<string, string> = {
  BROUILLON: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/10 dark:text-slate-200 dark:border-white/15',
  SOUMIS: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  EN_REVUE: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
  VALIDE: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  REJETE: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
  SUSPENDU: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/15',
}

const STATUTS = ['SOUMIS', 'EN_REVUE', 'VALIDE', 'REJETE', 'BROUILLON', 'SUSPENDU']

function erreurTexte(err: any, fallback: string): string {
  const data = err?.response?.data
  return data?.error || data?.message || data?.detail || fallback
}

function formatDate(iso: string | null, locale: string): string {
  if (!iso) return '-'
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso))
  } catch {
    return iso
  }
}

export default function AdminAccreditationsPanel() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const [items, setItems] = useState<ListItem[]>([])
  const [comptes, setComptes] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<Message | null>(null)
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [statut, setStatut] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [medecin, setMedecin] = useState<MedecinDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [orderResult, setOrderResult] = useState('VERIFIE')
  const [orderReference, setOrderReference] = useState('')
  const [motif, setMotif] = useState('')
  const [preview, setPreview] = useState<AccreditationDocument | null>(null)

  const charger = useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string> = {}
      if (search.trim()) params.q = search.trim()
      if (statut) params.statut = statut
      const { data } = await api.get('/api/admin/accreditations', { params })
      setItems(Array.isArray(data?.accreditations) ? data.accreditations : [])
      setComptes(data?.comptes ?? {})
      setMessage(null)
    } catch {
      setMessage({ type: 'err', texte: t('accreditations.admin.errors.load') })
    } finally {
      setLoading(false)
    }
  }, [search, statut, t])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void charger()
  }, [charger])

  const chargerDetail = useCallback(async (id: number) => {
    setDetailLoading(true)
    try {
      const { data } = await api.get(`/api/admin/accreditations/${id}`)
      setDetail(data?.accreditation ?? null)
      setMedecin(data?.medecin ?? null)
      setOrderResult(data?.accreditation?.verificationOrdreStatut ?? 'VERIFIE')
      setOrderReference(data?.accreditation?.verificationOrdreReference ?? '')
      setMotif('')
    } catch {
      setMessage({ type: 'err', texte: t('accreditations.admin.errors.detail') })
    } finally {
      setDetailLoading(false)
    }
  }, [t])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (selectedId !== null) void chargerDetail(selectedId)
  }, [selectedId, chargerDetail])

  const enregistrerControle = async () => {
    if (detail === null) return
    setBusy(true)
    try {
      await api.post(`/api/admin/accreditations/${detail.id}/onmc`, {
        resultat: orderResult,
        reference: orderReference || null,
      })
      setMessage({ type: 'ok', texte: t('accreditations.admin.toasts.checkSaved') })
      await chargerDetail(detail.id)
      await charger()
    } catch (err: any) {
      setMessage({ type: 'err', texte: erreurTexte(err, t('accreditations.admin.errors.failed')) })
    } finally {
      setBusy(false)
    }
  }

  const decider = async (decision: 'VALIDE' | 'REJETE' | 'EN_REVUE') => {
    if (detail === null) return
    if (decision === 'REJETE' && !motif.trim()) {
      setMessage({ type: 'err', texte: t('accreditations.admin.decision.reasonRequired') })
      return
    }
    const confirmKey = decision === 'VALIDE' ? 'confirmApprove' : decision === 'REJETE' ? 'confirmReject' : 'confirmRevision'
    if (!window.confirm(t(`accreditations.admin.decision.${confirmKey}`))) return

    setBusy(true)
    try {
      await api.post(`/api/admin/accreditations/${detail.id}/decision`, {
        decision,
        motif: motif.trim() || null,
      })
      setMessage({ type: 'ok', texte: t('accreditations.admin.toasts.decisionSaved') })
      await chargerDetail(detail.id)
      await charger()
    } catch (err: any) {
      setMessage({ type: 'err', texte: erreurTexte(err, t('accreditations.admin.errors.failed')) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#0F2C52] dark:text-white">
          {t('accreditations.admin.title')}
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('accreditations.admin.subtitle')}</p>
        <p className="mt-2 max-w-3xl rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          {t('accreditations.admin.notice')}{' '}
          <a
            href="https://onmc.app/tableau_de_lordre"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold underline"
          >
            {t('accreditations.admin.registerLink')}
            <ExternalLink className="h-3 w-3" />
          </a>
        </p>
      </div>

      {message && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            message.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
          }`}
        >
          {message.type === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
          <span className="flex-1">{message.texte}</span>
          <button type="button" onClick={() => setMessage(null)} aria-label={t('accreditations.medecin.actions.close')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-[260px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('accreditations.admin.search.placeholder')}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
        </label>
        <select
          value={statut}
          onChange={(e) => setStatut(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
        >
          <option value="">{t('accreditations.admin.search.all')}</option>
          {STATUTS.map((s) => (
            <option key={s} value={s}>
              {t(`accreditations.medecin.status.${s}`)} ({comptes[s] ?? 0})
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void charger()}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 dark:border-white/10 dark:text-slate-200"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('medecin.loadingSpace')}
        </div>
      ) : items.length === 0 ? (
        <div className="dashboard-panel rounded-2xl border p-10 text-center text-sm text-slate-500">
          {t('accreditations.admin.list.empty')}
        </div>
      ) : (
        <div className="dashboard-panel overflow-hidden rounded-2xl border">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 dark:bg-white/5 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">{t('accreditations.admin.list.medecin')}</th>
                <th className="px-4 py-3 font-semibold">{t('accreditations.admin.list.specialite')}</th>
                <th className="px-4 py-3 font-semibold">{t('accreditations.admin.list.numero')}</th>
                <th className="px-4 py-3 font-semibold">{t('accreditations.admin.list.statut')}</th>
                <th className="px-4 py-3 font-semibold">{t('accreditations.admin.list.soumisLe')}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {items.map((row) => (
                <tr key={row.id} className={selectedId === row.id ? 'bg-primary-50/60 dark:bg-primary-500/10' : ''}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800 dark:text-slate-100">{row.medecin?.nom || '-'}</div>
                    <div className="text-slate-400">{row.medecin?.email}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{row.specialite}</td>
                  <td className="px-4 py-3 text-slate-500">{row.numeroOrdre || '-'}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUT_CLASSE[row.statut] || STATUT_CLASSE.BROUILLON}`}>
                      {t(`accreditations.medecin.status.${row.statut}`)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(row.soumisAt, locale)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedId(row.id)}
                      className="rounded-lg bg-[#0F2C52] px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      {t('accreditations.admin.list.examiner')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedId !== null && (
        <section className="dashboard-panel space-y-5 rounded-2xl border p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-[#0F2C52] dark:text-white">
              {t('accreditations.admin.detail.title')}
            </h3>
            <button
              type="button"
              onClick={() => { setSelectedId(null); setDetail(null); setMedecin(null) }}
              className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
              aria-label={t('accreditations.medecin.actions.close')}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {detailLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('medecin.loadingSpace')}
            </div>
          ) : detail && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-100 p-3 dark:border-white/5">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {t('accreditations.admin.detail.identity')}
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-100">{medecin?.nom}</p>
                  <p className="text-xs text-slate-500">{medecin?.email}</p>
                  <p className="text-xs text-slate-500">{medecin?.telephone || '-'}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    {t('accreditations.admin.detail.specialites')} : {medecin?.specialites?.length
                      ? medecin.specialites.join(', ')
                      : t('accreditations.admin.detail.none')}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-100 p-3 dark:border-white/5">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {t('accreditations.admin.detail.checks')}
                  </p>
                  <p className="mt-1 text-xs text-slate-700 dark:text-slate-200">
                    {detail.specialite} · {detail.numeroOrdre || '-'}
                  </p>
                  {detail.controles?.ok && (
                    <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">{t('accreditations.medecin.checks.ok')}</p>
                  )}
                  {detail.controles?.missing?.length > 0 && (
                    <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                      {t('accreditations.medecin.checks.missing')} : {detail.controles.missing.join(', ')}
                    </p>
                  )}
                  {detail.controles?.errors?.length > 0 && (
                    <p className="mt-1 text-xs text-red-700 dark:text-red-400">
                      {t('accreditations.medecin.checks.errors')} : {detail.controles.errors.join(', ')}
                    </p>
                  )}
                  {detail.controles?.warnings?.length > 0 && (
                    <p className="mt-1 text-xs text-sky-800 dark:text-sky-300">
                      {t('accreditations.medecin.checks.warnings')} : {detail.controles.warnings.join(', ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-100 p-3 dark:border-white/5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0F2C52] dark:text-white" />
                  <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {t('accreditations.admin.orderCheck.title')}
                  </h4>
                </div>
                <p className="text-xs leading-relaxed text-slate-500">{t('accreditations.admin.orderCheck.hint')}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('accreditations.admin.orderCheck.resultat')}
                    <select
                      value={orderResult}
                      onChange={(e) => setOrderResult(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    >
                      <option value="VERIFIE">{t('accreditations.admin.orderCheck.results.VERIFIE')}</option>
                      <option value="INTROUVABLE">{t('accreditations.admin.orderCheck.results.INTROUVABLE')}</option>
                      <option value="NON_VERIFIE">{t('accreditations.admin.orderCheck.results.NON_VERIFIE')}</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('accreditations.admin.orderCheck.reference')}
                    <input
                      value={orderReference}
                      onChange={(e) => setOrderReference(e.target.value)}
                      placeholder={t('accreditations.admin.orderCheck.referencePlaceholder')}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void enregistrerControle()}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#0F2C52] px-3 py-2 text-xs font-semibold text-[#0F2C52] disabled:opacity-60 dark:text-white"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  <BadgeCheck className="h-4 w-4" />
                  {t('accreditations.admin.orderCheck.save')}
                </button>
                {detail.verificationOrdreAt && (
                  <p className="text-[11px] text-slate-400">
                    {formatDate(detail.verificationOrdreAt, locale)} · {detail.verificationOrdreReference || '-'}
                  </p>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-slate-100 p-3 dark:border-white/5">
                <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t('accreditations.admin.detail.documents')}
                </h4>
                {detail.documents.length === 0 ? (
                  <p className="text-xs text-slate-400">{t('accreditations.admin.detail.noDocuments')}</p>
                ) : (
                  <ul className="space-y-1.5">
                    {detail.documents.map((doc) => (
                      <li key={doc.id} className="flex items-center gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-white/5">
                        <FileText className="h-4 w-4 text-slate-400" />
                        <button
                          type="button"
                          onClick={() => setPreview(doc)}
                          className="font-medium text-primary-700 hover:underline dark:text-primary-300"
                        >
                          {t(`accreditations.docTypes.${doc.type}`, doc.type)}
                        </button>
                        <span className="text-slate-400">{doc.nom}</span>
                        {doc.statut !== 'VALIDE' && (
                          <span className="text-red-600 dark:text-red-400">{doc.note}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-slate-100 p-3 dark:border-white/5">
                <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t('accreditations.admin.detail.events')}
                </h4>
                {detail.evenements.length === 0 ? (
                  <p className="text-xs text-slate-400">{t('accreditations.admin.detail.noEvents')}</p>
                ) : (
                  <ul className="space-y-2">
                    {detail.evenements.map((event) => (
                      <li key={event.id} className="flex flex-wrap items-baseline gap-x-2 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold">{event.action}</span>
                        <span>{event.detail}</span>
                        <span className="text-slate-400">
                          {t('accreditations.admin.detail.by')} {event.auteur}, {t('accreditations.admin.detail.date')} {formatDate(event.date, locale)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3 rounded-xl border border-slate-100 p-3 dark:border-white/5">
                <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t('accreditations.admin.decision.title')}
                </h4>
                <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('accreditations.admin.decision.motif')}
                  <textarea
                    value={motif}
                    onChange={(e) => setMotif(e.target.value)}
                    placeholder={t('accreditations.admin.decision.motifPlaceholder')}
                    rows={2}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decider('VALIDE')}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {t('accreditations.admin.decision.approve')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decider('EN_REVUE')}
                    className="inline-flex items-center gap-2 rounded-xl border border-sky-300 px-3 py-2 text-xs font-semibold text-sky-800 disabled:opacity-60 dark:text-sky-300"
                  >
                    <RotateCcw className="h-4 w-4" />
                    {t('accreditations.admin.decision.revision')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decider('REJETE')}
                    className="inline-flex items-center gap-2 rounded-xl border border-red-300 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-60 dark:text-red-400"
                  >
                    <X className="h-4 w-4" />
                    {t('accreditations.admin.decision.reject')}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      <DocumentPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        fileName={preview?.nom}
        mimeType={preview?.mime}
        src={preview?.url}
        title={t('accreditations.admin.detail.preview')}
      />
    </div>
  )
}
