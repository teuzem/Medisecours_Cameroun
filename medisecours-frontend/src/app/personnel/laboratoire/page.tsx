'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  Eye,
  FileText,
  FlaskConical,
  FolderOpen,
  Loader2,
  Microscope,
  PenLine,
  Phone,
  Plus,
  RefreshCw,
  ScanLine,
  Send,
  Siren,
  Syringe,
  Trash2,
  UploadCloud,
  type LucideIcon,
} from 'lucide-react'

import api from '../../../api/axios'
import GlassCard from '../../../components/ui/GlassCard'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import Modal from '../../../components/ui/Modal'
import SignaturePad from '../../../components/ui/SignaturePad'
import { useToast } from '../../../components/ui/Toast'
import { imgUrl } from '../../../lib/config'
import AdvancedSearchInput from '../../../components/search/AdvancedSearchInput'
import DocumentPreviewModal from '../../../components/documents/DocumentPreviewModal'
import { useMySignature } from '../../../lib/documentSeals'
import {
  extractLabDocument,
  parseLabResults,
  terminateLabOcr,
  type OcrOutcome,
  type OcrResultLine,
} from '../../../lib/labOcr'

import { apiErrorMessage } from '../../../lib/apiError'
type LabPatient = {
  id: string
  nom: string
  prenom: string
  telephone?: string | null
  email?: string | null
}

type LabDossier = {
  id: number
  numero: string
}

type LabResultLine = {
  code: string
  libelle: string
  valeur: string
  unite: string
  reference: string
  interpretation: string
}

type LabExam = {
  id: number
  numero: string
  typeExamen: string
  libelle: string
  priorite: string
  statut: string
  prelevementAt?: string | null
  resultatAt?: string | null
  resultats?: LabResultLine[] | null
  conclusion?: string | null
  commentaire?: string | null
  ocrTexte?: string | null
  ocrConfiance?: number | null
  documentUrl?: string | null
  signatureHash?: string | null
  cachetUrl?: string | null
  valideAt?: string | null
  publieAt?: string | null
  createdAt: string
  updatedAt: string
  patient: LabPatient | null
  dossier: LabDossier | null
  demandePar?: string | null
  technicien?: string | null
  validePar?: string | null
}

type LabDashboard = {
  parStatut: Record<string, number>
  publiesJour: number
  enAttente: number
  enAnalyse: number
  aValider: number
  urgents: number
}

type DossierOption = {
  id: number
  numero: string
  statut: string
  createdAt?: string
  patient: LabPatient | null
}

const LAB_TYPES = [
  'HEMATOLOGIE',
  'BIOCHIMIE',
  'MICROBIOLOGIE',
  'SEROLOGIE',
  'HORMONOLOGIE',
  'IMMUNOLOGIE',
  'TOXICOLOGIE',
  'ANATOMOPATHOLOGIE',
  'AUTRE',
] as const

const PRIORITIES = ['NORMALE', 'URGENTE', 'STAT'] as const

const STATUS_FILTERS = [
  'DEMANDE',
  'PRELEVE',
  'EN_ANALYSE',
  'A_VALIDER',
  'VALIDE',
  'PUBLIE',
  'ANNULE',
] as const

const STATUS_RANK: Record<string, number> = {
  DEMANDE: 0,
  PRELEVE: 1,
  EN_ANALYSE: 2,
  A_VALIDER: 3,
  VALIDE: 4,
  PUBLIE: 5,
}

const STATUS_TONES: Record<string, string> = {
  DEMANDE:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
  PRELEVE:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200',
  EN_ANALYSE:
    'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200',
  A_VALIDER:
    'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200',
  VALIDE:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
  PUBLIE:
    'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-100',
  ANNULE:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/50',
}

const PRIORITY_TONES: Record<string, string> = {
  NORMALE:
    'border-[#E4E0D5] bg-white text-[#6B7280] dark:border-white/10 dark:bg-white/5 dark:text-white/60',
  URGENTE:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
  STAT:
    'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200',
}

const PRIORITY_DOTS: Record<string, string> = {
  NORMALE: 'bg-emerald-500',
  URGENTE: 'bg-amber-500',
  STAT: 'bg-red-500',
}

const KPI_TONES: Record<string, string> = {
  navy: 'bg-[#1E3A5F] text-white',
  mint: 'bg-emerald-600 text-white',
  amber: 'bg-amber-500 text-white',
  sky: 'bg-sky-600 text-white',
  red: 'bg-red-600 text-white',
}

const FIELD_CLASS =
  'w-full rounded-xl border border-[#E2DDD2] bg-white px-3 py-2 text-sm text-[#111827] outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-white/10 dark:bg-[#0B1A33] dark:text-white'

const LABEL_CLASS = 'mb-1.5 block text-xs font-semibold text-[#374151] dark:text-white/70'

const BUTTON_PRIMARY =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#0F2C52] px-4 text-sm font-semibold text-white transition hover:bg-[#16395F] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500'

const BUTTON_MINT =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50'

const BUTTON_GHOST =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#D8D3C8] bg-white px-4 text-sm font-semibold text-[#26384F] transition hover:bg-[#F7F5EF] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-white/80 dark:hover:bg-white/10'

const BUTTON_DANGER =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200'

function blankLine(): LabResultLine {
  return { code: '', libelle: '', valeur: '', unite: '', reference: '', interpretation: '' }
}

function normalizeLine(line: Partial<LabResultLine> | OcrResultLine): LabResultLine {
  return {
    code: String(line.code ?? ''),
    libelle: String(line.libelle ?? ''),
    valeur: String(line.valeur ?? ''),
    unite: String(line.unite ?? ''),
    reference: String(line.reference ?? ''),
    interpretation: String(line.interpretation ?? ''),
  }
}

function patientName(patient: LabPatient | null): string {
  if (!patient) return ''
  return `${patient.prenom ?? ''} ${patient.nom ?? ''}`.trim()
}

function initialsOf(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'LA'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function formatDateTime(value: string | null | undefined, locale: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const options: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }
  return new Intl.DateTimeFormat(locale.startsWith('fr') ? 'fr-FR' : 'en-GB', options).format(date)
}

function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale.startsWith('fr') ? 'fr-FR' : 'en-GB').format(value)
}

function absoluteMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null
  if (path.startsWith('data:') || path.startsWith('http://') || path.startsWith('https://')) return path
  return imgUrl(path)
}

function interpretationTone(value: string): string {
  switch (value) {
    case 'HAUT':
      return 'text-amber-700 dark:text-amber-300'
    case 'BAS':
      return 'text-sky-700 dark:text-sky-300'
    case 'ANORMAL':
      return 'text-red-700 dark:text-red-300'
    default:
      return 'text-[#111827] dark:text-white'
  }
}

function interpretationChip(value: string): string {
  switch (value) {
    case 'HAUT':
      return 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-200'
    case 'BAS':
      return 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-200'
    case 'ANORMAL':
      return 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-200'
    default:
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-200'
  }
}

