'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle, BadgeCheck, Building2, CheckCircle2, FileText,
  Loader2, Plus, Send, Trash2, UploadCloud, X,
} from 'lucide-react'

import api from '@/api/axios'
import DocumentPreviewModal from '@/components/documents/DocumentPreviewModal'
import CatalogueSelect from '@/components/ui/CatalogueSelect'
import { useMedicalCatalogue } from '@/hooks/useMedicalCatalogue'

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

type Controles = {
  missing: string[]
  errors: string[]
  warnings: string[]
  ok: boolean
}

type Accreditation = {
  id: number
  specialite: string
  numeroOrdre: string | null
  numeroOrdreNormalise: string | null
  typeAttestation: string
  dateDelivrance: string | null
  dateExpiration: string | null
  statut: string
  verificationOrdreStatut: string
  motifRejet: string | null
  soumisAt: string | null
  reviewedAt: string | null
  controles: Controles
  documents: AccreditationDocument[]
}

type Etablissement = {
  id: number
  etablissementId: number
  nom: string
  ville: string | null
  fonction: string | null
}

type Contexte = {
  etablissementActifId: number | null
  etablissementActifNom: string | null
  etablissements: Etablissement[]
  specialites: string[]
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

const TYPES_PIECES = [
  'DIPLOME', 'ATTESTATION_ORDRE', 'CARTE_PROFESSIONNELLE', 'CNI', 'PHOTO',
  'EQUIVALENCE', 'CASIER_JUDICIAIRE', 'ATTESTATION_FORMATION', 'AUTRE',
]

const MODIFIABLES = ['BROUILLON', 'REJETE', 'EN_REVUE']

function erreurTexte(err: any, fallback: string): string {
  const data = err?.response?.data
  return data?.error || data?.message || data?.detail || fallback
}

function formatDate(iso: string | null, locale: string): string {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso))
  } catch {
    return iso
  }
}

function formatTaille(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}

function orderStatusLabel(value: string, t: (key: string) => string): string {
  if (value === 'VERIFIE') return t('accreditations.medecin.orderStatus.VERIFIE')
  if (value === 'INTROUVABLE') return t('accreditations.medecin.orderStatus.INTROUVABLE')
  return t('accreditations.medecin.orderStatus.NON_VERIFIE')
}

