'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import {
  BadgeCheck,
  ClipboardList,
  Download,
  Eye,
  FileText,
  Fingerprint,
  HeartPulse,
  LockKeyhole,
  NotebookPen,
  PenLine,
  Search,
  Stamp,
} from 'lucide-react'
import api from '../../../api/axios'
import GlassCard from '../../../components/ui/GlassCard'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import SignaturePad from '../../../components/ui/SignaturePad'
import { useToast } from '../../../components/ui/Toast'
import { useMySignature, useDocumentSeals } from '../../../lib/documentSeals'
import { usePersonnelMoi } from '../../../hooks/useTypePersonnel'
import MaternityBadges from '../../../components/personnel/MaternityBadge'
import { canFor, noteTypesPour } from '../../../lib/personnelRoles'
import DocumentPreviewModal from '../../../components/documents/DocumentPreviewModal'
import ActePDFTemplate from '../../../components/documents/ActePDFTemplate'

import { apiErrorMessage } from '../../../lib/apiError'
type MaternityFlag = {
  enceinte?: boolean | null
  mereBebe?: boolean | null
  dpa?: string | null
  dateAccouchement?: string | null
}

type DossierLite = {
  id: number
  numero: string
  statut: string
  createdAt: string
  closedAt?: string | null
  nombreVisites?: number
  derniereVisiteAt?: string | null
  patient: { id: string; nom: string; prenom: string; telephone?: string; email?: string } | null
  maternite?: MaternityFlag | null
}

type Evenement = {
  id: number
  type: string
  titre: string
  details?: Record<string, unknown> | null
  auteur?: string | null
  signatureHash?: string | null
  cachetUrl?: string | null
  createdAt: string
}

type Vitaux = {
  id: number
  recordedAt: string
  saisiPar?: string | null
  ageAns?: number | null
  poidsKg?: number | null
  tailleCm?: number | null
  temperatureC?: number | null
  tensionArterialeGauche?: string | null
  tensionArterialeDroite?: string | null
  poulsParMin?: number | null
  spo2?: number | null
  glycemieMmol?: number | null
  notes?: string | null
}

const DOCUMENT_KINDS = ['ARRET_TRAVAIL', 'CERTIFICAT_MEDICAL', 'ATTESTATION', 'COMPTE_RENDU', 'ORDONNANCE_INTERNE', 'AUTRE'] as const

/**
 * Détail chiffré d'un événement SIGNE_VITAUX (constantes enregistrées à
 * l'admission ou en cours de prise en charge) : affiché dans la chronologie
 * du dossier au lieu de rester invisible.
 */
const VITAL_DETAIL_KEYS: Array<{ key: string; labelKey: string }> = [
  { key: 'ageAns', labelKey: 'personnel.accueil.ageAns' },
  { key: 'poidsKg', labelKey: 'personnel.accueil.poids' },
  { key: 'tailleCm', labelKey: 'personnel.accueil.taille' },
  { key: 'temperatureC', labelKey: 'personnel.accueil.temperature' },
  { key: 'tensionArterialeGauche', labelKey: 'personnel.accueil.taGauche' },
  { key: 'tensionArterialeDroite', labelKey: 'personnel.accueil.taDroite' },
  { key: 'poulsParMin', labelKey: 'personnel.accueil.pouls' },
  { key: 'spo2', labelKey: 'personnel.accueil.spo2' },
  { key: 'glycemieMmol', labelKey: 'personnel.accueil.glycemie' },
]