function KpiCard({
  icon: Icon,
  label,
  value,
  tone,
  caption,
  delay,
}: {
  icon: LucideIcon
  label: string
  value: string
  tone: keyof typeof KPI_TONES
  caption?: string
  delay?: number
}) {
  return (
    <div
      className="wdg-anim rounded-xl border border-[#E3DED2] bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1A33]"
      style={delay != null ? { animationDelay: `${delay}ms` } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium text-[#6B7C93] dark:text-white/55">
          {label}
        </p>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${KPI_TONES[tone]}`}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-2 font-display text-[1.6rem] font-semibold leading-none tabular-nums text-[#0F2C52] dark:text-white">
        {value}
      </p>
      {caption && <p className="mt-1.5 text-[11px] text-[#8A97A8] dark:text-white/40">{caption}</p>}
    </div>
  )
}

function BulletinTimeline({
  status,
  labels,
  dates,
}: {
  status: string
  labels: string[]
  dates: string[]
}) {
  const rank = STATUS_RANK[status] ?? -1
  const cancelled = status === 'ANNULE'

  return (
    <div className="relative">
      <div className="h-1.5 overflow-hidden rounded-full bg-[#ECE8DE] dark:bg-white/10">
        <div
          className={`h-full rounded-full transition duration-500 ${cancelled ? 'bg-red-400' : 'bg-emerald-500'}`}
          style={{ width: `${cancelled ? 100 : Math.max(0, Math.min(100, (rank / 5) * 100))}%` }}
        />
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {labels.map((label, index) => {
          const done = !cancelled && rank > index
          const current = !cancelled && rank === index
          return (
            <li
              key={label}
              className={`rounded-lg border px-2 py-2 ${
                done
                  ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-500/10'
                  : current
                    ? 'border-emerald-300 bg-white  dark:border-emerald-400/40 dark:bg-white/5'
                    : 'border-[#ECE8DE] bg-[#FCFBF7] dark:border-white/10 dark:bg-white/[0.03]'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                    done
                      ? 'bg-emerald-500 text-white'
                      : current
                        ? 'border border-emerald-500 bg-white text-emerald-700 dark:bg-[#0B1A33] dark:text-emerald-300'
                        : 'bg-[#ECE8DE] text-[#8A97A8] dark:bg-white/10 dark:text-white/40'
                  }`}
                >
                  {done ? <Check className="h-3 w-3" aria-hidden="true" /> : index + 1}
                </span>
                <p
                  className={`truncate text-[11px] font-semibold ${
                    done || current
                      ? 'text-[#132B45] dark:text-white'
                      : 'text-[#8A97A8] dark:text-white/45'
                  }`}
                >
                  {label}
                </p>
              </div>
              <p className="mt-1 truncate text-[11px] text-[#8A97A8] dark:text-white/40">
                {dates[index] || '\u00a0'}
              </p>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export default function LaboratoirePage() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const { signature: registeredSignature } = useMySignature()
  const locale = i18n.resolvedLanguage ?? i18n.language ?? 'fr'

  const [dashboard, setDashboard] = useState<LabDashboard | null>(null)
  const [examens, setExamens] = useState<LabExam[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [statutFilter, setStatutFilter] = useState('')
  const [prioriteFilter, setPrioriteFilter] = useState('')

  const [detailOpen, setDetailOpen] = useState(false)
  const [selected, setSelected] = useState<LabExam | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [lines, setLines] = useState<LabResultLine[]>([blankLine()])
  const [conclusion, setConclusion] = useState('')
  const [commentaire, setCommentaire] = useState('')
  const [ocrText, setOcrText] = useState('')
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null)
  const [documentUrl, setDocumentUrl] = useState('')
  const [previewDoc, setPreviewDoc] = useState(false)
  const [savingResults, setSavingResults] = useState(false)
  const [signature, setSignature] = useState('')
  const [validating, setValidating] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publishConfirm, setPublishConfirm] = useState(false)
  const [transitioning, setTransitioning] = useState<'prelevement' | 'analyser' | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelMotif, setCancelMotif] = useState('')
  const [cancelConfirm, setCancelConfirm] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [dossiers, setDossiers] = useState<DossierOption[]>([])
  const [loadingDossiers, setLoadingDossiers] = useState(false)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({
    dossierId: '',
    typeExamen: 'BIOCHIMIE',
    libelle: '',
    priorite: 'NORMALE',
    commentaire: '',
  })

  const [scanOpen, setScanOpen] = useState(false)
  const [scanFile, setScanFile] = useState<File | null>(null)
  const [scanPreview, setScanPreview] = useState<string | null>(null)
  const [scanRunning, setScanRunning] = useState(false)
  const [scanApplying, setScanApplying] = useState(false)
  const [scanProgress, setScanProgress] = useState(0)
  const [scanStage, setScanStage] = useState('')
  const [scanOutcome, setScanOutcome] = useState<OcrOutcome | null>(null)
  const [scanLines, setScanLines] = useState<OcrResultLine[]>([])
  const [scanError, setScanError] = useState('')
  const [scanApplyArmed, setScanApplyArmed] = useState(false)
  const [showRawText, setShowRawText] = useState(false)
  const scanInputRef = useRef<HTMLInputElement | null>(null)

  const listQuery = useMemo(() => {
    const params = new URLSearchParams()
    if (statutFilter) params.set('statut', statutFilter)
    if (prioriteFilter) params.set('priorite', prioriteFilter)
    const needle = query.trim()
    if (needle) params.set('q', needle)
    return params.toString()
  }, [prioriteFilter, query, statutFilter])
  const requestId = useRef(0)

  const load = useCallback(
    (options?: { silent?: boolean }) => {
      const id = ++requestId.current
      return Promise.all([
        api.get<LabDashboard>('/api/personnel/laboratoire/tableau'),
        api.get<{ examens: LabExam[] }>(
          `/api/personnel/laboratoire/examens${listQuery ? `?${listQuery}` : ''}`,
        ),
      ])
        .then(([dashboardRes, listRes]) => {
          if (id !== requestId.current) return
          setDashboard(dashboardRes.data)
          setExamens(listRes.data?.examens ?? [])
          setLoadError('')
        })
        .catch((error: any) => {
          if (id !== requestId.current) return
          if (error?.response?.status === 403) {
            setLoadError(t('personnel.laboratoire.erreurs.acces'))
          } else {
            setLoadError(t('personnel.laboratoire.erreurs.chargement'))
          }
        })
        .finally(() => {
          if (id !== requestId.current) return
          setRefreshing(false)
          if (!options?.silent) setLoading(false)
        })
    },
    [listQuery, t],
  )

  const firstLoad = useRef(true)
  useEffect(() => {
    if (firstLoad.current) {
      firstLoad.current = false
      void load()
      return
    }
    const timer = window.setTimeout(() => {
      void load({ silent: true })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [load])

  // Rafraîchissement automatique toutes les 20 s : la file d'examens suit
  // l'activité réelle (demandes créées ou validées par les autres postes).
  useEffect(() => {
    const timer = window.setInterval(() => {
      void load({ silent: true })
    }, 20000)
    return () => window.clearInterval(timer)
  }, [load])

  useEffect(() => {
    return () => {
      void terminateLabOcr()
    }
  }, [])

  useEffect(() => {
    if (!scanPreview) return
    return () => URL.revokeObjectURL(scanPreview)
  }, [scanPreview])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return examens.filter((exam) => {
      if (statutFilter && exam.statut !== statutFilter) return false
      if (prioriteFilter && exam.priorite !== prioriteFilter) return false
      if (!needle) return true
      const haystack = [
        exam.numero,
        exam.libelle,
        exam.patient?.nom,
        exam.patient?.prenom,
        exam.dossier?.numero,
      ]
      return haystack.some((value) => value?.toLowerCase().includes(needle))
    })
  }, [examens, prioriteFilter, query, statutFilter])

  const applyExam = useCallback((exam: LabExam) => {
    setSelected((current) => (current && current.id === exam.id ? exam : current))
    setExamens((current) => current.map((item) => (item.id === exam.id ? exam : item)))
  }, [])

  const openExam = useCallback(
    async (exam: LabExam) => {
      setDetailOpen(true)
      setSelected(exam)
      setDetailLoading(true)
      setPublishConfirm(false)
      setCancelConfirm(false)
      setCancelMotif('')
      setLines([blankLine()])
      setConclusion('')
      setCommentaire('')
      setOcrText('')
      setOcrConfidence(null)
      setDocumentUrl('')
      setSignature('')
      try {
        const { data } = await api.get<{ examen: LabExam }>(`/api/personnel/laboratoire/examens/${exam.id}`)
        const fresh = data.examen
        setSelected(fresh)
        setLines(fresh.resultats?.length ? fresh.resultats.map(normalizeLine) : [blankLine()])
        setConclusion(fresh.conclusion ?? '')
        setCommentaire(fresh.commentaire ?? '')
        setOcrText(fresh.ocrTexte ?? '')
        setOcrConfidence(fresh.ocrConfiance ?? null)
        setDocumentUrl(fresh.documentUrl ?? '')
        if (fresh.statut === 'A_VALIDER') {
          setSignature(registeredSignature?.imageData ?? '')
        }
      } catch (error: any) {
        setDetailOpen(false)
        setSelected(null)
        toast.error(apiErrorMessage(error, t('personnel.laboratoire.erreurs.chargement')))
      } finally {
        setDetailLoading(false)
      }
    },
    [registeredSignature, t, toast],
  )

  const closeDetail = () => {
    setDetailOpen(false)
    setSelected(null)
    setPublishConfirm(false)
    setCancelConfirm(false)
    setCancelMotif('')
  }

  const statutCount = (status: string) => dashboard?.parStatut?.[status] ?? 0
  const totalCount = Object.values(dashboard?.parStatut ?? {}).reduce((sum, value) => sum + value, 0)

  const transitionExam = async (action: 'prelevement' | 'analyser') => {
    if (!selected) return
    setTransitioning(action)
    try {
      const { data } = await api.post<{ examen: LabExam }>(
        `/api/personnel/laboratoire/examens/${selected.id}/${action}`,
      )
      const fresh = data.examen
      applyExam(fresh)
      setLines((current) => (current.length > 0 ? current : [blankLine()]))
      toast.success(
        t(
          action === 'prelevement'
            ? 'personnel.laboratoire.detail.prelevementOk'
            : 'personnel.laboratoire.detail.analyseOk',
        ),
      )
      void load()
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.laboratoire.erreurs.action')))
    } finally {
      setTransitioning(null)
    }
  }

  const saveResults = async (event?: FormEvent) => {
    event?.preventDefault()
    if (!selected) return
    const usable = lines
      .map(normalizeLine)
      .filter((line) => line.libelle.trim() !== '' || line.valeur.trim() !== '')
    if (usable.length === 0) {
      toast.error(t('personnel.laboratoire.resultats.obligatoire'))
      return
    }

    setSavingResults(true)
    try {
      const { data } = await api.post<{ examen: LabExam }>(
        `/api/personnel/laboratoire/examens/${selected.id}/resultats`,
        {
          resultats: usable,
          conclusion: conclusion.trim() || undefined,
          commentaire: commentaire.trim() || undefined,
          ocrTexte: ocrText || undefined,
          ocrConfiance: ocrConfidence,
          documentUrl: documentUrl || undefined,
        },
      )
      const fresh = data.examen
      applyExam(fresh)
      setSelected(fresh)
      setLines(fresh.resultats?.length ? fresh.resultats.map(normalizeLine) : [blankLine()])
      setSignature((current) => current || registeredSignature?.imageData || '')
      toast.success(t('personnel.laboratoire.resultats.succes'))
      void load()
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.laboratoire.erreurs.action')))
    } finally {
      setSavingResults(false)
    }
  }

  const validateExam = async () => {
    if (!selected) return
    if (!signature) {
      toast.error(t('personnel.laboratoire.validation.signatureManquante'))
      return
    }
    setValidating(true)
    try {
      const { data } = await api.post<{ examen: LabExam }>(
        `/api/personnel/laboratoire/examens/${selected.id}/valider`,
        { signatureImage: signature },
      )
      applyExam(data.examen)
      setSelected(data.examen)
      setSignature('')
      setPublishConfirm(false)
      toast.success(t('personnel.laboratoire.validation.succes'))
      void load()
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.laboratoire.erreurs.action')))
    } finally {
      setValidating(false)
    }
  }

  const publishExam = async () => {
    if (!selected) return
    setPublishing(true)
    try {
      const { data } = await api.post<{ examen: LabExam }>(
        `/api/personnel/laboratoire/examens/${selected.id}/publier`,
      )
      applyExam(data.examen)
      setSelected(data.examen)
      setPublishConfirm(false)
      toast.success(t('personnel.laboratoire.validation.succesPublication'))
      void load()
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.laboratoire.erreurs.action')))
    } finally {
      setPublishing(false)
    }
  }

  const cancelExam = async () => {
    if (!selected) return
    setCancelling(true)
    try {
      const { data } = await api.post<{ examen: LabExam }>(
        `/api/personnel/laboratoire/examens/${selected.id}/annuler`,
        { motif: cancelMotif.trim() || undefined },
      )
      applyExam(data.examen)
      setSelected(data.examen)
      setCancelConfirm(false)
      setCancelMotif('')
      toast.success(t('personnel.laboratoire.validation.succesAnnulation'))
      void load()
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.laboratoire.erreurs.action')))
    } finally {
      setCancelling(false)
    }
  }

  const openCreate = () => {
    setCreateOpen(true)
    setForm({
      dossierId: '',
      typeExamen: 'BIOCHIMIE',
      libelle: '',
      priorite: 'NORMALE',
      commentaire: '',
    })
    setLoadingDossiers(true)
    api
      .get<{ dossiers: DossierOption[] }>('/api/personnel/dossiers')
      .then((response) => {
        const list = response.data?.dossiers ?? []
        setDossiers(list)
        setForm((current) => ({
          ...current,
          dossierId: current.dossierId || (list[0] ? String(list[0].id) : ''),
        }))
      })
      .catch(() => setDossiers([]))
      .finally(() => setLoadingDossiers(false))
  }

  const createExam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!form.dossierId || !form.libelle.trim()) {
      toast.error(t('personnel.laboratoire.creation.erreur'))
      return
    }
    setCreating(true)
    try {
      const { data } = await api.post<{ examen: LabExam }>('/api/personnel/laboratoire/examens', {
        dossierId: Number(form.dossierId),
        typeExamen: form.typeExamen,
        libelle: form.libelle.trim(),
        priorite: form.priorite,
        commentaire: form.commentaire.trim() || undefined,
      })
      setCreateOpen(false)
      toast.success(t('personnel.laboratoire.creation.succes'))
      void load()
      void openExam(data.examen)
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.laboratoire.creation.erreur')))
    } finally {
      setCreating(false)
    }
  }

  const openScan = () => {
    if (!selected) return
    setScanOpen(true)
    setScanFile(null)
    setScanPreview(null)
    setScanRunning(false)
    setScanApplying(false)
    setScanProgress(0)
    setScanStage('')
    setScanOutcome(null)
    setScanLines([])
    setScanError('')
    setScanApplyArmed(false)
    setShowRawText(false)
  }

  const closeScan = useCallback(() => {
    setScanOpen(false)
    setScanFile(null)
    setScanPreview(null)
    setScanRunning(false)
    setScanApplying(false)
    setScanProgress(0)
    setScanStage('')
    setScanOutcome(null)
    setScanLines([])
    setScanError('')
    setScanApplyArmed(false)
    setShowRawText(false)
  }, [])

  const pickScanFile = (file: File) => {
    const allowed = file.type === 'application/pdf' || file.type.startsWith('image/')
    if (!allowed) {
      toast.error(t('personnel.laboratoire.scan.formatRefuse'))
      return
    }
    if (file.size > 12 * 1024 * 1024) {
      toast.error(t('personnel.laboratoire.scan.fichierTropLourd'))
      return
    }
    setScanFile(file)
    setScanPreview(file.type.startsWith('image/') ? URL.createObjectURL(file) : null)
    setScanOutcome(null)
    setScanLines([])
    setScanError('')
    setScanProgress(0)
    setScanStage('')
    setScanApplyArmed(false)
    setShowRawText(false)
  }

  const analyseScan = async () => {
    if (!scanFile || scanRunning) return
    setScanRunning(true)
    setScanError('')
    setScanOutcome(null)
    setScanLines([])
    setScanApplyArmed(false)
    setScanProgress(0.03)
    setScanStage(t('personnel.laboratoire.scan.preparation'))
    try {
      const outcome = await extractLabDocument(scanFile, (message, ratio) => {
        setScanProgress(Math.max(0.03, Math.min(0.99, ratio)))
        const stageKey =
          message === 'ocr.preparing' || message === 'ocr.language'
            ? 'scan.preparation'
            : message === 'ocr.recognizing' || message === 'ocr.starting'
              ? 'scan.reconnaissance'
              : 'scan.enCours'
        setScanStage(t(`personnel.laboratoire.${stageKey}`))
      })
      setScanOutcome(outcome)
      setScanLines(parseLabResults(outcome.text))
      setScanProgress(1)
      setScanStage(t('personnel.laboratoire.scan.termine'))
    } catch {
      setScanError(t('personnel.laboratoire.scan.erreur'))
    } finally {
      setScanRunning(false)
    }
  }

  const applyScan = async () => {
    if (!scanOutcome) return
    const usable = scanLines
      .map(normalizeLine)
      .filter((line) => line.libelle.trim() !== '' || line.valeur.trim() !== '')
    if (usable.length === 0) return

    setScanApplying(true)
    let nextDocumentUrl = documentUrl
    if (scanFile) {
      try {
        const payload = new FormData()
        payload.append('file', scanFile)
        const { data } = await api.post<{ documentUrl: string }>(
          '/api/personnel/laboratoire/documents',
          payload,
        )
        if (data.documentUrl) nextDocumentUrl = data.documentUrl
      } catch {
        toast.error(t('personnel.laboratoire.scan.envoiErreur'))
      }
    }

    setLines(usable)
    setOcrText(scanOutcome.text)
    setOcrConfidence(scanOutcome.confidence)
    setDocumentUrl(nextDocumentUrl)
    setScanApplying(false)
    closeScan()
    toast.success(t('personnel.laboratoire.scan.termine'))
  }

  const editable = selected ? selected.statut === 'EN_ANALYSE' || selected.statut === 'A_VALIDER' : false
  const canCancel = selected ? !['PUBLIE', 'ANNULE'].includes(selected.statut) : false
  const resultLines = selected?.resultats ?? []
  const sourceDocument = absoluteMediaUrl(documentUrl || selected?.documentUrl)
  const timelineLabels = [
    t('personnel.laboratoire.detail.demande'),
    t('personnel.laboratoire.detail.prelevement'),
    t('personnel.laboratoire.detail.analyse'),
    t('personnel.laboratoire.detail.validation'),
    t('personnel.laboratoire.detail.publication'),
  ]
  const timelineDates = selected
    ? [
        formatDateTime(selected.createdAt, locale),
        formatDateTime(selected.prelevementAt, locale),
        formatDateTime(selected.resultatAt, locale),
        formatDateTime(selected.valideAt, locale),
        formatDateTime(selected.publieAt, locale),
      ]
    : ['', '', '', '', '']
  const nextStep =
    selected?.statut === 'DEMANDE'
      ? t('personnel.laboratoire.detail.prelevement')
      : selected?.statut === 'PRELEVE'
        ? t('personnel.laboratoire.detail.analyse')
        : selected?.statut === 'EN_ANALYSE'
          ? t('personnel.laboratoire.detail.validation')
          : selected?.statut === 'A_VALIDER' || selected?.statut === 'VALIDE'
            ? t('personnel.laboratoire.detail.publication')
            : null
  const hasExistingLines = lines.some((line) => line.libelle.trim() !== '' || line.valeur.trim() !== '')

  return (
    <div className="py-5">
      <section className="relative overflow-hidden rounded-xl border border-[#E3DED2] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33] sm:p-6">
        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-[#EAF0F7] text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
                <FlaskConical className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-[1.4rem] font-semibold text-[#0F2C52] dark:text-white sm:text-[1.65rem]">
                  {t('personnel.laboratoire.titre')}
                </h1>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-[#5B6B7F] dark:text-white/60">
                  {t('personnel.laboratoire.sousTitre')}
                </p>
                <p className="mt-2 text-[12px] font-medium text-[#14735A] dark:text-emerald-300">
                  {t('personnel.layout.poste.TECHNICIEN_LABO')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRefreshing(true)
                  void load()
                }}
                disabled={refreshing}
                className={BUTTON_GHOST}
              >
                {refreshing ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                {t('personnel.laboratoire.actions.actualiser')}
              </button>
              <button type="button" onClick={openCreate} className={BUTTON_MINT}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('personnel.laboratoire.actions.nouvelleDemande')}
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 xl:grid-cols-5">
            <KpiCard
              icon={ClipboardList}
              label={t('personnel.laboratoire.kpi.demandes')}
              value={formatNumber(statutCount('DEMANDE'), locale)}
              tone="navy"
              caption={`${formatNumber(statutCount('PRELEVE'), locale)} ${t('personnel.laboratoire.statuts.PRELEVE').toLowerCase()}`}
              delay={0}
            />
            <KpiCard
              icon={Microscope}
              label={t('personnel.laboratoire.kpi.enAnalyse')}
              value={formatNumber(dashboard?.enAnalyse ?? 0, locale)}
              tone="sky"
              delay={35}
            />
            <KpiCard
              icon={Clock3}
              label={t('personnel.laboratoire.kpi.aValider')}
              value={formatNumber(dashboard?.aValider ?? 0, locale)}
              tone="amber"
              delay={70}
            />
            <KpiCard
              icon={Send}
              label={t('personnel.laboratoire.kpi.publiesJour')}
              value={formatNumber(dashboard?.publiesJour ?? 0, locale)}
              tone="mint"
              delay={105}
            />
            <KpiCard
              icon={Siren}
              label={t('personnel.laboratoire.kpi.urgents')}
              value={formatNumber(dashboard?.urgents ?? 0, locale)}
              tone="red"
              delay={140}
            />
          </div>
        </div>
      </section>

      {loadError ? (
        <GlassCard className="mt-5 p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-semibold text-[#132B45] dark:text-white">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              void load()
            }}
            className={`${BUTTON_PRIMARY} mt-4`}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('personnel.laboratoire.actions.actualiser')}
          </button>
        </GlassCard>
      ) : (
        <GlassCard className="mt-5 overflow-hidden p-0">
          <div className="flex flex-col gap-3 border-b border-[#ECE8DE] p-4 dark:border-white/10 lg:flex-row lg:items-center">
            <AdvancedSearchInput
              onSearch={setQuery}
              placeholder={t('personnel.laboratoire.filtres.recherche')}
              ariaLabel={t('personnel.laboratoire.filtres.recherche')}
              inputClassName={`${FIELD_CLASS} min-h-10 pl-9`}
              className="min-w-0 flex-1"
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={prioriteFilter}
                onChange={(event) => setPrioriteFilter(event.target.value)}
                aria-label={t('personnel.laboratoire.filtres.priorite')}
                className={`${FIELD_CLASS} min-h-10 w-auto min-w-[172px]`}
              >
                <option value="">{t('personnel.laboratoire.filtres.priorite')}</option>
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {t(`personnel.laboratoire.priorites.${priority}`)}
                  </option>
                ))}
              </select>
              <span className="rounded-full border border-[#E3DED2] bg-[#FBFAF6] px-3 py-1.5 text-[11px] font-semibold text-[#5B6B7F] dark:border-white/10 dark:bg-white/5 dark:text-white/60">
                {filtered.length === 1
                  ? t('personnel.laboratoire.liste.compteur', { count: 1 })
                  : t('personnel.laboratoire.liste.compteurPluriel', { count: filtered.length })}
              </span>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto border-b border-[#ECE8DE] px-4 py-3 dark:border-white/10">
            <button
              type="button"
              onClick={() => setStatutFilter('')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                statutFilter === ''
                  ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-100'
                  : 'border-[#E3DED2] bg-white text-[#5B6B7F] hover:border-[#C9D2DE] dark:border-white/10 dark:bg-white/5 dark:text-white/60'
              }`}
            >
              {t('personnel.laboratoire.filtres.tous')}
              <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[11px] dark:bg-white/10">
                {formatNumber(totalCount, locale)}
              </span>
            </button>
            {STATUS_FILTERS.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatutFilter(status)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                  statutFilter === status
                    ? 'border-[#14735A] bg-[#EAF7F1] text-[#14735A] dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                    : 'border-[#E3DED2] bg-white text-[#5B6B7F] hover:border-[#C9D2DE] dark:border-white/10 dark:bg-white/5 dark:text-white/60'
                }`}
              >
                {t(`personnel.laboratoire.statuts.${status}`)}
                <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[11px] dark:bg-white/10">
                  {formatNumber(statutCount(status), locale)}
                </span>
              </button>
            ))}
          </div>

          {loading ? (
            <div className="py-16">
              <LoadingSpinner />
            </div>
          ) : filtered.length === 0 ? (
            <div className="grid place-items-center px-6 py-14 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#F1F7F4] text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                <FolderOpen className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-semibold text-[#132B45] dark:text-white">
                {t('personnel.laboratoire.liste.vide')}
              </p>
              <p className="mt-1 max-w-sm text-xs leading-5 text-[#6B7280] dark:text-white/50">
                {t('personnel.laboratoire.liste.videAide')}
              </p>
              <button type="button" onClick={openCreate} className={`${BUTTON_PRIMARY} mt-4`}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('personnel.laboratoire.actions.nouvelleDemande')}
              </button>
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-[#FBFAF6] text-[11px] text-[#8A97A8] dark:bg-white/[0.03] dark:text-white/40">
                    <tr>
                      <th className="w-3 py-2.5 pl-4" aria-label="Priorité" />
                      <th className="py-2.5 pr-3 font-semibold">{t('personnel.laboratoire.liste.patient')}</th>
                      <th className="py-2.5 pr-3 font-semibold">{t('personnel.laboratoire.resultats.titre')}</th>
                      <th className="py-2.5 pr-3 font-semibold">{t('personnel.laboratoire.detail.demande')}</th>
                      <th className="py-2.5 pr-3 font-semibold">{t('personnel.laboratoire.liste.lignes')}</th>
                      <th className="py-2.5 pr-3 font-semibold">{t('personnel.laboratoire.liste.recuLe')}</th>
                      <th className="w-10 py-2.5 pr-4" aria-label={t('personnel.laboratoire.liste.ouvrir')} />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((exam) => {
                      const patient = patientName(exam.patient)
                      return (
                        <tr
                          key={exam.id}
                          onClick={() => void openExam(exam)}
                          className="cursor-pointer border-b border-[#F2EEE5] transition last:border-0 hover:bg-[#F8FBF9] dark:border-white/5 dark:hover:bg-white/[0.03]"
                        >
                          <td className="py-3 pl-4">
                            <span
                              className={`block h-2.5 w-2.5 rounded-full ${PRIORITY_DOTS[exam.priorite] ?? 'bg-slate-300'}`}
                              title={t(`personnel.laboratoire.priorites.${exam.priorite}`)}
                            />
                          </td>
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-[#132B45] dark:text-white">
                              {patient || t('personnel.laboratoire.detail.patient')}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#8A97A8] dark:text-white/40">
                              {exam.dossier?.numero ?? ''}
                              {exam.patient?.telephone ? ` · ${exam.patient.telephone}` : ''}
                            </p>
                          </td>
                          <td className="py-3 pr-3">
                            <p className="font-medium text-[#26384F] dark:text-white/85">{exam.libelle}</p>
                            <p className="mt-0.5 text-[11px] text-[#8A97A8] dark:text-white/40">
                              {t(`personnel.laboratoire.types.${exam.typeExamen}`)}
                            </p>
                          </td>
                          <td className="py-3 pr-3">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_TONES[exam.statut] ?? STATUS_TONES.DEMANDE}`}
                            >
                              {t(`personnel.laboratoire.statuts.${exam.statut}`)}
                            </span>
                          </td>
                          <td className="py-3 pr-3 text-xs text-[#5B6B7F] dark:text-white/55">
                            {exam.resultats && exam.resultats.length > 0
                              ? `${exam.resultats.length} ${t('personnel.laboratoire.liste.lignes')}`
                              : t('personnel.laboratoire.liste.aucunResultat')}
                          </td>
                          <td className="py-3 pr-3 text-xs text-[#8A97A8] dark:text-white/40">
                            {formatDateTime(exam.createdAt, locale)}
                          </td>
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                void openExam(exam)
                              }}
                              aria-label={t('personnel.laboratoire.liste.ouvrir')}
                              className="grid h-8 w-8 place-items-center rounded-lg text-[#8A97A8] transition hover:bg-[#EAF7F1] hover:text-[#14735A] dark:hover:bg-emerald-500/10 dark:hover:text-emerald-300"
                            >
                              <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-[#F2EEE5] dark:divide-white/5 md:hidden">
                {filtered.map((exam) => {
                  const patient = patientName(exam.patient)
                  return (
                    <li key={exam.id}>
                      <button
                        type="button"
                        onClick={() => void openExam(exam)}
                        className="w-full px-4 py-3.5 text-left transition hover:bg-[#F8FBF9] dark:hover:bg-white/[0.03]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 font-semibold text-[#132B45] dark:text-white">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOTS[exam.priorite] ?? 'bg-slate-300'}`}
                              />
                              <span className="truncate">{patient || t('personnel.laboratoire.detail.patient')}</span>
                            </p>
                            <p className="mt-1 truncate text-xs text-[#5B6B7F] dark:text-white/55">{exam.libelle}</p>
                            <p className="mt-0.5 text-[11px] text-[#8A97A8] dark:text-white/40">
                              {exam.dossier?.numero ?? ''} · {formatDateTime(exam.createdAt, locale)}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_TONES[exam.statut] ?? STATUS_TONES.DEMANDE}`}
                            >
                              {t(`personnel.laboratoire.statuts.${exam.statut}`)}
                            </span>
                            <ChevronRight className="h-4 w-4 text-[#9CA3AF]" aria-hidden="true" />
                          </div>
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </GlassCard>
      )}

      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('personnel.laboratoire.creation.titre')}
        size="lg"
      >
        <form onSubmit={createExam} className="space-y-4">
          <p className="text-sm leading-6 text-[#5B6B7F] dark:text-white/60">
            {t('personnel.laboratoire.creation.intro')}
          </p>

          <div>
            <label htmlFor="labo-dossier" className={LABEL_CLASS}>
              {t('personnel.laboratoire.creation.dossier')}
            </label>
            {loadingDossiers ? (
              <div className="flex min-h-10 items-center gap-2 rounded-xl border border-[#E2DDD2] px-3 text-sm text-[#8A97A8] dark:border-white/10">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {t('personnel.layout.chargement')}
              </div>
            ) : dossiers.length === 0 ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                {t('personnel.laboratoire.creation.aucunDossier')}
              </p>
            ) : (
              <select
                id="labo-dossier"
                value={form.dossierId}
                onChange={(event) => setForm((current) => ({ ...current, dossierId: event.target.value }))}
                className={FIELD_CLASS}
                required
              >
                <option value="">{t('personnel.laboratoire.creation.dossierPlaceholder')}</option>
                {dossiers.map((dossier) => (
                  <option key={dossier.id} value={dossier.id}>
                    {patientName(dossier.patient) || dossier.numero} · {dossier.numero}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="labo-type" className={LABEL_CLASS}>
                {t('personnel.laboratoire.creation.type')}
              </label>
              <select
                id="labo-type"
                value={form.typeExamen}
                onChange={(event) => setForm((current) => ({ ...current, typeExamen: event.target.value }))}
                className={FIELD_CLASS}
              >
                {LAB_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`personnel.laboratoire.types.${type}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <p className={LABEL_CLASS}>{t('personnel.laboratoire.creation.priorite')}</p>
              <div className="flex flex-wrap gap-1.5">
                {PRIORITIES.map((priority) => (
                  <button
                    key={priority}
                    type="button"
                    onClick={() => setForm((current) => ({ ...current, priorite: priority }))}
                    aria-pressed={form.priorite === priority}
                    className={`min-h-10 rounded-xl border px-3 text-xs font-semibold transition ${
                      form.priorite === priority
                        ? PRIORITY_TONES[priority]
                        : 'border-[#E2DDD2] bg-white text-[#8A97A8] hover:border-[#C9D2DE] dark:border-white/10 dark:bg-[#0B1A33] dark:text-white/45'
                    }`}
                  >
                    {t(`personnel.laboratoire.priorites.${priority}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="labo-libelle" className={LABEL_CLASS}>
              {t('personnel.laboratoire.creation.libelle')}
            </label>
            <input
              id="labo-libelle"
              value={form.libelle}
              onChange={(event) => setForm((current) => ({ ...current, libelle: event.target.value }))}
              placeholder={t('personnel.laboratoire.creation.libellePlaceholder')}
              className={FIELD_CLASS}
              required
            />
          </div>

          <div>
            <label htmlFor="labo-commentaire" className={LABEL_CLASS}>
              {t('personnel.laboratoire.creation.commentaire')}
            </label>
            <textarea
              id="labo-commentaire"
              rows={3}
              value={form.commentaire}
              onChange={(event) => setForm((current) => ({ ...current, commentaire: event.target.value }))}
              placeholder={t('personnel.laboratoire.creation.commentairePlaceholder')}
              className={FIELD_CLASS}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[#ECE8DE] pt-4 dark:border-white/10">
            <button type="button" onClick={() => setCreateOpen(false)} className={BUTTON_GHOST}>
              {t('personnel.laboratoire.actions.annuler')}
            </button>
            <button
              type="submit"
              disabled={creating || dossiers.length === 0 || !form.dossierId}
              className={BUTTON_PRIMARY}
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              {t('personnel.laboratoire.creation.creer')}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={detailOpen}
        onClose={closeDetail}
        title={
          selected
            ? t('personnel.laboratoire.detail.bulletin', { numero: selected.numero })
            : t('personnel.laboratoire.detail.bulletin', { numero: '' })
        }
        size="xl"
      >
        {detailLoading ? (
          <div className="py-12">
            <LoadingSpinner />
          </div>
        ) : selected ? (
          <div className="-mr-2 max-h-[74vh] space-y-4 overflow-y-auto pr-2">
            <div className="rounded-xl border border-[#E7E2D6] bg-[#FCFBF7] p-4 dark:border-white/10 dark:bg-white/5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#1E3A5F] text-sm font-semibold text-white">
                    {initialsOf(patientName(selected.patient) || t('personnel.laboratoire.detail.patient'))}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-[#132B45] dark:text-white">
                      {patientName(selected.patient) || t('personnel.laboratoire.detail.patient')}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B7280] dark:text-white/50">
                      <span>
                        {t('personnel.laboratoire.detail.dossier')} {selected.dossier?.numero ?? ''}
                      </span>
                      {selected.patient?.telephone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" aria-hidden="true" />
                          {selected.patient.telephone}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_TONES[selected.statut] ?? STATUS_TONES.DEMANDE}`}
                  >
                    {t(`personnel.laboratoire.statuts.${selected.statut}`)}
                  </span>
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${PRIORITY_TONES[selected.priorite] ?? PRIORITY_TONES.NORMALE}`}
                  >
                    {t(`personnel.laboratoire.priorites.${selected.priorite}`)}
                  </span>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <dt className="font-semibold text-[#8A97A8] dark:text-white/40">
                    {t('personnel.laboratoire.detail.type')}
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#26384F] dark:text-white/85">
                    {t(`personnel.laboratoire.types.${selected.typeExamen}`)}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#8A97A8] dark:text-white/40">
                    {t('personnel.laboratoire.detail.recuLe')}
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#26384F] dark:text-white/85">
                    {formatDateTime(selected.createdAt, locale)}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#8A97A8] dark:text-white/40">
                    {t('personnel.laboratoire.detail.demandeur')}
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#26384F] dark:text-white/85">
                    {selected.demandePar || t('personnel.laboratoire.detail.nonRenseigne')}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#8A97A8] dark:text-white/40">
                    {t('personnel.laboratoire.detail.technicien')}
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#26384F] dark:text-white/85">
                    {selected.technicien || t('personnel.laboratoire.detail.nonRenseigne')}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-[#ECE8DE] p-4 dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#132B45] dark:text-white">
                  {t('personnel.laboratoire.detail.parcours')}
                </h3>
                <p className="text-[11px] font-medium text-[#8A97A8] dark:text-white/40">
                  {t('personnel.laboratoire.detail.phaseActuelle')} :{' '}
                  <span className="text-[#14735A] dark:text-emerald-300">
                    {t(`personnel.laboratoire.statuts.${selected.statut}`)}
                  </span>
                </p>
              </div>
              <div className="mt-4">
                <BulletinTimeline status={selected.statut} labels={timelineLabels} dates={timelineDates} />
              </div>
              {nextStep && (
                <p className="mt-3 text-xs text-[#6B7280] dark:text-white/50">
                  <span className="font-semibold text-[#26384F] dark:text-white/75">
                    {t('personnel.laboratoire.detail.prochaineEtape')} :
                  </span>{' '}
                  {nextStep}
                </p>
              )}
            </div>

            {selected.statut === 'DEMANDE' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
                <div className="flex min-w-0 items-start gap-2.5">
                  <Syringe className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                  <p className="text-sm leading-6 text-amber-900 dark:text-amber-100">
                    {t('personnel.laboratoire.detail.attentePrelevement')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void transitionExam('prelevement')}
                  disabled={transitioning !== null}
                  className={BUTTON_PRIMARY}
                >
                  {transitioning === 'prelevement' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Syringe className="h-4 w-4" aria-hidden="true" />
                  )}
                  {t('personnel.laboratoire.actions.prelever')}
                </button>
              </div>
            )}

            {selected.statut === 'PRELEVE' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50/80 p-4 dark:border-sky-500/30 dark:bg-sky-500/10">
                <div className="flex min-w-0 items-start gap-2.5">
                  <Microscope className="mt-0.5 h-5 w-5 shrink-0 text-sky-700 dark:text-sky-300" aria-hidden="true" />
                  <p className="text-sm leading-6 text-sky-900 dark:text-sky-100">
                    {t('personnel.laboratoire.detail.attenteAnalyse')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void transitionExam('analyser')}
                  disabled={transitioning !== null}
                  className={BUTTON_PRIMARY}
                >
                  {transitioning === 'analyser' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Microscope className="h-4 w-4" aria-hidden="true" />
                  )}
                  {t('personnel.laboratoire.actions.analyser')}
                </button>
              </div>
            )}

            <section className="rounded-xl border border-[#ECE8DE] p-4 dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#132B45] dark:text-white">
                    {t('personnel.laboratoire.resultats.titre')}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#8A97A8] dark:text-white/40">
                    {editable
                      ? `${lines.length} ${t('personnel.laboratoire.liste.lignes')}`
                      : `${resultLines.length} ${t('personnel.laboratoire.liste.lignes')}`}
                  </p>
                </div>
                {editable && (
                  <button type="button" onClick={openScan} className={BUTTON_GHOST}>
                    <ScanLine className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.laboratoire.actions.scanner')}
                  </button>
                )}
              </div>

              {editable ? (
                <form onSubmit={saveResults} className="mt-4 space-y-3">
                  <div className="hidden gap-2 px-1 text-[11px] font-semibold text-[#8A97A8] dark:text-white/40 md:grid md:grid-cols-[74px_minmax(0,1.35fr)_86px_74px_minmax(0,1fr)_104px_32px]">
                    <span>{t('personnel.laboratoire.resultats.code')}</span>
                    <span>{t('personnel.laboratoire.resultats.libelle')}</span>
                    <span>{t('personnel.laboratoire.resultats.valeur')}</span>
                    <span>{t('personnel.laboratoire.resultats.unite')}</span>
                    <span>{t('personnel.laboratoire.resultats.reference')}</span>
                    <span>{t('personnel.laboratoire.resultats.interpretation')}</span>
                    <span />
                  </div>

                  {lines.map((line, index) => (
                    <div
                      key={index}
                      className="grid gap-2 rounded-lg border border-[#F0ECE3] p-2 dark:border-white/5 md:grid-cols-[74px_minmax(0,1.35fr)_86px_74px_minmax(0,1fr)_104px_32px] md:border-0 md:p-0"
                    >
                      <input
                        value={line.code}
                        onChange={(event) =>
                          setLines((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, code: event.target.value } : item,
                            ),
                          )
                        }
                        placeholder={t('personnel.laboratoire.resultats.code')}
                        aria-label={t('personnel.laboratoire.resultats.code')}
                        className={`${FIELD_CLASS} px-2 text-xs`}
                      />
                      <input
                        value={line.libelle}
                        onChange={(event) =>
                          setLines((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, libelle: event.target.value } : item,
                            ),
                          )
                        }
                        placeholder={t('personnel.laboratoire.resultats.libelle')}
                        aria-label={t('personnel.laboratoire.resultats.libelle')}
                        className={`${FIELD_CLASS} px-2 text-xs`}
                      />
                      <input
                        value={line.valeur}
                        onChange={(event) =>
                          setLines((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, valeur: event.target.value } : item,
                            ),
                          )
                        }
                        placeholder={t('personnel.laboratoire.resultats.valeur')}
                        aria-label={t('personnel.laboratoire.resultats.valeur')}
                        className={`${FIELD_CLASS} px-2 text-xs`}
                      />
                      <input
                        value={line.unite}
                        onChange={(event) =>
                          setLines((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, unite: event.target.value } : item,
                            ),
                          )
                        }
                        placeholder={t('personnel.laboratoire.resultats.unite')}
                        aria-label={t('personnel.laboratoire.resultats.unite')}
                        className={`${FIELD_CLASS} px-2 text-xs`}
                      />
                      <input
                        value={line.reference}
                        onChange={(event) =>
                          setLines((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, reference: event.target.value } : item,
                            ),
                          )
                        }
                        placeholder={t('personnel.laboratoire.resultats.reference')}
                        aria-label={t('personnel.laboratoire.resultats.reference')}
                        className={`${FIELD_CLASS} px-2 text-xs`}
                      />
                      <select
                        value={line.interpretation}
                        onChange={(event) =>
                          setLines((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, interpretation: event.target.value } : item,
                            ),
                          )
                        }
                        aria-label={t('personnel.laboratoire.resultats.interpretation')}
                        className={`${FIELD_CLASS} px-2 text-xs`}
                      >
                        <option value="">{t('personnel.laboratoire.resultats.interpretation')}</option>
                        <option value="NORMAL">{t('personnel.laboratoire.resultats.normal')}</option>
                        <option value="HAUT">{t('personnel.laboratoire.resultats.haut')}</option>
                        <option value="BAS">{t('personnel.laboratoire.resultats.bas')}</option>
                        <option value="ANORMAL">{t('personnel.laboratoire.resultats.anormal')}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setLines((current) =>
                            current.length === 1
                              ? [blankLine()]
                              : current.filter((_, itemIndex) => itemIndex !== index),
                          )
                        }
                        aria-label={t('personnel.laboratoire.resultats.supprimer')}
                        className="grid h-9 w-9 place-items-center self-center rounded-lg text-[#9CA3AF] transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() => setLines((current) => [...current, blankLine()])}
                    className="inline-flex items-center gap-2 rounded-lg border border-dashed border-[#C9D2DE] px-3 py-2 text-xs font-semibold text-[#5B6B7F] transition hover:border-emerald-400 hover:text-emerald-700 dark:border-white/15 dark:text-white/60 dark:hover:border-emerald-400/50 dark:hover:text-emerald-300"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.laboratoire.resultats.ajouter')}
                  </button>

                  <div className="grid gap-3 pt-1 lg:grid-cols-2">
                    <div>
                      <label htmlFor="labo-conclusion" className={LABEL_CLASS}>
                        {t('personnel.laboratoire.resultats.conclusion')}
                      </label>
                      <textarea
                        id="labo-conclusion"
                        rows={3}
                        value={conclusion}
                        onChange={(event) => setConclusion(event.target.value)}
                        placeholder={t('personnel.laboratoire.resultats.conclusionPlaceholder')}
                        className={FIELD_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="labo-commentaire-interne" className={LABEL_CLASS}>
                        {t('personnel.laboratoire.resultats.commentaire')}
                      </label>
                      <textarea
                        id="labo-commentaire-interne"
                        rows={3}
                        value={commentaire}
                        onChange={(event) => setCommentaire(event.target.value)}
                        className={FIELD_CLASS}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECE8DE] pt-3 dark:border-white/10">
                    <p className="text-[11px] text-[#8A97A8] dark:text-white/40">
                      {ocrText ? `${t('personnel.laboratoire.scan.termine')} · ${t('personnel.laboratoire.scan.confiance')} ${Math.round(ocrConfidence ?? 0)}%` : ''}
                    </p>
                    <button type="submit" disabled={savingResults} className={BUTTON_PRIMARY}>
                      {savingResults ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      {t('personnel.laboratoire.resultats.enregistrer')}
                    </button>
                  </div>
                </form>
              ) : resultLines.length === 0 ? (
                <div className="mt-4 rounded-lg border border-dashed border-[#D8D3C8] px-4 py-6 text-center dark:border-white/10">
                  <p className="text-xs text-[#8A97A8] dark:text-white/40">
                    {t('personnel.laboratoire.liste.aucunResultat')}
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-2">
                  {resultLines.map((line, index) => (
                    <div
                      key={`${line.code}-${index}`}
                      className="grid gap-1 rounded-lg border border-[#F0ECE3] px-3 py-2 dark:border-white/5 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#26384F] dark:text-white/85">
                          {line.libelle || line.code || t('personnel.laboratoire.resultats.libelle')}
                        </p>
                        <p className="text-[11px] text-[#8A97A8] dark:text-white/40">
                          {line.code || ''}
                          {line.reference ? ` · ${t('personnel.laboratoire.resultats.reference')} ${line.reference}` : ''}
                        </p>
                      </div>
                      <p className={`text-sm font-semibold ${interpretationTone(line.interpretation)}`}>
                        {line.valeur || t('personnel.laboratoire.detail.nonRenseigne')}
                        {line.unite ? ` ${line.unite}` : ''}
                      </p>
                      {line.interpretation ? (
                        <span
                          className={`inline-flex justify-self-start rounded-full px-2 py-0.5 text-[11px] font-semibold ${interpretationChip(line.interpretation)}`}
                        >
                          {t(
                            `personnel.laboratoire.resultats.${
                              line.interpretation === 'HAUT'
                                ? 'haut'
                                : line.interpretation === 'BAS'
                                  ? 'bas'
                                  : line.interpretation === 'ANORMAL'
                                    ? 'anormal'
                                    : 'normal'
                            }`,
                          )}
                        </span>
                      ) : (
                        <span />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {!editable && selected.conclusion && (
                <div className="mt-3 rounded-lg bg-[#F8FBF9] px-3 py-2 dark:bg-emerald-500/5">
                  <p className="text-[11px] font-semibold text-[#8A97A8] dark:text-white/40">
                    {t('personnel.laboratoire.resultats.conclusion')}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-xs leading-5 text-[#374151] dark:text-white/70">
                    {selected.conclusion}
                  </p>
                </div>
              )}

              {sourceDocument && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#ECE8DE] px-3 py-2 dark:border-white/10">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-[#8A97A8]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[#26384F] dark:text-white/80">
                        {t('personnel.laboratoire.detail.documentSource')}
                      </p>
                      <p className="truncate text-[11px] text-[#8A97A8] dark:text-white/40">
                        {t('personnel.laboratoire.scan.joint')}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3DED2] px-2.5 py-1.5 text-[11px] font-semibold text-[#26384F] transition hover:bg-[#F7F5EF] dark:border-white/10 dark:text-white/70 dark:hover:bg-white/10"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('documents.preview.titre')}
                    </button>
                    <a
                      href={sourceDocument}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3DED2] px-2.5 py-1.5 text-[11px] font-semibold text-[#26384F] transition hover:bg-[#F7F5EF] dark:border-white/10 dark:text-white/70 dark:hover:bg-white/10"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('personnel.laboratoire.detail.telechargerDocument')}
                    </a>
                  </div>
                </div>
              )}
            </section>

            {selected.statut === 'A_VALIDER' && (
              <section className="rounded-xl border border-violet-200 bg-violet-50/60 p-4 dark:border-violet-500/25 dark:bg-violet-500/10">
                <div className="flex items-start gap-2.5">
                  <PenLine className="mt-0.5 h-5 w-5 shrink-0 text-violet-700 dark:text-violet-300" aria-hidden="true" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-violet-950 dark:text-violet-100">
                      {t('personnel.laboratoire.validation.titre')}
                    </h3>
                    <p className="mt-0.5 text-xs leading-5 text-violet-800/80 dark:text-violet-100/65">
                      {t('personnel.laboratoire.validation.intro')}
                    </p>
                  </div>
                </div>
                <div className="mt-4 rounded-xl border border-white/80 bg-white p-3 dark:border-white/10 dark:bg-[#0B1A33]">
                  <p className={LABEL_CLASS}>{t('personnel.laboratoire.validation.signature')}</p>
                  <SignaturePad value={signature} onChange={setSignature} />
                  <p className="mt-2 text-[11px] text-violet-800/70 dark:text-violet-100/50">
                    {t('personnel.laboratoire.validation.signatureNote')}
                  </p>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void validateExam()}
                    disabled={validating || !signature}
                    className={BUTTON_MINT}
                  >
                    {validating ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <PenLine className="h-4 w-4" aria-hidden="true" />
                    )}
                    {t('personnel.laboratoire.validation.signer')}
                  </button>
                </div>
              </section>
            )}

            {selected.statut === 'VALIDE' && (
              <section className="rounded-xl border border-emerald-200 p-4 dark:border-emerald-500/25">
                <div className="flex items-start gap-2.5">
                  <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#132B45] dark:text-white">
                      {t('personnel.laboratoire.validation.titre')}
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-[#5B6B7F] dark:text-white/55">
                      {t('personnel.laboratoire.detail.validePar')}{' '}
                      <span className="font-semibold text-[#26384F] dark:text-white/80">
                        {selected.validePar || t('personnel.laboratoire.detail.nonRenseigne')}
                      </span>{' '}
                      · {formatDateTime(selected.valideAt, locale)}
                    </p>
                    {selected.signatureHash && (
                      <p className="mt-1.5 text-[11px] text-[#8A97A8] dark:text-white/40">
                        {t('personnel.laboratoire.validation.empreinte')} :{' '}
                        <code className="break-all rounded bg-[#F3F4F6] px-1 py-0.5 text-[11px] dark:bg-white/10">
                          {selected.signatureHash}
                        </code>
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-500/20 dark:bg-emerald-500/10">
                  <p className="text-xs leading-5 text-emerald-900/80 dark:text-emerald-100/70">
                    {t('personnel.laboratoire.validation.publierNote')}
                  </p>
                  {!publishConfirm ? (
                    <button
                      type="button"
                      onClick={() => setPublishConfirm(true)}
                      className={`${BUTTON_MINT} mt-3`}
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      {t('personnel.laboratoire.validation.publier')}
                    </button>
                  ) : (
                    <div className="mt-3 space-y-2 rounded-lg border border-emerald-300 bg-white p-3 dark:border-emerald-500/30 dark:bg-[#0B1A33]">
                      <p className="text-xs font-medium text-[#26384F] dark:text-white/80">
                        {t('personnel.laboratoire.validation.publierConfirm')}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void publishExam()}
                          disabled={publishing}
                          className={BUTTON_MINT}
                        >
                          {publishing ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Send className="h-4 w-4" aria-hidden="true" />
                          )}
                          {t('personnel.laboratoire.validation.publier')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPublishConfirm(false)}
                          disabled={publishing}
                          className={BUTTON_GHOST}
                        >
                          {t('personnel.laboratoire.actions.annuler')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {selected.statut === 'PUBLIE' && (
              <section className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-4 dark:border-emerald-400/30 dark:bg-emerald-500/10">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                      {t('personnel.laboratoire.validation.dejaPublie')}
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-emerald-900/75 dark:text-emerald-100/65">
                      {t('personnel.laboratoire.detail.publieLe')}{' '}
                      {formatDateTime(selected.publieAt, locale)}
                      {selected.validePar
                        ? ` · ${t('personnel.laboratoire.detail.validePar')} ${selected.validePar}`
                        : ''}
                    </p>
                    {selected.signatureHash && (
                      <p className="mt-1.5 text-[11px] text-emerald-900/55 dark:text-emerald-100/40">
                        {t('personnel.laboratoire.validation.empreinte')} :{' '}
                        <code className="break-all rounded bg-white/70 px-1 py-0.5 text-[11px] dark:bg-black/20">
                          {selected.signatureHash}
                        </code>
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {selected.statut === 'ANNULE' && (
              <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-slate-500 dark:text-white/40" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-700 dark:text-white/70">
                      {t('personnel.laboratoire.statuts.ANNULE')}
                    </h3>
                    {selected.commentaire && (
                      <p className="mt-1 whitespace-pre-line text-xs leading-5 text-slate-600 dark:text-white/45">
                        {selected.commentaire}
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {canCancel && (
              <details className="rounded-xl border border-red-200 bg-white p-3 dark:border-red-500/25 dark:bg-red-500/5">
                <summary className="cursor-pointer list-none text-xs font-semibold text-red-700 dark:text-red-300">
                  {t('personnel.laboratoire.validation.annuler')}
                </summary>
                <div className="mt-3 space-y-2">
                  <label htmlFor="labo-motif" className={LABEL_CLASS}>
                    {t('personnel.laboratoire.validation.motif')}
                  </label>
                  <textarea
                    id="labo-motif"
                    rows={2}
                    value={cancelMotif}
                    onChange={(event) => {
                      setCancelMotif(event.target.value)
                      setCancelConfirm(false)
                    }}
                    className={FIELD_CLASS}
                  />
                  {!cancelConfirm ? (
                    <button
                      type="button"
                      onClick={() => setCancelConfirm(true)}
                      disabled={!cancelMotif.trim()}
                      className={BUTTON_DANGER}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      {t('personnel.laboratoire.validation.annuler')}
                    </button>
                  ) : (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-500/25 dark:bg-red-500/10">
                      <p className="text-xs font-medium text-red-900 dark:text-red-100">
                        {t('personnel.laboratoire.validation.annulerConfirm')}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void cancelExam()}
                          disabled={cancelling}
                          className={BUTTON_DANGER}
                        >
                          {cancelling ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          )}
                          {t('personnel.laboratoire.validation.annuler')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelConfirm(false)}
                          disabled={cancelling}
                          className={BUTTON_GHOST}
                        >
                          {t('personnel.laboratoire.actions.annuler')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </details>
            )}
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={scanOpen}
        onClose={closeScan}
        title={`${t('personnel.laboratoire.scan.titre')}${selected ? ` · ${selected.numero}` : ''}`}
        size="lg"
      >
        <div className="max-h-[74vh] space-y-4 overflow-y-auto pr-1">
          <p className="text-sm leading-6 text-[#5B6B7F] dark:text-white/60">
            {t('personnel.laboratoire.scan.intro')}
          </p>

          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              const file = event.dataTransfer.files?.[0]
              if (file) pickScanFile(file)
            }}
            className="rounded-xl border border-dashed border-[#C9D2DE] bg-[#FBFAF6] px-4 py-6 text-center dark:border-white/15 dark:bg-white/[0.03]"
          >
            {scanPreview ? (
               
              <img src={scanPreview} alt="" className="mx-auto max-h-40 w-auto rounded-lg object-contain" />
            ) : (
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#EAF7F1] text-[#14735A] dark:bg-emerald-500/10 dark:text-emerald-300">
                <UploadCloud className="h-6 w-6" aria-hidden="true" />
              </span>
            )}
            <p className="mt-3 text-sm font-semibold text-[#26384F] dark:text-white/80">
              {scanFile ? scanFile.name : t('personnel.laboratoire.scan.choisir')}
            </p>
            <p className="mt-1 text-[11px] text-[#8A97A8] dark:text-white/40">
              {t('personnel.laboratoire.scan.formats')}
            </p>
            <button
              type="button"
              onClick={() => scanInputRef.current?.click()}
              disabled={scanRunning}
              className={`${BUTTON_GHOST} mt-3`}
            >
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              {t('personnel.laboratoire.scan.choisir')}
            </button>
            <input
              ref={scanInputRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) pickScanFile(file)
              }}
            />
          </div>

          {scanFile && !scanOutcome && !scanError && (
            <div className="rounded-xl border border-[#ECE8DE] p-4 dark:border-white/10">
              {scanRunning ? (
                <div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#ECE8DE] dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition duration-300"
                      style={{ width: `${Math.round(scanProgress * 100)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#8A97A8] dark:text-white/40">
                    <span>{scanStage || t('personnel.laboratoire.scan.enCours')}</span>
                    <span>{Math.round(scanProgress * 100)}%</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs leading-5 text-[#6B7280] dark:text-white/50">
                    {t('personnel.laboratoire.scan.analyserAide')}
                  </p>
                  <button type="button" onClick={() => void analyseScan()} className={BUTTON_PRIMARY}>
                    <ScanLine className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.laboratoire.scan.analyser')}
                  </button>
                </div>
              )}
            </div>
          )}

          {scanError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-500/25 dark:bg-red-500/10">
              <p className="flex items-start gap-2 text-xs leading-5 text-red-900 dark:text-red-100">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {scanError}
              </p>
              <button type="button" onClick={() => void analyseScan()} className={`${BUTTON_DANGER} mt-3`}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {t('personnel.laboratoire.scan.relancer')}
              </button>
            </div>
          )}

          {scanOutcome && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('personnel.laboratoire.scan.termine')}
                </span>
                <span className="rounded-full border border-[#E3DED2] px-2.5 py-1 text-[11px] font-medium text-[#5B6B7F] dark:border-white/10 dark:text-white/55">
                  {t('personnel.laboratoire.scan.confiance')} {Math.round(scanOutcome.confidence)}%
                </span>
                <span className="rounded-full border border-[#E3DED2] px-2.5 py-1 text-[11px] font-medium text-[#5B6B7F] dark:border-white/10 dark:text-white/55">
                  {scanOutcome.pages} {t('personnel.laboratoire.scan.pages')}
                </span>
                <span className="rounded-full border border-[#E3DED2] px-2.5 py-1 text-[11px] font-medium text-[#5B6B7F] dark:border-white/10 dark:text-white/55">
                  {scanOutcome.engine === 'pdf-text'
                    ? t('personnel.laboratoire.scan.moteurPdf')
                    : t('personnel.laboratoire.scan.moteurOcr')}
                </span>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#26384F] dark:text-white/75">
                  {t('personnel.laboratoire.scan.lignesDetectees')}
                </p>
                <p className="mt-0.5 text-[11px] text-[#8A97A8] dark:text-white/40">
                  {t('personnel.laboratoire.scan.resultatPret')}
                </p>
                {scanLines.length === 0 ? (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    {t('personnel.laboratoire.scan.aucuneLigne')}
                  </p>
                ) : (
                  <div className="mt-2 max-h-52 overflow-y-auto rounded-lg border border-[#ECE8DE] dark:border-white/10">
                    {scanLines.map((line, index) => (
                      <div
                        key={`${line.code}-${index}`}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2EEE5] px-3 py-2 text-xs last:border-0 dark:border-white/5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#26384F] dark:text-white/80">
                            {line.libelle}
                          </p>
                          <p className="text-[11px] text-[#8A97A8] dark:text-white/40">
                            {line.code || ''}
                            {line.reference ? ` · ${line.reference}` : ''}
                          </p>
                        </div>
                        <p className="font-semibold text-[#132B45] dark:text-white">
                          {line.valeur} {line.unite}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowRawText((current) => !current)}
                  className="text-[11px] font-semibold text-[#14735A] underline-offset-2 hover:underline dark:text-emerald-300"
                >
                  {t('personnel.laboratoire.scan.texteReconnu')}
                </button>
                {showRawText && (
                  <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[#0B1A33] p-3 text-[11px] leading-5 text-white/80">
                    {scanOutcome.text || t('personnel.laboratoire.detail.nonRenseigne')}
                  </pre>
                )}
              </div>

              {scanLines.length > 0 && (
                <div className="rounded-xl border border-[#ECE8DE] p-3 dark:border-white/10">
                  {!scanApplyArmed ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (hasExistingLines) {
                          setScanApplyArmed(true)
                        } else {
                          void applyScan()
                        }
                      }}
                      disabled={scanApplying}
                      className={BUTTON_MINT}
                    >
                      {scanApplying ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      {hasExistingLines
                        ? t('personnel.laboratoire.scan.remplacer')
                        : t('personnel.laboratoire.scan.appliquer')}
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#26384F] dark:text-white/75">
                        {t('personnel.laboratoire.scan.remplacerConfirm')}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void applyScan()}
                          disabled={scanApplying}
                          className={BUTTON_MINT}
                        >
                          {scanApplying ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          )}
                          {t('personnel.laboratoire.scan.remplacer')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setScanApplyArmed(false)}
                          disabled={scanApplying}
                          className={BUTTON_GHOST}
                        >
                          {t('personnel.laboratoire.actions.annuler')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <p className="rounded-lg bg-[#F8FBF9] px-3 py-2 text-[11px] leading-5 text-[#5B6B7F] dark:bg-emerald-500/5 dark:text-white/40">
            {t('personnel.laboratoire.scan.prive')}
          </p>
        </div>
      </Modal>

      {/* Aperçu temps réel du bulletin source (image ou PDF) */}
      <DocumentPreviewModal
        open={previewDoc}
        onClose={() => setPreviewDoc(false)}
        src={sourceDocument || null}
        fileName={(sourceDocument ?? '').split('?')[0].split('/').filter(Boolean).pop() ?? 'bulletin'}
        signed={selected?.statut === 'PUBLIE'}
      />
    </div>
  )
}
