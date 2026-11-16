'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  Archive,
  ArchiveRestore,
  Box,
  ChevronRight,
  Eye,
  FileText,
  Inbox,
  Loader2,
  LogOut,
  PackageCheck,
  Printer,
  ScanLine,
  Trash2,
  UploadCloud,
  type LucideIcon,
} from 'lucide-react'

import api from '../../../api/axios'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import Modal from '../../../components/ui/Modal'
import AdvancedSearchInput from '../../../components/search/AdvancedSearchInput'
import DocumentPreviewModal from '../../../components/documents/DocumentPreviewModal'
import PrintableEstablishmentHeader, { PrintableLegalFooter } from '../../../components/documents/PrintableEstablishmentHeader'
import { useToast } from '../../../components/ui/Toast'
import { apiErrorMessage } from '../../../lib/apiError'
import { imgUrl } from '../../../lib/config'

async function archivesFetcher(url: string) {
  const res = await api.get(url)
  return res.data
}

type ArchiveItem = {
  id: number
  cote: string
  statut: string
  nombrePieces?: number | null
  completudeVerifiee: boolean
  rayon?: string | null
  etage?: string | null
  boite?: string | null
  motif?: string | null
  conservationJusquA: string
  conservationEchue: boolean
  archivedAt?: string | null
  eliminatedAt?: string | null
  eliminationMotif?: string | null
  createdAt: string
  receptionnePar?: string | null
  patient: { id: string; nom: string; prenom: string; telephone?: string | null } | null
  dossier: { id: number; numero: string; closedAt?: string | null } | null
}

type Tableau = {
  enAttente: number
  enCours: number
  fonds: number
  sortis: number
  elimines: number
  archivesCeMois: number
  consultationsMois: number
  conservationEligibles: number
  retards?: number
}

type DossierEnAttente = {
  id: number
  numero: string
  nombreVisites?: number
  createdAt: string
  closedAt?: string | null
  patient: { id: string; nom: string; prenom: string; telephone?: string | null } | null
}

type JournalEntry = {
  id: number
  archiveId?: number | null
  cote?: string | null
  patient?: { nom: string; prenom: string } | null
  dossierNumero?: string | null
  consultePar?: string | null
  motif: string
  sortieAt: string
  retourAt?: string | null
  retard?: boolean
}

type Tab = 'attente' | 'fonds' | 'journal' | 'eligibles'