function VitalEventDetails({ details }: { details?: Record<string, unknown> | null }) {
  const { t } = useTranslation()
  if (!details) return null
  const cells = VITAL_DETAIL_KEYS
    .map(({ key, labelKey }) => ({ label: t(labelKey), value: details[key] }))
    .filter((cell) => cell.value !== null && cell.value !== undefined && cell.value !== '')
  if (cells.length === 0 && !details.notes) return null

  return (
    <div className="mt-1.5">
      {cells.length > 0 ? (
        <dl className="flex flex-wrap gap-1.5">
          {cells.map((cell) => (
            <div key={cell.label} className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1 dark:border-white/10 dark:bg-white/5">
              <dt className="text-[9px] font-semibold uppercase tracking-wide text-[#8A9BB0] dark:text-white/40">{cell.label}</dt>
              <dd className="tabular-nums text-[11px] font-semibold text-[#0F2C52] dark:text-white">{String(cell.value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {details.notes ? (
        <p className="mt-1.5 text-[11px] leading-4 text-[#4B5563] dark:text-[#D1D5DB]">{String(details.notes)}</p>
      ) : null}
    </div>
  )
}

function PersonnelDossiersContent() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const searchParams = useSearchParams()
  const targetDossierId = Number(searchParams.get('dossier')) || null
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const { signature: registeredSignature } = useMySignature()
  const moi = usePersonnelMoi()
  const { seaux } = useDocumentSeals()
  const etablissementSeal = seaux[0] ?? null
  const typePersonnel = moi?.typePersonnel ?? null
  const canVitaux = canFor('accueil', typePersonnel)
  const canDocumentOfficiel = canFor('documentOfficiel', typePersonnel)
  const canCloture = canFor('clotureDossier', typePersonnel)
  const noteTypes = noteTypesPour(typePersonnel)

  const [query, setQuery] = useState('')
  const [dossiers, setDossiers] = useState<DossierLite[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<DossierLite | null>(null)
  const [evenements, setEvenements] = useState<Evenement[]>([])
  const [vitaux, setVitaux] = useState<Vitaux[]>([])
  const [documents, setDocuments] = useState<Evenement[]>([])
  const [timelineLoading, setTimelineLoading] = useState(false)
  const [cachet, setCachet] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)
  const [signature, setSignature] = useState('')
  const [motif, setMotif] = useState('')
  const [vitalForm, setVitalForm] = useState({ temperatureC: '', tensionGauche: '', tensionDroite: '', pouls: '', spo2: '', glycemie: '', poids: '', taille: '', notes: '' })
  const [savingVitaux, setSavingVitaux] = useState(false)
  const [noteTitre, setNoteTitre] = useState('')
  const [noteContenu, setNoteContenu] = useState('')
  const [noteType, setNoteType] = useState('NOTE')
  const [savingNote, setSavingNote] = useState(false)
  const [docKind, setDocKind] = useState<string>('CERTIFICAT_MEDICAL')
  const [docTitre, setDocTitre] = useState('')
  const [docContenu, setDocContenu] = useState('')
  const [docSignature, setDocSignature] = useState('')
  const [savingDoc, setSavingDoc] = useState(false)
  const [previewDoc, setPreviewDoc] = useState<Evenement | null>(null)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const load = useCallback((q: string) => {
    api.get('/api/personnel/dossiers', { params: q ? { q } : {} })
      .then((res) => setDossiers(res.data?.dossiers ?? []))
      .catch(() => setDossiers([]))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load('')
  }, [load])

  const onSearch = (value: string) => {
    setQuery(value)
    setLoading(true)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => load(value.trim()), 300)
  }

  const loadTimeline = useCallback(async (dossierId: number, fallback?: DossierLite) => {
    setSelected(fallback ?? { id: dossierId, numero: '', statut: '', createdAt: '', patient: null })
    setTimelineLoading(true)
    setEvenements([])
    setVitaux([])
    setDocuments([])
    setSignature('')
    setMotif('')
    setDocSignature(registeredSignature?.imageData ?? '')
    try {
      const res = await api.get(`/api/personnel/dossiers/${dossierId}`)
      if (res.data?.dossier) setSelected(res.data.dossier)
      setEvenements(res.data?.evenements ?? [])
      setCachet(res.data?.cachet ?? null)
      // Les constantes sont embarquées dans la réponse d'ouverture du
      // dossier (TA main gauche/droite, poids, taille, glycémie, notes…) :
      // on les utilise telles quelles ; le endpoint dédié sert de repli.
      if (Array.isArray(res.data?.signesVitaux)) {
        setVitaux(res.data.signesVitaux)
        try {
          const documentsRes = await api.get(`/api/personnel/dossiers/${dossierId}/documents`)
          setDocuments(documentsRes.data?.documents ?? [])
        } catch {
          setDocuments([])
        }
      } else {
        const [vitalsRes, documentsRes] = await Promise.allSettled([
          api.get(`/api/personnel/dossiers/${dossierId}/signes-vitaux`),
          api.get(`/api/personnel/dossiers/${dossierId}/documents`),
        ])
        if (vitalsRes.status === 'fulfilled') setVitaux(vitalsRes.value.data?.signesVitaux ?? [])
        if (documentsRes.status === 'fulfilled') setDocuments(documentsRes.value.data?.documents ?? [])
      }
    } catch (error: any) {
      // On ne doit JAMAIS laisser l'écran vide silencieusement : l'usager
      // réessaie en cliquant le dossier dans la liste.
      setEvenements([])
      toast.error(apiErrorMessage(error, t('personnel.commun.erreur')))
    } finally {
      setTimelineLoading(false)
    }
  }, [registeredSignature, toast, t])

  const openTimeline = useCallback(
    (dossier: DossierLite) => loadTimeline(dossier.id, dossier),
    [loadTimeline],
  )

  const autoOpened = useRef<number | null>(null)
  useEffect(() => {
    if (!targetDossierId || loading || autoOpened.current === targetDossierId) return
    autoOpened.current = targetDossierId
    const dossier = dossiers.find((item) => item.id === targetDossierId)
    void loadTimeline(targetDossierId, dossier)
  }, [dossiers, loadTimeline, loading, targetDossierId])

  const closeDossier = async () => {
    if (!selected) return
    if (!signature) {
      toast.error(t('personnel.dossier.clotureSignature'))
      return
    }
    setClosing(true)
    try {
      await api.post(`/api/personnel/dossiers/${selected.id}/cloture`, { signature, motif })
      await openTimeline(selected)
      await load(query.trim())
      toast.success(t('personnel.dossier.clotureReussie'))
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.dossier.clotureSignature')))
    } finally {
      setClosing(false)
    }
  }

  const saveVitaux = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    const numOrNull = (value: string) => (value.trim() === '' ? null : Number(value))
    setSavingVitaux(true)
    try {
      await api.post(`/api/personnel/dossiers/${selected.id}/signes-vitaux`, {
        signesVitaux: {
          poidsKg: numOrNull(vitalForm.poids),
          tailleCm: numOrNull(vitalForm.taille),
          temperatureC: numOrNull(vitalForm.temperatureC),
          tensionArterialeGauche: vitalForm.tensionGauche.trim() || undefined,
          tensionArterialeDroite: vitalForm.tensionDroite.trim() || undefined,
          poulsParMin: numOrNull(vitalForm.pouls),
          spo2: numOrNull(vitalForm.spo2),
          glycemieMmol: numOrNull(vitalForm.glycemie),
          notes: vitalForm.notes.trim() || undefined,
        },
      })
      toast.success(t('personnel.actes.vitauxEnregistre'))
      setVitalForm({ temperatureC: '', tensionGauche: '', tensionDroite: '', pouls: '', spo2: '', glycemie: '', poids: '', taille: '', notes: '' })
      await openTimeline(selected)
    } catch (err: any) {
      toast.error(apiErrorMessage(err, t('personnel.commun.erreur')))
    } finally {
      setSavingVitaux(false)
    }
  }

  const saveNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    if (!noteTitre.trim() && !noteContenu.trim()) return
    setSavingNote(true)
    try {
      const effectiveType = noteTypes.includes(noteType) ? noteType : noteTypes[0]
      await api.post(`/api/personnel/dossiers/${selected.id}/notes`, {
        type: effectiveType,
        titre: noteTitre.trim() || undefined,
        contenu: noteContenu.trim(),
      })
      toast.success(t('personnel.actes.noteEnregistree'))
      setNoteTitre('')
      setNoteContenu('')
      await openTimeline(selected)
    } catch (err: any) {
      toast.error(apiErrorMessage(err, t('personnel.commun.erreur')))
    } finally {
      setSavingNote(false)
    }
  }

  const emitDocument = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected || !docSignature) {
      toast.error(t('personnel.dossier.clotureSignature'))
      return
    }
    setSavingDoc(true)
    try {
      await api.post(`/api/personnel/dossiers/${selected.id}/documents`, {
        kind: docKind,
        titre: docTitre.trim() || undefined,
        contenu: docContenu.trim(),
        signatureImage: docSignature,
      })
      toast.success(t('personnel.actes.documentEcrit'))
      setDocTitre('')
      setDocContenu('')
      await openTimeline(selected)
    } catch (err: any) {
      toast.error(apiErrorMessage(err, t('personnel.commun.erreur')))
    } finally {
      setSavingDoc(false)
    }
  }

  const downloadPdf = (acte: Evenement) => {
    if (!selected) return
    void api
      .get(`/api/personnel/dossiers/${selected.id}/document/${acte.id}/pdf`, { responseType: 'blob' })
      .then((res) => {
        const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
        const link = document.createElement('a')
        link.href = url
        link.download = `document-${acte.id}.pdf`
        link.click()
        URL.revokeObjectURL(url)
      })
  }

  const inputCls = 'w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white'

  return (
    <div className="py-4 sm:py-6">
      <h2 className="font-display text-lg font-semibold text-[#0F2C52] dark:text-white">
        {t('personnel.dossiers.titre')}
      </h2>

      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden />
        <input
          value={query}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={t('personnel.dossiers.rechercher')}
          className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2.5 pl-9 pr-3.5 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
        />
      </div>

      <GlassCard className="mt-4 p-2">
        {loading ? (
          <div className="py-10"><LoadingSpinner /></div>
        ) : dossiers.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.dossiers.aucun')}</p>
        ) : (
          <ul className="divide-y divide-[#F3F4F6] dark:divide-white/5">
            {dossiers.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => openTimeline(d)}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-3 text-left text-sm hover:bg-[#F9FAFB] dark:hover:bg-white/5 ${
                    selected?.id === d.id ? 'bg-[#F3F4F6] dark:bg-white/5' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <ClipboardList className="h-4 w-4 shrink-0 text-[#9CA3AF]" aria-hidden />
                    <div>
                      <p className="font-semibold text-[#111827] dark:text-white">
                        {d.patient ? `${d.patient.prenom} ${d.patient.nom}` : '-'}
                        <span className="ml-2 align-middle"><MaternityBadges flag={d.maternite} compact /></span>
                      </p>
                      <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                        {t('personnel.dossiers.numero')} {d.numero} · {t('personnel.dossiers.ouvertLe')} {new Date(d.createdAt).toLocaleDateString(locale)}
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold text-[#0F2C52] dark:text-mint-400">
                        {t('personnel.dossier.visites')} : {d.nombreVisites ?? 0}
                        {d.derniereVisiteAt
                          ? ` · ${t('personnel.dossier.derniereVisite')} ${new Date(d.derniereVisiteAt).toLocaleDateString(locale)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                    d.statut === 'OUVERT'
                      ? 'bg-mint-50 text-mint-700 dark:bg-mint-500/10 dark:text-mint-400'
                      : 'bg-[#F3F4F6] text-[#6B7280] dark:bg-white/5 dark:text-[#9CA3AF]'
                  }`}>
                    {d.statut === 'OUVERT' ? t('personnel.dossiers.ouvert') : t('personnel.dossiers.clos')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {selected && (
        <section className="mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
              {t('personnel.dossiers.timeline')} · {selected.patient ? `${selected.patient.prenom} ${selected.patient.nom}` : selected.numero}
            </h3>
            <MaternityBadges flag={selected.maternite} />
          </div>
          <GlassCard className="mt-3 p-4">
            {timelineLoading ? (
              <div className="py-8"><LoadingSpinner /></div>
            ) : evenements.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.dossiers.aucunEvenement')}</p>
            ) : (
              <ol className="space-y-4">
                {evenements.map((ev) => (
                  <li key={ev.id} className="relative border-l-2 border-[#E5E7EB] pl-4 dark:border-white/10">
                    <span className="absolute -left-[6px] top-1.5 h-2 w-2 rounded-full bg-[#0F2C52] dark:bg-mint-500" aria-hidden />
                    <p className="text-sm font-semibold text-[#111827] dark:text-white">{ev.titre}</p>
                    <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {t(`personnel.dossiers.types.${ev.type}`)}
                      {ev.auteur ? ` · ${ev.auteur}` : ''} · {new Date(ev.createdAt).toLocaleString(locale)}
                    </p>
                    {ev.type === 'SIGNE_VITAUX' ? (
                      <VitalEventDetails details={ev.details} />
                    ) : ev.details?.contenu ? (
                      <p className="mt-1.5 whitespace-pre-wrap text-xs leading-5 text-[#374151] dark:text-[#D1D5DB]">{String(ev.details.contenu).slice(0, 600)}</p>
                    ) : ev.type === 'ACCUEIL' && ev.details?.motifs ? (
                      <p className="mt-1.5 text-xs leading-5 text-[#374151] dark:text-[#D1D5DB]"><span className="font-semibold">{t('personnel.accueil.motifs')} : </span>{String(ev.details.motifs).slice(0, 400)}</p>
                    ) : null}
                    {ev.signatureHash && (
                      <p className="mt-1.5 flex items-center gap-1 text-xs text-mint-700 dark:text-mint-400">
                        <Fingerprint className="h-3.5 w-3.5" aria-hidden />
                        {t('personnel.dossiers.signe')} · <code className="text-[11px]">{ev.signatureHash.slice(0, 16)}…</code>
                      </p>
                    )}
                    {ev.cachetUrl && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                        <Stamp className="h-3.5 w-3.5" aria-hidden />
                        {t('personnel.dossier.cachet')}
                        <img
                          src={ev.cachetUrl}
                          alt=""
                          className="h-6 w-6 rounded object-contain"
                        />
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </GlassCard>

          {/* Prise en charge : constantes, notes, documents */}
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <GlassCard className="p-4">
              <h4 className="flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
                <HeartPulse className="h-4 w-4 text-rose-500" aria-hidden="true" />
                {t('personnel.actes.vitauxHistorique')}
              </h4>
              {vitaux.length === 0 ? (
                <p className="mt-2 text-xs text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.actes.vitauxAucune')}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {vitaux.slice(0, 5).map((v) => {
                    const cells: Array<{ label: string; value: string }> = []
                    const push = (label: string, value: string | number | null | undefined) => {
                      if (value === null || value === undefined || value === '') return
                      cells.push({ label, value: String(value) })
                    }
                    push(t('personnel.accueil.ageAns'), v.ageAns)
                    push(t('personnel.accueil.poids'), v.poidsKg)
                    push(t('personnel.accueil.taille'), v.tailleCm)
                    push(t('personnel.accueil.temperature'), v.temperatureC)
                    push(t('personnel.accueil.taGauche'), v.tensionArterialeGauche)
                    push(t('personnel.accueil.taDroite'), v.tensionArterialeDroite)
                    push(t('personnel.accueil.pouls'), v.poulsParMin)
                    push(t('personnel.accueil.spo2'), v.spo2)
                    push(t('personnel.accueil.glycemie'), v.glycemieMmol)
                    return (
                      <li key={v.id} className="rounded-xl border border-[#E3ECF5] bg-[#F8FBFE] px-3 py-2.5 text-xs dark:border-white/5 dark:bg-white/5">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                          <p className="font-semibold text-[#0F2C52] dark:text-white">{new Date(v.recordedAt).toLocaleString(locale)}</p>
                          {v.saisiPar ? <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">{v.saisiPar}</p> : null}
                        </div>
                        {cells.length > 0 ? (
                          <dl className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {cells.map((cell) => (
                              <div key={cell.label} className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-inset ring-[#E5EDF4] dark:bg-white/5 dark:ring-white/5">
                                <dt className="text-[9px] font-semibold uppercase tracking-wide text-[#8A9BB0] dark:text-white/40">{cell.label}</dt>
                                <dd className="mt-0.5 tabular-nums text-[11px] font-semibold text-[#0F2C52] dark:text-white">{cell.value}</dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <p className="mt-2 text-[11px] text-[#9CA3AF]">-</p>
                        )}
                        {v.notes ? (
                          <p className="mt-2 rounded-lg bg-white px-2 py-1.5 text-[11px] leading-4 text-[#4B5563] ring-1 ring-inset ring-[#E5EDF4] dark:bg-white/5 dark:text-[#D1D5DB] dark:ring-white/5">
                            {v.notes}
                          </p>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              )}
              {canVitaux ? (
                <form onSubmit={saveVitaux} className="mt-3 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input value={vitalForm.temperatureC} onChange={(e) => setVitalForm((f) => ({ ...f, temperatureC: e.target.value }))} placeholder={`${t('personnel.accueil.temperature')} (°C)`} inputMode="decimal" className={inputCls} />
                    <input value={vitalForm.tensionGauche} onChange={(e) => setVitalForm((f) => ({ ...f, tensionGauche: e.target.value }))} placeholder={`${t('personnel.accueil.taGauche')} (120/80)`} aria-label={t('personnel.accueil.taGauche')} className={inputCls} />
                    <input value={vitalForm.tensionDroite} onChange={(e) => setVitalForm((f) => ({ ...f, tensionDroite: e.target.value }))} placeholder={`${t('personnel.accueil.taDroite')} (120/80)`} aria-label={t('personnel.accueil.taDroite')} className={inputCls} />
                    <input value={vitalForm.pouls} onChange={(e) => setVitalForm((f) => ({ ...f, pouls: e.target.value }))} placeholder={t('personnel.accueil.pouls')} inputMode="numeric" className={inputCls} />
                    <input value={vitalForm.spo2} onChange={(e) => setVitalForm((f) => ({ ...f, spo2: e.target.value }))} placeholder={t('personnel.accueil.spo2')} inputMode="numeric" className={inputCls} />
                    <input value={vitalForm.glycemie} onChange={(e) => setVitalForm((f) => ({ ...f, glycemie: e.target.value }))} placeholder={t('personnel.accueil.glycemie')} inputMode="decimal" className={inputCls} />
                    <input value={vitalForm.poids} onChange={(e) => setVitalForm((f) => ({ ...f, poids: e.target.value }))} placeholder={t('personnel.accueil.poids')} inputMode="decimal" className={inputCls} />
                    <input value={vitalForm.taille} onChange={(e) => setVitalForm((f) => ({ ...f, taille: e.target.value }))} placeholder={t('personnel.accueil.taille')} inputMode="decimal" className={inputCls} />
                  </div>
                  <button type="submit" disabled={savingVitaux} className="w-full rounded-lg bg-[#0F2C52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16395F] disabled:opacity-60 dark:bg-mint-600">
                    {savingVitaux ? <LoadingSpinner size="sm" /> : t('personnel.actes.vitauxAjouter')}
                  </button>
                </form>
              ) : null}
            </GlassCard>

            <GlassCard className="p-4">
              {noteTypes.length > 0 ? (
                <h4 className="flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
                  <NotebookPen className="h-4 w-4 text-[#1E3A5F] dark:text-emerald-300" aria-hidden="true" />
                  {t('personnel.actes.noteAjouter')}
                </h4>
              ) : null}
              {noteTypes.length > 0 ? (
                <form onSubmit={saveNote} className="mt-3 space-y-2">
                  <select value={noteTypes.includes(noteType) ? noteType : noteTypes[0]} onChange={(e) => setNoteType(e.target.value)} className={inputCls} aria-label={t('personnel.actes.noteType')}>
                    {noteTypes.map((kind) => (
                      <option key={kind} value={kind}>{t(`personnel.dossiers.types.${kind}`)}</option>
                    ))}
                  </select>
                  <input value={noteTitre} onChange={(e) => setNoteTitre(e.target.value)} placeholder={t('personnel.actes.noteTitre')} className={inputCls} />
                  <textarea value={noteContenu} onChange={(e) => setNoteContenu(e.target.value)} placeholder={t('personnel.actes.noteContenu')} rows={3} className={inputCls} />
                  <button type="submit" disabled={savingNote} className="w-full rounded-lg bg-[#0F2C52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16395F] disabled:opacity-60 dark:bg-mint-600">
                    {savingNote ? <LoadingSpinner size="sm" /> : t('personnel.actes.noteAjouter')}
                  </button>
                </form>
              ) : null}

              <h4 className="mt-5 flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
                <FileText className="h-4 w-4 text-[#14735A]" aria-hidden="true" />
                {t('personnel.actes.documentTitre0')}
              </h4>
              {documents.length === 0 ? (
                <p className="mt-2 text-xs text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.actes.documentAucun')}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {documents.map((acte) => (
                    <li key={acte.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#F8FBFE] px-3 py-2 dark:bg-white/5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#0F2C52] dark:text-white">{acte.titre}</p>
                        <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                          {new Date(acte.createdAt).toLocaleDateString(locale)}
                          {typeof acte.details?.reference === 'string' ? ` · ${acte.details.reference}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button type="button" onClick={() => setPreviewDoc(acte)} className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] px-2 py-1 text-[11px] font-semibold text-[#374151] transition hover:bg-[#F3F4F6] dark:border-white/10 dark:text-white/80 dark:hover:bg-white/10" aria-label={t('documents.preview.titre')}>
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          {t('documents.preview.titre')}
                        </button>
                        <button type="button" onClick={() => downloadPdf(acte)} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#0F2C52] px-2 py-1 text-[11px] font-semibold text-white dark:bg-mint-600">
                          <Download className="h-3 w-3" aria-hidden="true" />
                          PDF
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </GlassCard>
          </div>

          {/* Émission d'un document officiel signé + cacheté */}
          {canDocumentOfficiel ? (
          <GlassCard className="mt-4 p-4 sm:p-5">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
              <PenLine className="h-4 w-4 text-[#14735A]" aria-hidden="true" />
              {t('personnel.actes.documentAjouter')}
            </h4>
            <p className="mt-1 text-xs leading-5 text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.actes.signerIntro')}</p>
            <div className="mt-3 grid gap-4 xl:grid-cols-2">
              <form onSubmit={emitDocument} className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <select value={docKind} onChange={(e) => setDocKind(e.target.value)} className={inputCls} aria-label={t('personnel.actes.documentKind')}>
                    {DOCUMENT_KINDS.map((kind) => (
                      <option key={kind} value={kind}>{kind.replaceAll('_', ' ')}</option>
                    ))}
                  </select>
                  <input value={docTitre} onChange={(e) => setDocTitre(e.target.value)} placeholder={t('personnel.actes.noteTitre')} className={inputCls} />
                </div>
                <textarea value={docContenu} onChange={(e) => setDocContenu(e.target.value)} placeholder={t('personnel.actes.documentContenu')} rows={6} className={inputCls} />
                <SignaturePad value={docSignature} onChange={setDocSignature} />
                <button
                  type="submit"
                  disabled={savingDoc || !docSignature}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--accent,#0F2C52)] px-4 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  <PenLine className="h-4 w-4" aria-hidden="true" />
                  {savingDoc ? t('personnel.profil.envoi') : t('personnel.actes.signer')}
                </button>
              </form>

              {/* Aperçu fidèle du document scellé (miroir du gabarit PDF serveur). */}
              <div aria-live="polite" className="min-w-0">
                <div className="max-h-[600px] overflow-auto rounded-lg border border-[#E7E2D6] bg-[#EDEFF3] shadow-sm dark:border-white/10">
                  <div style={{ zoom: 0.66 }}>
                    <ActePDFTemplate
                      kind={docKind}
                      titre={docTitre}
                      contenu={docContenu}
                      date={new Date().toLocaleDateString(locale, { day: '2-digit', month: 'long', year: 'numeric' })}
                      patientPrenom={selected?.patient?.prenom ?? ''}
                      patientNom={selected?.patient?.nom ?? ''}
                      dossierNumero={selected?.numero ?? null}
                      signatairePrenom={registeredSignature?.prenom ?? null}
                      signataireNom={registeredSignature?.nom ?? null}
                      signataireFonction={registeredSignature?.grade ?? null}
                      signatureImage={docSignature || null}
                      seal={etablissementSeal
                        ? { ...etablissementSeal, cachetUrl: cachet ?? etablissementSeal.cachetUrl }
                        : cachet && moi?.etablissement
                          ? { centreId: Number(moi.etablissement.id) || 0, nom: moi.etablissement.nom ?? 'MediSecours', ville: moi.etablissement.ville ?? null, cachetUrl: cachet }
                          : null}
                    />
                  </div>
                </div>
                <p className="mt-2 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#14735A] dark:text-emerald-300">
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('documents.preview.affiche')}
                </p>
              </div>
            </div>
          </GlassCard>
          ) : null}

          {/* Clôture signée : l'acte est non répudiable (empreinte SHA-256)
              et porte le cachet de l'établissement. La carte « clôturé » n'est
              affichée que si le dossier l'est réellement : jamais pour un
              dossier ouvert dont le rôle ne peut pas clôturer. */}
          {selected?.statut === 'OUVERT' ? (
            canCloture ? (
            <GlassCard className="mt-4 p-4 sm:p-5">
              <h4 className="flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
                {t('personnel.dossier.cloturer')}
              </h4>
              <p className="mt-1 text-xs leading-5 text-[#6B7280] dark:text-[#9CA3AF]">
                {t('personnel.dossier.clotureSignature')}
              </p>

              <div className="mt-3">
                <SignaturePad onChange={setSignature} />
              </div>

              <input
                value={motif}
                onChange={(event) => setMotif(event.target.value)}
                placeholder={t('personnel.dossier.clotureMotif')}
                className="mt-3 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
              />

              <button
                type="button"
                disabled={closing || !signature}
                onClick={closeDossier}
                className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--accent,#0F2C52)] px-4 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
                {closing ? t('personnel.profil.envoi') : t('personnel.dossier.cloturer')}
              </button>
            </GlassCard>
            ) : null
          ) : (
            <GlassCard className="mt-4 p-4 sm:p-5">
              <p className="flex items-center gap-2 text-sm font-semibold text-mint-700 dark:text-mint-400">
                <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                {t('personnel.dossier.clotureReussie')}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                {t('personnel.dossier.nonRepudiable')}
              </p>
            </GlassCard>
          )}
        </section>
      )}

      {/* Aperçu signé (lecture seule) du document officiel */}
      <DocumentPreviewModal
        open={previewDoc !== null}
        onClose={() => setPreviewDoc(null)}
        src={previewDoc && selected ? `/api/personnel/dossiers/${selected.id}/document/${previewDoc.id}/pdf` : null}
        fileName={previewDoc ? `document-${previewDoc.id}.pdf` : null}
        mimeType="application/pdf"
        title={previewDoc?.titre}
        signed={Boolean(previewDoc?.signatureHash)}
      />
    </div>
  )
}

export default function PersonnelDossiersPage() {
  return (
    <Suspense fallback={<div className="py-10"><LoadingSpinner /></div>}>
      <PersonnelDossiersContent />
    </Suspense>
  )
}