export default function AccreditationsPanel() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const { specialities } = useMedicalCatalogue()

  const [accreditations, setAccreditations] = useState<Accreditation[]>([])
  const [contexte, setContexte] = useState<Contexte | null>(null)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<Message | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [showForm, setShowForm] = useState(false)

  const [form, setForm] = useState({
    specialite: '', numeroOrdre: '', typeAttestation: 'DEFINITIVE',
    dateDelivrance: '', dateExpiration: '',
  })
  const [uploadFor, setUploadFor] = useState<number | null>(null)
  const [uploadType, setUploadType] = useState('DIPLOME')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<AccreditationDocument | null>(null)

  const charger = useCallback(async () => {
    try {
      const [acc, ctx] = await Promise.all([
        api.get('/api/medecin/accreditations'),
        api.get('/api/medecin/contexte'),
      ])
      setAccreditations(Array.isArray(acc.data?.accreditations) ? acc.data.accreditations : [])
      setContexte((ctx.data ?? null) as Contexte | null)
      setMessage(null)
    } catch {
      setMessage({ type: 'err', texte: t('accreditations.medecin.errors.load') })
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void charger()
  }, [charger])

  const creer = async () => {
    if (!form.specialite.trim() || !form.numeroOrdre.trim()) {
      setMessage({ type: 'err', texte: t('accreditations.medecin.errors.required') })
      return
    }
    setBusy(-1)
    setMessage(null)
    try {
      await api.post('/api/medecin/accreditations', {
        specialite: form.specialite.trim(),
        numeroOrdre: form.numeroOrdre.trim(),
        typeAttestation: form.typeAttestation,
        dateDelivrance: form.dateDelivrance || null,
        dateExpiration: form.dateExpiration || null,
      })
      setForm({ specialite: '', numeroOrdre: '', typeAttestation: 'DEFINITIVE', dateDelivrance: '', dateExpiration: '' })
      setShowForm(false)
      setMessage({ type: 'ok', texte: t('accreditations.medecin.toasts.created') })
      await charger()
    } catch (err: any) {
      setMessage({ type: 'err', texte: erreurTexte(err, t('accreditations.medecin.errors.failed')) })
    } finally {
      setBusy(null)
    }
  }

  const supprimer = async (id: number) => {
    setBusy(id)
    try {
      await api.delete(`/api/medecin/accreditations/${id}`)
      setMessage({ type: 'ok', texte: t('accreditations.medecin.toasts.deleted') })
      setPreview(null)
      await charger()
    } catch (err: any) {
      setMessage({ type: 'err', texte: erreurTexte(err, t('accreditations.medecin.errors.notEditable')) })
    } finally {
      setBusy(null)
    }
  }

  const deposer = async (id: number) => {
    if (!uploadFile) return
    setBusy(id)
    setMessage(null)
    try {
      const data = new FormData()
      data.append('type', uploadType)
      data.append('file', uploadFile)
      await api.post(`/api/medecin/accreditations/${id}/documents`, data)
      setUploadFor(null)
      setUploadFile(null)
      setMessage({ type: 'ok', texte: t('accreditations.medecin.toasts.docAdded') })
      await charger()
    } catch (err: any) {
      setMessage({ type: 'err', texte: erreurTexte(err, t('accreditations.medecin.errors.failed')) })
    } finally {
      setBusy(null)
    }
  }

  const retirerPiece = async (doc: AccreditationDocument) => {
    setBusy(doc.id)
    try {
      await api.delete(`/api/medecin/accreditations/documents/${doc.id}`)
      setPreview(null)
      setMessage({ type: 'ok', texte: t('accreditations.medecin.toasts.docRemoved') })
      await charger()
    } catch (err: any) {
      setMessage({ type: 'err', texte: erreurTexte(err, t('accreditations.medecin.errors.notEditable')) })
    } finally {
      setBusy(null)
    }
  }

  const soumettre = async (id: number) => {
    setBusy(id)
    setMessage(null)
    try {
      await api.post(`/api/medecin/accreditations/${id}/submit`)
      setMessage({ type: 'ok', texte: t('accreditations.medecin.toasts.submitted') })
      await charger()
    } catch (err: any) {
      setMessage({ type: 'err', texte: erreurTexte(err, t('accreditations.medecin.errors.failed')) })
    } finally {
      setBusy(null)
    }
  }

  const changerEtablissement = async (affiliationId: number) => {
    setBusy(affiliationId)
    try {
      await api.patch(`/api/medecin/affiliations/${affiliationId}/actif`)
      setMessage({ type: 'ok', texte: t('accreditations.medecin.context.updated') })
      await charger()
    } catch (err: any) {
      setMessage({ type: 'err', texte: erreurTexte(err, t('accreditations.medecin.errors.failed')) })
    } finally {
      setBusy(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t('medecin.loadingSpace')}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#0F2C52] dark:text-white">
          {t('accreditations.medecin.title')}
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('accreditations.medecin.subtitle')}</p>
        <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t('accreditations.medecin.intro')}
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

      {contexte && (
        <section className="dashboard-panel rounded-2xl border p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-[#0F2C52] dark:text-white" />
            <h3 className="font-display text-base font-semibold text-[#0F2C52] dark:text-white">
              {t('accreditations.medecin.context.title')}
            </h3>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            <span className="font-medium">{t('accreditations.medecin.context.current')} :</span>{' '}
            {contexte.etablissementActifNom || t('accreditations.medecin.context.none')}
          </p>
          {contexte.etablissements.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {contexte.etablissements.map((etab) => {
                const actif = etab.etablissementId === contexte.etablissementActifId
                return (
                  <button
                    key={etab.id}
                    type="button"
                    disabled={actif || busy !== null}
                    onClick={() => void changerEtablissement(etab.id)}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                      actif
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-primary-300 hover:text-primary-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200'
                    }`}
                  >
                    {actif && <BadgeCheck className="h-3.5 w-3.5" />}
                    {etab.nom}
                    {!actif && <span className="text-slate-400">{t('accreditations.medecin.context.use')}</span>}
                  </button>
                )
              })}
            </div>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-base font-semibold text-[#0F2C52] dark:text-white">
          {t('accreditations.medecin.list.title')}
        </h3>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0F2C52] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A2340]"
        >
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showForm ? t('accreditations.medecin.actions.cancel') : t('accreditations.medecin.actions.add')}
        </button>
      </div>

      {showForm && (
        <section className="dashboard-panel space-y-4 rounded-2xl border p-4 sm:p-5">
          <h4 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
            {t('accreditations.medecin.create.title')}
          </h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('accreditations.medecin.create.specialite')}
              <CatalogueSelect
                value={form.specialite}
                onChange={(value) => setForm({ ...form, specialite: value })}
                options={specialities}
                placeholder={t('accreditations.medecin.create.specialitePlaceholder')}
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('accreditations.medecin.create.numero')}
              <input
                value={form.numeroOrdre}
                onChange={(e) => setForm({ ...form, numeroOrdre: e.target.value })}
                placeholder={t('accreditations.medecin.create.numeroPlaceholder')}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
              <span className="block font-normal leading-relaxed text-slate-400">{t('accreditations.medecin.create.numeroHint')}</span>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('accreditations.medecin.create.type')}
              <select
                value={form.typeAttestation}
                onChange={(e) => setForm({ ...form, typeAttestation: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              >
                <option value="DEFINITIVE">{t('accreditations.medecin.create.typeDefinitive')}</option>
                <option value="PROVISOIRE">{t('accreditations.medecin.create.typeProvisoire')}</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                {t('accreditations.medecin.create.dateDelivrance')}
                <input
                  type="date"
                  value={form.dateDelivrance}
                  onChange={(e) => setForm({ ...form, dateDelivrance: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                {t('accreditations.medecin.create.dateExpiration')}
                <input
                  type="date"
                  value={form.dateExpiration}
                  onChange={(e) => setForm({ ...form, dateExpiration: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </label>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy === -1}
              onClick={() => void creer()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0F2C52] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {busy === -1 && <Loader2 className="h-4 w-4 animate-spin" />}
              <Plus className="h-4 w-4" />
              {t('accreditations.medecin.actions.add')}
            </button>
          </div>
        </section>
      )}

      {accreditations.length === 0 ? (
        <div className="dashboard-panel rounded-2xl border p-10 text-center text-sm text-slate-500">
          {t('accreditations.medecin.list.empty')}
        </div>
      ) : (
        <div className="space-y-4">
          {accreditations.map((acc) => {
            const modifiable = MODIFIABLES.includes(acc.statut)
            const controls = acc.controles || { missing: [], errors: [], warnings: [], ok: false }
            return (
              <section key={acc.id} className="dashboard-panel rounded-2xl border p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-base font-semibold text-[#0F2C52] dark:text-white">{acc.specialite}</h4>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUT_CLASSE[acc.statut] || STATUT_CLASSE.BROUILLON}`}>
                        {t(`accreditations.medecin.status.${acc.statut}`)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {t('accreditations.medecin.list.numero')} : {acc.numeroOrdre || '-'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {orderStatusLabel(acc.verificationOrdreStatut, t)}
                    </p>
                    {acc.soumisAt && (
                      <p className="mt-0.5 text-xs text-slate-400">
                        {t('accreditations.medecin.list.soumisLe')} {formatDate(acc.soumisAt, locale)}
                      </p>
                    )}
                    {acc.motifRejet && (
                      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-300">
                        {t('accreditations.medecin.list.motif')} : {acc.motifRejet}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {modifiable && (
                      <>
                        <button
                          type="button"
                          disabled={busy === acc.id}
                          onClick={() => setUploadFor(uploadFor === acc.id ? null : acc.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:text-slate-200"
                        >
                          <UploadCloud className="h-4 w-4" />
                          {t('accreditations.medecin.actions.upload')}
                        </button>
                        <button
                          type="button"
                          disabled={busy === acc.id}
                          onClick={() => void soumettre(acc.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          {busy === acc.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                          {t('accreditations.medecin.actions.submit')}
                        </button>
                        <button
                          type="button"
                          disabled={busy === acc.id}
                          onClick={() => void supprimer(acc.id)}
                          aria-label={t('accreditations.medecin.actions.remove')}
                          className="rounded-xl border border-red-200 p-2 text-red-600 dark:border-red-500/30 dark:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/60 p-3 dark:border-white/5 dark:bg-white/5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {t('accreditations.medecin.checks.title')}
                  </p>
                  {controls.ok && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">{t('accreditations.medecin.checks.ok')}</p>}
                  {controls.missing.length > 0 && (
                    <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                      {t('accreditations.medecin.checks.missing')} : {controls.missing.map((m) => (m === 'NUMERO_ORDRE'
                        ? t('accreditations.medecin.checks.missingNumero')
                        : t(`accreditations.docTypes.${m}`, m))).join(', ')}
                    </p>
                  )}
                  {controls.errors.length > 0 && (
                    <p className="mt-1 text-xs text-red-700 dark:text-red-400">
                      {t('accreditations.medecin.checks.errors')} : {controls.errors.join(', ')}
                    </p>
                  )}
                  {controls.warnings.length > 0 && (
                    <p className="mt-1 text-xs text-sky-800 dark:text-sky-300">
                      {t('accreditations.medecin.checks.warnings')} : {controls.warnings.join(', ')}
                    </p>
                  )}
                </div>

                {uploadFor === acc.id && (
                  <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl border border-primary-100 bg-primary-50/50 p-3 dark:border-white/10 dark:bg-white/5">
                    <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t('accreditations.medecin.docs.type')}
                      <select
                        value={uploadType}
                        onChange={(e) => setUploadType(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                      >
                        {TYPES_PIECES.map((type) => (
                          <option key={type} value={type}>{t(`accreditations.docTypes.${type}`)}</option>
                        ))}
                      </select>
                    </label>
                    <label className="min-w-[220px] flex-1 space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t('accreditations.medecin.docs.file')}
                      <input
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,image/webp"
                        onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                        className="block w-full text-xs text-slate-600 dark:text-slate-300"
                      />
                      <span className="block font-normal text-slate-400">{t('accreditations.medecin.docs.hint')}</span>
                    </label>
                    <button
                      type="button"
                      disabled={!uploadFile || busy === acc.id}
                      onClick={() => void deposer(acc.id)}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#0F2C52] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      {busy === acc.id && <Loader2 className="h-4 w-4 animate-spin" />}
                      <UploadCloud className="h-4 w-4" />
                      {t('accreditations.medecin.actions.upload')}
                    </button>
                  </div>
                )}

                <div className="mt-4">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {t('accreditations.medecin.list.documents')}
                  </p>
                  {acc.documents.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-400">{t('accreditations.medecin.list.noDocuments')}</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {acc.documents.map((doc) => (
                        <li key={doc.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-white/5">
                          <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                          <button
                            type="button"
                            onClick={() => setPreview(doc)}
                            className="font-medium text-primary-700 hover:underline dark:text-primary-300"
                          >
                            {t(`accreditations.docTypes.${doc.type}`, doc.type)}
                          </button>
                          <span className="text-slate-400">{doc.nom}</span>
                          <span className="text-slate-400">{formatTaille(doc.taille)}</span>
                          {doc.statut !== 'VALIDE' && (
                            <span className="text-red-600 dark:text-red-400">{doc.note || t('accreditations.medecin.docs.invalid')}</span>
                          )}
                          {modifiable && (
                            <button
                              type="button"
                              onClick={() => void retirerPiece(doc)}
                              aria-label={t('accreditations.medecin.actions.removeDoc')}
                              className="ml-auto text-red-500 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      )}

      <DocumentPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        fileName={preview?.nom}
        mimeType={preview?.mime}
        src={preview?.url}
        title={t('accreditations.medecin.actions.preview')}
      />
    </div>
  )
}
