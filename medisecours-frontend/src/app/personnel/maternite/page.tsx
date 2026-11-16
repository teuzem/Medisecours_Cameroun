'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  AlertTriangle,
  Baby,
  CalendarClock,
  Check,
  ChevronRight,
  ClipboardList,
  HeartPulse,
  Loader2,
  Plus,
  Printer,
  Stethoscope,
  X,
  type LucideIcon,
} from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import api from '../../../api/axios'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import Modal from '../../../components/ui/Modal'
import { useToast } from '../../../components/ui/Toast'
import { apiErrorMessage } from '../../../lib/apiError'
import PrintableEstablishmentHeader, { PrintableLegalFooter } from '../../../components/documents/PrintableEstablishmentHeader'
import { useDocumentSeals } from '../../../lib/documentSeals'
import RappelsPatients from '../../../components/personnel/RappelsPatients'
import RemindersCard from '../../../components/reminders/RemindersCard'
import DossierSearchPicker, { type DossierOption } from '../../../components/personnel/DossierSearchPicker'
import AdvancedSearchInput from '../../../components/search/AdvancedSearchInput'

async function materniteFetcher(url: string) {
  const res = await api.get(url)
  return res.data
}

type Grossesse = {
  id: number
  numero: string
  statut: string
  ddr: string
  dpa: string
  sa: number
  joursAvantDpa: number
  parite: number
  antecedents: string[]
  risque: string
  notes?: string | null
  dateAccouchement?: string | null
  voieAccouchement?: string | null
  complications?: string | null
  poidsNouveauNeGrams?: number | null
  apgarUn?: number | null
  apgarCinq?: number | null
  apgarDix?: number | null
  sexeNouveauNe?: string | null
  tailleNouveauNeCm?: number | null
  perimetreCranienCm?: number | null
  allaitementImmediat?: boolean | null
  episiotomie?: boolean | null
  vaccinBcg?: boolean | null
  vaccinPolioZero?: boolean | null
  vaccinHepatiteB?: boolean | null
  derniereVisiteAt?: string | null
  createdAt: string
  updatedAt: string
  patient: { id: string; nom: string; prenom: string; telephone?: string | null; email?: string | null } | null
  dossier: { id: number; numero: string } | null
}

type Tableau = {
  suivies: number
  imminentes: number
  risqueEleve: number
  cpnJour: number
  perduesDeVue: number
  accouchementMois: number
  postnatalesMois: number
  apgarBas: number
}

type Consultation = {
  id: number
  numeroCPN?: number | null
  date: string
  poidsKg?: number | null
  tensionSystolique?: number | null
  tensionDiastolique?: number | null
  hauteurUterineCm?: number | null
  bcfParMinute?: number | null
  mouvementsActifs?: boolean | null
  oedemes: boolean
  albuminurie?: string | null
  vatNumber?: number | null
  spDose?: number | null
  ferFolate?: boolean | null
  examen?: string | null
  observations?: string | null
  examensDemandes?: string | null
  prochainRdv?: string | null
}

type VisitePostnatale = {
  id: number
  date: string
  typeEcheance: string
  allaitement?: string | null
  involutionUterine?: string | null
  temperatureC?: number | null
  pertesSang?: string | null
  seins?: string | null
  observations?: string | null
  prochainRdv?: string | null
  createdAt: string
}

type Alerte = { code: string; label: string; severite: string }

const ANTECEDENTS = [
  'HTA',
  'DIABETE_GESTATIONNEL',
  'CESARIENNE_ANTERIEURE',
  'PRECLAMPSIE_ANTERIEURE',
  'GEMELLAIRE',
  'HEMORRAGIE',
  'PRIMIPARE',
  'GRAND_MULTIPARE',
  'ANEMIE',
] as const

const VOIES = ['VOIE_BASSE', 'CESARIENNE', 'INSTRUMENTALE'] as const

const STATUS_TONES: Record<string, string> = {
  SUIVI:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200',
  ACCOUCHEE:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
  CLOTUREE:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/50',
}

const RISK_TONES: Record<string, string> = {
  AUCUN:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
  MODERE:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
  ELEVE:
    'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200',
}

