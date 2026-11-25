'use client'

import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  CalendarClock,
  Check,
  ChevronRight,
  ClipboardList,
  Eye,
  Clock3,
  FileText,
  Loader2,
  ScanLine,
  Siren,
  Trash2,
  UploadCloud,
  X,
  type LucideIcon,
} from 'lucide-react'

import api from '../../../api/axios'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import Modal from '../../../components/ui/Modal'
import DocumentPreviewModal from '../../../components/documents/DocumentPreviewModal'
import SignaturePad from '../../../components/ui/SignaturePad'
import { useToast } from '../../../components/ui/Toast'
import { apiErrorMessage } from '../../../lib/apiError'
import { imgUrl } from '../../../lib/config'
import ImageViewer from '../../../components/ui/ImageViewer'
import { reportTemplates } from '../../../lib/reportTemplates'
import { useMySignature } from '../../../lib/documentSeals'
import { CAMEROON_REGIONS } from '../../../lib/cameroonGeography'
import DossierSearchPicker, { type DossierOption } from '../../../components/personnel/DossierSearchPicker'
import AdvancedSearchInput from '../../../components/search/AdvancedSearchInput'

async function imagerieFetcher(url: string) {
  const res = await api.get(url)
  return res.data
}

type ImagingPatient = {
  id: string
  nom: string
  prenom: string
  telephone?: string | null
  email?: string | null
}

type ImagingExam = {
  id: number
  numero: string
  modalite: string
  region: string
  libelle: string
  priorite: string
  statut: string
  scheduledAt?: string | null
  salle?: string | null
  consentement: boolean
  grossesseEcartee?: boolean | null
  allergieContraste?: string | null
  realizedAt?: string | null
  compteRendu?: string | null
  commentaire?: string | null
  documentUrl?: string | null
  signatureHash?: string | null
  valideAt?: string | null
  publieAt?: string | null
  createdAt: string
  updatedAt: string
  patient: ImagingPatient | null
  dossier: { id: number; numero: string } | null
  demandePar?: string | null
  manipulateur?: string | null
  validePar?: string | null
}

type ImagingTableau = {
  parStatut: Record<string, number>
  enAttente: number
  programmesJour: number
  publiesJour: number
  urgents: number
  aValider: number
}

const MODALITIES = [
  'RADIOGRAPHIE',
  'ECHOGRAPHIE',
  'SCANNER',
  'IRM',
  'MAMMOGRAPHIE',
  'DENSITOMETRIE',
  'PANORAMIQUE_DENTAIRE',
  'AUTRE',
] as const

const STATUS_FILTERS = ['DEMANDE', 'PROGRAMME', 'REALISE', 'A_VALIDER', 'VALIDE', 'PUBLIE', 'ANNULE'] as const

const STATUS_RANK: Record<string, number> = {
  DEMANDE: 0,
  PROGRAMME: 1,
  REALISE: 2,
  A_VALIDER: 3,
  VALIDE: 4,
  PUBLIE: 5,
}