const STATUS_TONES: Record<string, string> = {
  EN_COURS:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
  ARCHIVE:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
  SORTI:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200',
  ELIMINE:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/50',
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

const BUTTON_SMALL =
  'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-[#E2DDD2] bg-white px-2.5 text-[11px] font-semibold text-[#26384F] transition hover:bg-[#F7F5EF] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-white/80 dark:hover:bg-white/10'

const BUTTON_DANGER =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200'

function patientName(patient: { nom: string; prenom: string } | null | undefined): string {
  if (!patient) return ''
  return `${patient.prenom ?? ''} ${patient.nom ?? ''}`.trim()
}

function initialsOf(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'AR'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function formatDate(value: string | null | undefined, locale: string): string {
  if (!value) return ''
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale.startsWith('fr') ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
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

function KpiCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon
  label: string
  value: string | number
  tone: 'navy' | 'mint' | 'amber' | 'red' | 'sky'
}) {
  const tones: Record<string, string> = {
    navy: 'bg-[#1E3A5F] text-white',
    mint: 'bg-emerald-600 text-white',
    amber: 'bg-amber-500 text-white',
    red: 'bg-red-600 text-white',
    sky: 'bg-sky-600 text-white',
  }
  return (
    <div className="rounded-xl border border-[#E3DED2] bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1A33]">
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

export default function ArchivesPage() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const locale = i18n.resolvedLanguage ?? i18n.language ?? 'fr'

  const [tab, setTab] = useState<Tab>('attente')
  const [query, setQuery] = useState('')
  const [fondsStatut, setFondsStatut] = useState('')

  const fondsParams = useMemo(() => {
    const params = new URLSearchParams()
    if (fondsStatut) params.set('statut', fondsStatut)
    const needle = query.trim()
    if (needle) params.set('q', needle)
    return params.toString()
  }, [fondsStatut, query])

  const { data: tableau, mutate: mutateTableau } = useSWR<Tableau>('/api/personnel/archives/tableau', archivesFetcher, {
    refreshInterval: 15000,
    revalidateOnFocus: true,
    keepPreviousData: true,
  })
  const { data: attenteData, isLoading: loadingAttente, error: errorAttente, mutate: mutateAttente } = useSWR<{ dossiers: DossierEnAttente[] }>(
    tab === 'attente' ? `/api/personnel/archives/en-attente${query ? `?q=${encodeURIComponent(query.trim())}` : ''}` : null,
    archivesFetcher,
    { refreshInterval: 30000, revalidateOnFocus: true, keepPreviousData: true },
  )
  const { data: fondsData, isLoading: loadingFonds, mutate: mutateFonds } = useSWR<{ archives: ArchiveItem[] }>(
    tab === 'fonds' ? `/api/personnel/archives?${fondsParams}` : null,
    archivesFetcher,
    { refreshInterval: 30000, revalidateOnFocus: true, keepPreviousData: true },
  )
  const { data: journalData, isLoading: loadingJournal, mutate: mutateJournal } = useSWR<{ consultations: JournalEntry[] }>(
    tab === 'journal' ? '/api/personnel/archives/consultations' : null,
    archivesFetcher,
    { refreshInterval: 30000, revalidateOnFocus: true, keepPreviousData: true },
  )
  const { data: eligiblesData, isLoading: loadingEligibles, mutate: mutateEligibles } = useSWR<{ eligibles: ArchiveItem[] }>(
    tab === 'eligibles' ? '/api/personnel/archives/conservation-eligibles' : null,
    archivesFetcher,
    { refreshInterval: 60000, revalidateOnFocus: true, keepPreviousData: true },
  )

  const refreshAll = useCallback(() => {
    void mutateTableau()
    void mutateAttente()
    void mutateFonds()
    void mutateJournal()
    void mutateEligibles()
  }, [mutateAttente, mutateEligibles, mutateFonds, mutateJournal, mutateTableau])

  const [actionBusy, setActionBusy] = useState<string | null>(null)

  // Réception (attente -> archive)
  const [receptionTarget, setReceptionTarget] = useState<DossierEnAttente | null>(null)
  const [pieces, setPieces] = useState('')
  const [completude, setCompletude] = useState(false)
  const [receptionMotif, setReceptionMotif] = useState('')

  // Rangement (EN_COURS -> ARCHIVE)
  const [rangerTarget, setRangerTarget] = useState<ArchiveItem | null>(null)
  const [rayon, setRayon] = useState('')
  const [etage, setEtage] = useState('')
  const [boite, setBoite] = useState('')

  // Sortie (ARCHIVE -> SORTI)
  const [consulterTarget, setConsulterTarget] = useState<ArchiveItem | null>(null)
  const [consulterMotif, setConsulterMotif] = useState('')

  // Numérisation
  const [numeriserTarget, setNumeriserTarget] = useState<ArchiveItem | null>(null)
  const [numeriserPages, setNumeriserPages] = useState('')
  const [numeriserCommentaire, setNumeriserCommentaire] = useState('')
  const [scanUrl, setScanUrl] = useState('')
const [scanPreview, setScanPreview] = useState(false)
  const [scanUploading, setScanUploading] = useState(false)
  const scanInputRef = useRef<HTMLInputElement | null>(null)

  // Élimination
  const [eliminerTarget, setEliminerTarget] = useState<ArchiveItem | null>(null)
  const [eliminerMotif, setEliminerMotif] = useState('')

  // Détail
  const [detailTarget, setDetailTarget] = useState<ArchiveItem | null>(null)
  const [detailJournal, setDetailJournal] = useState<JournalEntry[]>([])
  const [detailLoading, setDetailLoading] = useState(false)

  const openDetail = useCallback(async (archive: ArchiveItem) => {
    setDetailTarget(archive)
    setDetailJournal([])
    setDetailLoading(true)
    try {
      const res = await api.get(`/api/personnel/archives/${archive.id}`)
      setDetailJournal(res.data?.journal ?? [])
      if (res.data?.archive) setDetailTarget(res.data.archive)
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.archives.erreurs.chargement')))
    } finally {
      setDetailLoading(false)
    }
  }, [t, toast])

  const runAction = useCallback(
    async (label: string, fn: () => Promise<void>) => {
      setActionBusy(label)
      try {
        await fn()
        refreshAll()
        return true
      } catch (error: any) {
        toast.error(apiErrorMessage(error, t('personnel.archives.erreurs.action')))
        return false
      } finally {
        setActionBusy(null)
      }
    },
    [refreshAll, t, toast],
  )

  const handleArchiver = async (event: FormEvent) => {
    event.preventDefault()
    if (!receptionTarget) return
    const ok = await runAction('archiver', async () => {
      const res = await api.post('/api/personnel/archives/archiver', {
        dossierId: receptionTarget.id,
        nombrePieces: pieces ? Number(pieces) : undefined,
        completudeVerifiee: completude,
        motif: receptionMotif.trim() || undefined,
      })
      toast.success(t('personnel.archives.reception.succes', { cote: res.data?.archive?.cote ?? '' }))
    })
    if (ok) {
      setReceptionTarget(null)
      setPieces('')
      setCompletude(false)
      setReceptionMotif('')
    }
  }

  const handleRanger = async (event: FormEvent) => {
    event.preventDefault()
    if (!rangerTarget) return
    if (!rayon.trim()) {
      toast.error(t('personnel.archives.rangement.rayonRequis'))
      return
    }
    const ok = await runAction('ranger', async () => {
      await api.post(`/api/personnel/archives/${rangerTarget.id}/ranger`, {
        rayon: rayon.trim(),
        etage: etage.trim() || undefined,
        boite: boite.trim() || undefined,
      })
      toast.success(t('personnel.archives.rangement.succes'))
    })
    if (ok) {
      setRangerTarget(null)
      setRayon('')
      setEtage('')
      setBoite('')
    }
  }

  const handleConsulter = async (event: FormEvent) => {
    event.preventDefault()
    if (!consulterTarget) return
    if (consulterMotif.trim().length < 5) {
      toast.error(t('personnel.archives.consultation.motifRequis'))
      return
    }
    const ok = await runAction('consulter', async () => {
      await api.post(`/api/personnel/archives/${consulterTarget.id}/consulter`, { motif: consulterMotif.trim() })
      toast.success(t('personnel.archives.consultation.succes'))
    })
    if (ok) {
      setConsulterTarget(null)
      setConsulterMotif('')
    }
  }

  const handleRestituer = async (archive: ArchiveItem) => {
    await runAction(`restituer-${archive.id}`, async () => {
      await api.post(`/api/personnel/archives/${archive.id}/restituer`, {})
      toast.success(t('personnel.archives.consultation.retourOk'))
    })
  }

  const handleScanUpload = async (file: File) => {
    if (!numeriserTarget) return
    setScanUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await api.post('/api/personnel/archives/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      const url = res.data?.documentUrl as string | undefined
      if (url) setScanUrl(url)
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.archives.erreurs.action')))
    } finally {
      setScanUploading(false)
      if (scanInputRef.current) scanInputRef.current.value = ''
    }
  }

  const handleNumeriser = async (event: FormEvent) => {
    event.preventDefault()
    if (!numeriserTarget) return
    const ok = await runAction('numeriser', async () => {
      await api.post(`/api/personnel/archives/${numeriserTarget.id}/numeriser`, {
        pages: numeriserPages ? Number(numeriserPages) : undefined,
        commentaire: numeriserCommentaire.trim() || undefined,
        documentUrl: scanUrl || undefined,
      })
      toast.success(t('personnel.archives.numerisation.succes'))
    })
    if (ok) {
      setNumeriserTarget(null)
      setNumeriserPages('')
      setNumeriserCommentaire('')
      setScanUrl('')
    }
  }

  const handleEliminer = async (event: FormEvent) => {
    event.preventDefault()
    if (!eliminerTarget) return
    if (eliminerMotif.trim().length < 10) {
      toast.error(t('personnel.archives.elimination.motifRequis'))
      return
    }
    const ok = await runAction('eliminer', async () => {
      await api.post(`/api/personnel/archives/${eliminerTarget.id}/eliminer`, { motif: eliminerMotif.trim() })
      toast.success(t('personnel.archives.elimination.succes'))
    })
    if (ok) {
      setEliminerTarget(null)
      setEliminerMotif('')
    }
  }

  const dossiers = attenteData?.dossiers ?? []
  const fonds = fondsData?.archives ?? []
  const journal = journalData?.consultations ?? []
  const eligibles = eligiblesData?.eligibles ?? []

  const forbidden = (errorAttente as { response?: { status?: number } } | null)?.response?.status === 403

  if (errorAttente && !tableau) {
    return (
      <div className="p-6">
        <div role="alert" className="dashboard-panel rounded-2xl border p-6 text-center text-sm">
          <p>{forbidden ? t('personnel.layout.accesRefuse') : t('personnel.archives.erreurs.chargement')}</p>
          <button type="button" onClick={refreshAll} className={`${BUTTON_GHOST} mt-4`}>
            {t('personnel.commun.reessayer')}
          </button>
        </div>
      </div>
    )
  }

  const tabs: Array<{ key: Tab; label: string; count?: number }> = [
    { key: 'attente', label: t('personnel.archives.onglets.attente'), count: tableau?.enAttente },
    { key: 'fonds', label: t('personnel.archives.onglets.fonds'), count: tableau?.fonds },
    { key: 'journal', label: t('personnel.archives.onglets.journal') },
    { key: 'eligibles', label: t('personnel.archives.onglets.eligibles'), count: tableau?.conservationEligibles },
  ]

  const renderLocation = (archive: ArchiveItem) => {
    const parts = [archive.rayon, archive.etage, archive.boite].filter(Boolean)
    return parts.length > 0 ? parts.join(' · ') : '-'
  }

  return (
    <div className="w-full space-y-4 py-5">
      <div>
        <h1 className="font-display text-lg font-semibold text-[#0F2C52] dark:text-white">{t('personnel.archives.titre')}</h1>
        <p className="mt-1 max-w-2xl text-xs text-[#6B7280] dark:text-white/55">{t('personnel.archives.sousTitre')}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        <KpiCard icon={Inbox} label={t('personnel.archives.tableau.enAttente')} value={tableau?.enAttente ?? 0} tone="amber" />
        <KpiCard icon={Archive} label={t('personnel.archives.tableau.enCours')} value={tableau?.enCours ?? 0} tone="sky" />
        <KpiCard icon={LogOut} label={t('personnel.archives.tableau.sortis')} value={tableau?.sortis ?? 0} tone="navy" />
        <KpiCard icon={Box} label={t('personnel.archives.tableau.fonds')} value={tableau?.fonds ?? 0} tone="mint" />
        <KpiCard icon={FileText} label={t('personnel.archives.tableau.consultationsMois')} value={tableau?.consultationsMois ?? 0} tone="sky" />
        <KpiCard icon={ArchiveRestore} label={t('personnel.archives.tableau.eligibles')} value={tableau?.conservationEligibles ?? 0} tone="red" />
        <KpiCard icon={LogOut} label={t('personnel.archives.tableau.retards')} value={tableau?.retards ?? 0} tone="amber" />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-[#EEF1F4] pb-3 dark:border-white/10">
        {tabs.map((item) => {
          const active = tab === item.key
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              aria-pressed={active}
              className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-[12px] font-semibold transition ${active ? 'bg-[#0F2C52] text-white dark:bg-emerald-600' : 'text-[#5D6C80] hover:bg-[#F3F0E8] dark:text-white/60 dark:hover:bg-white/5'}`}
            >
              {item.label}
              {typeof item.count === 'number' ? (
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-[#ECE8DE] text-[#26384F] dark:bg-white/10 dark:text-white/70'}`}>
                  {item.count}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      {tab === 'fonds' || tab === 'attente' ? (
        <AdvancedSearchInput
          onSearch={setQuery}
          placeholder={t(tab === 'fonds' ? 'personnel.archives.fonds.recherche' : 'personnel.archives.attente.recherche')}
          ariaLabel={t(tab === 'fonds' ? 'personnel.archives.fonds.recherche' : 'personnel.archives.attente.recherche')}
          inputClassName={`${FIELD_CLASS} pl-9`}
          className="max-w-xl"
        />
      ) : null}

      {/* TAB: À archiver */}
      {tab === 'attente' ? (
        loadingAttente ? (
          <div className="flex justify-center py-16"><LoadingSpinner /></div>
        ) : dossiers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D8D3C8] p-10 text-center text-sm text-[#6B7280] dark:border-white/10 dark:text-white/50">
            {t('personnel.archives.attente.vide')}
          </div>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {dossiers.map((dossier) => {
              const name = patientName(dossier.patient)
              return (
                <li key={dossier.id} className="flex flex-col gap-2 rounded-2xl border border-[#E3DED2] bg-white p-4 dark:border-white/10 dark:bg-[#0B1A33]">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#EAF0F7] text-[11px] font-bold text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
                      {initialsOf(name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{name || '-'}</p>
                      <p className="text-[11px] text-[#8A9BAE] dark:text-white/40">
                        {dossier.numero}
                        {dossier.closedAt ? ` · ${t('personnel.archives.attente.clotureLe', { date: formatDate(dossier.closedAt, locale) })}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[#EEF1F4] pt-2 dark:border-white/10">
                    <p className="text-[11px] text-[#8A9BAE] dark:text-white/40">{t('personnel.archives.attente.visites', { count: dossier.nombreVisites ?? 0 })}</p>
                    <button type="button" onClick={() => setReceptionTarget(dossier)} className={BUTTON_SMALL}>
                      <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('personnel.archives.actions.archiver')}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )
      ) : null}

      {/* TAB: Fonds */}
      {tab === 'fonds' ? (
        <>
          <div className="flex flex-wrap gap-2">
            {['', 'EN_COURS', 'ARCHIVE', 'SORTI', 'ELIMINE'].map((value) => (
              <button
                key={value || 'tous'}
                type="button"
                onClick={() => setFondsStatut(value)}
                aria-pressed={fondsStatut === value}
                className={`inline-flex min-h-8 items-center rounded-full border px-3 text-[11px] font-semibold transition ${fondsStatut === value ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'border-[#E2DDD2] text-[#5D6C80] dark:border-white/10 dark:text-white/60'}`}
              >
                {value === '' ? t('personnel.archives.fonds.tousStatuts') : t(`personnel.archives.statuts.${value}`)}
              </button>
            ))}
          </div>
          {loadingFonds ? (
            <div className="flex justify-center py-16"><LoadingSpinner /></div>
          ) : fonds.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D8D3C8] p-10 text-center text-sm text-[#6B7280] dark:border-white/10 dark:text-white/50">
              {t('personnel.archives.fonds.vide')}
            </div>
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {fonds.map((archive) => {
                const name = patientName(archive.patient)
                return (
                  <li key={archive.id} className="flex flex-col gap-2 rounded-2xl border border-[#E3DED2] bg-white p-4 dark:border-white/10 dark:bg-[#0B1A33]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] font-semibold text-[#0F2C52] dark:text-white">{archive.cote}</span>
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_TONES[archive.statut] ?? STATUS_TONES.EN_COURS}`}>
                        {t(`personnel.archives.statuts.${archive.statut}`)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#EAF0F7] text-[11px] font-bold text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
                        {initialsOf(name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{name || '-'}</p>
                        <p className="truncate text-[11px] text-[#8A9BAE] dark:text-white/40">{archive.dossier?.numero ?? ''} · {renderLocation(archive)}</p>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#6B7280] dark:text-white/50">
                      {t('personnel.archives.details.conservation')} : <span className={archive.conservationEchue ? 'font-semibold text-red-600 dark:text-red-300' : ''}>{formatDate(archive.conservationJusquA, locale)}</span>
                    </p>
                    <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-[#EEF1F4] pt-2 dark:border-white/10">
                      {archive.statut === 'EN_COURS' ? (
                        <button type="button" onClick={() => { setRangerTarget(archive); setRayon(''); setEtage(''); setBoite('') }} className={BUTTON_SMALL}>
                          <Box className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('personnel.archives.actions.ranger')}
                        </button>
                      ) : null}
                      {archive.statut === 'ARCHIVE' ? (
                        <button type="button" onClick={() => { setConsulterTarget(archive); setConsulterMotif('') }} className={BUTTON_SMALL}>
                          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('personnel.archives.actions.consulter')}
                        </button>
                      ) : null}
                      {archive.statut === 'SORTI' ? (
                        <button type="button" onClick={() => void handleRestituer(archive)} className={BUTTON_SMALL} disabled={actionBusy === `restituer-${archive.id}`}>
                          {actionBusy === `restituer-${archive.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />}
                          {t('personnel.archives.actions.restituer')}
                        </button>
                      ) : null}
                      <button type="button" onClick={() => { setNumeriserTarget(archive); setNumeriserPages(''); setNumeriserCommentaire(''); setScanUrl('') }} className={BUTTON_SMALL}>
                        <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('personnel.archives.actions.numeriser')}
                      </button>
                      {archive.statut === 'ARCHIVE' && archive.conservationEchue ? (
                        <button type="button" onClick={() => { setEliminerTarget(archive); setEliminerMotif('') }} className={BUTTON_SMALL + ' border-red-200 text-red-700 dark:border-red-500/30 dark:text-red-200'}>
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('personnel.archives.actions.eliminer')}
                        </button>
                      ) : null}
                      <button type="button" onClick={() => void openDetail(archive)} className={BUTTON_SMALL} aria-label={t('personnel.archives.details.ouvrir')}>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      ) : null}

      {/* TAB: Journal */}
      {tab === 'journal' ? (
        loadingJournal ? (
          <div className="flex justify-center py-16"><LoadingSpinner /></div>
        ) : journal.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D8D3C8] p-10 text-center text-sm text-[#6B7280] dark:border-white/10 dark:text-white/50">
            {t('personnel.archives.journal.vide')}
          </div>
        ) : (
          <ol className="space-y-2">
            {journal.map((entry) => {
              const open = !entry.retourAt
              return (
                <li key={entry.id} className="flex items-start gap-3 rounded-xl border border-[#EEF1F4] bg-white p-3 text-xs dark:border-white/10 dark:bg-[#0B1A33]">
                  <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${open ? 'bg-sky-100 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300' : 'bg-[#EAF0F7] text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300'}`}>
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#0F2C52] dark:text-white">
                      {entry.cote ?? ''} {patientName(entry.patient) ? `· ${patientName(entry.patient)}` : ''} {entry.dossierNumero ? `· ${entry.dossierNumero}` : ''}
                    </p>
                    <p className="mt-0.5 text-[#6B7280] dark:text-white/55">{entry.motif}</p>
                    <p className="mt-1 text-[10px] text-[#8A9BAE] dark:text-white/40">
                      {t('personnel.archives.journal.sortie')} : {formatDateTime(entry.sortieAt, locale)}
                      {entry.retourAt ? ` · ${t('personnel.archives.journal.retour')} : ${formatDateTime(entry.retourAt, locale)}` : ''}
                      {entry.consultePar ? ` · ${t('personnel.archives.journal.par', { nom: entry.consultePar })}` : ''}
                    </p>
                  </div>
                  {open && entry.retard ? (
                    <span className="shrink-0 self-start rounded-full border border-red-300 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300">
                      {t('personnel.archives.journal.retard')}
                    </span>
                  ) : open ? (
                    <span className="shrink-0 rounded-full bg-sky-100 px-2 py-1 text-[10px] font-semibold text-sky-800 dark:bg-sky-500/10 dark:text-sky-200">
                      {t('personnel.archives.journal.enCours')}
                    </span>
                  ) : null}
                </li>
              )
            })}
          </ol>
        )
      ) : null}

      {/* TAB: Échéances */}
      {tab === 'eligibles' ? (
        loadingEligibles ? (
          <div className="flex justify-center py-16"><LoadingSpinner /></div>
        ) : eligibles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D8D3C8] p-10 text-center text-sm text-[#6B7280] dark:border-white/10 dark:text-white/50">
            {t('personnel.archives.eligibles.vide')}
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/60 px-4 py-2.5 dark:border-red-500/25 dark:bg-red-500/5">
              <p className="max-w-xl text-[11px] leading-4 text-red-800 dark:text-red-200">
                {t('personnel.archives.eligibles.note')}
              </p>
              <button type="button" onClick={() => window.print()} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-800 transition hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200 dark:hover:bg-red-500/20">
                <Printer className="h-4 w-4" aria-hidden="true" />
                {t('personnel.archives.bordereau.imprimer')}
              </button>
            </div>
            <ul className="grid gap-3 lg:grid-cols-2">
              {eligibles.map((archive) => {
              const name = patientName(archive.patient)
              return (
                <li key={archive.id} className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/40 p-4 dark:border-red-500/25 dark:bg-red-500/5">
                  <div className="min-w-0">
                    <p className="font-mono text-[12px] font-semibold text-[#0F2C52] dark:text-white">{archive.cote}</p>
                    <p className="truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{name || '-'} · {archive.dossier?.numero ?? ''}</p>
                    <p className="mt-0.5 text-[11px] font-medium text-red-700 dark:text-red-300">
                      {t('personnel.archives.eligibles.echeance', { date: formatDate(archive.conservationJusquA, locale) })}
                    </p>
                  </div>
                  <button type="button" onClick={() => { setEliminerTarget(archive); setEliminerMotif('') }} className={BUTTON_DANGER + ' shrink-0 px-3 text-xs'}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.archives.actions.eliminer')}
                  </button>
                </li>
              )
            })}
          </ul>
          </>
        )
      ) : null}

      {/* Modal: Réceptionner */}
      <Modal isOpen={receptionTarget !== null} onClose={() => setReceptionTarget(null)} title={t('personnel.archives.reception.titre')} size="md">
        {receptionTarget ? (
          <form onSubmit={handleArchiver} className="space-y-4">
            <p className="text-xs leading-5 text-[#5D6C80] dark:text-white/60">{t('personnel.archives.reception.intro')}</p>
            <div className="rounded-xl border border-[#EEF1F4] p-3 text-xs dark:border-white/10">
              <p className="font-semibold text-[#0F2C52] dark:text-white">{patientName(receptionTarget.patient) || '-'}</p>
              <p className="mt-0.5 text-[#8A9BAE] dark:text-white/40">{receptionTarget.numero}{receptionTarget.closedAt ? ` · ${t('personnel.archives.attente.clotureLe', { date: formatDate(receptionTarget.closedAt, locale) })}` : ''}</p>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="pieces">{t('personnel.archives.reception.pieces')}</label>
              <input id="pieces" type="number" min="1" max="100000" value={pieces} onChange={(event) => setPieces(event.target.value)} className={FIELD_CLASS} />
            </div>
            <label className="flex items-center gap-2.5 text-sm text-[#26384F] dark:text-white/80">
              <input type="checkbox" checked={completude} onChange={(event) => setCompletude(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
              {t('personnel.archives.reception.completude')}
            </label>
            <div>
              <label className={LABEL_CLASS} htmlFor="reception-motif">{t('personnel.archives.reception.motif')}</label>
              <input id="reception-motif" type="text" value={receptionMotif} onChange={(event) => setReceptionMotif(event.target.value)} className={FIELD_CLASS} />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setReceptionTarget(null)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
              <button type="submit" className={BUTTON_PRIMARY} disabled={actionBusy === 'archiver'}>
                {actionBusy === 'archiver' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <PackageCheck className="h-4 w-4" aria-hidden="true" />}
                {actionBusy === 'archiver' ? t('personnel.archives.reception.enregistrement') : t('personnel.archives.reception.confirmer')}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Modal: Ranger */}
      <Modal isOpen={rangerTarget !== null} onClose={() => setRangerTarget(null)} title={t('personnel.archives.rangement.titre')} size="md">
        {rangerTarget ? (
          <form onSubmit={handleRanger} className="space-y-4">
            <p className="font-mono text-xs font-semibold text-[#0F2C52] dark:text-white">{rangerTarget.cote}</p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={LABEL_CLASS} htmlFor="rayon">{t('personnel.archives.rangement.rayon')}</label>
                <input id="rayon" type="text" autoFocus value={rayon} onChange={(event) => setRayon(event.target.value)} placeholder={t('personnel.archives.rangement.rayonPlaceholder')} className={FIELD_CLASS} required />
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="etage">{t('personnel.archives.rangement.etage')}</label>
                <input id="etage" type="text" value={etage} onChange={(event) => setEtage(event.target.value)} placeholder={t('personnel.archives.rangement.etagePlaceholder')} className={FIELD_CLASS} />
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="boite">{t('personnel.archives.rangement.boite')}</label>
                <input id="boite" type="text" value={boite} onChange={(event) => setBoite(event.target.value)} placeholder={t('personnel.archives.rangement.boitePlaceholder')} className={FIELD_CLASS} />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setRangerTarget(null)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
              <button type="submit" className={BUTTON_PRIMARY} disabled={actionBusy === 'ranger'}>
                {actionBusy === 'ranger' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Box className="h-4 w-4" aria-hidden="true" />}
                {actionBusy === 'ranger' ? t('personnel.archives.rangement.enregistrement') : t('personnel.archives.rangement.confirmer')}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Modal: Sortir */}
      <Modal isOpen={consulterTarget !== null} onClose={() => setConsulterTarget(null)} title={t('personnel.archives.consultation.titre')} size="md">
        {consulterTarget ? (
          <form onSubmit={handleConsulter} className="space-y-4">
            <p className="font-mono text-xs font-semibold text-[#0F2C52] dark:text-white">{consulterTarget.cote} · {patientName(consulterTarget.patient)}</p>
            <div>
              <label className={LABEL_CLASS} htmlFor="consulter-motif">{t('personnel.archives.consultation.motif')}</label>
              <textarea id="consulter-motif" autoFocus rows={3} value={consulterMotif} onChange={(event) => setConsulterMotif(event.target.value)} placeholder={t('personnel.archives.consultation.motifPlaceholder')} className={FIELD_CLASS} required />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setConsulterTarget(null)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
              <button type="submit" className={BUTTON_PRIMARY} disabled={actionBusy === 'consulter'}>
                {actionBusy === 'consulter' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogOut className="h-4 w-4" aria-hidden="true" />}
                {t('personnel.archives.consultation.confirmer')}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Modal: Numériser */}
      <Modal isOpen={numeriserTarget !== null} onClose={() => setNumeriserTarget(null)} title={t('personnel.archives.numerisation.titre')} size="md">
        {numeriserTarget ? (
          <form onSubmit={handleNumeriser} className="space-y-4">
            <p className="font-mono text-xs font-semibold text-[#0F2C52] dark:text-white">{numeriserTarget.cote} · {patientName(numeriserTarget.patient)}</p>
            <div>
              <label className={LABEL_CLASS} htmlFor="pages">{t('personnel.archives.numerisation.pages')}</label>
              <input id="pages" type="number" min="1" max="100000" value={numeriserPages} onChange={(event) => setNumeriserPages(event.target.value)} className={FIELD_CLASS} />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="numeriser-commentaire">{t('personnel.archives.numerisation.commentaire')}</label>
              <input id="numeriser-commentaire" type="text" value={numeriserCommentaire} onChange={(event) => setNumeriserCommentaire(event.target.value)} className={FIELD_CLASS} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={scanInputRef}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void handleScanUpload(file)
                }}
              />
              <button type="button" onClick={() => scanInputRef.current?.click()} className={BUTTON_GHOST} disabled={scanUploading}>
                {scanUploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
                {t('personnel.archives.numerisation.deposer')}
              </button>
              {scanUrl ? (
                <button
                  type="button"
                  onClick={() => setScanPreview(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.archives.numerisation.documentJoint')}
                </button>
              ) : null}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setNumeriserTarget(null)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
              <button type="submit" className={BUTTON_PRIMARY} disabled={actionBusy === 'numeriser'}>
                {actionBusy === 'numeriser' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ScanLine className="h-4 w-4" aria-hidden="true" />}
                {actionBusy === 'numeriser' ? t('personnel.archives.numerisation.enregistrement') : t('personnel.archives.numerisation.confirmer')}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Aperçu temps réel de la pièce numérisée avant rattachement */}
      <DocumentPreviewModal
        open={scanPreview}
        onClose={() => setScanPreview(false)}
        src={scanUrl ? imgUrl(scanUrl) : null}
        fileName={scanUrl ? scanUrl.split('?')[0].split('/').filter(Boolean).pop() ?? 'piece' : null}
      />

      {/* Modal: Éliminer */}
      <Modal isOpen={eliminerTarget !== null} onClose={() => setEliminerTarget(null)} title={t('personnel.archives.elimination.titre')} size="md">
        {eliminerTarget ? (
          <form onSubmit={handleEliminer} className="space-y-4">
            <p className="text-xs leading-5 text-[#5D6C80] dark:text-white/60">{t('personnel.archives.elimination.intro')}</p>
            <p className="font-mono text-xs font-semibold text-red-700 dark:text-red-300">
              {eliminerTarget.cote} · {t('personnel.archives.eligibles.echeance', { date: formatDate(eliminerTarget.conservationJusquA, locale) })}
            </p>
            <div>
              <label className={LABEL_CLASS} htmlFor="eliminer-motif">{t('personnel.archives.elimination.motif')}</label>
              <textarea id="eliminer-motif" autoFocus rows={3} value={eliminerMotif} onChange={(event) => setEliminerMotif(event.target.value)} placeholder={t('personnel.archives.elimination.motifPlaceholder')} className={FIELD_CLASS} required />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setEliminerTarget(null)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
              <button type="submit" className={BUTTON_DANGER} disabled={actionBusy === 'eliminer'}>
                {actionBusy === 'eliminer' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                {t('personnel.archives.elimination.confirmer')}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Modal: Détail */}
      <Modal isOpen={detailTarget !== null} onClose={() => setDetailTarget(null)} title={detailTarget ? `${t('personnel.archives.details.cote')} · ${detailTarget.cote}` : ''} size="lg">
        {detailTarget ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_TONES[detailTarget.statut] ?? STATUS_TONES.EN_COURS}`}>
                {t(`personnel.archives.statuts.${detailTarget.statut}`)}
              </span>
              <p className="text-[11px] text-[#8A9BAE] dark:text-white/40">{patientName(detailTarget.patient)}</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-xl bg-[#F7F5EF] p-3 dark:bg-white/[0.04]">
                <dt className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.archives.details.dossier')}</dt>
                <dd className="mt-1 font-semibold text-[#0F2C52] dark:text-white">{detailTarget.dossier?.numero ?? '-'}</dd>
              </div>
              <div className="rounded-xl bg-[#F7F5EF] p-3 dark:bg-white/[0.04]">
                <dt className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.archives.details.pieces')}</dt>
                <dd className="mt-1 font-semibold text-[#0F2C52] dark:text-white">{detailTarget.nombrePieces ?? '-'}</dd>
              </div>
              <div className="rounded-xl bg-[#F7F5EF] p-3 dark:bg-white/[0.04]">
                <dt className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.archives.details.completude')}</dt>
                <dd className="mt-1 font-semibold text-[#0F2C52] dark:text-white">{detailTarget.completudeVerifiee ? t('personnel.archives.details.oui') : t('personnel.archives.details.non')}</dd>
              </div>
              <div className="rounded-xl bg-[#F7F5EF] p-3 dark:bg-white/[0.04]">
                <dt className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.archives.details.emplacement')}</dt>
                <dd className="mt-1 font-semibold text-[#0F2C52] dark:text-white">{renderLocation(detailTarget)}</dd>
              </div>
              <div className="rounded-xl bg-[#F7F5EF] p-3 dark:bg-white/[0.04]">
                <dt className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.archives.details.conservation')}</dt>
                <dd className={`mt-1 font-semibold ${detailTarget.conservationEchue ? 'text-red-600 dark:text-red-300' : 'text-[#0F2C52] dark:text-white'}`}>{formatDate(detailTarget.conservationJusquA, locale)}</dd>
              </div>
              <div className="rounded-xl bg-[#F7F5EF] p-3 dark:bg-white/[0.04]">
                <dt className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.archives.details.receptionnePar')}</dt>
                <dd className="mt-1 font-semibold text-[#0F2C52] dark:text-white">{detailTarget.receptionnePar ?? '-'}</dd>
              </div>
            </dl>
            {detailTarget.motif ? (
              <p className="rounded-xl border border-[#EEF1F4] p-3 text-xs text-[#5D6C80] dark:border-white/10 dark:text-white/60">{detailTarget.motif}</p>
            ) : null}
            <div>
              <h3 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.archives.details.journalTitre')}</h3>
              {detailLoading ? (
                <div className="flex justify-center py-4"><LoadingSpinner /></div>
              ) : detailJournal.length === 0 ? (
                <p className="mt-2 rounded-xl border border-dashed border-[#D8D3C8] p-4 text-center text-xs text-[#8A9BAE] dark:border-white/10 dark:text-white/40">
                  {t('personnel.archives.journal.vide')}
                </p>
              ) : (
                <ol className="mt-2 space-y-1.5">
                  {detailJournal.map((entry) => (
                    <li key={entry.id} className="rounded-xl border border-[#EEF1F4] p-2.5 text-[11px] dark:border-white/10">
                      <p className="font-semibold text-[#26384F] dark:text-white/80">{entry.motif}</p>
                      <p className="mt-0.5 text-[#8A9BAE] dark:text-white/40">
                        {formatDateTime(entry.sortieAt, locale)}
                        {entry.retourAt ? ` → ${formatDateTime(entry.retourAt, locale)}` : ` → ${t('personnel.archives.journal.enCours')}`}
                        {entry.consultePar ? ` · ${t('personnel.archives.journal.par', { nom: entry.consultePar })}` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Procès-verbal d'élimination - visible uniquement à l'impression */}
      {eligibles.length > 0 ? (
        <div className="print-carnet" aria-hidden="true">
          <style>{'@media print { body * { visibility: hidden !important; } .print-carnet, .print-carnet * { visibility: visible !important; } .print-carnet { position: absolute; inset: 0; display: block !important; padding: 12mm; font-family: Georgia, "Times New Roman", serif; color: #111; } @page { size: A4; margin: 10mm; } } @media screen { .print-carnet { display: none !important; } }'}</style>
          <div className="print-carnet-inner">
            <PrintableEstablishmentHeader overline={t('personnel.archives.bordereau.titre')} lieu="Cameroun" reference={`ELIM-${new Date().getFullYear()}`} />
            <p style={{ fontSize: 10, color: '#5D6C80', marginTop: 0 }}>
              {t('personnel.archives.bordereau.genererLe', { date: new Date().toLocaleDateString(locale === 'en' ? 'en-GB' : 'fr-FR') })}
            </p>
            <p style={{ fontSize: 12, marginBottom: 10 }}>{t('personnel.archives.bordereau.intro')}</p>
            <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse' }}>
              <thead>
                <tr>{[t('personnel.archives.bordereau.cote'), t('personnel.archives.bordereau.patient'), t('personnel.archives.bordereau.dossier'), t('personnel.archives.bordereau.conservation'), t('personnel.archives.bordereau.pieces')].map((head) => (
                  <th key={head} style={{ textAlign: 'left', borderBottom: '1px solid #D8D3C8', padding: '6px 8px' }}>{head}</th>
                ))}</tr>
              </thead>
              <tbody>
                {eligibles.map((archive) => (
                  <tr key={archive.id}>
                    <td style={{ padding: '5px 8px', fontFamily: 'monospace' }}>{archive.cote}</td>
                    <td style={{ padding: '5px 8px' }}>{patientName(archive.patient) || '-'}</td>
                    <td style={{ padding: '5px 8px' }}>{archive.dossier?.numero ?? '-'}</td>
                    <td style={{ padding: '5px 8px' }}>{formatDate(archive.conservationJusquA, locale)}</td>
                    <td style={{ padding: '5px 8px' }}>{archive.nombrePieces ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ fontSize: 12, fontWeight: 700, marginTop: 12 }}>
              {t('personnel.archives.bordereau.total', { total: eligibles.length })}
            </p>
            <footer style={{ marginTop: 48, fontSize: 11, color: '#5D6C80' }}>
              <p style={{ borderTop: '1px solid #D8D3C8', paddingTop: 16 }}>{t('personnel.archives.bordereau.signature')}</p>
              <p style={{ height: 56 }} />
              <p style={{ borderTop: '1px solid #111', width: 280 }} />
            </footer>
            <PrintableLegalFooter reference={`ELIM-${new Date().getFullYear()}`} />
          </div>
        </div>
      ) : null}
    </div>
  )
}