const ALERTE_TONES: Record<string, string> = {
  CRITIQUE: 'border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200',
  ELEVE: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200',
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

function patientName(patient: Grossesse['patient']): string {
  if (!patient) return ''
  return `${patient.prenom ?? ''} ${patient.nom ?? ''}`.trim()
}

function initialsOf(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'SF'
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

export default function MaternitePage() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const locale = i18n.resolvedLanguage ?? i18n.language ?? 'fr'
  const { seaux } = useDocumentSeals(undefined)
  const cachetUrgence = seaux[0]?.cachetUrl ?? null

  const [query, setQuery] = useState('')
  const [statutFilter, setStatutFilter] = useState('')
  const [risqueFilter, setRisqueFilter] = useState('')
  const [imminentesOnly, setImminentesOnly] = useState(false)

  const listParams = useMemo(() => {
    const params = new URLSearchParams()
    if (statutFilter) params.set('statut', statutFilter)
    if (risqueFilter) params.set('risque', risqueFilter)
    if (imminentesOnly) params.set('imminentes', '1')
    const needle = query.trim()
    if (needle) params.set('q', needle)
    return params.toString()
  }, [imminentesOnly, query, risqueFilter, statutFilter])

  const { data: moi } = useSWR<{ etablissement?: { nom?: string } | null }>('/api/personnel/moi', materniteFetcher, {
    revalidateOnFocus: false,
    keepPreviousData: true,
  })
  const { data: tableau, mutate: mutateTableau } = useSWR<Tableau>('/api/personnel/maternite/tableau', materniteFetcher, {
    refreshInterval: 15000,
    revalidateOnFocus: true,
    keepPreviousData: true,
  })
  const { data: listData, isLoading, error, mutate: mutateList } = useSWR<{ grossesses: Grossesse[] }>(
    `/api/personnel/maternite/grossesses${listParams ? `?${listParams}` : ''}`,
    materniteFetcher,
    { refreshInterval: 15000, revalidateOnFocus: true, keepPreviousData: true },
  )

  const grossesses = listData?.grossesses ?? []

  const [detailOpen, setDetailOpen] = useState(false)
  const [selected, setSelected] = useState<Grossesse | null>(null)
  const [consultations, setConsultations] = useState<Consultation[]>([])
  const [postnatales, setPostnatales] = useState<VisitePostnatale[]>([])
  const [alertes, setAlertes] = useState<Alerte[]>([])
  const [alertesPostnatales, setAlertesPostnatales] = useState<Alerte[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [actionBusy, setActionBusy] = useState<string | null>(null)

  const [cpnOpen, setCpnOpen] = useState(false)
  const [cpnDate, setCpnDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [poids, setPoids] = useState('')
  const [systolique, setSystolique] = useState('')
  const [diastolique, setDiastolique] = useState('')
  const [hu, setHu] = useState('')
  const [bcf, setBcf] = useState('')
  const [mouvements, setMouvements] = useState<'OUI' | 'NON' | 'NA' | ''>('')
  const [oedemes, setOedemes] = useState(false)
  const [albuminurie, setAlbuminurie] = useState('NEGATIVE')
  const [vatNumber, setVatNumber] = useState('0')
  const [spDose, setSpDose] = useState('0')
  const [ferFolate, setFerFolate] = useState(false)
  const [examen, setExamen] = useState('')
  const [observations, setObservations] = useState('')
  const [examensDemandes, setExamensDemandes] = useState('')
  const [prochainRdv, setProchainRdv] = useState('')

  const [accouchementOpen, setAccouchementOpen] = useState(false)
  const [accDate, setAccDate] = useState(() => new Date().toISOString().slice(0, 16))
  const [voie, setVoie] = useState<string>('VOIE_BASSE')
  const [poidsNaissance, setPoidsNaissance] = useState('')
  const [apgarUn, setApgarUn] = useState('')
  const [apgar, setApgar] = useState('')
  const [apgarDix, setApgarDix] = useState('')
  const [sexeNouveauNe, setSexeNouveauNe] = useState<'M' | 'F' | ''>('')
  const [tailleNouveauNe, setTailleNouveauNe] = useState('')
  const [perimetreCranien, setPerimetreCranien] = useState('')
  const [allaitementImmediat, setAllaitementImmediat] = useState(true)
  const [episiotomie, setEpisiotomie] = useState(false)
  const [vaccinBcg, setVaccinBcg] = useState(true)
  const [vaccinPolioZero, setVaccinPolioZero] = useState(true)
  const [vaccinHepatiteB, setVaccinHepatiteB] = useState(true)
  const [complications, setComplications] = useState('')

  const [postnatalOpen, setPostnatalOpen] = useState(false)
  const [postnatalDate, setPostnatalDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [postnatalType, setPostnatalType] = useState<string>('POST_J2')
  const [allaitement, setAllaitement] = useState<string>('EXCLUSIF')
  const [involution, setInvolution] = useState<string>('BONNE')
  const [postnatalTemperature, setPostnatalTemperature] = useState('')
  const [pertes, setPertes] = useState<string>('NORMAL')
  const [seins, setSeins] = useState('')
  const [postnatalObservations, setPostnatalObservations] = useState('')
  const [postnatalRdv, setPostnatalRdv] = useState('')

  const [clotureOpen, setClotureOpen] = useState(false)
  const [clotureMotif, setClotureMotif] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [selectedDossier, setSelectedDossier] = useState<DossierOption | null>(null)
  const selectedDossierId = selectedDossier?.id ?? null
  const [ddr, setDdr] = useState('')
  const [parite, setParite] = useState('0')
  const [risque, setRisque] = useState('AUCUN')
  const [antecedents, setAntecedents] = useState<string[]>([])
  const [notes, setNotes] = useState('')
  const [creating, setCreating] = useState(false)

  const refreshAll = useCallback(() => {
    void mutateList()
    void mutateTableau()
  }, [mutateList, mutateTableau])

  const loadDetail = useCallback(async (grossesse: Grossesse) => {
    setDetailLoading(true)
    try {
      const res = await api.get(`/api/personnel/maternite/grossesses/${grossesse.id}`)
      setAlertes(res.data?.alertes ?? [])
      setAlertesPostnatales(res.data?.alertesPostnatales ?? [])
      setConsultations(res.data?.consultations ?? [])
      setPostnatales(res.data?.postnatales ?? [])
      if (res.data?.grossesse) setSelected(res.data.grossesse)
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.maternite.erreurs.chargement')))
    } finally {
      setDetailLoading(false)
    }
  }, [t, toast])

  const openGrossesse = useCallback((grossesse: Grossesse) => {
    setSelected(grossesse)
    setAlertes([])
    setAlertesPostnatales([])
    setConsultations([])
    setPostnatales([])
    setDetailOpen(true)
    setCpnOpen(false)
    setAccouchementOpen(false)
    setClotureOpen(false)
    setPostnatalOpen(false)
    void loadDetail(grossesse)
  }, [loadDetail])

  const updateGrossesse = useCallback((grossesse: Grossesse | null | undefined) => {
    if (grossesse) setSelected(grossesse)
    refreshAll()
  }, [refreshAll])

  const openCreate = useCallback(() => {
    setCreateOpen(true)
    setSelectedDossier(null)
    setDdr('')
    setParite('0')
    setRisque('AUCUN')
    setAntecedents([])
    setNotes('')
  }, [])

  const toggleAntecedent = (value: string) => {
    setAntecedents((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])
  }

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedDossierId || !ddr) return
    setCreating(true)
    try {
      await api.post('/api/personnel/maternite/grossesses', {
        dossierId: selectedDossierId,
        ddr,
        parite: Number(parite) || 0,
        risque,
        antecedents,
        notes: notes.trim() || undefined,
      })
      toast.success(t('personnel.maternite.nouveau.succes'))
      setCreateOpen(false)
      refreshAll()
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.maternite.erreurs.action')))
    } finally {
      setCreating(false)
    }
  }

  const resetCpnForm = useCallback(() => {
    setCpnDate(new Date().toISOString().slice(0, 10))
    setPoids('')
    setSystolique('')
    setDiastolique('')
    setHu('')
    setBcf('')
    setMouvements('')
    setOedemes(false)
    setAlbuminurie('NEGATIVE')
    setVatNumber('0')
    setSpDose('0')
    setFerFolate(false)
    setExamen('')
    setObservations('')
    setExamensDemandes('')
    setProchainRdv('')
  }, [])

  const resetPostnataleForm = useCallback(() => {
    setPostnatalDate(new Date().toISOString().slice(0, 10))
    setPostnatalType('POST_J2')
    setAllaitement('EXCLUSIF')
    setInvolution('BONNE')
    setPostnatalTemperature('')
    setPertes('NORMAL')
    setSeins('')
    setPostnatalObservations('')
    setPostnatalRdv('')
  }, [])

  const handleCpn = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    setActionBusy('cpn')
    try {
      const res = await api.post(`/api/personnel/maternite/grossesses/${selected.id}/consultations`, {
        date: cpnDate,
        poidsKg: poids ? Number(poids) : undefined,
        tensionSystolique: systolique ? Number(systolique) : undefined,
        tensionDiastolique: diastolique ? Number(diastolique) : undefined,
        hauteurUterineCm: hu ? Number(hu) : undefined,
        bcfParMinute: bcf ? Number(bcf) : undefined,
        mouvementsActifs: mouvements === '' ? undefined : mouvements === 'OUI',
        oedemes,
        albuminurie,
        vatNumber: Number(vatNumber) || 0,
        spDose: Number(spDose) || 0,
        ferFolate,
        examen: examen.trim() || undefined,
        observations: observations.trim() || undefined,
        examensDemandes: examensDemandes.trim() || undefined,
        prochainRdv: prochainRdv || undefined,
      })
      setAlertes(res.data?.alertes ?? [])
      setConsultations((current) => [...(res.data?.consultation ? [res.data.consultation] : []), ...current])
      updateGrossesse(res.data?.grossesse)
      toast.success(t('personnel.maternite.cpn.succes'))
      setCpnOpen(false)
      resetCpnForm()
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.maternite.erreurs.action')))
    } finally {
      setActionBusy(null)
    }
  }

  const handleAccouchement = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    setActionBusy('accouchement')
    try {
      const res = await api.post(`/api/personnel/maternite/grossesses/${selected.id}/accouchement`, {
        date: accDate ? new Date(accDate).toISOString() : undefined,
        voieAccouchement: voie,
        poidsNouveauNeGrams: poidsNaissance ? Number(poidsNaissance) : undefined,
        apgarUn: apgarUn === '' ? undefined : Number(apgarUn),
        apgarCinq: apgar === '' ? undefined : Number(apgar),
        apgarDix: apgarDix === '' ? undefined : Number(apgarDix),
        sexeNouveauNe: sexeNouveauNe || undefined,
        tailleNouveauNeCm: tailleNouveauNe ? Number(tailleNouveauNe) : undefined,
        perimetreCranienCm: perimetreCranien ? Number(perimetreCranien) : undefined,
        allaitementImmediat,
        episiotomie,
        vaccinBcg,
        vaccinPolioZero,
        vaccinHepatiteB,
        complications: complications.trim() || undefined,
      })
      updateGrossesse(res.data?.grossesse)
      toast.success(t('personnel.maternite.accouchement.succes'))
      setAccouchementOpen(false)
      setApgarUn('')
      setApgar('')
      setApgarDix('')
      setSexeNouveauNe('')
      setTailleNouveauNe('')
      setPerimetreCranien('')
      setPoidsNaissance('')
      setAllaitementImmediat(true)
      setEpisiotomie(false)
      setVaccinBcg(true)
      setVaccinPolioZero(true)
      setVaccinHepatiteB(true)
      if (res.data?.grossesse) void loadDetail(res.data.grossesse)
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.maternite.erreurs.action')))
    } finally {
      setActionBusy(null)
    }
  }

  const handleCloture = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    if (!clotureMotif.trim()) {
      toast.error(t('personnel.maternite.cloture.motifRequis'))
      return
    }
    setActionBusy('cloture')
    try {
      const res = await api.post(`/api/personnel/maternite/grossesses/${selected.id}/cloture`, { motif: clotureMotif.trim() })
      updateGrossesse(res.data?.grossesse)
      toast.success(t('personnel.maternite.cloture.succes'))
      setClotureOpen(false)
      setClotureMotif('')
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.maternite.erreurs.action')))
    } finally {
      setActionBusy(null)
    }
  }

  const handlePostnatale = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    setActionBusy('postnatale')
    try {
      const res = await api.post(`/api/personnel/maternite/grossesses/${selected.id}/postnatales`, {
        date: postnatalDate,
        typeEcheance: postnatalType,
        allaitement,
        involutionUterine: involution,
        temperatureC: postnatalTemperature ? Number(postnatalTemperature) : undefined,
        pertesSang: pertes,
        seins: seins.trim() || undefined,
        observations: postnatalObservations.trim() || undefined,
        prochainRdv: postnatalRdv || undefined,
      })
      setPostnatales((current) => [...(res.data?.postnatale ? [res.data.postnatale] : []), ...current])
      setAlertesPostnatales(res.data?.alertesPostnatales ?? [])
      toast.success(t('personnel.maternite.postnatale.succes'))
      setPostnatalOpen(false)
      resetPostnataleForm()
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('personnel.maternite.erreurs.action')))
    } finally {
      setActionBusy(null)
    }
  }

  const selectedName = patientName(selected?.patient ?? null)

  // Courbe du suivi : poids et hauteur utérine en fonction du terme (SA).
  const trackingChart = useMemo(() => {
    if (!selected) return []
    const ddr = new Date(`${selected.ddr}T00:00:00`).getTime()
    return [...consultations]
      .map((cpn) => {
        const sa = Math.max(0, Math.floor((new Date(cpn.date).getTime() - ddr) / (7 * 24 * 3600 * 1000)))
        return {
          sa,
          label: t('personnel.maternite.liste.sa', { sa }),
          poids: cpn.poidsKg ?? null,
          hu: cpn.hauteurUterineCm ?? null,
          huMin: Math.max(0, sa - 4),
        }
      })
      .sort((a, b) => a.sa - b.sa)
  }, [consultations, selected, t])

  const forbidden = (error as { response?: { status?: number } } | null)?.response?.status === 403

  if (error && !tableau && !listData) {
    return (
      <div className="p-6">
        <div role="alert" className="dashboard-panel rounded-2xl border p-6 text-center text-sm">
          <p>{forbidden ? t('personnel.layout.accesRefuse') : t('personnel.maternite.erreurs.chargement')}</p>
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
          <h1 className="font-display text-lg font-semibold text-[#0F2C52] dark:text-white">{t('personnel.maternite.titre')}</h1>
          <p className="mt-1 max-w-2xl text-xs text-[#6B7280] dark:text-white/55">{t('personnel.maternite.sousTitre')}</p>
        </div>
        <button type="button" onClick={openCreate} className={BUTTON_PRIMARY}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('personnel.maternite.actions.nouveauSuivi')}
        </button>
      </div>

      {/* Rappels CPN/DPA/postnatale : relances patient idempotentes */}
      <RappelsPatients types={['ANC', 'DPA', 'CPON']} maxVisible={4} />
      <RemindersCard className="mt-4" />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <KpiCard icon={Baby} label={t('personnel.maternite.tableau.suivies')} value={tableau?.suivies ?? 0} tone="navy" />
        <KpiCard icon={CalendarClock} label={t('personnel.maternite.tableau.imminentes')} value={tableau?.imminentes ?? 0} tone="navy" />
        <KpiCard icon={AlertTriangle} label={t('personnel.maternite.tableau.risque')} value={tableau?.risqueEleve ?? 0} tone="red" />
        <KpiCard icon={HeartPulse} label={t('personnel.maternite.tableau.cpnJour')} value={tableau?.cpnJour ?? 0} tone="sky" />
        <KpiCard icon={ClipboardList} label={t('personnel.maternite.tableau.perduesDeVue')} value={tableau?.perduesDeVue ?? 0} tone="navy" />
        <KpiCard icon={Baby} label={t('personnel.maternite.tableau.accouchementMois')} value={tableau?.accouchementMois ?? 0} tone="mint" />
        <KpiCard icon={ClipboardList} label={t('personnel.maternite.tableau.postnatalesMois')} value={tableau?.postnatalesMois ?? 0} tone="mint" />
        <KpiCard icon={AlertTriangle} label={t('personnel.maternite.tableau.apgarBas')} value={tableau?.apgarBas ?? 0} tone="red" />
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <AdvancedSearchInput
          onSearch={setQuery}
          placeholder={t('personnel.maternite.filtres.recherche')}
          ariaLabel={t('personnel.maternite.filtres.recherche')}
          inputClassName={`${FIELD_CLASS} pl-9`}
          className="min-w-0 flex-1"
        />
        <div className="flex flex-wrap gap-2">
          <select
            value={statutFilter}
            onChange={(event) => setStatutFilter(event.target.value)}
            className={FIELD_CLASS + ' w-auto'}
            aria-label={t('personnel.maternite.filtres.statut')}
          >
            <option value="">{t('personnel.maternite.filtres.tousStatuts')}</option>
            <option value="SUIVI">{t('personnel.maternite.statuts.SUIVI')}</option>
            <option value="ACCOUCHEE">{t('personnel.maternite.statuts.ACCOUCHEE')}</option>
            <option value="CLOTUREE">{t('personnel.maternite.statuts.CLOTUREE')}</option>
          </select>
          <select
            value={risqueFilter}
            onChange={(event) => setRisqueFilter(event.target.value)}
            className={FIELD_CLASS + ' w-auto'}
            aria-label={t('personnel.maternite.filtres.risque')}
          >
            <option value="">{t('personnel.maternite.filtres.tousRisques')}</option>
            <option value="AUCUN">{t('personnel.maternite.risques.AUCUN')}</option>
            <option value="MODERE">{t('personnel.maternite.risques.MODERE')}</option>
            <option value="ELEVE">{t('personnel.maternite.risques.ELEVE')}</option>
          </select>
          <button
            type="button"
            onClick={() => setImminentesOnly((v) => !v)}
            aria-pressed={imminentesOnly}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition ${imminentesOnly ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200' : 'border-[#E2DDD2] text-[#5D6C80] dark:border-white/10 dark:text-white/60'}`}
          >
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
            {t('personnel.maternite.filtres.imminentes')}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><LoadingSpinner /></div>
      ) : grossesses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8D3C8] p-10 text-center text-sm text-[#6B7280] dark:border-white/10 dark:text-white/50">
          {t('personnel.maternite.liste.vide')}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {grossesses.map((g) => {
            const name = patientName(g.patient)
            const progress = Math.min(100, Math.round((g.sa / 40) * 100))
            const dpaPasse = g.joursAvantDpa < 0
            return (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => openGrossesse(g)}
                  className="group flex h-full w-full flex-col gap-2 rounded-2xl border border-[#E3DED2] bg-white p-4 text-left transition hover:border-emerald-300 hover:shadow-sm dark:border-white/10 dark:bg-[#0B1A33] dark:hover:border-emerald-500/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${RISK_TONES[g.risque] ?? RISK_TONES.AUCUN}`}>
                      {t(`personnel.maternite.risques.${g.risque}`)}
                    </span>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_TONES[g.statut] ?? STATUS_TONES.SUIVI}`}>
                      {t(`personnel.maternite.statuts.${g.statut}`)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pink-50 text-[11px] font-bold text-pink-800 dark:bg-pink-500/10 dark:text-pink-200">
                      {initialsOf(name)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{name || '-'}</p>
                      <p className="truncate text-[11px] text-[#8A9BAE] dark:text-white/45">
                        {g.dossier?.numero} · {t('personnel.maternite.liste.sa', { sa: g.sa })}
                      </p>
                    </div>
                  </div>
                  <div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#ECE8DE] dark:bg-white/10">
                      <div className="h-full rounded-full bg-pink-400 transition-all duration-500" style={{ width: `${progress}%` }} />
                    </div>
                    <p className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#6B7280] dark:text-white/50">
                      <span>{t('personnel.maternite.liste.dpa', { date: formatDate(g.dpa, locale) })}</span>
                      <span className={dpaPasse ? 'font-semibold text-red-600 dark:text-red-300' : g.joursAvantDpa <= 14 ? 'font-semibold text-amber-700 dark:text-amber-300' : ''}>
                        {dpaPasse
                          ? t('personnel.maternite.liste.dpaDepassee', { jours: Math.abs(g.joursAvantDpa) })
                          : t('personnel.maternite.liste.jAvantDpa', { jours: g.joursAvantDpa })}
                      </span>
                    </p>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#EEF1F4] pt-2 dark:border-white/10">
                    <p className="truncate text-[11px] text-[#8A9BAE] dark:text-white/40">
                      {g.derniereVisiteAt
                        ? t('personnel.maternite.liste.derniereVisite', { date: formatDateTime(g.derniereVisiteAt, locale) })
                        : t('personnel.maternite.liste.jamaisConsultee')}
                    </p>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#B7C2CE] transition group-hover:text-emerald-600 dark:text-white/35" aria-hidden="true" />
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {/* Detail modal */}
      <Modal isOpen={detailOpen} onClose={() => setDetailOpen(false)} title={selected ? `${t('personnel.maternite.titre')} · ${selected.numero}` : ''} size="lg">
        {selected ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${RISK_TONES[selected.risque] ?? RISK_TONES.AUCUN}`}>
                  {t(`personnel.maternite.risques.${selected.risque}`)}
                </span>
                <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_TONES[selected.statut] ?? STATUS_TONES.SUIVI}`}>
                  {t(`personnel.maternite.statuts.${selected.statut}`)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#D8D3C8] px-2.5 text-[11px] font-semibold text-[#26384F] transition hover:bg-[#F7F5EF] dark:border-white/10 dark:text-white/80 dark:hover:bg-white/5"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.maternite.carnet.imprimer')}
              </button>
              <p className="text-[11px] text-[#8A9BAE] dark:text-white/40">{selected.numero}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#EEF1F4] p-3 dark:border-white/10">
                <p className="text-[11px] font-medium text-[#8A9BAE] dark:text-white/40">{t('personnel.maternite.details.patiente')}</p>
                <p className="mt-1 text-sm font-semibold text-[#0F2C52] dark:text-white">{selectedName || '-'}</p>
                {selected.patient?.telephone ? (
                  <p className="mt-0.5 text-[11px] text-[#6B7280] dark:text-white/50">{selected.patient.telephone}</p>
                ) : null}
              </div>
              <div className="rounded-xl border border-[#EEF1F4] p-3 dark:border-white/10">
                <p className="text-[11px] font-medium text-[#8A9BAE] dark:text-white/40">{t('personnel.maternite.details.dossier')}</p>
                <p className="mt-1 text-sm font-semibold text-[#0F2C52] dark:text-white">{selected.dossier?.numero ?? '-'}</p>
                <p className="mt-0.5 text-[11px] text-[#6B7280] dark:text-white/50">
                  {t('personnel.maternite.details.ddr')} : {formatDate(selected.ddr, locale)} · {t('personnel.maternite.details.dpa')} : {formatDate(selected.dpa, locale)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-[#F7F5EF] p-3 text-center dark:bg-white/[0.04]">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.maternite.details.terme')}</p>
                <p className="mt-1 font-display text-lg font-semibold text-[#0F2C52] dark:text-white">{t('personnel.maternite.liste.sa', { sa: selected.sa })}</p>
              </div>
              <div className="rounded-xl bg-[#F7F5EF] p-3 text-center dark:bg-white/[0.04]">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.maternite.details.parite')}</p>
                <p className="mt-1 font-display text-lg font-semibold text-[#0F2C52] dark:text-white">{selected.parite}</p>
              </div>
              <div className="rounded-xl bg-[#F7F5EF] p-3 text-center dark:bg-white/[0.04]">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">DPA</p>
                <p className="mt-1 text-[13px] font-semibold text-[#0F2C52] dark:text-white">{formatDate(selected.dpa, locale)}</p>
              </div>
              <div className="rounded-xl bg-[#F7F5EF] p-3 text-center dark:bg-white/[0.04]">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">{t('personnel.maternite.details.derniereVisite')}</p>
                <p className="mt-1 text-[13px] font-semibold text-[#0F2C52] dark:text-white">{selected.derniereVisiteAt ? formatDateTime(selected.derniereVisiteAt, locale) : '-'}</p>
              </div>
            </div>

            {trackingChart.length >= 2 ? (
              <div className="rounded-xl border border-[#EEF1F4] p-3 dark:border-white/10">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">
                  {t('personnel.maternite.details.suivi')}
                </p>
                <div className="mt-2 grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-[11px] font-medium text-[#6B7C93] dark:text-white/55">{t('personnel.maternite.historique.poids')} (kg)</p>
                    <div className="h-32 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={trackingChart} margin={{ top: 4, right: 4, left: -22, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                          <XAxis dataKey="sa" type="number" domain={['dataMin', 'dataMax']} tick={{ fontSize: 10, fill: 'var(--dashboard-text-muted)' }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 10, fill: 'var(--dashboard-text-muted)' }} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{ borderRadius: 12, border: '1px solid var(--dashboard-border)', background: 'var(--dashboard-surface)', fontSize: 11 }}
                            labelFormatter={(value) => `SA ${value}`}
                          />
                          <Line type="monotone" dataKey="poids" name={t('personnel.maternite.historique.poids')} stroke="#8B5CF6" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} connectNulls />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-medium text-[#6B7C93] dark:text-white/55">{t('personnel.maternite.historique.hu')} (cm)</p>
                    <div className="h-32 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={trackingChart} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                          <XAxis dataKey="sa" type="number" domain={['dataMin', 'dataMax']} tick={{ fontSize: 10, fill: 'var(--dashboard-text-muted)' }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 10, fill: 'var(--dashboard-text-muted)' }} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{ borderRadius: 12, border: '1px solid var(--dashboard-border)', background: 'var(--dashboard-surface)', fontSize: 11 }}
                            labelFormatter={(value) => `SA ${value}`}
                          />
                          <Line type="monotone" dataKey="huMin" name="SA - 4" stroke="#F59E0B" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                          <Line type="monotone" dataKey="hu" name={t('personnel.maternite.historique.hu')} stroke="#10B981" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} connectNulls />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {selected.statut === 'ACCOUCHEE' ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-500/25 dark:bg-emerald-500/5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900 dark:text-emerald-200">
                  {t('personnel.maternite.accouchement.nouveauNe')}
                </p>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-[#26384F] dark:text-white/80 sm:grid-cols-4">
                  <span>{t('personnel.maternite.accouchement.sexe')} : <span className="font-semibold">{selected.sexeNouveauNe === 'M' ? t('personnel.maternite.accouchement.sexeM') : selected.sexeNouveauNe === 'F' ? t('personnel.maternite.accouchement.sexeF') : '-'}</span></span>
                  <span>{t('personnel.maternite.accouchement.poids')} : <span className="tabular-nums font-semibold">{selected.poidsNouveauNeGrams ?? '-'} g</span></span>
                  <span>{t('personnel.maternite.accouchement.taille')} : <span className="tabular-nums font-semibold">{selected.tailleNouveauNeCm ?? '-'} cm</span></span>
                  <span>{t('personnel.maternite.accouchement.perimetre')} : <span className="tabular-nums font-semibold">{selected.perimetreCranienCm ?? '-'} cm</span></span>
                  <span>{t('personnel.maternite.accouchement.apgarUn')} : <span className="tabular-nums font-semibold">{selected.apgarUn ?? '-'}</span></span>
                  <span>{t('personnel.maternite.accouchement.apgar')} : <span className="tabular-nums font-semibold">{selected.apgarCinq ?? '-'}</span></span>
                  <span>{t('personnel.maternite.accouchement.apgarDix')} : <span className="tabular-nums font-semibold">{selected.apgarDix ?? '-'}</span></span>
                  <span>{t(`personnel.maternite.voies.${selected.voieAccouchement ?? 'VOIE_BASSE'}`, { defaultValue: selected.voieAccouchement ?? '-' })}</span>
                </dl>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selected.allaitementImmediat ? <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">{t('personnel.maternite.accouchement.allaitementImmediat')}</span> : null}
                  {selected.episiotomie ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-white/70">{t('personnel.maternite.accouchement.episiotomie')}</span> : null}
                  {selected.vaccinBcg ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">{t('personnel.maternite.accouchement.vaccinBcg')}</span> : null}
                  {selected.vaccinPolioZero ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">{t('personnel.maternite.accouchement.vaccinPolioZero')}</span> : null}
                  {selected.vaccinHepatiteB ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">{t('personnel.maternite.accouchement.vaccinHepatiteB')}</span> : null}
                </div>
                <Link
                  href={`/personnel/vaccinations?grossesse=${selected.id}`}
                  className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 underline decoration-dotted underline-offset-2 hover:text-emerald-900 dark:text-emerald-300"
                >
                  {t('personnel.maternite.postnatale.voirCarnetVaccinal')}
                </Link>
              </div>
            ) : null}

            {selected.antecedents.length > 0 ? (
              <div>
                <p className="text-[11px] font-medium text-[#8A9BAE] dark:text-white/40">{t('personnel.maternite.nouveau.antecedents')}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {selected.antecedents.map((item) => (
                    <span key={item} className="rounded-full bg-[#EAF0F7] px-2.5 py-1 text-[11px] font-medium text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
                      {t(`personnel.maternite.antecedentsList.${item}`, { defaultValue: item })}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {selected.notes ? (
              <p className="whitespace-pre-line rounded-xl border border-[#EEF1F4] p-3 text-xs leading-5 text-[#5D6C80] dark:border-white/10 dark:text-white/60">{selected.notes}</p>
            ) : null}

            {alertes.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700 dark:text-red-300">{t('personnel.maternite.alertesTitre')}</p>
                {alertes.map((alerte) => (
                  <div key={alerte.code} role="alert" className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-5 ${ALERTE_TONES[alerte.severite] ?? ALERTE_TONES.ELEVE}`}>
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t(`personnel.maternite.alertes.${alerte.code}`, { defaultValue: alerte.label })}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Postnatal block (after delivery) */}
            {selected.statut === 'ACCOUCHEE' ? (
              <div className="space-y-3 border-t border-[#EEF1F4] pt-4 dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
                    {t('personnel.maternite.postnatale.titre')}
                  </h3>
                  <button type="button" onClick={() => setPostnatalOpen((v) => !v)} className={BUTTON_MINT} disabled={actionBusy !== null}>
                    <HeartPulse className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.maternite.postnatale.ajouter')}
                  </button>
                </div>

                {alertesPostnatales.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700 dark:text-red-300">
                      {t('personnel.maternite.postnatale.alertesTitre')}
                    </p>
                    {alertesPostnatales.map((alerte) => (
                      <div key={alerte.code} role="alert" className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-5 ${ALERTE_TONES[alerte.severite] ?? ALERTE_TONES.ELEVE}`}>
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t(`personnel.maternite.alertes.${alerte.code}`, { defaultValue: alerte.label })}</span>
                      </div>
                    ))}
                  </div>
                ) : null}

                {postnatalOpen ? (
                  <form onSubmit={handlePostnatale} className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/5">
                    <h4 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.maternite.postnatale.ajouter')}</h4>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="col-span-2 sm:col-span-1">
                        <label className={LABEL_CLASS} htmlFor="post-date">{t('personnel.maternite.postnatale.date')}</label>
                        <input id="post-date" type="date" value={postnatalDate} onChange={(event) => setPostnatalDate(event.target.value)} className={FIELD_CLASS} required />
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <label className={LABEL_CLASS} htmlFor="post-type">{t('personnel.maternite.postnatale.echeances')}</label>
                        <select id="post-type" value={postnatalType} onChange={(event) => setPostnatalType(event.target.value)} className={FIELD_CLASS}>
                          {(['POST_J2', 'POST_J7', 'POST_J42', 'POST_J180'] as const).map((value) => (
                            <option key={value} value={value}>{t(`personnel.maternite.postnatale.${value}`)}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={LABEL_CLASS} htmlFor="post-allaitement">{t('personnel.maternite.postnatale.allaitement')}</label>
                        <select id="post-allaitement" value={allaitement} onChange={(event) => setAllaitement(event.target.value)} className={FIELD_CLASS}>
                          {(['EXCLUSIF', 'MIXTE', 'ARTIFICIEL'] as const).map((value) => (
                            <option key={value} value={value}>{t(`personnel.maternite.postnatale.${value}`)}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={LABEL_CLASS} htmlFor="post-involution">{t('personnel.maternite.postnatale.involution')}</label>
                        <select id="post-involution" value={involution} onChange={(event) => setInvolution(event.target.value)} className={FIELD_CLASS}>
                          <option value="BONNE">{t('personnel.maternite.postnatale.BONNE')}</option>
                          <option value="MOLLE">{t('personnel.maternite.postnatale.MOLLE')}</option>
                        </select>
                      </div>
                      <div>
                        <label className={LABEL_CLASS} htmlFor="post-temperature">{t('personnel.maternite.postnatale.temperature')}</label>
                        <input id="post-temperature" type="number" step="0.1" min="34" max="42" value={postnatalTemperature} onChange={(event) => setPostnatalTemperature(event.target.value)} className={FIELD_CLASS} />
                      </div>
                      <div>
                        <label className={LABEL_CLASS} htmlFor="post-pertes">{t('personnel.maternite.postnatale.pertes')}</label>
                        <select id="post-pertes" value={pertes} onChange={(event) => setPertes(event.target.value)} className={FIELD_CLASS}>
                          <option value="NORMAL">{t('personnel.maternite.postnatale.NORMAL')}</option>
                          <option value="ABONDANT">{t('personnel.maternite.postnatale.ABONDANT')}</option>
                        </select>
                      </div>
                      <div className="col-span-2">
                        <label className={LABEL_CLASS} htmlFor="post-seins">{t('personnel.maternite.postnatale.seins')}</label>
                        <input id="post-seins" type="text" value={seins} onChange={(event) => setSeins(event.target.value)} className={FIELD_CLASS} />
                      </div>
                      <div className="col-span-2">
                        <label className={LABEL_CLASS} htmlFor="post-obs">{t('personnel.maternite.postnatale.observations')}</label>
                        <textarea id="post-obs" rows={2} value={postnatalObservations} onChange={(event) => setPostnatalObservations(event.target.value)} className={FIELD_CLASS} />
                      </div>
                      <div>
                        <label className={LABEL_CLASS} htmlFor="post-rdv">{t('personnel.maternite.postnatale.prochainRdv')}</label>
                        <input id="post-rdv" type="date" value={postnatalRdv} onChange={(event) => setPostnatalRdv(event.target.value)} className={FIELD_CLASS} />
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button type="button" onClick={() => setPostnatalOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                      <button type="submit" className={BUTTON_MINT} disabled={actionBusy === 'postnatale'}>
                        {actionBusy === 'postnatale' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
                        {actionBusy === 'postnatale' ? t('personnel.maternite.postnatale.enregistrement') : t('personnel.maternite.postnatale.enregistrer')}
                      </button>
                    </div>
                  </form>
                ) : null}

                {postnatales.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#D8D3C8] p-4 text-center text-xs text-[#8A9BAE] dark:border-white/10 dark:text-white/40">
                    {t('personnel.maternite.postnatale.vide')}
                  </p>
                ) : (
                  <ol className="space-y-2">
                    {postnatales.map((visite) => (
                      <li key={visite.id} className="rounded-xl border border-[#EEF1F4] p-3 text-xs dark:border-white/10">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="flex flex-wrap items-center gap-2 font-semibold text-[#0F2C52] dark:text-white">
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">
                              {t(`personnel.maternite.postnatale.${visite.typeEcheance}`)}
                            </span>
                            {formatDateTime(visite.date, locale)}
                          </p>
                          {visite.prochainRdv ? (
                            <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                              {t('personnel.maternite.postnatale.prochainRdv')} : {formatDate(visite.prochainRdv, locale)}
                            </p>
                          ) : null}
                        </div>
                        <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[#5D6C80] dark:text-white/60">
                          {visite.allaitement ? <span>{t('personnel.maternite.postnatale.allaitementValue')} : <span className="font-semibold">{t(`personnel.maternite.postnatale.${visite.allaitement}`, { defaultValue: visite.allaitement })}</span></span> : null}
                          {visite.involutionUterine ? <span>{t('personnel.maternite.postnatale.involution')} : <span className="font-semibold">{t(`personnel.maternite.postnatale.${visite.involutionUterine}`, { defaultValue: visite.involutionUterine })}</span></span> : null}
                          {visite.temperatureC != null ? <span>{t('personnel.maternite.postnatale.temperatureValue')} : <span className="tabular-nums font-semibold">{visite.temperatureC} °C</span></span> : null}
                          {visite.pertesSang ? <span>{t('personnel.maternite.postnatale.pertesValue')} : <span className="font-semibold">{t(`personnel.maternite.postnatale.${visite.pertesSang}`, { defaultValue: visite.pertesSang })}</span></span> : null}
                        </dl>
                        {visite.observations ? <p className="mt-1.5 whitespace-pre-line text-[#6B7280] dark:text-white/55">{visite.observations}</p> : null}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ) : null}

            {selected.statut === 'SUIVI' ? (
              <div className="flex flex-wrap gap-2 border-t border-[#EEF1F4] pt-4 dark:border-white/10">
                <button type="button" onClick={() => setCpnOpen((v) => !v)} className={BUTTON_PRIMARY} disabled={actionBusy !== null}>
                  <Stethoscope className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.maternite.actions.cpn')}
                </button>
                <button type="button" onClick={() => setAccouchementOpen((v) => !v)} className={BUTTON_MINT} disabled={actionBusy !== null}>
                  <Baby className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.maternite.actions.accouchement')}
                </button>
                <button type="button" onClick={() => setClotureOpen((v) => !v)} className={BUTTON_DANGER} disabled={actionBusy !== null}>
                  <X className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.maternite.actions.cloture')}
                </button>
              </div>
            ) : null}

            {/* CPN form */}
            {cpnOpen ? (
              <form onSubmit={handleCpn} className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-500/25 dark:bg-sky-500/5">
                <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.maternite.cpn.titre')}</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="col-span-2 sm:col-span-1">
                    <label className={LABEL_CLASS} htmlFor="cpn-date">{t('personnel.maternite.cpn.date')}</label>
                    <input id="cpn-date" type="date" value={cpnDate} onChange={(event) => setCpnDate(event.target.value)} className={FIELD_CLASS} required />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="cpn-poids">{t('personnel.maternite.cpn.poids')}</label>
                    <input id="cpn-poids" type="number" step="0.1" min="30" max="200" value={poids} onChange={(event) => setPoids(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="cpn-sys">{t('personnel.maternite.cpn.systolique')}</label>
                    <input id="cpn-sys" type="number" min="60" max="250" value={systolique} onChange={(event) => setSystolique(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="cpn-dia">{t('personnel.maternite.cpn.diastolique')}</label>
                    <input id="cpn-dia" type="number" min="30" max="150" value={diastolique} onChange={(event) => setDiastolique(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="cpn-hu">{t('personnel.maternite.cpn.hu')}</label>
                    <input id="cpn-hu" type="number" step="0.5" min="10" max="50" value={hu} onChange={(event) => setHu(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="cpn-bcf">{t('personnel.maternite.cpn.bcf')}</label>
                    <input id="cpn-bcf" type="number" min="60" max="220" value={bcf} onChange={(event) => setBcf(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div className="col-span-2">
                    <span className={LABEL_CLASS}>{t('personnel.maternite.cpn.mouvements')}</span>
                    <div className="mt-1 flex flex-wrap gap-2">
                      {([
                        ['OUI', t('personnel.maternite.cpn.mouvementsOui')],
                        ['NON', t('personnel.maternite.cpn.mouvementsNon')],
                        ['NA', t('personnel.maternite.cpn.mouvementsNa')],
                      ] as const).map(([value, label]) => (
                        <label key={value} className={`inline-flex cursor-pointer items-center rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${mouvements === value ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'border-[#E2DDD2] text-[#5D6C80] dark:border-white/10 dark:text-white/60'}`}>
                          <input type="radio" name="mouvements" className="sr-only" checked={mouvements === value} onChange={() => setMouvements(value)} />
                          {label}
                        </label>
                      ))}
                    </div>
                  </div>
                  <label className="col-span-2 flex items-center gap-2 text-xs font-semibold text-[#374151] dark:text-white/70 sm:col-span-1">
                    <input type="checkbox" checked={oedemes} onChange={(event) => setOedemes(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
                    {t('personnel.maternite.cpn.oedemes')}
                  </label>
                  <div className="col-span-2 sm:col-span-1">
                    <label className={LABEL_CLASS} htmlFor="cpn-alb">{t('personnel.maternite.cpn.albuminurie')}</label>
                    <select id="cpn-alb" value={albuminurie} onChange={(event) => setAlbuminurie(event.target.value)} className={FIELD_CLASS}>
                      <option value="NEGATIVE">{t('personnel.maternite.cpn.albuminurieNegative')}</option>
                      <option value="TRACE">{t('personnel.maternite.cpn.albuminurieTrace')}</option>
                      <option value="POSITIVE">{t('personnel.maternite.cpn.albuminuriePositive')}</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="cpn-vat">{t('personnel.maternite.cpn.vat')}</label>
                    <select id="cpn-vat" value={vatNumber} onChange={(event) => setVatNumber(event.target.value)} className={FIELD_CLASS}>
                      {['0', '1', '2', '3', '4', '5'].map((value) => (
                        <option key={value} value={value}>{t(`personnel.maternite.cpn.vat${value}`)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="cpn-sp">{t('personnel.maternite.cpn.sp')}</label>
                    <select id="cpn-sp" value={spDose} onChange={(event) => setSpDose(event.target.value)} className={FIELD_CLASS}>
                      {['0', '1', '2', '3'].map((value) => (
                        <option key={value} value={value}>{t(`personnel.maternite.cpn.sp${value}`)}</option>
                      ))}
                    </select>
                  </div>
                  <label className="col-span-2 flex items-center gap-2 text-xs font-semibold text-[#374151] dark:text-white/70 sm:col-span-1">
                    <input type="checkbox" checked={ferFolate} onChange={(event) => setFerFolate(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
                    {t('personnel.maternite.cpn.ferFolate')}
                  </label>
                  <div className="col-span-2">
                    <label className={LABEL_CLASS} htmlFor="cpn-examen">{t('personnel.maternite.cpn.examen')}</label>
                    <input id="cpn-examen" type="text" value={examen} onChange={(event) => setExamen(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div className="col-span-2">
                    <label className={LABEL_CLASS} htmlFor="cpn-obs">{t('personnel.maternite.cpn.observations')}</label>
                    <textarea id="cpn-obs" rows={2} value={observations} onChange={(event) => setObservations(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div className="col-span-2">
                    <label className={LABEL_CLASS} htmlFor="cpn-exam">{t('personnel.maternite.cpn.examens')}</label>
                    <input id="cpn-exam" type="text" value={examensDemandes} onChange={(event) => setExamensDemandes(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="cpn-rdv">{t('personnel.maternite.cpn.prochainRdv')}</label>
                    <input id="cpn-rdv" type="date" value={prochainRdv} onChange={(event) => setProchainRdv(event.target.value)} className={FIELD_CLASS} />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setCpnOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                  <button type="submit" className={BUTTON_PRIMARY} disabled={actionBusy === 'cpn'}>
                    {actionBusy === 'cpn' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
                    {actionBusy === 'cpn' ? t('personnel.maternite.cpn.enregistrement') : t('personnel.maternite.cpn.enregistrer')}
                  </button>
                </div>
              </form>
            ) : null}

            {/* Accouchement form */}
            {accouchementOpen ? (
              <form onSubmit={handleAccouchement} className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/5">
                <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.maternite.accouchement.titre')}</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 sm:col-span-1">
                    <label className={LABEL_CLASS} htmlFor="acc-date">{t('personnel.maternite.accouchement.date')}</label>
                    <input id="acc-date" type="datetime-local" value={accDate} onChange={(event) => setAccDate(event.target.value)} className={FIELD_CLASS} required />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="acc-voie">{t('personnel.maternite.accouchement.voie')}</label>
                    <select id="acc-voie" value={voie} onChange={(event) => setVoie(event.target.value)} className={FIELD_CLASS}>
                      {VOIES.map((value) => (
                        <option key={value} value={value}>{t(`personnel.maternite.voies.${value}`)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="acc-poids">{t('personnel.maternite.accouchement.poids')}</label>
                    <input id="acc-poids" type="number" min="300" max="7000" value={poidsNaissance} onChange={(event) => setPoidsNaissance(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="acc-apgar-un">{t('personnel.maternite.accouchement.apgarUn')}</label>
                    <input id="acc-apgar-un" type="number" min="0" max="10" value={apgarUn} onChange={(event) => setApgarUn(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="acc-apgar">{t('personnel.maternite.accouchement.apgar')}</label>
                    <input id="acc-apgar" type="number" min="0" max="10" value={apgar} onChange={(event) => setApgar(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="acc-apgar-dix">{t('personnel.maternite.accouchement.apgarDix')}</label>
                    <input id="acc-apgar-dix" type="number" min="0" max="10" value={apgarDix} onChange={(event) => setApgarDix(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="acc-sexe">{t('personnel.maternite.accouchement.sexe')}</label>
                    <select id="acc-sexe" value={sexeNouveauNe} onChange={(event) => setSexeNouveauNe(event.target.value as 'M' | 'F' | '')} className={FIELD_CLASS}>
                      <option value="">-</option>
                      <option value="M">{t('personnel.maternite.accouchement.sexeM')}</option>
                      <option value="F">{t('personnel.maternite.accouchement.sexeF')}</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="acc-taille">{t('personnel.maternite.accouchement.taille')}</label>
                    <input id="acc-taille" type="number" step="0.5" min="25" max="65" value={tailleNouveauNe} onChange={(event) => setTailleNouveauNe(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="acc-perimetre">{t('personnel.maternite.accouchement.perimetre')}</label>
                    <input id="acc-perimetre" type="number" step="0.5" min="20" max="45" value={perimetreCranien} onChange={(event) => setPerimetreCranien(event.target.value)} className={FIELD_CLASS} />
                  </div>
                  <label className="col-span-2 flex items-center gap-2 text-xs font-semibold text-[#374151] dark:text-white/70">
                    <input type="checkbox" checked={allaitementImmediat} onChange={(event) => setAllaitementImmediat(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
                    {t('personnel.maternite.accouchement.allaitementImmediat')}
                  </label>
                  <label className="col-span-2 flex items-center gap-2 text-xs font-semibold text-[#374151] dark:text-white/70">
                    <input type="checkbox" checked={episiotomie} onChange={(event) => setEpisiotomie(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
                    {t('personnel.maternite.accouchement.episiotomie')}
                  </label>
                  <div className="col-span-2 rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3 dark:border-emerald-500/20 dark:bg-emerald-500/5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900 dark:text-emerald-200">{t('personnel.maternite.accouchement.vaccinsTitre')}</p>
                    <div className="mt-2 flex flex-wrap gap-4">
                      <label className="flex items-center gap-2 text-xs font-semibold text-[#374151] dark:text-white/70">
                        <input type="checkbox" checked={vaccinBcg} onChange={(event) => setVaccinBcg(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
                        {t('personnel.maternite.accouchement.vaccinBcg')}
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-[#374151] dark:text-white/70">
                        <input type="checkbox" checked={vaccinPolioZero} onChange={(event) => setVaccinPolioZero(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
                        {t('personnel.maternite.accouchement.vaccinPolioZero')}
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-[#374151] dark:text-white/70">
                        <input type="checkbox" checked={vaccinHepatiteB} onChange={(event) => setVaccinHepatiteB(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
                        {t('personnel.maternite.accouchement.vaccinHepatiteB')}
                      </label>
                    </div>
                  </div>
                  <div className="col-span-2">
                    <label className={LABEL_CLASS} htmlFor="acc-complications">{t('personnel.maternite.accouchement.complications')}</label>
                    <textarea id="acc-complications" rows={2} value={complications} onChange={(event) => setComplications(event.target.value)} className={FIELD_CLASS} />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setAccouchementOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                  <button type="submit" className={BUTTON_MINT} disabled={actionBusy === 'accouchement'}>
                    {actionBusy === 'accouchement' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Baby className="h-4 w-4" aria-hidden="true" />}
                    {actionBusy === 'accouchement' ? t('personnel.maternite.accouchement.enregistrement') : t('personnel.maternite.accouchement.confirmer')}
                  </button>
                </div>
              </form>
            ) : null}

            {/* Cloture form */}
            {clotureOpen ? (
              <form onSubmit={handleCloture} className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-500/25 dark:bg-red-500/5">
                <h3 className="text-sm font-semibold text-red-800 dark:text-red-200">{t('personnel.maternite.cloture.titre')}</h3>
                <div>
                  <label className={LABEL_CLASS} htmlFor="cloture-motif">{t('personnel.maternite.cloture.motif')}</label>
                  <textarea id="cloture-motif" rows={2} value={clotureMotif} onChange={(event) => setClotureMotif(event.target.value)} placeholder={t('personnel.maternite.cloture.motifPlaceholder')} className={FIELD_CLASS} required />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setClotureOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
                  <button type="submit" className={BUTTON_DANGER} disabled={actionBusy === 'cloture'}>
                    {actionBusy === 'cloture' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <X className="h-4 w-4" aria-hidden="true" />}
                    {t('personnel.maternite.cloture.confirmer')}
                  </button>
                </div>
              </form>
            ) : null}

            {/* CPN history */}
            <div>
              <h3 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.maternite.historique.titre')}</h3>
              {detailLoading ? (
                <div className="flex justify-center py-6"><LoadingSpinner /></div>
              ) : consultations.length === 0 ? (
                <p className="mt-2 rounded-xl border border-dashed border-[#D8D3C8] p-4 text-center text-xs text-[#8A9BAE] dark:border-white/10 dark:text-white/40">
                  {t('personnel.maternite.historique.vide')}
                </p>
              ) : (
                <ol className="mt-2 space-y-2">
                  {consultations.map((cpn) => (
                    <li key={cpn.id} className="rounded-xl border border-[#EEF1F4] p-3 text-xs dark:border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex flex-wrap items-center gap-2 font-semibold text-[#0F2C52] dark:text-white">{cpn.numeroCPN ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">{t('personnel.maternite.historique.numeroCPN', { numero: cpn.numeroCPN })}</span> : null}{formatDateTime(cpn.date, locale)}</p>
                        {(cpn.vatNumber ?? 0) > 0 ? <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-800 dark:bg-violet-500/15 dark:text-violet-200">{t('personnel.maternite.historique.vat')} {cpn.vatNumber}</span> : null}
                        {(cpn.spDose ?? 0) > 0 ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">{t('personnel.maternite.historique.sp')} {cpn.spDose}</span> : null}
                        {cpn.prochainRdv ? (
                          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            {t('personnel.maternite.historique.prochainRdv', { date: formatDate(cpn.prochainRdv, locale) })}
                          </p>
                        ) : null}
                      </div>
                      <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[#5D6C80] dark:text-white/60">
                        {cpn.poidsKg != null ? <span>{t('personnel.maternite.historique.poids')} : <span className="tabular-nums font-semibold">{cpn.poidsKg} kg</span></span> : null}
                        {cpn.tensionSystolique != null && cpn.tensionDiastolique != null ? (
                          <span>{t('personnel.maternite.historique.ta')} : <span className="tabular-nums font-semibold">{cpn.tensionSystolique}/{cpn.tensionDiastolique}</span></span>
                        ) : null}
                        {cpn.hauteurUterineCm != null ? <span>{t('personnel.maternite.historique.hu')} : <span className="tabular-nums font-semibold">{cpn.hauteurUterineCm} cm</span></span> : null}
                        {cpn.bcfParMinute != null ? <span>{t('personnel.maternite.historique.bcf')} : <span className="tabular-nums font-semibold">{cpn.bcfParMinute}</span></span> : null}
                      </dl>
                      {cpn.observations ? <p className="mt-1.5 text-[#6B7280] dark:text-white/55">{cpn.observations}</p> : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Create modal */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title={t('personnel.maternite.nouveau.titre')} size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className={LABEL_CLASS} htmlFor="dossier-search">{t('personnel.maternite.nouveau.dossier')}</label>
            <DossierSearchPicker
              id="dossier-search"
              autoFocus
              value={selectedDossier}
              onChange={setSelectedDossier}
              placeholder={t('personnel.maternite.nouveau.rechercherDossier')}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLASS} htmlFor="ddr">{t('personnel.maternite.nouveau.ddr')}</label>
              <input id="ddr" type="date" value={ddr} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setDdr(event.target.value)} className={FIELD_CLASS} required />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="parite">{t('personnel.maternite.nouveau.parite')}</label>
              <input id="parite" type="number" min="0" max="20" value={parite} onChange={(event) => setParite(event.target.value)} className={FIELD_CLASS} required />
            </div>
          </div>
          <div>
            <span className={LABEL_CLASS}>{t('personnel.maternite.nouveau.risque')}</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {(['AUCUN', 'MODERE', 'ELEVE'] as const).map((value) => (
                <label key={value} className={`inline-flex cursor-pointer items-center rounded-full border px-3 py-2 text-xs font-semibold transition ${risque === value ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'border-[#E2DDD2] text-[#5D6C80] dark:border-white/10 dark:text-white/60'}`}>
                  <input type="radio" name="risque" className="sr-only" checked={risque === value} onChange={() => setRisque(value)} />
                  {t(`personnel.maternite.risques.${value}`)}
                </label>
              ))}
            </div>
          </div>
          <div>
            <span className={LABEL_CLASS}>{t('personnel.maternite.nouveau.antecedents')}</span>
            <p className="mb-1.5 text-[11px] text-[#8A9BAE] dark:text-white/40">{t('personnel.maternite.nouveau.antecedentsAide')}</p>
            <div className="flex flex-wrap gap-2">
              {ANTECEDENTS.map((item) => {
                const active = antecedents.includes(item)
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleAntecedent(item)}
                    aria-pressed={active}
                    className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${active ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'border-[#E2DDD2] text-[#5D6C80] hover:border-[#C9D2DE] dark:border-white/10 dark:text-white/60'}`}
                  >
                    {t(`personnel.maternite.antecedentsList.${item}`, { defaultValue: item })}
                  </button>
                )
              })}
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS} htmlFor="notes">{t('personnel.maternite.nouveau.notes')}</label>
            <textarea id="notes" rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} className={FIELD_CLASS} />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={BUTTON_GHOST}>{t('personnel.commun.annuler')}</button>
            <button type="submit" className={BUTTON_PRIMARY} disabled={creating || !selectedDossierId || !ddr}>
              {creating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Baby className="h-4 w-4" aria-hidden="true" />}
              {creating ? t('personnel.maternite.nouveau.creation') : t('personnel.maternite.nouveau.creer')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Carnet de maternité - visible uniquement à l'impression */}
      {selected ? (
        <div className="print-carnet" aria-hidden="true">
          <style>{'@media print { body * { visibility: hidden !important; } .print-carnet, .print-carnet * { visibility: visible !important; } .print-carnet { position: absolute; inset: 0; display: block !important; padding: 12mm; font-family: Georgia, "Times New Roman", serif; color: #111; } @page { size: A4; margin: 10mm; } } @media screen { .print-carnet { display: none !important; } }'}</style>
          <div className="print-carnet-inner">
            <PrintableEstablishmentHeader overline={t('personnel.maternite.carnet.titre')} reference={selected.numero} lieu={moi?.etablissement?.nom ?? null} />
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: '2px 0 8px' }}>{t('personnel.maternite.carnet.titre')} - {selected.numero}</h1>
            <p style={{ fontSize: 10, color: '#5D6C80', marginTop: 0 }}>
              {t('personnel.maternite.carnet.mention', { date: new Date().toLocaleDateString(locale === 'en' ? 'en-GB' : 'fr-FR') })}
            </p>

            <section style={{ marginBottom: 14 }}>
              <h2 style={{ fontSize: 13, textTransform: 'uppercase', color: '#0F2C52', borderBottom: '1px solid #D8D3C8', paddingBottom: 4 }}>{t('personnel.maternite.details.patiente')}</h2>
              <table style={{ width: '100%', fontSize: 12, marginTop: 6, borderCollapse: 'collapse' }}>
                <tbody>
                  <tr><td style={{ padding: '2px 8px 2px 0', color: '#5D6C80' }}>{t('personnel.maternite.carnet.patiente')}</td><td><strong>{selectedName || '-'}</strong>{selected.patient?.telephone ? ` · ${selected.patient.telephone}` : ''}</td></tr>
                  <tr><td style={{ padding: '2px 8px 2px 0', color: '#5D6C80' }}>{t('personnel.maternite.carnet.dossier')}</td><td>{selected.dossier?.numero ?? '-'} · {t('personnel.maternite.carnet.numero')} {selected.numero}</td></tr>
                  <tr><td style={{ padding: '2px 8px 2px 0', color: '#5D6C80' }}>{t('personnel.maternite.carnet.ddr')}</td><td>{formatDate(selected.ddr, locale)} · {t('personnel.maternite.carnet.dpa')} : {formatDate(selected.dpa, locale)} · SA {selected.sa}</td></tr>
                  <tr><td style={{ padding: '2px 8px 2px 0', color: '#5D6C80' }}>{t('personnel.maternite.carnet.parite')}</td><td>{selected.parite} · {t('personnel.maternite.carnet.antecedent')} : {selected.antecedents.length > 0 ? selected.antecedents.map((item) => t(`personnel.maternite.antecedentsList.${item}`, { defaultValue: item })).join(', ') : '-'}</td></tr>
                </tbody>
              </table>
            </section>

            <section style={{ marginBottom: 14 }}>
              <h2 style={{ fontSize: 13, textTransform: 'uppercase', color: '#0F2C52', borderBottom: '1px solid #D8D3C8', paddingBottom: 4 }}>
                {t('personnel.maternite.carnet.resume')} - {t('personnel.maternite.carnet.nbCpn')} : {consultations.length}
              </h2>
              <table style={{ width: '100%', fontSize: 10, marginTop: 6, borderCollapse: 'collapse' }}>
                <thead>
                  <tr>{['#', 'Date', 'Poids', 'TA', 'HU', 'BCF', 'VAT', 'SP', 'Prochain RDV'].map((head) => (
                    <th key={head} style={{ textAlign: 'left', borderBottom: '1px solid #D8D3C8', padding: '4px 6px' }}>{head}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {[...consultations].reverse().map((cpn) => (
                    <tr key={cpn.id}>
                      <td style={{ padding: '3px 6px' }}>{cpn.numeroCPN ?? '-'}</td>
                      <td style={{ padding: '3px 6px' }}>{formatDateTime(cpn.date, locale)}</td>
                      <td style={{ padding: '3px 6px' }}>{cpn.poidsKg != null ? `${cpn.poidsKg} kg` : '-'}</td>
                      <td style={{ padding: '3px 6px' }}>{cpn.tensionSystolique != null && cpn.tensionDiastolique != null ? `${cpn.tensionSystolique}/${cpn.tensionDiastolique}` : '-'}</td>
                      <td style={{ padding: '3px 6px' }}>{cpn.hauteurUterineCm != null ? `${cpn.hauteurUterineCm} cm` : '-'}</td>
                      <td style={{ padding: '3px 6px' }}>{cpn.bcfParMinute ?? '-'}</td>
                      <td style={{ padding: '3px 6px' }}>{cpn.vatNumber ?? 0}</td>
                      <td style={{ padding: '3px 6px' }}>{cpn.spDose ?? 0}</td>
                      <td style={{ padding: '3px 6px' }}>{cpn.prochainRdv ? formatDate(cpn.prochainRdv, locale) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {selected.statut === 'ACCOUCHEE' ? (
              <section style={{ marginBottom: 14 }}>
                <h2 style={{ fontSize: 13, textTransform: 'uppercase', color: '#0F2C52', borderBottom: '1px solid #D8D3C8', paddingBottom: 4 }}>
                  {t('personnel.maternite.accouchement.titre')} - {selected.dateAccouchement ? formatDateTime(selected.dateAccouchement, locale) : '-'}
                </h2>
                <p style={{ fontSize: 12, marginTop: 6 }}>
                  {t('personnel.maternite.accouchement.voie')} : {t(`personnel.maternite.voies.${selected.voieAccouchement ?? 'VOIE_BASSE'}`, { defaultValue: '-' })} · {t('personnel.maternite.accouchement.poids')} : {selected.poidsNouveauNeGrams ?? '-'} g · Apgar {selected.apgarUn ?? '-'}/{selected.apgarCinq ?? '-'}/{selected.apgarDix ?? '-'}
                  {selected.sexeNouveauNe ? ` · ${selected.sexeNouveauNe === 'M' ? t('personnel.maternite.accouchement.sexeM') : t('personnel.maternite.accouchement.sexeF')}` : ''}
                </p>
              </section>
            ) : null}

            <footer style={{ marginTop: 40, fontSize: 11, color: '#5D6C80' }}>
              <p style={{ borderTop: '1px solid #D8D3C8', paddingTop: 16 }}>{t('personnel.maternite.carnet.signature')}</p>
              {cachetUrgence ? (
                <img src={cachetUrgence} alt="" style={{ maxHeight: 84, maxWidth: 130, display: 'block', marginBottom: 4 }} />
              ) : (
                <div
                  aria-hidden="true"
                  style={{
                    display: 'inline-block', border: '1.6px dashed #0A4A5C', borderRadius: 10,
                    padding: '6px 12px', fontSize: 8, fontWeight: 700, letterSpacing: '0.8px',
                    textTransform: 'uppercase', color: '#0F2C52', opacity: 0.9, transform: 'rotate(-2deg)',
                  }}
                >
                  Cachet officiel
                  <span style={{ display: 'block', fontSize: 10, textTransform: 'none' }}>{moi?.etablissement?.nom ?? 'Établissement'}</span>
                </div>
              )}
              <p style={{ borderTop: '1px solid #111', width: 280, marginTop: 48 }} />
            </footer>
            <PrintableLegalFooter reference={selected.numero} />
          </div>
        </div>
      ) : null}
    </div>
  )
}