const STATUS_TONES: Record<string, string> = {
  DEMANDE:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
  PROGRAMME:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200',
  REALISE:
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

const PRIORITY_DOTS: Record<string, string> = {
  NORMALE: 'bg-emerald-500',
  URGENTE: 'bg-amber-500',
  STAT: 'bg-red-500',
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

function patientName(patient: ImagingPatient | null): string {
  if (!patient) return ''
  return `${patient.prenom ?? ''} ${patient.nom ?? ''}`.trim()
}

function initialsOf(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'IM'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function formatDateTime(value: string | null | undefined, locale: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale.startsWith('fr') ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatDate(value: string | null | undefined, locale: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale.startsWith('fr') ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function absoluteMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null
  if (path.startsWith('data:') || path.startsWith('http://') || path.startsWith('https://')) return path
  return imgUrl(path)
}

function KpiCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon
  label: string
  value: string | number
  tone: 'navy' | 'mint' | 'red' | 'sky'
}) {
  const tones: Record<string, string> = {
    navy: 'bg-[#1E3A5F] text-white',
    mint: 'bg-emerald-600 text-white',
    red: 'bg-red-600 text-white',
    sky: 'bg-sky-600 text-white',
  }
  return (
    <div className="rounded-xl border border-[#E3DED2] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium text-[#6B7C93] dark:text-white/55">{label}</p>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tones[tone]}`}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-2 font-display text-[1.6rem] font-semibold leading-none tabular-nums text-[#0F2C52] dark:text-white">
        {value}
      </p>
    </div>
  )
}

export default function ImageriePage() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const { signature: registeredSignature } = useMySignature()
  const locale = i18n.resolvedLanguage ?? i18n.language ?? 'fr'

  const [query, setQuery] = useState('')
  const [statutFilter, setStatutFilter] = useState('')
  const [modaliteFilter, setModaliteFilter] = useState('')

  const listParams = useMemo(() => {
    const params = new URLSearchParams()
    if (statutFilter) params.set('statut', statutFilter)
    if (modaliteFilter) params.set('modalite', modaliteFilter)
    const needle = query.trim()
    if (needle) params.set('q', needle)
    return params.toString()
  }, [modaliteFilter, query, statutFilter])

  const { data: tableau, mutate: mutateTableau } = useSWR<ImagingTableau>('/api/personnel/imagerie/tableau', imagerieFetcher, {
    refreshInterval: 15000,
    revalidateOnFocus: true,
    keepPreviousData: true,
  })
  const { data: listData, isLoading, error, mutate: mutateList } = useSWR<{ examens: ImagingExam[] }>(
    `/api/personnel/imagerie/examens${listParams ? `?${listParams}` : ''}`,
    imagerieFetcher,
    { refreshInterval: 15000, revalidateOnFocus: true, keepPreviousData: true },
  )

  const [detailOpen, setDetailOpen] = useState(false)
  const [selected, setSelected] = useState<ImagingExam | null>(null)
  const [actionBusy, setActionBusy] = useState<string | null>(null)
  const registeredSignatureData = registeredSignature?.imageData ?? ''

  const [programmerOpen, setProgrammerOpen] = useState(false)
  const [programAt, setProgramAt] = useState(() => toDateTimeLocalValue(new Date(Date.now() + 30 * 60 * 1000)))
  const [programSalle, setProgramSalle] = useState('')

  const [realiserOpen, setRealiserOpen] = useState(false)
  const [consentement, setConsentement] = useState(false)
  const [grossesseEcartee, setGrossesseEcartee] = useState<'OUI' | 'NON' | ''>('')
  const [allergie, setAllergie] = useState('')

  const [rapportOpen, setRapportOpen] = useState(false)
  const [compteRendu, setCompteRendu] = useState('')
  const [rapportCommentaire, setRapportCommentaire] = useState('')
  const [documentUrl, setDocumentUrl] = useState('')
  const [previewDoc, setPreviewDoc] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [validerOpen, setValiderOpen] = useState(false)
  const [signature, setSignature] = useState('')

  const [publishConfirm, setPublishConfirm] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelMotif, setCancelMotif] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [selectedDossier, setSelectedDossier] = useState<DossierOption | null>(null)
  const selectedDossierId = selectedDossier?.id ?? null
  const [modalite, setModalite] = useState<string>('RADIOGRAPHIE')
  const [region, setRegion] = useState('')
  const [libelle, setLibelle] = useState('')
  const [priorite, setPriorite] = useState<string>('NORMALE')
  const [indication, setIndication] = useState('')
  const [creating, setCreating] = useState(false)

  const refreshAll = useCallback(() => {
    void mutateList()
    void mutateTableau()
  }, [mutateList, mutateTableau])

  const applyExam = useCallback((exam: ImagingExam) => {
    setSelected((current) => (current && current.id === exam.id ? exam : current))
    void mutateList(
      (current) =>
        current
          ? { examens: current.examens.map((item) => (item.id === exam.id ? exam : item)) }
          : current,
      { revalidate: false },
    )
  }, [mutateList])

  const openExam = useCallback((exam: ImagingExam) => {
    setSelected(exam)
    setDetailOpen(true)
    setProgrammerOpen(false)
    setRealiserOpen(false)
    setRapportOpen(false)
    setValiderOpen(false)
    setPublishConfirm(false)
    setCancelOpen(false)
    setCancelMotif('')
    setCompteRendu(exam.compteRendu ?? '')
    setRapportCommentaire('')
    setDocumentUrl(exam.documentUrl ?? '')
    setSignature('')
    setConsentement(false)
    setGrossesseEcartee('')
    setAllergie(exam.allergieContraste ?? '')
    if (registeredSignatureData) setSignature(registeredSignatureData)
  }, [registeredSignatureData])

  const closeDetail = useCallback(() => {
    setDetailOpen(false)
    setSelected(null)
  }, [])

  const runAction = useCallback(
    async (label: string, fn: () => Promise<ImagingExam | null>) => {
      setActionBusy(label)
      try {
        const exam = await fn()
        if (exam) applyExam(exam)
        refreshAll()
        return exam
      } catch (error: any) {
        toast.error(apiErrorMessage(error, t('personnel.imagerie.erreurs.action')))
        return null
      } finally {
        setActionBusy(null)
      }
    },
    [applyExam, refreshAll, t, toast],
  )

  const handleProgrammer = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    const iso = programAt ? new Date(programAt) : null
    if (!iso || Number.isNaN(iso.getTime())) {
      toast.error(t('personnel.imagerie.programmation.dateHeure'))
      return
    }
    const result = await runAction('programmer', async () => {
      const res = await api.post(`/api/personnel/imagerie/examens/${selected.id}/programmer`, {
        scheduledAt: iso.toISOString(),
        salle: programSalle.trim() || undefined,
      })
      return (res.data?.examen ?? null) as ImagingExam | null
    })
    if (result) {
      toast.success(t('personnel.imagerie.programmation.succes'))
      setProgrammerOpen(false)
    }
  }

  const handleRealiser = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    if (!consentement) {
      toast.error(t('personnel.imagerie.realisation.consentementRequis'))
      return
    }
    const result = await runAction('realiser', async () => {
      const res = await api.post(`/api/personnel/imagerie/examens/${selected.id}/realiser`, {
        consentement: true,
        grossesseEcartee: grossesseEcartee === '' ? null : grossesseEcartee === 'OUI',
        allergieContraste: allergie.trim() || null,
      })
      return (res.data?.examen ?? null) as ImagingExam | null
    })
    if (result) {
      toast.success(t('personnel.imagerie.realisation.succes'))
      setRealiserOpen(false)
    }
  }

  const handleUpload = async (file: File) => {
    if (!selected) return
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await api.post('/api/personnel/imagerie/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      const url = res.data?.documentUrl as string | undefined
      if (url) setDocumentUrl(url)
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.imagerie.erreurs.action')))
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleCompteRendu = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    if (compteRendu.trim().length < 10) {
      toast.error(t('personnel.imagerie.rapport.tropCourt'))
      return
    }
    const result = await runAction('rapport', async () => {
      const res = await api.post(`/api/personnel/imagerie/examens/${selected.id}/compte-rendu`, {
        compteRendu: compteRendu.trim(),
        commentaire: rapportCommentaire.trim() || undefined,
        documentUrl: documentUrl || undefined,
      })
      return (res.data?.examen ?? null) as ImagingExam | null
    })
    if (result) {
      toast.success(t('personnel.imagerie.rapport.succes'))
      setRapportOpen(false)
    }
  }

  const handleValider = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    if (!signature || !signature.startsWith('data:image/')) {
      toast.error(t('personnel.imagerie.validation.signatureManquante'))
      return
    }
    const result = await runAction('valider', async () => {
      const res = await api.post(`/api/personnel/imagerie/examens/${selected.id}/valider`, {
        signatureImage: signature,
      })
      return (res.data?.examen ?? null) as ImagingExam | null
    })
    if (result) {
      toast.success(t('personnel.imagerie.validation.succes'))
      setValiderOpen(false)
    }
  }

  const handlePublier = async () => {
    if (!selected) return
    const result = await runAction('publier', async () => {
      const res = await api.post(`/api/personnel/imagerie/examens/${selected.id}/publier`, {})
      return (res.data?.examen ?? null) as ImagingExam | null
    })
    if (result) {
      toast.success(t('personnel.imagerie.publication.succes'))
      setPublishConfirm(false)
    }
  }

  const handleAnnuler = async () => {
    if (!selected) return
    const result = await runAction('annuler', async () => {
      const res = await api.post(`/api/personnel/imagerie/examens/${selected.id}/annuler`, {
        motif: cancelMotif.trim() || undefined,
      })
      return (res.data?.examen ?? null) as ImagingExam | null
    })
    if (result) {
      toast.success(t('personnel.imagerie.annulation.succes'))
      setCancelOpen(false)
      setCancelMotif('')
    }
  }

  const openCreate = useCallback(() => {
    setCreateOpen(true)
    setSelectedDossier(null)
    setModalite('RADIOGRAPHIE')
    setRegion('')
    setLibelle('')
    setPriorite('NORMALE')
    setIndication('')
  }, [])

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedDossierId || !libelle.trim() || !region.trim()) {
      return
    }
    setCreating(true)
    try {
      await api.post('/api/personnel/imagerie/examens', {
        dossierId: selectedDossierId,
        modalite,
        region: region.trim(),
        libelle: libelle.trim(),
        priorite,
        commentaire: indication.trim() || undefined,
      })
      toast.success(t('personnel.imagerie.nouveau.succes'))
      setCreateOpen(false)
      refreshAll()
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.imagerie.erreurs.action')))
    } finally {
      setCreating(false)
    }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (listData?.examens ?? []).filter((exam) => {
      if (statutFilter && exam.statut !== statutFilter) return false
      if (modaliteFilter && exam.modalite !== modaliteFilter) return false
      if (!needle) return true
      const haystack = [
        exam.numero,
        exam.libelle,
        exam.region,
        exam.patient?.nom,
        exam.patient?.prenom,
        exam.dossier?.numero,
      ]
      return haystack.some((value) => value?.toLowerCase().includes(needle))
    })
  }, [listData, modaliteFilter, query, statutFilter])

  const selectedName = patientName(selected?.patient ?? null)

  const forbidden = (error as { response?: { status?: number } } | null)?.response?.status === 403

  if (error && !tableau && !listData) {
    return (
      <div className="p-6">
        <div role="alert" className="dashboard-panel rounded-2xl border p-6 text-center text-sm">
          <p>{forbidden ? t('personnel.layout.accesRefuse') : t('personnel.imagerie.erreurs.chargement')}</p>
          <button type="button" onClick={refreshAll} className={`${BUTTON_GHOST} mt-4`}>
            {t('personnel.commun.reessayer')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full space-y-4 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-semibold text-[#0F2C52] dark:text-white">{t('personnel.imagerie.titre')}</h1>
          <p className="mt-1 max-w-2xl text-xs text-[#6B7280] dark:text-white/55">{t('personnel.imagerie.sousTitre')}</p>
        </div>
        <button type="button" onClick={openCreate} className={BUTTON_PRIMARY}>
          <ScanLine className="h-4 w-4" aria-hidden="true" />
          {t('personnel.imagerie.nouveau.titre')}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        <KpiCard icon={ClipboardList} label={t('personnel.imagerie.tableau.enAttente')} value={tableau?.enAttente ?? 0} tone="navy" />
        <KpiCard icon={CalendarClock} label={t('personnel.imagerie.tableau.programmesJour')} value={tableau?.programmesJour ?? 0} tone="sky" />
        <KpiCard icon={Clock3} label={t('personnel.imagerie.tableau.aValider')} value={tableau?.aValider ?? 0} tone="navy" />
        <KpiCard icon={BadgeCheck} label={t('personnel.imagerie.tableau.publiesJour')} value={tableau?.publiesJour ?? 0} tone="mint" />
        <KpiCard icon={Siren} label={t('personnel.imagerie.tableau.urgents')} value={tableau?.urgents ?? 0} tone="red" />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <AdvancedSearchInput
          onSearch={setQuery}
          placeholder={t('personnel.imagerie.filtres.recherche')}
          ariaLabel={t('personnel.imagerie.filtres.recherche')}
          inputClassName={FIELD_CLASS + ' pl-9'}
          className="min-w-0 flex-1"
        />
        <div className="flex flex-wrap gap-2">
          <select
            value={modaliteFilter}
            onChange={(event) => setModaliteFilter(event.target.value)}
            className={FIELD_CLASS + ' w-auto'}
            aria-label={t('personnel.imagerie.filtres.modalite')}
          >
            <option value="">{t('personnel.imagerie.filtres.toutesModalites')}</option>
            {MODALITIES.map((mod) => (
              <option key={mod} value={mod}>{t(`personnel.imagerie.modalites.${mod}`)}</option>
            ))}
          </select>
          <select
            value={statutFilter}
            onChange={(event) => setStatutFilter(event.target.value)}
            className={FIELD_CLASS + ' w-auto'}
            aria-label={t('personnel.imagerie.filtres.statut')}
          >
            <option value="">{t('personnel.imagerie.filtres.tousStatuts')}</option>
            {STATUS_FILTERS.map((status) => (
              <option key={status} value={status}>{t(`personnel.imagerie.statuts.${status}`)}</option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><LoadingSpinner /></div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8D3C8] p-10 text-center text-sm text-[#6B7280] dark:border-white/10 dark:text-white/50">
          {t('personnel.imagerie.liste.vide')}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {filtered.map((exam) => {
            const name = patientName(exam.patient)
            const convoque = exam.statut === 'PROGRAMME' && exam.scheduledAt
            return (
              <li key={exam.id}>
                <button
                  type="button"
                  onClick={() => openExam(exam)}
                  className="group flex h-full w-full flex-col gap-2 rounded-2xl border border-[#E3DED2] bg-white p-4 text-left transition hover:border-emerald-300 hover:shadow-sm dark:border-white/10 dark:bg-[#0B1A33] dark:hover:border-emerald-500/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#8A9BAE] dark:text-white/45">
                      <span className={`h-2 w-2 rounded-full ${PRIORITY_DOTS[exam.priorite] ?? 'bg-emerald-500'}`} aria-hidden="true" />
                      {t(`personnel.imagerie.priorites.${exam.priorite}`)}
                      <span aria-hidden="true">·</span>
                      {t(`personnel.imagerie.modalites.${exam.modalite}`)}
                    </span>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_TONES[exam.statut] ?? STATUS_TONES.DEMANDE}`}>
                      {t(`personnel.imagerie.statuts.${exam.statut}`)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#0F2C52] dark:text-white">{exam.libelle}</p>
                  <p className="text-[11px] text-[#6B7280] dark:text-white/50">{exam.region}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#EEF1F4] pt-2 dark:border-white/10">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#EAF0F7] text-[11px] font-bold text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
                        {initialsOf(name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-[#0F2C52] dark:text-white">{name || '-'}</p>
                        <p className="truncate text-[11px] text-[#8A9BAE] dark:text-white/40">
                          {exam.dossier?.numero ?? ''}
                          {convoque ? ` · ${t('personnel.imagerie.liste.convocation', { date: formatDateTime(exam.scheduledAt, locale) })}` : ''}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#B7C2CE] transition group-hover:text-emerald-600 dark:text-white/35" aria-hidden="true" />
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {/* Detail modal */}
      <Modal isOpen={detailOpen} onClose={closeDetail} title={selected ? `${t('personnel.imagerie.titre')} · ${selected.numero}` : ''} size="lg">
        {selected ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_TONES[selected.statut] ?? STATUS_TONES.DEMANDE}`}>
                {t(`personnel.imagerie.statuts.${selected.statut}`)}
              </span>
              <p className="text-[11px] text-[#8A9BAE] dark:text-white/40">{selected.numero}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#EEF1F4] p-3 dark:border-white/10">
                <p className="text-[11px] font-medium text-[#8A9BAE] dark:text-white/40">{t('personnel.imagerie.details.patient')}</p>
                <p className="mt-1 text-sm font-semibold text-[#0F2C52] dark:text-white">{selectedName || '-'}</p>
                {selected.patient?.telephone ? (
                  <p className="mt-0.5 text-[11px] text-[#6B7280] dark:text-white/50">{selected.patient.telephone}</p>
                ) : null}
              </div>
              <div className="rounded-xl border border-[#EEF1F4] p-3 dark:border-white/10">
                <p className="text-[11px] font-medium text-[#8A9BAE] dark:text-white/40">{t('personnel.imagerie.details.dossier')}</p>
                <p className="mt-1 text-sm font-semibold text-[#0F2C52] dark:text-white">{selected.dossier?.numero ?? '-'}</p>
                <p className="mt-0.5 text-[11px] text-[#6B7280] dark:text-white/50">{t(`personnel.imagerie.modalites.${selected.modalite}`)} · {selected.region}</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F7F5EF] p-3 dark:bg-white/[0.04]">
              <p className="text-sm font-semibold text-[#0F2C52] dark:text-white">{selected.libelle}</p>
              {selected.commentaire ? (
                <p className="mt-2 whitespace-pre-line text-xs leading-5 text-[#5D6C80] dark:text-white/60">{selected.commentaire}</p>
              ) : null}
            </div>

            <dl className="grid gap-2 text-xs sm:grid-cols-2">
              {selected.demandePar ? (
                <div className="flex items-center justify-between gap-2 border-b border-[#EEF1F4] pb-1.5 dark:border-white/10">
                  <dt className="text-[#8A9BAE] dark:text-white/40">{t('personnel.imagerie.details.demandePar')}</dt>
                  <dd className="font-medium text-[#0F2C52] dark:text-white">{selected.demandePar}</dd>
                </div>
              ) : null}
              {selected.scheduledAt ? (
                <div className="flex items-center justify-between gap-2 border-b border-[#EEF1F4] pb-1.5 dark:border-white/10">
                  <dt className="text-[#8A9BAE] dark:text-white/40">{t('personnel.imagerie.details.convocation')}</dt>
                  <dd className="font-medium text-[#0F2C52] dark:text-white">{formatDateTime(selected.scheduledAt, locale)}</dd>
                </div>
              ) : null}
              {selected.salle ? (
                <div className="flex items-center justify-between gap-2 border-b border-[#EEF1F4] pb-1.5 dark:border-white/10">
                  <dt className="text-[#8A9BAE] dark:text-white/40">{t('personnel.imagerie.details.salle')}</dt>
                  <dd className="font-medium text-[#0F2C52] dark:text-white">{selected.salle}</dd>
                </div>
              ) : null}
              {selected.realizedAt ? (
                <div className="flex items-center justify-between gap-2 border-b border-[#EEF1F4] pb-1.5 dark:border-white/10">
                  <dt className="text-[#8A9BAE] dark:text-white/40">{t('personnel.imagerie.actions.realiser')}</dt>
                  <dd className="font-medium text-[#0F2C52] dark:text-white">{formatDateTime(selected.realizedAt, locale)}</dd>
                </div>
              ) : null}
              {selected.validePar ? (
                <div className="flex items-center justify-between gap-2 border-b border-[#EEF1F4] pb-1.5 dark:border-white/10">
                  <dt className="text-[#8A9BAE] dark:text-white/40">{t('personnel.imagerie.details.validePar')}</dt>
                  <dd className="font-medium text-[#0F2C52] dark:text-white">{selected.validePar}</dd>
                </div>
              ) : null}
              {selected.signatureHash ? (
                <div className="flex items-center justify-between gap-2 border-b border-[#EEF1F4] pb-1.5 dark:border-white/10">
                  <dt className="text-[#8A9BAE] dark:text-white/40">{t('personnel.imagerie.details.empreinte')}</dt>
                  <dd className="font-mono text-[11px] text-[#0F2C52] dark:text-white">{selected.signatureHash.slice(0, 16)}…</dd>
                </div>
              ) : null}
            </dl>

            {selected.compteRendu ? (
              <div className="rounded-xl border border-[#E4E0D5] bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.imagerie.details.compteRendu')}</p>
                <p className="mt-2 whitespace-pre-line text-[13px] leading-6 text-[#111827] dark:text-white/85">{selected.compteRendu}</p>
              </div>
            ) : null}

            {selected.documentUrl ? (
              <div className="space-y-2">
                <ImageViewer src={absoluteMediaUrl(selected.documentUrl) ?? ''} alt={selected.libelle} />
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(true)}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                  >
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    {t('documents.preview.titre')}
                  </button>
                  <a
                    href={absoluteMediaUrl(selected.documentUrl) ?? '#'}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.imagerie.details.document')}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            ) : null}

            {/* Actions */}
            <div className="flex flex-wrap gap-2 border-t border-[#EEF1F4] pt-4 dark:border-white/10">
              {(selected.statut === 'DEMANDE' || selected.statut === 'PROGRAMME') && (
                <button type="button" onClick={() => setProgrammerOpen((v) => !v)} className={BUTTON_GHOST} disabled={actionBusy !== null}>
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.imagerie.actions.programmer')}
                </button>
              )}
              {(selected.statut === 'DEMANDE' || selected.statut === 'PROGRAMME') && (
                <button type="button" onClick={() => setRealiserOpen((v) => !v)} className={BUTTON_GHOST} disabled={actionBusy !== null}>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.imagerie.actions.realiser')}
                </button>
              )}
              {(selected.statut === 'REALISE' || selected.statut === 'A_VALIDER') && (
                <button type="button" onClick={() => setRapportOpen((v) => !v)} className={BUTTON_GHOST} disabled={actionBusy !== null}>
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.imagerie.actions.compteRendu')}
                </button>
              )}
              {selected.statut === 'A_VALIDER' && (
                <button type="button" onClick={() => setValiderOpen((v) => !v)} className={BUTTON_MINT} disabled={actionBusy !== null}>
                  {actionBusy === 'valider' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BadgeCheck className="h-4 w-4" aria-hidden="true" />}
                  {t('personnel.imagerie.actions.valider')}
                </button>
              )}
              {selected.statut === 'VALIDE' && (
                <button type="button" onClick={() => setPublishConfirm(true)} className={BUTTON_MINT} disabled={actionBusy !== null}>
                  {actionBusy === 'publier' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
                  {t('personnel.imagerie.actions.publier')}
                </button>
              )}
              {selected.statut !== 'PUBLIE' && selected.statut !== 'ANNULE' && (
                <button type="button" onClick={() => setCancelOpen((v) => !v)} className={BUTTON_DANGER} disabled={actionBusy !== null}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.imagerie.actions.annuler')}
                </button>
              )}
            </div>

            {/* Panels */}
            {programmerOpen ? (
              <form onSubmit={handleProgrammer} className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-500/25 dark:bg-sky-500/5">
                <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.imagerie.programmation.titre')}</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="program-at">{t('personnel.imagerie.programmation.dateHeure')}</label>
                    <input id="program-at" type="datetime-local" value={programAt} onChange={(event) => setProgramAt(event.target.value)} className={FIELD_CLASS} required />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="program-salle">{t('personnel.imagerie.programmation.salle')}</label>
                    <input id="program-salle" type="text" value={programSalle} onChange={(event) => setProgramSalle(event.target.value)} placeholder={t('personnel.imagerie.programmation.sallePlaceholder')} className={FIELD_CLASS} />
                  </div>
                </div>
                <p className="text-[11px] text-[#5D6C80] dark:text-white/55">{t('personnel.imagerie.programmation.convocationNote')}</p>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setProgrammerOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                  <button type="submit" className={BUTTON_PRIMARY} disabled={actionBusy === 'programmer'}>
                    {actionBusy === 'programmer' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CalendarClock className="h-4 w-4" aria-hidden="true" />}
                    {actionBusy === 'programmer' ? t('personnel.imagerie.programmation.enregistrement') : t('personnel.imagerie.programmation.confirmer')}
                  </button>
                </div>
              </form>
            ) : null}

            {realiserOpen ? (
              <form onSubmit={handleRealiser} className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 dark:border-indigo-500/25 dark:bg-indigo-500/5">
                <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.imagerie.realisation.titre')}</h3>
                <label className="flex items-start gap-2.5 rounded-lg border border-[#E2DDD2] bg-white p-3 text-sm text-[#26384F] dark:border-white/10 dark:bg-[#0B1A33] dark:text-white/85">
                  <input type="checkbox" checked={consentement} onChange={(event) => setConsentement(event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                  <span>{t('personnel.imagerie.realisation.consentement')}</span>
                </label>
                <fieldset>
                  <legend className={LABEL_CLASS}>{t('personnel.imagerie.realisation.grossesse')}</legend>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {(['OUI', 'NON'] as const).map((value) => (
                      <label key={value} className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold transition ${grossesseEcartee === value ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'border-[#E2DDD2] text-[#5D6C80] dark:border-white/10 dark:text-white/60'}`}>
                        <input type="radio" name="grossesse" value={value} checked={grossesseEcartee === value} onChange={() => setGrossesseEcartee(value)} className="sr-only" />
                        {value === 'OUI' ? t('personnel.imagerie.realisation.grossesseOui') : t('personnel.imagerie.realisation.grossesseNon')}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div>
                  <label className={LABEL_CLASS} htmlFor="allergie">{t('personnel.imagerie.realisation.allergie')}</label>
                  <input id="allergie" type="text" value={allergie} onChange={(event) => setAllergie(event.target.value)} placeholder={t('personnel.imagerie.realisation.allergiePlaceholder')} className={FIELD_CLASS} />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setRealiserOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                  <button type="submit" className={BUTTON_PRIMARY} disabled={actionBusy === 'realiser'}>
                    {actionBusy === 'realiser' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
                    {actionBusy === 'realiser' ? t('personnel.imagerie.realisation.enregistrement') : t('personnel.imagerie.realisation.confirmer')}
                  </button>
                </div>
              </form>
            ) : null}

            {rapportOpen ? (
              <form onSubmit={handleCompteRendu} className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/60 p-4 dark:border-violet-500/25 dark:bg-violet-500/5">
                <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.imagerie.rapport.titre')}</h3>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-[#374151] dark:text-white/70" htmlFor="rapport-modele">
                    {t('personnel.imagerie.rapport.modelesTitre')}
                  </label>
                  <select
                    id="rapport-modele"
                    value=""
                    onChange={(event) => {
                      const template = reportTemplates(locale).find((entry) => entry.labelKey === event.target.value)
                      if (template) setCompteRendu(template.body)
                    }}
                    className={`${FIELD_CLASS} w-auto py-1.5 text-xs`}
                  >
                    <option value="">{t('personnel.imagerie.rapport.modele')}…</option>
                    {reportTemplates(locale).map((template) => (
                      <option key={template.labelKey} value={template.labelKey}>
                        {t(`personnel.imagerie.rapport.${template.labelKey}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="compte-rendu">{t('personnel.imagerie.rapport.texte')}</label>
                  <textarea id="compte-rendu" rows={6} value={compteRendu} onChange={(event) => setCompteRendu(event.target.value)} placeholder={t('personnel.imagerie.rapport.textePlaceholder')} className={FIELD_CLASS} required />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="rapport-commentaire">{t('personnel.imagerie.rapport.commentaire')}</label>
                  <input id="rapport-commentaire" type="text" value={rapportCommentaire} onChange={(event) => setRapportCommentaire(event.target.value)} className={FIELD_CLASS} />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input ref={fileInputRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleUpload(file) }} />
                  <button type="button" onClick={() => fileInputRef.current?.click()} className={BUTTON_GHOST} disabled={uploading}>
                    {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
                    {t('personnel.imagerie.rapport.deposer')}
                  </button>
                  {documentUrl ? (
                    <a href={absoluteMediaUrl(documentUrl) ?? '#'} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                      {t('personnel.imagerie.rapport.documentJoint')}
                    </a>
                  ) : null}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setRapportOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                  <button type="submit" className={BUTTON_PRIMARY} disabled={actionBusy === 'rapport'}>
                    {actionBusy === 'rapport' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}
                    {actionBusy === 'rapport' ? t('personnel.imagerie.rapport.enregistrement') : t('personnel.imagerie.rapport.enregistrer')}
                  </button>
                </div>
              </form>
            ) : null}

            {validerOpen ? (
              <form onSubmit={handleValider} className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/5">
                <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.imagerie.validation.titre')}</h3>
                <p className="text-[11px] text-[#5D6C80] dark:text-white/55">{t('personnel.imagerie.validation.note')}</p>
                <SignaturePad value={signature} onChange={setSignature} />
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setValiderOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                  <button type="submit" className={BUTTON_MINT} disabled={actionBusy === 'valider'}>
                    {actionBusy === 'valider' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BadgeCheck className="h-4 w-4" aria-hidden="true" />}
                    {t('personnel.imagerie.validation.signer')}
                  </button>
                </div>
              </form>
            ) : null}

            {publishConfirm ? (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/5">
                <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.imagerie.publication.titre')}</h3>
                <p className="text-xs text-[#5D6C80] dark:text-white/60">{t('personnel.imagerie.publication.note')}</p>
                <p className="text-xs font-semibold text-[#0F2C52] dark:text-white">{t('personnel.imagerie.publication.confirmer')}</p>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setPublishConfirm(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                  <button type="button" onClick={() => void handlePublier()} className={BUTTON_MINT} disabled={actionBusy === 'publier'}>
                    {actionBusy === 'publier' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
                    {actionBusy === 'publier' ? t('personnel.imagerie.publication.publication') : t('personnel.imagerie.publication.publier')}
                  </button>
                </div>
              </div>
            ) : null}

            {cancelOpen ? (
              <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-500/25 dark:bg-red-500/5">
                <h3 className="text-sm font-semibold text-red-800 dark:text-red-200">{t('personnel.imagerie.annulation.titre')}</h3>
                <div>
                  <label className={LABEL_CLASS} htmlFor="cancel-motif">{t('personnel.imagerie.annulation.motif')}</label>
                  <input id="cancel-motif" type="text" value={cancelMotif} onChange={(event) => setCancelMotif(event.target.value)} className={FIELD_CLASS} />
                </div>
                <p className="text-xs font-semibold text-red-700 dark:text-red-300">{t('personnel.imagerie.annulation.confirmer')}</p>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setCancelOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                  <button type="button" onClick={() => void handleAnnuler()} className={BUTTON_DANGER} disabled={actionBusy === 'annuler'}>
                    {actionBusy === 'annuler' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                    {t('personnel.imagerie.annulation.annuler')}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Create modal */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title={t('personnel.imagerie.nouveau.titre')} size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className={LABEL_CLASS} htmlFor="dossier-search">{t('personnel.imagerie.nouveau.dossier')}</label>
            <DossierSearchPicker
              id="dossier-search"
              autoFocus
              value={selectedDossier}
              onChange={setSelectedDossier}
              placeholder={t('personnel.imagerie.nouveau.rechercherDossier')}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLASS} htmlFor="modalite">{t('personnel.imagerie.nouveau.modalite')}</label>
              <select id="modalite" value={modalite} onChange={(event) => setModalite(event.target.value)} className={FIELD_CLASS}>
                {MODALITIES.map((mod) => <option key={mod} value={mod}>{t(`personnel.imagerie.modalites.${mod}`)}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="priorite">{t('personnel.imagerie.nouveau.priorite')}</label>
              <select id="priorite" value={priorite} onChange={(event) => setPriorite(event.target.value)} className={FIELD_CLASS}>
                <option value="NORMALE">{t('personnel.imagerie.priorites.NORMALE')}</option>
                <option value="URGENTE">{t('personnel.imagerie.priorites.URGENTE')}</option>
                <option value="STAT">{t('personnel.imagerie.priorites.STAT')}</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLASS} htmlFor="region">{t('personnel.imagerie.nouveau.region')}</label>
              <select id="region" value={region} onChange={(event) => setRegion(event.target.value)} className={FIELD_CLASS} required>
                <option value="">{t('personnel.imagerie.nouveau.regionPlaceholder')}</option>
                {CAMEROON_REGIONS.map((item) => <option key={item.id} value={item.nameLocal}>{item.nameLocal}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="libelle">{t('personnel.imagerie.nouveau.libelle')}</label>
              <input id="libelle" type="text" value={libelle} onChange={(event) => setLibelle(event.target.value)} placeholder={t('personnel.imagerie.nouveau.libellePlaceholder')} className={FIELD_CLASS} required />
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS} htmlFor="indication">{t('personnel.imagerie.nouveau.commentaire')}</label>
            <textarea id="indication" rows={3} value={indication} onChange={(event) => setIndication(event.target.value)} className={FIELD_CLASS} />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
            <button type="submit" className={BUTTON_PRIMARY} disabled={creating || !selectedDossierId || !libelle.trim() || !region.trim()}>
              {creating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ScanLine className="h-4 w-4" aria-hidden="true" />}
              {creating ? t('personnel.imagerie.nouveau.creation') : t('personnel.imagerie.nouveau.creer')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Aperçu temps réel du document d'imagerie (cliché / compte rendu) */}
      <DocumentPreviewModal
        open={previewDoc}
        onClose={() => setPreviewDoc(false)}
        src={selected?.documentUrl ? absoluteMediaUrl(selected.documentUrl) : null}
        fileName={selected?.documentUrl ? selected.documentUrl.split('?')[0].split('/').filter(Boolean).pop() ?? 'document' : null}
        signed={selected?.statut === 'PUBLIE'}
      />
    </div>
  )
}
