'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  BedDouble,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileImage,
  Filter,
  Flag,
  Gauge,
  Globe,
  Loader2,
  MessageCircle,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  Palette,
  Image as ImageIcon,
  Info,
  LockKeyhole,
  Plus,
  PenLine,
  RefreshCw,
  Search,
  Siren,
  Stamp,
  Star,
  Stethoscope,
  Trash2,
  Upload,
  UserCog,
  UserPlus,
  UserCheck,
  Users,
  Video,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import FichePanel, { type FicheCentre } from '../../components/espace-etablissement/FichePanel'
import AnalyticsPanel from '../../components/espace-etablissement/AnalyticsPanel'
import SosAlertesPanel from '../../components/espace-etablissement/SosAlertesPanel'
import SosStatsPanel from '../../components/espace-etablissement/SosStatsPanel'
import AffiliationsPanel from '../../components/espace-etablissement/AffiliationsPanel'
import LaboratoirePanel from '../../components/espace-etablissement/LaboratoirePanel'
import PersonnelValidationPanel from '../../components/espace-etablissement/PersonnelValidationPanel'
import EstablishmentVisitingPanel from '../../components/visiting/EstablishmentVisitingPanel'
import StoriesDashboardWidget from '../../components/stories/StoriesDashboardWidget'
import PanelErrorBoundary from '../../components/ui/PanelErrorBoundary'
import { useAuth } from '../../hooks/useAuth'
import { useGreeting } from '../../hooks/useGreeting'
import { destinationForUser } from '../../lib/auth-routing'
import { useToast } from '../../components/ui/Toast'
import VerifiedMark from '../../components/ui/VerifiedMark'
import { imgUrl } from '../../lib/config'
import { removeImageBackground } from '../../lib/imageBackground'
import { useMySignature } from '../../lib/documentSeals'
import BrandLogo from '../../components/layout/BrandLogo'
import DashboardProfileMenu from '../../components/layout/DashboardProfileMenu'
import GlassCard from '../../components/ui/GlassCard'
import RemindersCard from '../../components/reminders/RemindersCard'
import SignaturePad from '../../components/ui/SignaturePad'
import Toggle from '../../components/ui/Toggle'
import SectionHeader from '../../components/ui/SectionHeader'
import Avatar from '../../components/ui/Avatar'
import UserAvatar from '../../components/ui/UserAvatar'
import EstablishmentLogo from '../../components/ui/EstablishmentLogo'
import { useCountUp } from '../../components/ui/useCountUp'

import { apiErrorMessage } from '../../lib/apiError'
/*
 * Types
 */

type CentreLite = {
  id: number
  nom: string
  type: string
  ville?: string | null
  region?: string | null
}

type MonEtablissement = {
    centre: FicheCentre | null
    role?: string | null
    via?: string | null
    statut?: string | null
    // Le backend tranche : responsable, personnel rattaché ou contributeur
    // d'équipe (MEDECIN / INFIRMIER) peuvent alimenter la galerie.
    galerie?: boolean
    gestionnaire?: boolean
  }

type DashboardData = {
  centre: CentreLite
  sos: { enCours?: number; total?: number } & Record<string, number>
  avis: { total?: number; totalEnBase?: number; noteMoyenne?: number }
  medecins: { acceptes?: number; enAttente?: number }
  equipe: Record<string, number> & { total: number }
  generatedAt?: string
}

async function dashboardFetcher([url, centreId]: [string, number]): Promise<DashboardData> {
  const { data } = await api.get<DashboardData>(url, { params: { centre: centreId }, timeout: 20_000 })
  const metrics = [
    data?.sos?.total,
    data?.sos?.enCours,
    data?.avis?.totalEnBase,
    data?.avis?.noteMoyenne,
    data?.medecins?.acceptes,
    data?.medecins?.enAttente,
    data?.equipe?.total,
  ]
  if (data?.centre?.id !== centreId || metrics.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error('Invalid establishment dashboard payload')
  }
  return data
}

type EquipeMembre = {
  id: number
  userId: string
  nom?: string | null
  prenom?: string | null
  email: string
  role: string
  statut: string
  createdAt: string
  photoProfil?: string | null
}

type SyncStats = {
  configured: boolean
  error?: string
  source?: string
  queries?: number
  created?: number
  updated?: number
  skipped?: number
}

type ManagedMedia = {
  id: number
  contentUrl: string
  originalName?: string | null
  mimeType?: string | null
  kind: 'image' | 'video'
  size?: number | null
  createdAt: string
  isPublic?: boolean | null
  provider?: string | null
  externalUrl?: string | null
  embedUrl?: string | null
  thumbnailUrl?: string | null
}

type CoverSearchResult = {
  id: string
  url: string
  previewUrl: string
  sourceUrl: string
  author: string
}

type ManagedReview = {
  id: number
  note: number
  commentaire?: string | null
  statut: 'PUBLIE' | 'REJETE' | 'EN_ATTENTE'
  signale: boolean
  raisonSignalement?: string | null
  auteurNom?: string | null
  createdAt: string
  images?: Array<{
    id: number
    contentUrl: string
    originalName?: string | null
    mimeType?: string | null
    size?: number | null
    kind?: 'image' | 'video'
    provider?: string | null
    externalUrl?: string | null
    embedUrl?: string | null
    thumbnailUrl?: string | null
  }>
}

type Prefs = {
  accent: string
  showSos: boolean
  compact: boolean
  animations: boolean
  surface: 'glass' | 'soft'
  showHeroCover: boolean
  language: 'fr' | 'en'
  weekStart: 'monday' | 'sunday'
  publicProfile: boolean
  notifications: {
    sos: boolean
    avis: boolean
    equipe: boolean
    affiliations: boolean
  }
}

const ACCENTS = ['#059669', '#1E3A5F', '#4f46e5', '#0284c7', '#7c3aed', '#e11d48', '#d97706']
const ACCENT_NAMES: Record<string, string> = {
  '#059669': 'emerald',
  '#1E3A5F': 'navy',
  '#4f46e5': 'indigo',
  '#0284c7': 'sky',
  '#7c3aed': 'violet',
  '#e11d48': 'rose',
  '#d97706': 'amber',
}

const TEAM_ROLES = [
  'DIRECTEUR',
  'GESTIONNAIRE',
  'MEDECIN',
  'INFIRMIER',
  'AIDE_SOIGNANT',
  'RECEPTIONNISTE',
  'PHARMACIEN',
  'LECTURE',
]

const STATUS_LABELS: Record<string, string> = {
  ACTIF: 'statusActif',
  INVITE: 'statusInvite',
  REVOQUE: 'statusRevoque',
}

const ROLE_LABELS: Record<string, string> = {
  DIRECTEUR: 'roleDirector',
  GESTIONNAIRE: 'roleGest',
  MEDECIN: 'roleMedecin',
  INFIRMIER: 'roleInfirmier',
  AIDE_SOIGNANT: 'roleAideSoignant',
  RECEPTIONNISTE: 'roleReceptionniste',
  PHARMACIEN: 'rolePharmacien',
  LECTURE: 'roleLecture',
}

const TYPE_TRANSLATION_KEYS: Record<string, string> = {
  hopital_general: 'hopitalGeneral',
  hopital_de_district: 'hopitalDistrict',
  chu: 'chu',
  cma: 'cma',
  csi: 'csi',
  clinique_privee: 'clinique',
  pharmacie: 'pharmacie',
  laboratoire: 'laboratoire',
  centre_specialise: 'centreSpecialise',
}

const ROLE_TONE: Record<string, 'mint' | 'blue' | 'violet' | 'amber' | 'slate'> = {
  DIRECTEUR: 'violet',
  GESTIONNAIRE: 'blue',
  MEDECIN: 'mint',
  INFIRMIER: 'amber',
  AIDE_SOIGNANT: 'mint',
  RECEPTIONNISTE: 'blue',
  PHARMACIEN: 'violet',
  LECTURE: 'slate',
}

function ficheCompletionPercent(centre: FicheCentre | null | undefined): number | null {
  if (!centre) return null
  const checks = [
    centre.nom.trim().length >= 2 && Boolean(centre.type),
    (centre.adresse ?? '').trim().length >= 5 && (centre.ville ?? '').trim().length >= 2 && Boolean(centre.region),
    centre.latitude != null && centre.longitude != null,
    Boolean((centre.telephone ?? '').trim() || (centre.email ?? '').trim()),
    Boolean((centre.horaires ?? '').trim()),
    (centre.description ?? '').trim().length >= 40,
    (centre.specialites?.length ?? 0) > 0,
    (centre.services?.length ?? 0) > 0,
    (centre.images?.length ?? 0) > 0,
  ]
  return Math.round((checks.filter(Boolean).length / checks.length) * 100)
}

const PREFS_KEY = 'medisecours_etab_prefs'
const PREFS_VERSION = 2

type StoredPrefs = Prefs & { version: number }

type DashboardSectionId =
  | 'dashboard-overview'
  | 'dashboard-fiche'
  | 'dashboard-team'
  | 'dashboard-affiliations'
  | 'dashboard-personnel'
  | 'dashboard-media'
  | 'dashboard-reviews'
  | 'dashboard-visiting-hours'
  | 'dashboard-analytics'
  | 'dashboard-settings'

const DASHBOARD_SECTION_IDS: DashboardSectionId[] = [
  'dashboard-overview',
  'dashboard-fiche',
  'dashboard-team',
  'dashboard-affiliations',
  'dashboard-personnel',
  'dashboard-media',
  'dashboard-reviews',
  'dashboard-visiting-hours',
  'dashboard-analytics',
  'dashboard-settings',
]

/**
 * Sections ouvertes à un contributeur de galerie sans droit de gestion.
 * Tout le reste (équipe, affiliations, validation du personnel, modération,
 * préférences) exige un rôle de responsable.
 */
const CONTRIBUTOR_SECTIONS: DashboardSectionId[] = [
  'dashboard-overview',
  'dashboard-fiche',
  'dashboard-media',
]

/**
 * Sections d'un compte en lecture seule (médecin affilié) : consultation de
 * l'établissement, sans galerie ni administration. Le dernier élément sert de
 * section de repli, d'où l'ordre.
 */
const CONSULTATION_SECTIONS: DashboardSectionId[] = ['dashboard-overview', 'dashboard-fiche']

/**
 * Libellés et icônes des panneaux, partagés par la sidebar de bureau et les
 * onglets mobiles afin que les deux navigations restent strictement alignées.
 */
const DASHBOARD_SECTION_META: Array<{
  id: DashboardSectionId
  labelKey: string
  icon: LucideIcon
}> = [
  { id: 'dashboard-overview', labelKey: 'etablissement.navOverview', icon: Gauge },
  { id: 'dashboard-fiche', labelKey: 'etablissement.navFiche', icon: Building2 },
  { id: 'dashboard-team', labelKey: 'etablissement.navTeam', icon: Users },
  { id: 'dashboard-affiliations', labelKey: 'etablissement.navAffiliations', icon: UserCheck },
  { id: 'dashboard-personnel', labelKey: 'etablissement.navPersonnel', icon: Stethoscope },
  { id: 'dashboard-media', labelKey: 'etablissement.navMedia', icon: FileImage },
  { id: 'dashboard-reviews', labelKey: 'etablissement.navReviews', icon: MessageSquare },
  { id: 'dashboard-visiting-hours', labelKey: 'etablissement.navVisitingHours', icon: Clock },
  { id: 'dashboard-analytics', labelKey: 'etablissement.navAnalytics', icon: Activity },
  { id: 'dashboard-settings', labelKey: 'etablissement.navSettings', icon: Palette },
]

function defaultPrefs(): Prefs {
  return {
    accent: ACCENTS[0],
    showSos: true,
    compact: false,
    animations: true,
    surface: 'glass',
    showHeroCover: true,
    language: 'fr',
    weekStart: 'monday',
    publicProfile: true,
    notifications: { sos: true, avis: true, equipe: true, affiliations: true },
  }
}

function normalizePrefs(parsed: Partial<Prefs> | null | undefined): Prefs {
  return {
    accent: typeof parsed?.accent === 'string' && ACCENTS.includes(parsed.accent) ? parsed.accent : ACCENTS[0],
    showSos: parsed?.showSos !== false,
    compact: Boolean(parsed?.compact),
    animations: parsed?.animations !== false,
    surface: parsed?.surface === 'soft' ? 'soft' : 'glass',
    showHeroCover: parsed?.showHeroCover !== false,
    language: parsed?.language === 'en' ? 'en' : 'fr',
    weekStart: parsed?.weekStart === 'sunday' ? 'sunday' : 'monday',
    publicProfile: parsed?.publicProfile !== false,
    notifications: {
      sos: parsed?.notifications?.sos !== false,
      avis: parsed?.notifications?.avis !== false,
      equipe: parsed?.notifications?.equipe !== false,
      affiliations: parsed?.notifications?.affiliations !== false,
    },
  }
}

function readPrefs(): Prefs {
  if (typeof window === 'undefined') return defaultPrefs()
  try {
    const raw = window.localStorage.getItem(PREFS_KEY)
    if (!raw) return defaultPrefs()
    return normalizePrefs(JSON.parse(raw) as Partial<StoredPrefs>)
  } catch {
    return defaultPrefs()
  }
}

/**
 * Message d'erreur d'un import, dans l'ordre d'utilité :
 * détail renvoyé par l'API (taille refusée, format, droits) → error →
 * message de Symfony → message réseau → repli traduit.
 *
 * Sans cela, un import refusé n'affichait qu'un texte générique et l'utilisateur
 * ne pouvait pas distinguer un fichier trop lourd d'un problème de droits.
 */
function mediaErrorMessage(error: any, fallback: string): string {
  const data = error?.response?.data
  if (typeof data === 'string' && data.trim() !== '') return data
  if (data && typeof data === 'object') {
    const candidat = data.detail ?? data.error ?? data.message ?? data.title
    if (typeof candidat === 'string' && candidat.trim() !== '') return candidat
  }
  if (!error?.response && typeof error?.message === 'string' && error.message.trim() !== '') {
    return error.message
  }
  return fallback
}

/*
 * Page
 */

export default function EtablissementEspacePage() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const router = useRouter()
  const { isAuthenticated, isEtablissement, isAdmin, mounted, user, logout } = useAuth()

  const [mon, setMon] = useState<MonEtablissement | null>(null)
  const dashboardKey: [string, number] | null = mon?.centre?.id != null
    ? ['/api/carte/dashboard', mon.centre.id]
    : null
  const {
    data: dashboard,
    error: dashboardError,
    isLoading: dashboardLoading,
    isValidating: dashboardValidating,
    mutate: mutateDashboard,
  } = useSWR<DashboardData, Error>(dashboardKey, dashboardFetcher, {
    revalidateOnFocus: false,
    keepPreviousData: true,
    shouldRetryOnError: false,
  })
  const [equipe, setEquipe] = useState<EquipeMembre[]>([])
  const [loadingMon, setLoadingMon] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [teamLoading, setTeamLoading] = useState(false)
  const [mediaLoading, setMediaLoading] = useState(false)
  const [reviewsLoading, setReviewsLoading] = useState(false)
  const [teamError, setTeamError] = useState(false)
  const [mediaError, setMediaError] = useState(false)
  const [reviewsError, setReviewsError] = useState(false)
  const [activeSection, setActiveSection] = useState<DashboardSectionId>('dashboard-overview')

  // Claim wizard
  const [searchQuery, setSearchQuery] = useState('')
  const [results, setResults] = useState<CentreLite[]>([])
  const [searching, setSearching] = useState(false)
  const [claimedId, setClaimedId] = useState<number | null>(null)
  const [claiming, setClaiming] = useState(false)

  // Equipe
  const [memberEmail, setMemberEmail] = useState('')
  const [memberRole, setMemberRole] = useState('LECTURE')
  const [addingMember, setAddingMember] = useState(false)

  // Sync + stats
  const [syncing, setSyncing] = useState(false)
  const [lastSync, setLastSync] = useState<string | null>(null)
  const [statsTotal, setStatsTotal] = useState<number | null>(null)
  const [media, setMedia] = useState<ManagedMedia[]>([])
  const [reviews, setReviews] = useState<ManagedReview[]>([])
  const [uploadingMedia, setUploadingMedia] = useState(false)
  // Vrai pendant toute la durée d'un import multi-fichiers : sans cet état,
  // le bouton clignoterait à chaque fichier déposé.
  const [batchImport, setBatchImport] = useState(false)
  const mediaBusy = uploadingMedia || batchImport
  const [moderatingReview, setModeratingReview] = useState<number | null>(null)
  const [settingCover, setSettingCover] = useState(false)

  // Personnalisation
  const [prefs, setPrefs] = useState<Prefs>(readPrefs)

  const canAccess = isEtablissement || isAdmin
  // Le droit d'alimenter la galerie vient du backend (`galerie`) : le bouton
  // d'import doit exister pour tout contributeur autorisé - responsable,
  // personnel de santé rattaché, ou soignant membre de l'équipe.
  const canManageMedia = mon?.galerie === true || (isAdmin && mon?.centre != null)
  // La fiche, l'équipe et les préférences restent réservées aux
  // responsables : un contributeur ne doit pas recevoir un 403 en enregistrant.
  const canManageEtablissement = mon?.gestionnaire === true || isAdmin
  // Sections réellement accessibles, selon le contrat renvoyé par le backend.
  const sectionsAutorisees: DashboardSectionId[] = canManageEtablissement
    ? DASHBOARD_SECTION_IDS
    : mon?.galerie
      ? CONTRIBUTOR_SECTIONS
      : CONSULTATION_SECTIONS
  // Un contributeur arrivant sur #dashboard-team (lien partagé, onglet
  // précédent) est ramené sur une section permise plutôt que sur un panneau
  // qui ne pourrait que renvoyer une erreur.
  const sectionAutorisee: DashboardSectionId = sectionsAutorisees.includes(activeSection)
    ? activeSection
    : sectionsAutorisees[sectionsAutorisees.length - 1]
  const accent = prefs.accent

  const applyPrefs = useCallback((next: Prefs) => {
    const normalized = normalizePrefs(next)
    setPrefs(normalized)
    try {
      const stored: StoredPrefs = { ...normalized, version: PREFS_VERSION }
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(stored))
    } catch {
      // stockage indisponible : on ignore
    }
    // Persistance serveur : la structure partage la même configuration.
    void api.patch('/api/carte/mon-etablissement/preferences', normalized).catch(() => {
      // hors ligne : le cache local reste à jour, la synchro reprendra au prochain chargement
    })
  }, [])

  useEffect(() => {
    let cancelled = false
    api
      .get<{ preferences: Partial<Prefs> }>('/api/carte/mon-etablissement/preferences')
      .then(({ data }) => {
        if (cancelled || !data?.preferences) return
        const remote = normalizePrefs(data.preferences)
        // Le serveur fait foi : on réaligne l'état et le cache local.
        setPrefs(remote)
        if (remote.language && remote.language !== (i18n.language?.split('-')[0] ?? 'fr')) {
          void i18n.changeLanguage(remote.language)
        }
        try {
          window.localStorage.setItem(PREFS_KEY, JSON.stringify({ ...remote, version: PREFS_VERSION } satisfies StoredPrefs))
        } catch {
          // stockage indisponible : on ignore
        }
      })
      .catch(() => {
        // accès non manager ou hors ligne : le cache local fait foi
      })
    return () => {
      cancelled = true
    }
  }, [i18n])

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== PREFS_KEY || !event.newValue) return
      try {
        setPrefs(normalizePrefs(JSON.parse(event.newValue) as Partial<StoredPrefs>))
      } catch {
        // Ignore malformed values from another tab.
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const resetPrefs = useCallback(() => {
    applyPrefs(defaultPrefs())
    toast.success(t('etablissement.settingsReset'))
  }, [applyPrefs, t, toast])

  /* Chargement principal */
  const loadMonEtablissement = useCallback(() => {
    api
      .get<MonEtablissement>('/api/carte/mon-etablissement', { timeout: 20_000 })
      .then(({ data }) => {
        if (!data || typeof data !== 'object' || !('centre' in data)) {
          throw new Error('Invalid mon-etablissement payload')
        }
        setLoadError(false)
        setMon(data)
        if (data.centre?.id != null) {
          const centreId = data.centre.id
          setTeamLoading(true)
          setTeamError(false)
          // Équipe et avis relèvent de la gestion : inutile d'interroger des
          // routes qui répondraient 403 pour un contributeur de galerie.
          if (data.gestionnaire === true) {
            void api
              .get<{ members: EquipeMembre[] }>('/api/carte/equipes', { params: { centre: centreId } })
              .then(({ data: team }) => {
                setEquipe(Array.isArray(team?.members) ? team.members : [])
                setTeamError(false)
              })
              .catch(() => setTeamError(true))
              .finally(() => setTeamLoading(false))
          } else {
            setTeamLoading(false)
          }
          setMediaLoading(true)
          setMediaError(false)
          if (data.galerie === true) {
            void api
              .get<{ items: ManagedMedia[] }>('/api/carte/medias', { params: { centre: centreId } })
              .then(({ data: gallery }) => {
                const items = Array.isArray(gallery?.items) ? gallery.items : []
                setMedia(items)
                setMon((current) =>
                  current?.centre
                    ? { ...current, centre: { ...current.centre, images: items } }
                    : current,
                )
                setMediaError(false)
              })
              .catch(() => setMediaError(true))
              .finally(() => setMediaLoading(false))
          } else {
            setMediaLoading(false)
          }
          setReviewsLoading(true)
          setReviewsError(false)
          if (data.gestionnaire === true) {
            void api
              .get<{ items: ManagedReview[] }>('/api/carte/avis', { params: { centre: centreId } })
              .then(({ data: reviewData }) => {
                setReviews(Array.isArray(reviewData?.items) ? reviewData.items : [])
                setReviewsError(false)
              })
              .catch(() => setReviewsError(true))
              .finally(() => setReviewsLoading(false))
          } else {
            setReviewsLoading(false)
          }
        }
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoadingMon(false))
  }, [])

  const loadStats = useCallback(() => {
    api
      .get<{
        total?: number
        dernierSync?: string | null
      }>('/api/carte/stats')
      .then(({ data }) => {
        setStatsTotal(data.total ?? null)
        setLastSync(data.dernierSync ?? null)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!mounted) return
    if (!isAuthenticated) {
      router.replace('/login')
      return
    }
    if (!canAccess) {
      router.replace(destinationForUser(user ?? {}))
      return
    }
    void loadMonEtablissement()
    void loadStats()
  }, [mounted, isAuthenticated, canAccess, loadMonEtablissement, loadStats, router, user])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const updateFromHash = () => {
      const value = window.location.hash.replace(/^#/, '') as DashboardSectionId
      if (DASHBOARD_SECTION_IDS.includes(value)) {
        setActiveSection(value)
      }
    }
    updateFromHash()
    window.addEventListener('hashchange', updateFromHash)
    return () => window.removeEventListener('hashchange', updateFromHash)
  }, [])

  const selectDashboardSection = useCallback((section: DashboardSectionId) => {
    setActiveSection(section)
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${section}`)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [])

  const handleLogout = useCallback(async () => {
    await logout()
    router.replace('/login')
  }, [logout, router])

  /* Recherche (réclamation) */
  const runSearch = useCallback(async () => {
    const q = searchQuery.trim()
    if (q.length < 2) return
    setSearching(true)
    try {
      const { data } = await api.get<CentreLite[]>('/api/carte/etablissements', {
        params: { q, limit: 50 },
      })
      setResults(Array.isArray(data) ? data : [])
    } catch {
      setResults([])
      toast.error(t('etablissement.loadError'))
    } finally {
      setSearching(false)
    }
  }, [searchQuery, t, toast])

  const claim = useCallback(
    async (centreId: number) => {
      setClaiming(true)
      setClaimedId(centreId)
      const isOther = mon?.centre != null && mon.centre.id !== centreId
      try {
        const { data } = await api.post<{ centre: CentreLite; role: string }>('/api/carte/revendiquer', {
          centre: centreId,
          force: isOther,
        })
        setMon({ centre: data.centre, role: data.role, via: 'equipe', statut: 'ACTIF' })
        void loadMonEtablissement()
        toast.success(t('etablissement.claimedToast'))
        setResults([])
        setSearchQuery('')
        void loadStats()
      } catch (error: any) {
        const status = error.response?.status
        const message = apiErrorMessage(error, '')
        if (status === 409) {
          toast.error(message || t('etablissement.switchNote'))
        } else if (message) {
          toast.error(message)
        } else {
          toast.error(t('etablissement.loadError'))
        }
      } finally {
        setClaiming(false)
        setClaimedId(null)
      }
    },
    [mon, t, toast, loadStats, loadMonEtablissement],
  )

  /* Équipe */
  const addMember = useCallback(async () => {
    const email = memberEmail.trim()
    if (!email || addingMember) return
    setAddingMember(true)
    try {
      await api.post('/api/carte/equipes', { centre: mon?.centre?.id, email, role: memberRole })
      setMemberEmail('')
      const { data } = await api.get<{ members: EquipeMembre[] }>('/api/carte/equipes', {
        params: { centre: mon?.centre?.id },
      })
      setEquipe(data.members)
      setTeamError(false)
      toast.success(t('etablissement.teamAdded'))
    } catch (error: any) {
      const status = error.response?.status
      toast.error(
        status === 404
          ? t('etablissement.teamUserNotFound')
          : status === 409
            ? t('etablissement.teamAlreadyMember')
            : apiErrorMessage(error, t('etablissement.teamAddFailed')),
      )
    } finally {
      setAddingMember(false)
    }
  }, [memberEmail, memberRole, addingMember, mon, t, toast])

  const updateMemberRole = useCallback(
    async (member: EquipeMembre, role: string) => {
      try {
        await api.patch(`/api/carte/equipes/${member.id}`, { role })
        setEquipe((current) => current.map((m) => (m.id === member.id ? { ...m, role } : m)))
        setTeamError(false)
      } catch (error: any) {
        toast.error(apiErrorMessage(error, t('etablissement.teamUpdateFailed')))
      }
    },
    [t, toast],
  )

  const updateMemberStatus = useCallback(
    async (member: EquipeMembre, statut: string) => {
      try {
        const { data } = await api.patch<{ member: EquipeMembre }>(`/api/carte/equipes/${member.id}`, { statut })
        setEquipe((current) =>
          current.map((item) => (item.id === member.id ? { ...item, ...(data.member ?? { statut }) } : item)),
        )
        setTeamError(false)
      } catch (error: any) {
        toast.error(apiErrorMessage(error, t('etablissement.teamUpdateFailed')))
      }
    },
    [t, toast],
  )

  const removeMember = useCallback(
    async (member: EquipeMembre) => {
      try {
        await api.delete(`/api/carte/equipes/${member.id}`)
        setEquipe((current) => current.filter((m) => m.id !== member.id))
        setTeamError(false)
      } catch (error: any) {
        toast.error(apiErrorMessage(error, t('etablissement.teamRemoveFailed')))
      }
    },
    [t, toast],
  )

  /* Synchronisation (admin) */
  const runSync = useCallback(async () => {
    setSyncing(true)
    try {
      const { data } = await api.post<SyncStats>('/api/carte/sync')
      if (data.configured) {
        toast.success(t('etablissement.syncResult', { created: data.created ?? 0, updated: data.updated ?? 0 }))
        void loadStats()
        void loadMonEtablissement()
      } else {
        toast.info(data.error || t('etablissement.syncDisabled'))
      }
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('etablissement.syncFailed')))
    } finally {
      setSyncing(false)
    }
  }, [loadMonEtablissement, loadStats, t, toast])

  const uploadMedia = useCallback(async (file: File, silent = false): Promise<ManagedMedia | null> => {
    const centreId = mon?.centre?.id
    if (!centreId) {
      // Silencieux avant : un membre du personnel n'a pas d'établissement
      // rattaché, le clic ne faisait rien et aucun message n'expliquait pourquoi.
      toast.error(t('etablissement.mediaNoEstablishment'))
      return null
    }

    const allowed = new Set([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'video/mp4',
      'video/webm',
      'video/quicktime',
    ])
    const isVideo = file.type.startsWith('video/')
    // Aligné au backend (/api/carte/medias) : 10 Mo pour images comme vidéos.
    const maxBytes = 10 * 1024 * 1024
    if (!allowed.has(file.type)) {
      toast.error(t('etablissement.mediaFormatInvalid'))
      return null
    }
    if (file.size > maxBytes) {
      toast.error(isVideo ? t('etablissement.mediaVideoTooLarge') : t('etablissement.mediaImageTooLarge'))
      return null
    }

    setUploadingMedia(true)
    try {
      const form = new FormData()
      form.append('file', file)
      // Champ multipart : lu depuis le corps de la requête par le chemin
      // administrateur. Ignoré pour les autres rôles, que le backend résout
      // via l'équipe ou le rattachement du personnel de santé.
      form.append('centre', String(centreId))
      const { data } = await api.post<{ media: ManagedMedia }>('/api/carte/medias', form)
      setMedia((current) => [data.media, ...current])
      setMon((current) =>
        current?.centre
          ? { ...current, centre: { ...current.centre, images: [data.media, ...(current.centre.images ?? [])] } }
          : current,
      )
      setMediaError(false)
      // En lot, le bilan global remplace un toast par fichier.
      if (!silent) toast.success(t('etablissement.mediaAdded'))
      return data.media
    } catch (error: any) {
      toast.error(mediaErrorMessage(error, t('etablissement.mediaAddFailed')))
      return null
    } finally {
      setUploadingMedia(false)
    }
  }, [mon, t, toast])

  /**
   * Import de plusieurs médias en une fois (sélection multiple ou
   * glisser-déposer). Les fichiers partent en série : un lot de dix photos
   * de 8 Mo saturerait une requête parallèle, et l'utilisateur verrait
   * toutes les requêtes échouer ensemble.
   *
   * Bilan explicite à la fin - un import partiel doit être annoncé, pas
   * silencieusement tronqué.
   */
  const importMedias = useCallback(
    async (files: File[] | FileList | null): Promise<void> => {
      const liste = Array.from(files ?? [])
      if (liste.length === 0) return

      const centreId = mon?.centre?.id
      if (!centreId) {
        toast.error(t('etablissement.mediaNoEstablishment'))
        return
      }

      const ajoutes: ManagedMedia[] = []
      let refuses = 0

      // Maintient le bouton en état « en cours » sur toute la durée du lot,
      // sans dépendre du compteur par fichier.
      setBatchImport(true)
      try {
        for (const file of liste) {
          const media = await uploadMedia(file, true)
          if (media) ajoutes.push(media)
          else refuses += 1
        }
      } finally {
        setBatchImport(false)
      }

      if (ajoutes.length > 0 && refuses === 0) {
        toast.success(t('etablissement.mediaImportOk', { count: ajoutes.length }))
      } else if (ajoutes.length > 0) {
        toast.error(t('etablissement.mediaImportPartiel', { ok: ajoutes.length, ko: refuses }))
      } else {
        toast.error(t('etablissement.mediaImportEchec', { count: refuses }))
      }
    },
    [mon, t, toast, uploadMedia],
  )

  const [togglingMediaId, setTogglingMediaId] = useState<number | null>(null)

  const toggleMediaVisibility = useCallback(async (item: ManagedMedia, isPublic: boolean) => {
    setTogglingMediaId(item.id)
    try {
      const { data } = await api.patch<{ media: ManagedMedia }>(`/api/carte/medias/${item.id}/visibilite`, { isPublic })
      const next = data.media ?? { ...item, isPublic }
      setMedia((current) => current.map((mediaItem) => (mediaItem.id === item.id ? { ...mediaItem, ...next } : mediaItem)))
      setMon((current) =>
        current?.centre
          ? { ...current, centre: { ...current.centre, images: (current.centre.images ?? []).map((image: any) => (image.id === item.id ? { ...image, ...next } : image)) } }
          : current,
      )
      toast.success(isPublic ? t('etablissement.mediaVisible') : t('etablissement.mediaHidden'))
    } catch {
      toast.error(t('etablissement.mediaVisibilityFailed'))
    } finally {
      setTogglingMediaId(null)
    }
  }, [t, toast])

  const deleteMedia = useCallback(async (item: ManagedMedia) => {
    try {
      await api.delete(`/api/carte/medias/${item.id}`)
      setMedia((current) => current.filter((mediaItem) => mediaItem.id !== item.id))
      setMon((current) =>
        current?.centre
          ? {
              ...current,
              centre: {
                ...current.centre,
                imageUrl: current.centre.imageUrl === item.contentUrl ? null : current.centre.imageUrl,
                logoUrl: current.centre.logoUrl === item.contentUrl ? null : current.centre.logoUrl,
                images: (current.centre.images ?? []).filter((image) => image.id !== item.id),
              },
            }
          : current,
      )
      toast.success(t('etablissement.mediaDeleted'))
    } catch {
      toast.error(t('etablissement.mediaDeleteFailed'))
    }
  }, [t, toast])

  const setCoverMedia = useCallback(async (item: ManagedMedia | null): Promise<boolean> => {
    if (!mon?.centre?.id || settingCover) return false
    setSettingCover(true)
    try {
      const { data } = await api.patch<{ centre: FicheCentre }>('/api/carte/mon-etablissement', {
        imageUrl: item?.contentUrl ?? null,
      })
      setMon((current) => (current ? { ...current, centre: data.centre } : current))
      toast.success(t(item ? 'etablissement.coverSelected' : 'etablissement.coverRemoved'))
      return true
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('etablissement.coverSaveFailed')))
      return false
    } finally {
      setSettingCover(false)
    }
  }, [mon, settingCover, t, toast])

  const setLogoUrl = useCallback(async (logoUrl: string | null): Promise<boolean> => {
    if (!mon?.centre?.id) return false
    try {
      const { data } = await api.patch<{ centre: FicheCentre }>('/api/carte/mon-etablissement', { logoUrl })
      setMon(current => current ? { ...current, centre: data.centre } : current)
      toast.success(t('etablissement.logoSaved'))
      return true
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('etablissement.logoSaveFailed')))
      return false
    }
  }, [mon, t, toast])

  const patchCentre = useCallback(async (payload: Record<string, unknown>, onError?: (message: string) => void): Promise<FicheCentre | null> => {
    if (!mon?.centre?.id) return null
    try {
      const { data } = await api.patch<{ centre: FicheCentre }>('/api/carte/mon-etablissement', payload)
      setMon(current => (current ? { ...current, centre: data.centre } : current))
      return data.centre
    } catch (error) {
      const message = apiErrorMessage(error, t('etablissement.stampSaveFailed'))
      onError?.(message)
      return null
    }
  }, [mon?.centre?.id, t])

  const moderateReview = useCallback(async (review: ManagedReview, statut: 'PUBLIE' | 'REJETE') => {
    setModeratingReview(review.id)
    try {
      const { data } = await api.patch<{ avis: ManagedReview }>(`/api/carte/avis/${review.id}`, {
        statut,
        raison: statut === 'REJETE' ? t('etablissement.reviewHiddenReason') : null,
      })
      setReviews((current) => current.map((item) => item.id === review.id ? data.avis : item))
      toast.success(statut === 'PUBLIE' ? t('etablissement.reviewsPublished') : t('etablissement.reviewsHidden'))
      void loadMonEtablissement()
    } catch {
      toast.error(t('etablissement.reviewsModerationFailed'))
    } finally {
      setModeratingReview(null)
    }
  }, [loadMonEtablissement, t, toast])

  const reloadData = useCallback(() => {
    if (!mon?.centre) {
      setLoadError(false)
      setLoadingMon(true)
    }
    void loadMonEtablissement()
    void loadStats()
    void mutateDashboard()
  }, [loadMonEtablissement, loadStats, mutateDashboard, mon?.centre])

  const handleFicheSaved = useCallback((centre: FicheCentre) => {
    setMon((current) => (current ? { ...current, centre } : current))
    void mutateDashboard()
  }, [mutateDashboard])

  /* Rendu de garde */
  if (!mounted) {
    return (
      <MinimalShell>
        <div className="flex items-center justify-center gap-2 py-24 text-sm font-semibold text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin" />
          {t('etablissement.loading')}
        </div>
      </MinimalShell>
    )
  }

  if (!isAuthenticated) {
    return (
      <MinimalShell>
        <GuardCard
          title={t('etablissement.accessDenied')}
          primary={{ href: '/login', label: t('etablissement.loginCta'), icon: LogIn }}
          secondary={{ href: '/register', label: t('etablissement.createCta'), icon: UserPlus }}
        />
      </MinimalShell>
    )
  }

  if (!canAccess) {
    return (
      <MinimalShell>
        <GuardCard
          title={t('etablissement.accessDenied')}
          primary={{ href: '/register', label: t('etablissement.createCta'), icon: UserPlus }}
        />
      </MinimalShell>
    )
  }

  return (
    <div
      className="dashboard-theme etablissement-dashboard overflow-x-clip"
      style={{ ['--accent' as never]: accent }}
      data-surface={prefs.surface}
      data-anim={prefs.animations ? 'on' : 'off'}
    >
      <div className="relative min-h-[calc(100dvh-76px)] w-full overflow-x-clip bg-[var(--dashboard-bg)] xl:min-h-[calc(100dvh-96px)]">
        <div className="relative flex w-full items-start gap-6 py-4 sm:py-6 xl:py-8">
          <EtablissementSidebar
            sections={mon?.centre ? sectionsAutorisees : []}
            activeSection={mon?.centre ? sectionAutorisee : 'dashboard-overview'}
            onSelect={selectDashboardSection}
            centreName={mon?.centre?.nom ?? user?.etablissementNom ?? ''}
            centreVerified={mon?.centre?.verificationStatut === 'VERIFIE'}
            userName={`${user?.prenom ?? ''} ${user?.nom ?? ''}`.replace(/\s+/g, ' ').trim()}
            userEmail={user?.email ?? ''}
            userPhoto={user?.photoProfil}
            isAdmin={isAdmin}
            onLogout={() => void handleLogout()}
          />
          <div className="min-w-0 flex-1">
          {/* En-tête */}
          <DashboardHeader
            accent={accent}
            mon={mon}
            userNom={user?.etablissementNom}
            accountName={`${user?.prenom ?? ''} ${user?.nom ?? ''}`.replace(/\s+/g, ' ').trim()}
            accountEmail={user?.email}
            accountPhoto={user?.photoProfil}
            statsTotal={statsTotal}
            lastSync={lastSync}
            loadingMon={loadingMon}
            syncing={syncing}
            isAdmin={isAdmin}
            onRefresh={reloadData}
            onSync={runSync}
            onEditCover={() => setActiveSection('dashboard-fiche')}
            onLogout={() => void handleLogout()}
            prefs={prefs}
          />

          {/* Chargement / erreur */}
          {loadError && mon?.centre && (
            <div role="alert" className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1">{t('etablissement.loadError')}</span>
              <button
                type="button"
                onClick={reloadData}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-800 dark:bg-transparent dark:text-red-200 dark:hover:bg-red-950/50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t('common.boundaryRetry')}
              </button>
            </div>
          )}

          {loadingMon ? (
            <div className="mt-6 flex items-center justify-center gap-2 rounded-2xl border border-white/60 bg-white/70 py-16 text-sm font-semibold text-slate-400 dark:border-white/10 dark:bg-slate-900/70">
              <Loader2 className="h-5 w-5 animate-spin" />
              {t('etablissement.loading')}
            </div>
          ) : loadError && !mon?.centre ? (
            <div role="alert" className="mt-6 flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-slate-900">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300">
                <AlertCircle className="h-6 w-6" />
              </span>
              <div className="max-w-md">
                <p className="text-base font-semibold text-[#0F2C52] dark:text-white">{t('common.boundaryPageTitle')}</p>
                <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{t('etablissement.loadError')}</p>
              </div>
              <button
                type="button"
                onClick={reloadData}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0F2C52] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1E3A5F]"
              >
                <RefreshCw className="h-4 w-4" />
                {t('common.boundaryRetry')}
              </button>
            </div>
          ) : !mon?.centre ? (
            <ClaimWizard
              accent={accent}
              searchQuery={searchQuery}
              onSearchQuery={setSearchQuery}
              searching={searching}
              onSearch={runSearch}
              results={results}
              claiming={claiming}
              claimedId={claimedId}
              onClaim={claim}
              isManager={Boolean(mon?.centre)}
            />
          ) : (
            <>
              <div className="lg:hidden">
                <DashboardSectionNav
                  activeSection={sectionAutorisee}
                  onSelect={selectDashboardSection}
                  sections={sectionsAutorisees}
                />
              </div>
              <PanelErrorBoundary key={sectionAutorisee}>
              <DashboardWorkspace
                activeSection={sectionAutorisee}
                compact={prefs.compact}
                dashboard={dashboard}
                dashboardError={Boolean(dashboardError)}
                dashboardLoading={dashboardLoading}
                dashboardValidating={dashboardValidating}
                onRetryDashboard={() => { void mutateDashboard() }}
                prefs={prefs}
                mon={mon}
                accent={accent}
                reviews={reviews}
                equipe={equipe}
                media={media}
                canManageEtablissement={canManageEtablissement}
                memberEmail={memberEmail}
                setMemberEmail={setMemberEmail}
                memberRole={memberRole}
                setMemberRole={setMemberRole}
                addMember={addMember}
                addingMember={addingMember}
                updateMemberRole={updateMemberRole}
                updateMemberStatus={updateMemberStatus}
                removeMember={removeMember}
                teamLoading={teamLoading}
                teamError={teamError}
                mediaLoading={mediaLoading}
                mediaError={mediaError}
                reviewsLoading={reviewsLoading}
                reviewsError={reviewsError}
                reloadData={reloadData}
                uploadingMedia={mediaBusy}
                uploadMedia={uploadMedia}
                importMedias={importMedias}
                deleteMedia={deleteMedia}
                toggleMediaVisibility={toggleMediaVisibility}
                togglingMediaId={togglingMediaId}
                canManageMedia={canManageMedia}
                coverUrl={mon.centre.imageUrl ?? null}
                settingCover={settingCover}
                setCoverMedia={setCoverMedia}
                moderatingReview={moderatingReview}
                moderateReview={moderateReview}
                canModerateReviews={isAdmin}
                applyPrefs={applyPrefs}
                resetPrefs={resetPrefs}
                setLogoUrl={setLogoUrl}
                patchCentre={patchCentre}
                handleFicheSaved={handleFicheSaved}
              />
              </PanelErrorBoundary>
              <StoriesDashboardWidget />
            </>
          )}
          </div>
        </div>
      </div>
    </div>
  )
}

function DashboardWorkspace({
  activeSection,
  compact,
  dashboard,
  dashboardError,
  dashboardLoading,
  dashboardValidating,
  onRetryDashboard,
  prefs,
  mon,
  accent,
  reviews,
  equipe,
  media,
  canManageEtablissement,
  memberEmail,
  setMemberEmail,
  memberRole,
  setMemberRole,
  addMember,
  addingMember,
  updateMemberRole,
  updateMemberStatus,
  removeMember,
  teamLoading,
  teamError,
  mediaLoading,
  mediaError,
  reviewsLoading,
  reviewsError,
  reloadData,
  uploadingMedia,
  uploadMedia,
  importMedias,
  deleteMedia,
  toggleMediaVisibility,
  togglingMediaId,
  canManageMedia,
  coverUrl,
  settingCover,
  setCoverMedia,
  moderatingReview,
  moderateReview,
  canModerateReviews,
  applyPrefs,
  resetPrefs,
  setLogoUrl,
  patchCentre,
  handleFicheSaved,
}: {
  activeSection: DashboardSectionId
  compact: boolean
  dashboard: DashboardData | null
  dashboardError: boolean
  dashboardLoading: boolean
  dashboardValidating: boolean
  onRetryDashboard: () => void
  prefs: Prefs
  mon: MonEtablissement & { centre: FicheCentre }
  accent: string
  reviews: ManagedReview[]
  equipe: EquipeMembre[]
  media: ManagedMedia[]
  // Droits de gestion (fiche, équipe, préférences) - distincts du droit de
  // contribution à la galerie.
  canManageEtablissement: boolean
  memberEmail: string
  setMemberEmail: (value: string) => void
  memberRole: string
  setMemberRole: (value: string) => void
  addMember: () => void
  addingMember: boolean
  updateMemberRole: (member: EquipeMembre, role: string) => void
  updateMemberStatus: (member: EquipeMembre, statut: string) => void
  removeMember: (member: EquipeMembre) => void
  teamLoading: boolean
  teamError: boolean
  mediaLoading: boolean
  mediaError: boolean
  reviewsLoading: boolean
  reviewsError: boolean
  reloadData: () => void
  uploadingMedia: boolean
  uploadMedia: (file: File) => Promise<ManagedMedia | null>
  importMedias: (files: File[] | FileList | null) => Promise<void>
  deleteMedia: (item: ManagedMedia) => void
  toggleMediaVisibility: (item: ManagedMedia, isPublic: boolean) => void
  togglingMediaId: number | null
  canManageMedia: boolean
  coverUrl: string | null
  settingCover: boolean
  setCoverMedia: (item: ManagedMedia | null) => Promise<boolean>
  moderatingReview: number | null
  moderateReview: (review: ManagedReview, statut: 'PUBLIE' | 'REJETE') => void
  canModerateReviews: boolean
  applyPrefs: (prefs: Prefs) => void
  resetPrefs: () => void
  setLogoUrl: (url: string | null) => Promise<boolean>
  patchCentre: (payload: Record<string, unknown>, onError?: (message: string) => void) => Promise<FicheCentre | null>
  handleFicheSaved: (centre: FicheCentre) => void
}) {
  const { t } = useTranslation()
  const panelClass = compact ? 'dashboard-workspace mt-4' : 'dashboard-workspace mt-4'
  const panelProps = {
    role: 'tabpanel' as const,
    'aria-labelledby': `dashboard-tab-${activeSection}`,
    className: 'dashboard-section',
  }

  switch (activeSection) {
    case 'dashboard-fiche':
      return (
        <div className={panelClass}>
          <div id="dashboard-fiche" {...panelProps}>
            <FichePanel centre={mon.centre} accent={accent} onSaved={handleFicheSaved} readOnly={!canManageEtablissement} />
          </div>
        </div>
      )
    case 'dashboard-team':
      return (
        <div className={panelClass}>
          <div id="dashboard-team" {...panelProps}>
            <TeamPanel
              equipe={equipe}
              memberEmail={memberEmail}
              setMemberEmail={setMemberEmail}
              memberRole={memberRole}
              setMemberRole={setMemberRole}
              onAdd={addMember}
              adding={addingMember}
              onRoleChange={updateMemberRole}
              onStatusChange={updateMemberStatus}
              onRemove={removeMember}
              loading={teamLoading}
              error={teamError}
              onRetry={reloadData}
              compact={compact}
            />
          </div>
        </div>
      )
    case 'dashboard-affiliations':
      return (
        <div className={panelClass}>
          <div id="dashboard-affiliations" {...panelProps}>
            <AffiliationsPanel centreId={mon.centre.id} />
          </div>
        </div>
      )
    case 'dashboard-personnel':
      return (
        <div className={panelClass}>
          <div id="dashboard-personnel" {...panelProps}>
            <PersonnelValidationPanel centreId={mon.centre.id} />
          </div>
        </div>
      )
    case 'dashboard-media':
      return (
        <div className={panelClass}>
          <div id="dashboard-media" {...panelProps}>
            <MediaPanel
              items={media}
              uploading={uploadingMedia}
              loading={mediaLoading}
              error={mediaError}
              onRetry={reloadData}
              onImport={importMedias}
              onDelete={deleteMedia}
              onToggleVisibility={toggleMediaVisibility}
              togglingId={togglingMediaId}
              canManageMedia={canManageMedia}
              coverUrl={coverUrl}
              settingCover={settingCover}
              onSetCover={setCoverMedia}
            />
          </div>
        </div>
      )
    case 'dashboard-reviews':
      return (
        <div className={panelClass}>
          <div id="dashboard-reviews" {...panelProps}>
            <ReviewsPanel
              items={reviews}
              moderatingId={moderatingReview}
              loading={reviewsLoading}
              error={reviewsError}
              onRetry={reloadData}
              onModerate={moderateReview}
              canModerate={canModerateReviews}
            />
          </div>
        </div>
      )
    case 'dashboard-visiting-hours':
      return (
        <div className={panelClass}>
          <div id="dashboard-visiting-hours" {...panelProps}>
            <EstablishmentVisitingPanel centreId={mon.centre.id} />
          </div>
        </div>
      )
    case 'dashboard-analytics':
      return (
        <div className={panelClass}>
          <div id="dashboard-analytics" {...panelProps}>
            <AnalyticsPanel centreId={mon.centre.id} accent={accent} />
          </div>
        </div>
      )
    case 'dashboard-settings':
      return (
        <div className={panelClass}>
          <div id="dashboard-settings" {...panelProps}>
            <Link href="/espace-etablissement/parametres/discussions" className="mb-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-white/70 p-4 transition hover:border-mint-500 dark:border-slate-700 dark:bg-slate-900/40">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mint-100 text-mint-700"><MessageCircle className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200">{t('messaging.settings.title')}</span>
                <span className="block text-xs text-slate-400">{t('messaging.settings.subtitle')}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </Link>
            <PersonalizationPanel
              key={`${mon.centre.id}:${mon.centre.logoUrl ?? ''}`}
              prefs={prefs}
              onChange={applyPrefs}
              onReset={resetPrefs}
              accent={accent}
              centre={mon.centre}
              media={media}
              onSetCover={setCoverMedia}
              onSetLogo={setLogoUrl}
              onPatchCentre={patchCentre}
              onUploadImage={uploadMedia}
              uploadingMedia={uploadingMedia}
              settingCover={settingCover}
              canManageBranding={canManageEtablissement}
            />
          </div>
        </div>
      )
    case 'dashboard-overview':
    default:
      return (
        <div className={`${panelClass} space-y-4`}>
          <div id="dashboard-overview" {...panelProps}>
            <PanelErrorBoundary>
              {dashboardError && !dashboard ? (
                <div className="dashboard-panel rounded-xl border p-4">
                  <PanelState kind="error" onRetry={onRetryDashboard} />
                </div>
              ) : (
                <>
                  {dashboardError ? (
                    <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">{t('etablissement.dashboardStale')}</span>
                      <button
                        type="button"
                        onClick={onRetryDashboard}
                        disabled={dashboardValidating}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-amber-500/40 dark:hover:bg-amber-500/15"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${dashboardValidating ? 'animate-spin' : ''}`} aria-hidden="true" />
                        {t('etablissement.retry')}
                      </button>
                    </div>
                  ) : null}
                  <KpiBand dashboard={dashboard} centre={mon.centre} loading={dashboardLoading && !dashboard} />
                </>
              )}
            </PanelErrorBoundary>
          </div>
          <div className="dashboard-section grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
            <PanelErrorBoundary>
              <StatsSosWidget dashboard={dashboard} prefs={prefs} loading={dashboardLoading} onRetry={onRetryDashboard} />
            </PanelErrorBoundary>
            <PanelErrorBoundary>
              <StatsAvisWidget dashboard={dashboard} reviews={reviews} loading={dashboardLoading} onRetry={onRetryDashboard} />
            </PanelErrorBoundary>
            <PanelErrorBoundary>
              <StatsEquipeWidget dashboard={dashboard} equipe={equipe} loading={dashboardLoading} onRetry={onRetryDashboard} />
            </PanelErrorBoundary>
          </div>
          <div className="dashboard-section">
            <PanelErrorBoundary>
              <RemindersCard />
            </PanelErrorBoundary>
          </div>
          <div className="dashboard-section">
            <PanelErrorBoundary>
              <LaboratoirePanel centreId={mon.centre.id} />
            </PanelErrorBoundary>
          </div>
          <div className="dashboard-section">
            <PanelErrorBoundary>
              <SosStatsPanel centreId={mon.centre.id} />
            </PanelErrorBoundary>
          </div>
          <div className="dashboard-section">
            <PanelErrorBoundary>
              <SosAlertesPanel centreId={mon.centre.id} />
            </PanelErrorBoundary>
          </div>
        </div>
      )
  }
}

function syncLabelIcon(syncing: boolean) {
  return syncing ? Loader2 : RefreshCw
}

function EtablissementSidebar({
  sections,
  activeSection,
  onSelect,
  centreName,
  centreVerified,
  userName,
  userEmail,
  userPhoto,
  isAdmin,
  onLogout,
}: {
  sections: DashboardSectionId[]
  activeSection: DashboardSectionId
  onSelect: (section: DashboardSectionId) => void
  centreName: string
  centreVerified: boolean
  userName: string
  userEmail: string
  userPhoto?: string | null
  isAdmin: boolean
  onLogout: () => void
}) {
  const { t } = useTranslation()
  const items = DASHBOARD_SECTION_META.filter((item) => sections.includes(item.id))

  return (
    <aside className="sticky top-4 hidden h-[calc(100dvh_-_2rem)] w-[268px] shrink-0 flex-col overflow-hidden rounded-2xl bg-[#0B1A33] lg:flex">
      <div className="border-b border-white/10 px-4 py-5">
        <Link
          href="/espace-etablissement"
          className="inline-flex items-center transition hover:opacity-85"
          aria-label={t('etablissement.title')}
        >
          <BrandLogo size="sm" priority variant="on-dark" />
        </Link>
        <p className="mt-4 text-[11px] font-medium text-white/45">{t('etablissement.title')}</p>
        <div className="mt-0.5 flex items-center gap-1.5">
          <p className="min-w-0 truncate text-[13px] font-semibold text-white/90" title={centreName}>
            {centreName || t('etablissement.subtitle')}
          </p>
          {centreVerified ? (
            <BadgeCheck
              className="h-4 w-4 shrink-0 text-mint-300"
              aria-label={t('etablissement.verificationOk')}
            />
          ) : null}
        </div>
        <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-mint-300/25 bg-mint-400/10 px-2 py-0.5 text-[11px] font-semibold text-mint-200">
          <UserCog className="h-3 w-3" aria-hidden="true" />
          {isAdmin ? t('etablissement.sidebarAdmin') : t('etablissement.sidebarManager')}
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label={t('etablissement.dashboardNavigation')}>
        {items.length > 0 ? (
          <>
            <p className="mb-2 px-3 text-[11px] font-medium text-white/40">
              {t('etablissement.sidebarNavigation')}
            </p>
            <div className="space-y-0.5">
              {items.map(({ id, labelKey, icon: Icon }) => {
                const active = activeSection === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelect(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`group relative flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-[13px] font-medium transition ${
                      active
                        ? 'bg-white/10 text-white'
                        : 'text-white/60 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {active ? (
                      <span
                        className="absolute bottom-2 left-0 top-2 w-[4px] rounded-r-full bg-mint-300"
                        aria-hidden="true"
                      />
                    ) : null}
                    <Icon
                      className={`h-[16px] w-[16px] shrink-0 ${active ? 'text-mint-300' : 'text-white/45 group-hover:text-white/80'}`}
                      strokeWidth={active ? 2.2 : 1.9}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{t(labelKey)}</span>
                  </button>
                )
              })}
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-3 text-xs leading-relaxed text-white/55">
            {t('etablissement.sidebarClaimHint')}
          </div>
        )}

        <div className="mt-5 border-t border-white/10 pt-4">
          <p className="mb-2 px-3 text-[11px] font-medium text-white/40">
            {t('etablissement.sidebarQuickLinks')}
          </p>
          <div className="space-y-0.5">
            <Link
              href="/espace-etablissement/verification"
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              <BadgeCheck className="h-4 w-4 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate">{t('verification.nav.etablissement')}</span>
            </Link>
            <Link
              href="/espace-etablissement/verification-personnel"
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              <UserCheck className="h-4 w-4 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate">{t('personnelVerification.nav.manager')}</span>
            </Link>
            <Link
              href="/espace-etablissement/consultations"
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Stethoscope className="h-4 w-4 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate">{t('consultationFlow.nav.manager')}</span>
            </Link>
            <Link
              href="/espace-etablissement/hospitalisations"
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              <BedDouble className="h-4 w-4 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate">{t('hospitalisations.nav.etablissement')}</span>
            </Link>
            <Link
              href="/espace-etablissement/tarifs"
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Stethoscope className="h-4 w-4 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate">{t('teleconsultation.nav.etablissement')}</span>
            </Link>
            <Link
              href="/espace-etablissement/finances"
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Wallet className="h-4 w-4 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate">{t('teleconsultation.wallet.title')}</span>
            </Link>
            <Link
              href="/carte"
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              <MapPin className="h-4 w-4 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate">{t('etablissement.sidebarMap')}</span>
            </Link>
            <Link
              href="/personnels"
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Users className="h-4 w-4 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate">{t('etablissement.sidebarDirectory')}</span>
            </Link>
            <Link
              href="/"
              className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Globe className="h-4 w-4 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate">{t('etablissement.sidebarPublicSite')}</span>
            </Link>
          </div>
        </div>
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.06] p-3">
          <div className="flex items-center gap-2.5">
            <UserAvatar name={userName} photo={userPhoto} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-white">
                {userName || t('etablissement.sidebarAccount')}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-white/45">
                {userEmail || t('etablissement.sidebarAccount')}
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/45 transition hover:bg-white/10 hover:text-white"
              aria-label={t('etablissement.logout')}
              title={t('etablissement.logout')}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  )
}

function DashboardSectionNav({
  activeSection,
  onSelect,
  sections,
}: {
  activeSection: DashboardSectionId
  onSelect: (section: DashboardSectionId) => void
  // Liste filtrée par le backend : proposer un panneau interdit ne peut que
  // produire une erreur 403 et décrédibiliser l'interface.
  sections: DashboardSectionId[]
}) {
  const { t } = useTranslation()
  const items = DASHBOARD_SECTION_META.filter((item) => sections.includes(item.id))

  const moveFocus = (currentId: DashboardSectionId, direction: 'next' | 'previous' | 'first' | 'last') => {
    const index = items.findIndex((item) => item.id === currentId)
    const nextIndex =
      direction === 'first'
        ? 0
        : direction === 'last'
          ? items.length - 1
          : direction === 'next'
            ? (index + 1) % items.length
            : (index - 1 + items.length) % items.length
    const next = items[nextIndex]?.id as DashboardSectionId | undefined
    if (!next) return
    onSelect(next)
    document.getElementById(`dashboard-tab-${next}`)?.focus()
  }

  return (
    <nav
      className="dashboard-section-nav"
      aria-label={t('etablissement.dashboardNavigation')}
      role="tablist"
    >
      <div className="dashboard-section-nav__scroll">
        {items.map(({ id, labelKey, icon: Icon }) => (
          <a
            key={id}
            id={`dashboard-tab-${id}`}
            href={`#${id}`}
            onClick={(event) => {
              event.preventDefault()
              onSelect(id)
            }}
            onKeyDown={(event) => {
              const currentId = id
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault()
                moveFocus(currentId, 'next')
              } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault()
                moveFocus(currentId, 'previous')
              } else if (event.key === 'Home') {
                event.preventDefault()
                moveFocus(currentId, 'first')
              } else if (event.key === 'End') {
                event.preventDefault()
                moveFocus(currentId, 'last')
              }
            }}
            role="tab"
            aria-selected={activeSection === id}
            aria-controls={id}
            tabIndex={activeSection === id ? 0 : -1}
            className={`dashboard-section-nav__item ${activeSection === id ? 'is-active' : ''}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{t(labelKey)}</span>
          </a>
        ))}
      </div>
    </nav>
  )
}

/*
 * Sous-composants
 */

function MinimalShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[calc(100dvh-76px)] w-full items-center justify-center bg-slate-50 px-4 dark:bg-slate-950 xl:min-h-[calc(100dvh-96px)]">
      <div className="w-full max-w-md">{children}</div>
    </div>
  )
}

function GuardCard({
  title,
  primary,
  secondary,
}: {
  title: string
  primary: { href: string; label: string; icon: React.ComponentType<{ className?: string }> }
  secondary?: { href: string; label: string; icon: React.ComponentType<{ className?: string }> }
}) {
  const Icon = primary.icon
  return (
    <div className="wdg rounded-xl p-8 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF0F7] text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
        <LockKeyhole className="h-6 w-6" />
      </div>
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{title}</h2>
      <div className="mt-6 flex flex-col gap-3">
        <Link
          href={primary.href}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--accent,#10b981)] px-4 text-sm font-semibold text-white transition hover:brightness-105"
        >
          <Icon className="h-4 w-4" />
          {primary.label}
        </Link>
        {secondary && (
          <Link
            href={secondary.href}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
          >
            <secondary.icon className="h-4 w-4" />
            {secondary.label}
          </Link>
        )}
      </div>
    </div>
  )
}

function HeaderChip({
  icon: Icon,
  onClick,
  label,
  disabled,
  spin,
  accent: isAccent,
}: {
  icon: React.ComponentType<{ className?: string }>
  onClick: () => void
  label: string
  disabled?: boolean
  spin?: boolean
  accent?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
        isAccent
          ? 'border-transparent text-white hover:brightness-105'
          : 'border-white/80 bg-white/80 text-slate-700 hover:bg-white dark:border-white/10 dark:bg-slate-950/70 dark:text-slate-200 dark:hover:bg-slate-900'
      }`}
      style={isAccent ? { backgroundColor: 'var(--accent, #10b981)' } : undefined}
    >
      <Icon className={`h-4 w-4 ${spin ? 'animate-spin' : ''}`} />
      {label}
    </button>
  )
}

function FacilityLogo({
  url,
  name,
}: {
  url?: string | null
  name: string
  accent?: string
  className?: string
}) {
  return <EstablishmentLogo src={url} name={name} size="lg" shape="rounded" priority />
}

function DashboardHeader({
  accent,
  mon,
  userNom,
  accountName,
  accountEmail,
  accountPhoto,
  statsTotal,
  lastSync,
  loadingMon,
  syncing,
  isAdmin,
  onRefresh,
  onSync,
  onEditCover,
  onLogout,
  prefs,
}: {
  accent: string
  mon: MonEtablissement | null
  userNom?: string | null
  accountName: string
  accountEmail?: string | null
  accountPhoto?: string | null
  statsTotal: number | null
  lastSync: string | null
  loadingMon: boolean
  syncing: boolean
  isAdmin: boolean
  onRefresh: () => void
  onSync: () => void
  onEditCover: () => void
  onLogout: () => void
  prefs: Prefs
}) {
  const { t, i18n } = useTranslation()
  const greeting = useGreeting()
  const centre = mon?.centre
  const verification = centre?.verificationStatut
  const coverSource = centre?.imageUrl ? (imgUrl(centre.imageUrl) || centre.imageUrl) : null
  const hasCover = prefs.showHeroCover && Boolean(coverSource)

  return (
    <GlassCard as="header" className="relative isolate overflow-hidden p-0">
      {hasCover && coverSource && (
        <div className="relative h-36 w-full overflow-hidden border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900 sm:h-44">
          <img
            src={coverSource}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover"
          />
          <button
            type="button"
            onClick={onEditCover}
            className="absolute bottom-2 right-2 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/80 bg-white/90 px-3 text-[11px] font-semibold text-slate-700 transition hover:bg-white dark:border-white/15 dark:bg-slate-950/80 dark:text-slate-200 dark:hover:bg-slate-900"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            {t('etablissement.editCover')}
          </button>
        </div>
      )}
      <div className="p-4 sm:p-8">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <FacilityLogo
              key={centre?.logoUrl ?? 'facility-logo-fallback'}
              url={centre?.logoUrl}
              name={t('etablissement.currentLogoAlt', { name: centre?.nom || userNom || t('etablissement.subtitle') })}
              accent={accent}
            />
            <div className="min-w-0">
              <p className="text-[12px] font-medium capitalize text-mint-600 dark:text-mint-300">{greeting}</p>
              <h1 className="break-words font-display text-[1.4rem] font-semibold text-slate-900 dark:text-white sm:text-[1.65rem]">
                {centre?.nom || userNom || t('etablissement.subtitle')}
                {verification === 'VERIFIE' ? (
                  <VerifiedMark className="ml-2 inline-block h-[0.85em] w-[0.85em] shrink-0 align-[-0.1em]" />
                ) : null}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {centre?.ville || centre?.region ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <MapPin className="h-3.5 w-3.5" style={{ color: accent }} />
                    {[centre.ville, centre.region].filter(Boolean).join(' · ')}
                  </span>
                ) : null}
                {mon?.role ? (
                  <span className="wdg-chip wdg-chip--slate">{t(`etablissement.${ROLE_LABELS[mon.role] ?? 'roleLecture'}`)}</span>
                ) : null}
                {verification === 'EN_COURS' ? (
                  <span className="wdg-chip wdg-chip--amber">
                    <Clock className="h-3.5 w-3.5" />
                    {t('etablissement.verificationPending')}
                  </span>
                ) : (verification && (
                  <span className="wdg-chip wdg-chip--slate">
                    <Info className="h-3.5 w-3.5" />
                    {t('etablissement.verificationNone')}
                  </span>
                ))}
                {centre?.urgences24h && (
                  <span className="wdg-chip wdg-chip--red">
                    <Siren className="h-3.5 w-3.5" />
                    {t('etablissement.urgencesLabel')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="relative flex flex-wrap items-center gap-2">
            {centre && (
              <Link
                href={`/carte?centre=${centre.id}`}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900"
              >
                <ArrowUpRight className="h-4 w-4" />
                {t('etablissement.fichePublicLink')}
              </Link>
            )}
            {(isAdmin || centre) && (
              <HeaderChip icon={RefreshCw} onClick={onRefresh} label={t('etablissement.refresh')} disabled={loadingMon} />
            )}
            {isAdmin && (
              <HeaderChip
                icon={syncLabelIcon(syncing)}
                onClick={onSync}
                label={syncing ? t('etablissement.syncing') : t('etablissement.syncRun')}
                spin={syncing}
                accent
              />
            )}
            <DashboardProfileMenu
              name={accountName}
              avatarName={accountName}
              email={accountEmail}
              photo={accountPhoto}
              roleLabel={isAdmin ? t('etablissement.sidebarAdmin') : t('etablissement.sidebarManager')}
              profileHref="/espace-etablissement/profil"
              securityHref="/espace-etablissement/securite"
              guideHref="/guide-utilisation"
              onLogout={onLogout}
              tone="sand"
            />
          </div>
        </div>

        {statsTotal != null && (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="wdg-chip wdg-chip--slate">
              <MapPin className="h-3.5 w-3.5" style={{ color: accent }} />
              {statsTotal || 0} {t('etablissement.establishmentCount')}
            </span>
            {lastSync ? (
              <span className="wdg-chip wdg-chip--mint">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t('etablissement.syncLast', { date: new Date(lastSync).toLocaleString(i18n.language) })}
              </span>
            ) : (
              <span className="wdg-chip wdg-chip--slate">
                <Clock className="h-3.5 w-3.5" />
                {t('etablissement.syncNever')}
              </span>
            )}
          </div>
        )}
      </div>
    </GlassCard>
  )
}

/* Bandeau KPI */

function KpiTile({ label, value, caption, loading }: {
  label: string
  value: string | number
  caption?: string
  loading?: boolean
}) {
  return (
    <div className="dashboard-panel flex min-h-28 flex-col justify-between rounded-xl border p-5">
      <p className="text-sm text-[var(--dashboard-text-muted)]">{label}</p>
      <p className="mt-3 font-mono text-3xl font-medium leading-none tabular-nums text-[var(--dashboard-text)]">
        {loading ? '-' : value}
      </p>
      {caption ? <p className="mt-2 text-xs leading-snug text-[var(--dashboard-text-muted)]">{caption}</p> : null}
    </div>
  )
}

function KpiBand({
  dashboard,
  centre,
  loading,
}: {
  dashboard: DashboardData | null
  centre: FicheCentre | null
  loading: boolean
}) {
  const { t } = useTranslation()
  const sos = dashboard?.sos
  const avis = dashboard?.avis
  const medecins = dashboard?.medecins
  const equipe = dashboard?.equipe
  const note = avis?.noteMoyenne
  const count = avis?.totalEnBase
  const completion = ficheCompletionPercent(centre)

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <KpiTile
        label={t('etablissement.sosLabel')}
        value={sos?.total ?? '-'}
        caption={sos?.enCours ? `${sos.enCours} ${t('etablissement.sosEnCours')}` : undefined}
        loading={loading}
      />
      <KpiTile
        label={t('etablissement.avisTitle')}
        value={count ?? '-'}
        caption={note != null ? t('etablissement.avisScoreCaption', { note: Number(note).toFixed(1) }) : undefined}
        loading={loading}
      />
      <KpiTile
        label={t('etablissement.noteLabel')}
        value={note != null ? `${Number(note).toFixed(1)}/5` : '-'}
        caption={t('etablissement.noteCaption')}
        loading={loading}
      />
      <KpiTile
        label={t('etablissement.medecinsTitle')}
        value={medecins?.acceptes ?? '-'}
        caption={medecins?.enAttente ? `${medecins.enAttente} ${t('etablissement.enAttenteLabel').toLowerCase()}` : undefined}
        loading={loading}
      />
      <KpiTile
        label={t('etablissement.equipeTitle')}
        value={equipe?.total ?? '-'}
        caption={t('etablissement.teamCaption')}
        loading={loading}
      />
      <KpiTile
        label={t('etablissement.ficheCompleteness')}
        value={completion != null ? `${completion}%` : '-'}
        caption={t('etablissement.ficheCompletenessHint')}
        loading={loading}
      />
    </div>
  )
}

/* Widgets statistiques */

function StatsSosWidget({ dashboard, prefs, loading, onRetry }: {
  dashboard: DashboardData | null
  prefs: Prefs
  loading: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const sos = dashboard?.sos
  const total = sos?.total ?? 0
  const enCours = sos?.enCours ?? 0
  const traitees = sos?.traitees ?? 0
  const cloturees = sos?.cloturees ?? 0
  const active = prefs.showSos
  const donutColor = active ? '#ef4444' : 'var(--accent,#10b981)'
  const share = total > 0 ? Math.min(100, Math.round((enCours / total) * 100)) : 0
  const center = useCountUp(enCours)

  const rows: { key: string; value: number; color: string }[] = [
    { key: t('etablissement.sosEnCours'), value: enCours, color: active ? '#ef4444' : 'var(--accent,#10b981)' },
    { key: t('etablissement.sosTraitees'), value: traitees, color: '#10b981' },
    { key: t('etablissement.sosCloturees'), value: cloturees, color: '#0ea5e9' },
  ]

  if (!dashboard) {
    return (
      <GlassCard className="p-5">
        <SectionHeader
          eyebrow={t('etablissement.sosWidgetDesc')}
          title={t('etablissement.sosWidgetTitle')}
        />
        <PanelState kind={loading ? 'loading' : 'error'} onRetry={loading ? undefined : onRetry} />
      </GlassCard>
    )
  }

  return (
    <GlassCard hover className="wdg-anim p-5" delay={60}>
      <SectionHeader
        eyebrow={t('etablissement.sosWidgetDesc')}
        title={t('etablissement.sosWidgetTitle')}
      />
      <div className="mt-5 flex items-center justify-center gap-6">
        <div
          className="wdg-donut relative grid place-items-center"
          style={{ ['--p' as never]: share, ['--dc' as never]: donutColor }}
        >
          <div className="absolute inset-0 grid place-items-center">
            <div className="text-center">
              <p className="wdg__value text-2xl">{center}</p>
              <p className="text-[11px] font-semibold text-slate-400">{t('etablissement.sosEnCours')}</p>
            </div>
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          {rows.map((row, index) => (
            <div key={row.key}>
              <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>{row.key}</span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">{row.value}</span>
              </div>
              <div className="wdg-progress" style={{ background: `color-mix(in srgb, ${row.color} 18%, transparent)` }}>
                <div
                  className="wdg-progress__bar"
                  style={{
                    width: `${total > 0 ? Math.max(4, Math.round((row.value / total) * 100)) : 0}%`,
                    background: row.color,
                    animationDelay: `${150 + index * 120}ms`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      {total === 0 && (
        <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-[11px] font-semibold text-slate-400 dark:bg-slate-950/50">
          {t('etablissement.sosNoData')}
        </p>
      )}
    </GlassCard>
  )
}

function StatsAvisWidget({ dashboard, reviews, loading, onRetry }: {
  dashboard: DashboardData | null
  reviews: ManagedReview[]
  loading: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  if (!dashboard) {
    return (
      <GlassCard className="p-5">
        <SectionHeader
          eyebrow={t('etablissement.avisWidgetDesc')}
          title={t('etablissement.avisWidgetTitle')}
        />
        <PanelState kind={loading ? 'loading' : 'error'} onRetry={loading ? undefined : onRetry} />
      </GlassCard>
    )
  }
  const avis = dashboard.avis
  const note = avis?.noteMoyenne
  const distribution = [5, 4, 3, 2, 1].map((n) => ({
    note: n,
    count: reviews.filter((item) => Math.round(item.note) === n).length,
  }))
  const max = Math.max(1, ...distribution.map((d) => d.count))
  const notePct = note != null ? Math.max(2, Math.min(100, (note / 5) * 100)) : 0
  const reportedCount = reviews.filter((item) => item.signale).length
  const withMediaCount = reviews.filter((item) => (item.images?.length ?? 0) > 0).length
  const withVideoCount = reviews.filter((item) =>
    (item.images ?? []).some((media) => media.kind === 'video' || media.mimeType?.startsWith('video/')),
  ).length

  return (
    <GlassCard hover className="wdg-anim p-5" delay={120}>
      <SectionHeader
        eyebrow={t('etablissement.avisWidgetDesc')}
        title={t('etablissement.avisWidgetTitle')}
        action={
          <span className="wdg-chip wdg-chip--amber">
          <Star className="h-3 w-3 fill-current" />
            {note != null ? Number(note).toFixed(1) : '-'}
          </span>
        }
      />
      <div className="mt-5 flex items-center gap-4">
        <div className="text-center">
          <p className="wdg__value text-4xl text-amber-500">{note != null ? Number(note).toFixed(1) : '-'}</p>
          <p className="mt-1 text-[11px] font-semibold text-slate-400">/ 5</p>
          <div className="relative mt-1.5 inline-flex">
            <div className="flex gap-0.5 text-slate-200 dark:text-slate-700">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} className="h-4 w-4" />
              ))}
            </div>
            <div className="absolute inset-0 flex gap-0.5 overflow-hidden" style={{ width: `${notePct}%` }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />
              ))}
            </div>
          </div>
          <p className="mt-1.5 text-[13px] font-semibold text-slate-600 dark:text-slate-300">
            {avis?.totalEnBase ?? 0} {t('etablissement.avisCountLabel')}
          </p>
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          {distribution.map((d, index) => (
            <div key={d.note} className="flex items-center gap-2">
              <span className="w-7 text-right text-[13px] font-semibold text-slate-600 dark:text-slate-300">{d.note}</span>
              <div className="wdg-progress flex-1" style={{ background: 'color-mix(in srgb, #f59e0b 14%, transparent)' }}>
                <div
                  className="wdg-progress__bar"
                  style={{
                    width: `${Math.max(d.count > 0 ? 6 : 0, Math.round((d.count / max) * 100))}%`,
                    background: '#b56b00',
                    animationDelay: `${150 + index * 90}ms`,
                  }}
                />
              </div>
              <span className="w-7 text-right text-[13px] font-semibold text-slate-500">{d.count}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        <span className="wdg-chip wdg-chip--red">
          <Flag className="h-3 w-3" />
          {reportedCount} {t('etablissement.reviewReportedLabel')}
        </span>
        <span className="wdg-chip wdg-chip--slate">
          <FileImage className="h-3 w-3" />
          {withMediaCount} {t('etablissement.reviewWithMediaLabel')}
        </span>
        <span className="wdg-chip wdg-chip--violet">
          <Video className="h-3 w-3" />
          {withVideoCount} {t('etablissement.reviewWithVideoLabel')}
        </span>
      </div>
      {reviews.length === 0 && (
        <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-[11px] font-semibold text-slate-400 dark:bg-slate-950/50">
          {t('etablissement.reviewsEmpty')}
        </p>
      )}
    </GlassCard>
  )
}

function StatsEquipeWidget({ dashboard, equipe, loading, onRetry }: {
  dashboard: DashboardData | null
  equipe: EquipeMembre[]
  loading: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  if (!dashboard) {
    return (
      <GlassCard className="p-5">
        <SectionHeader
          eyebrow={t('etablissement.equipeWidgetDesc')}
          title={t('etablissement.equipeWidgetTitle')}
        />
        <PanelState kind={loading ? 'loading' : 'error'} onRetry={loading ? undefined : onRetry} />
      </GlassCard>
    )
  }
  const roles = dashboard.equipe
  const total = roles?.total ?? 0
  const max = Math.max(1, ...TEAM_ROLES.map((role) => roles?.[role] ?? 0))
  const displayed = equipe.slice(0, 4)
  const extra = Math.max(0, equipe.length - displayed.length)

  return (
    <GlassCard hover className="wdg-anim p-5" delay={180}>
      <SectionHeader
        eyebrow={t('etablissement.equipeWidgetDesc')}
        title={t('etablissement.equipeWidgetTitle')}
        action={
          <span className="wdg-chip wdg-chip--violet">
          <Users className="h-3 w-3" />
            {total}
          </span>
        }
      />
      <div className="mt-5 space-y-3">
        {TEAM_ROLES.map((role, index) => {
          const value = roles?.[role] ?? 0
          if (value === 0) return null
          const tone = ROLE_TONE[role] ?? 'slate'
          return (
            <div key={role}>
              <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="wdg-chip wdg-chip--slate px-2 py-0.5 text-[11px]">
                  {t(`etablissement.${ROLE_LABELS[role] ?? 'roleLecture'}`)}
                </span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">{value}</span>
              </div>
              <div className={`wdg-progress mb-3 ${tone}`} style={{ background: 'color-mix(in srgb, var(--accent,#10b981) 14%, transparent)' }}>
                <div
                  className="wdg-progress__bar"
                  style={{
                    width: `${Math.max(6, Math.round((value / max) * 100))}%`,
                    animationDelay: `${120 + index * 100}ms`,
                  }}
                />
              </div>
            </div>
          )
        })}
      </div>
      {equipe.length > 0 && (
        <div className="mt-4 flex items-center gap-3">
          <div className="flex -space-x-2">
            {displayed.map((member) => (
              <Avatar
                key={member.id}
                name={`${member.prenom ?? ''} ${member.nom ?? ''}`.trim() || member.email}
                src={member.photoProfil ? imgUrl(member.photoProfil) : null}
                size="sm"
              />
            ))}
            {extra > 0 && (
              <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-[11px] font-semibold text-slate-600 dark:border-slate-900 dark:bg-slate-700 dark:text-slate-200">
                +{extra}
              </span>
            )}
          </div>
          <p className="text-[11px] font-semibold text-slate-400">
            {equipe.length} {t('etablissement.teamCaption')}
          </p>
        </div>
      )}
    </GlassCard>
  )
}

/* Réclamation d'établissement */

function ClaimWizard({
  accent,
  searchQuery,
  onSearchQuery,
  searching,
  onSearch,
  results,
  claiming,
  claimedId,
  onClaim,
  isManager,
}: {
  accent: string
  searchQuery: string
  onSearchQuery: (value: string) => void
  searching: boolean
  onSearch: () => void
  results: CentreLite[]
  claiming: boolean
  claimedId: number | null
  onClaim: (id: number) => void
  isManager: boolean
}) {
  const { t, i18n } = useTranslation()
  return (
    <GlassCard glow className="wdg-anim mt-6 p-6">
      <div className="flex items-center gap-3">
        <div className="wdg__tile flex h-11 w-11 items-center justify-center rounded-xl text-white">
          <Building2 className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {isManager ? t('etablissement.switchCentre') : t('etablissement.noClaim')}
          </h2>
          <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
            {isManager && t('etablissement.switchNote')}
            {!isManager && t('etablissement.claimLegend')}
          </p>
        </div>
      </div>

      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          onSearch()
        }}
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(event) => onSearchQuery(event.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-3.5 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:bg-slate-900"
            placeholder={t('etablissement.searchPlaceholder')}
          />
        </div>
        <button
          type="submit"
          disabled={searching || searchQuery.trim().length < 2}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
          style={{ backgroundColor: accent }}
        >
          {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          {searching ? t('etablissement.searching') : t('etablissement.search')}
        </button>
      </form>

      <div className="mt-4 space-y-2">
        {results.length === 0 && searchQuery.trim().length >= 2 && !searching && (
          <p className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
            {t('etablissement.noResults')}
          </p>
        )}
        {results.map((centre) => {
          const isClaiming = claiming && claimedId === centre.id
          return (
            <div
              key={centre.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950/40 dark:hover:border-slate-600"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{centre.nom}</p>
                <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t(`etablissement.types.${TYPE_TRANSLATION_KEYS[centre.type] ?? 'unknown'}`, {
                    defaultValue: centre.type,
                  })}
                  {centre.ville ? ` · ${centre.ville}` : ''}
                  {centre.region ? ` · ${centre.region}` : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={claiming}
                onClick={() => onClaim(centre.id)}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
                style={{ backgroundColor: accent }}
              >
                {isClaiming ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                {isClaiming ? t('etablissement.claiming') : t('etablissement.claimConfirm')}
              </button>
            </div>
          )
        })}
      </div>
    </GlassCard>
  )
}

/* Équipe */

function TeamPanel({
  equipe,
  memberEmail,
  setMemberEmail,
  memberRole,
  setMemberRole,
  onAdd,
  adding,
  onRoleChange,
  onStatusChange,
  onRemove,
  loading,
  error,
  onRetry,
  compact,
}: {
  equipe: EquipeMembre[]
  memberEmail: string
  setMemberEmail: (value: string) => void
  memberRole: string
  setMemberRole: (value: string) => void
  onAdd: () => void
  adding: boolean
  onRoleChange: (member: EquipeMembre, role: string) => void
  onStatusChange: (member: EquipeMembre, statut: string) => void
  onRemove: (member: EquipeMembre) => void
  loading?: boolean
  error?: boolean
  onRetry?: () => void
  compact?: boolean
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const active = equipe.filter((m) => m.statut === 'ACTIF').length
  const doctors = equipe.filter((m) => m.role === 'MEDECIN').length
  const filteredMembers = equipe.filter((member) => {
    const haystack = `${member.prenom ?? ''} ${member.nom ?? ''} ${member.email}`.toLowerCase()
    return (
      (roleFilter === 'ALL' || member.role === roleFilter) &&
      (statusFilter === 'ALL' || member.statut === statusFilter) &&
      (!query.trim() || haystack.includes(query.trim().toLowerCase()))
    )
  })
  return (
    <GlassCard as="section" hover className="wdg-anim p-5" delay={220}>
      <SectionHeader
        eyebrow={t('etablissement.equipeWidgetDesc')}
        title={t('etablissement.equipeTitle')}
        description={t('etablissement.equipeDesc')}
        action={
          <div className="flex flex-wrap items-center gap-2">
          <span className="wdg-chip wdg-chip--mint">
          <Users className="h-3 w-3" />
              {active} {t('etablissement.teamActiveLabel')}
            </span>
            <span className="wdg-chip wdg-chip--blue">
            <UserCheck className="h-3 w-3" />
              {doctors} {t('etablissement.doctorCountLabel')}
            </span>
          </div>
        }
      />

      {error ? (
        <PanelState kind="error" onRetry={onRetry} />
      ) : loading && equipe.length === 0 ? (
        <PanelState kind="loading" />
      ) : null}

      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          onAdd()
        }}
      >
        <input
          value={memberEmail}
          onChange={(event) => setMemberEmail(event.target.value)}
          type="email"
          className="min-h-10 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:bg-slate-900"
          placeholder={t('etablissement.addMemberEmail')}
        />
        <select
          value={memberRole}
          onChange={(event) => setMemberRole(event.target.value)}
          className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2 text-sm font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {TEAM_ROLES.map((role) => (
            <option key={role} value={role}>
              {t(`etablissement.${ROLE_LABELS[role] ?? 'roleLecture'}`)}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={adding || memberEmail.trim().length < 3}
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent,#10b981)] px-4 text-sm font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {t('etablissement.addMember')}
        </button>
      </form>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-[var(--accent,#059669)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            placeholder={t('etablissement.teamSearchPlaceholder')}
          />
        </label>
        <select
          value={roleFilter}
          onChange={(event) => setRoleFilter(event.target.value)}
          className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          aria-label={t('etablissement.teamRoleFilter')}
        >
          <option value="ALL">{t('etablissement.allRoles')}</option>
          {TEAM_ROLES.map((role) => (
            <option key={role} value={role}>
              {t(`etablissement.${ROLE_LABELS[role] ?? 'roleLecture'}`)}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          aria-label={t('etablissement.teamStatusFilter')}
        >
          <option value="ALL">{t('etablissement.allStatuses')}</option>
          {Object.keys(STATUS_LABELS).map((status) => (
            <option key={status} value={status}>
              {t(`etablissement.${STATUS_LABELS[status]}`)}
            </option>
          ))}
        </select>
      </div>

      <div className={`mt-4 space-y-2 ${compact ? 'max-h-72 overflow-y-auto pr-1' : ''} ${error ? 'opacity-60' : ''}`}>
        {equipe.length === 0 && (
          <p className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
            {t('etablissement.equipeEmpty')}
          </p>
        )}
        {equipe.length > 0 && filteredMembers.length === 0 && (
          <p className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
            {t('etablissement.teamFilterEmpty')}
          </p>
        )}
        {filteredMembers.map((member) => {
          const tone = ROLE_TONE[member.role] ?? 'slate'
          return (
            <div
              key={member.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950/40 dark:hover:border-slate-600"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar
                  name={`${member.prenom ?? ''} ${member.nom ?? ''}`.trim() || member.email}
                  src={member.photoProfil ? imgUrl(member.photoProfil) : null}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {member.prenom} {member.nom}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{member.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className={`wdg-chip ${tone}`}>
                  {t(`etablissement.${ROLE_LABELS[member.role] ?? 'roleLecture'}`)}
                </span>
                <select
                  value={member.role}
                  onChange={(event) => onRoleChange(member, event.target.value)}
                  aria-label={t('etablissement.roleSelectLabel')}
                  className="max-w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {TEAM_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {t(`etablissement.${ROLE_LABELS[role] ?? 'roleLecture'}`)}
                    </option>
                  ))}
                </select>
                <select
                  value={member.statut}
                  onChange={(event) => onStatusChange(member, event.target.value)}
                  aria-label={t('etablissement.statusSelectLabel')}
                  className="max-w-24 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {Object.keys(STATUS_LABELS).map((status) => (
                    <option key={status} value={status}>
                      {t(`etablissement.${STATUS_LABELS[status]}`)}
                    </option>
                  ))}
                </select>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    member.statut === 'ACTIF'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : member.statut === 'REVOQUE'
                        ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                  }`}
                >
                  {t(`etablissement.${STATUS_LABELS[member.statut] ?? 'statusInvite'}`)}
                </span>
                <button
                  type="button"
                  onClick={() => onRemove(member)}
                  aria-label={t('etablissement.removeMember')}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </GlassCard>
  )
}

/* Galerie médias */

function MediaPanel({
  items,
  uploading,
  loading,
  error,
  canManageMedia,
  coverUrl,
  settingCover,
  togglingId,
  onRetry,
  onImport,
  onDelete,
  onToggleVisibility,
  onSetCover,
}: {
  items: ManagedMedia[]
  uploading: boolean
  loading?: boolean
  error?: boolean
  canManageMedia: boolean
  coverUrl?: string | null
  settingCover?: boolean
  togglingId?: number | null
  onRetry?: () => void
  onImport: (files: FileList | File[] | null) => void
  onDelete: (item: ManagedMedia) => void
  onToggleVisibility: (item: ManagedMedia, isPublic: boolean) => void
  onSetCover: (item: ManagedMedia | null) => void
}) {
  const { t } = useTranslation()
  const [dragActive, setDragActive] = useState(false)
  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState<'all' | 'image' | 'video' | 'hidden'>('all')
  const imageCount = items.filter((item) => item.kind !== 'video').length
  const videoCount = items.filter((item) => item.kind === 'video').length
  const externalCount = items.filter((item) => item.provider != null).length
  const hiddenCount = items.filter((item) => item.isPublic === false).length
  const visibleItems = items.filter((item) => {
    const matchesKind =
      kindFilter === 'all' ||
      (kindFilter === 'hidden' ? item.isPublic === false : item.kind === kindFilter)
    const matchesQuery = !query.trim() || (item.originalName ?? '').toLowerCase().includes(query.trim().toLowerCase())
    return matchesKind && matchesQuery
  })
  const normalizedCoverUrl = coverUrl ? (imgUrl(coverUrl) || coverUrl).replace(/\/+$/, '').toLowerCase() : ''
  return (
    <GlassCard as="section" hover className="wdg-anim p-5" delay={280}>
      <SectionHeader
        eyebrow={t('etablissement.galleryDesc')}
        title={t('etablissement.galleryTitle')}
        action={
          <>
          <span className="wdg-chip wdg-chip--slate">
          <FileImage className="h-3 w-3" />
              {items.length}
            </span>
            {canManageMedia && (
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-[var(--accent,#10b981)] px-4 text-xs font-semibold text-white transition hover:brightness-105">
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {uploading ? t('etablissement.mediaUploading') : t('etablissement.mediaAdd')}
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                  className="sr-only"
                  disabled={uploading}
                  onChange={(event) => {
                    void onImport(event.target.files)
                    event.currentTarget.value = ''
                  }}
                />
              </label>
            )}
          </>
        }
      />

      {error ? (
        <PanelState kind="error" onRetry={onRetry} />
      ) : loading && items.length === 0 ? (
        <PanelState kind="loading" />
      ) : null}

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-[var(--accent,#059669)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            placeholder={t('etablissement.mediaSearchPlaceholder')}
          />
        </label>
        <label className="relative block">
          <Filter className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <select
            value={kindFilter}
            onChange={(event) => setKindFilter(event.target.value as 'all' | 'image' | 'video' | 'hidden')}
            className="min-h-9 rounded-lg border border-slate-200 bg-white pl-9 pr-7 text-xs font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            aria-label={t('etablissement.mediaTypeFilter')}
          >
            <option value="all">{t('etablissement.allMedia')}</option>
            <option value="image">{t('etablissement.mediaImage')}</option>
            <option value="video">{t('etablissement.mediaVideo')}</option>
            <option value="hidden">{t('etablissement.mediaHiddenFilter')}</option>
          </select>
        </label>
      </div>

      {items.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label={t('etablissement.galleryTitle')}>
          <span className="wdg-chip wdg-chip--slate">
            <FileImage className="h-3 w-3" />
            {imageCount} {t('etablissement.mediaImage')}
          </span>
          <span className="wdg-chip wdg-chip--violet">
            <Video className="h-3 w-3" />
            {videoCount} {t('etablissement.mediaVideo')}
          </span>
          {externalCount > 0 && (
            <span className="wdg-chip wdg-chip--blue">
              <Globe className="h-3 w-3" />
              {externalCount} {t('etablissement.mediaExternalLabel')}
            </span>
          )}
          {hiddenCount > 0 && (
            <span className="wdg-chip wdg-chip--red">
              <EyeOff className="h-3 w-3" />
              {hiddenCount} {t('etablissement.mediaHiddenFilter')}
            </span>
          )}
        </div>
      )}

      {items.length === 0 ? (
        canManageMedia ? (
          <label
            className={`mt-4 flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 text-center transition ${
              dragActive
                ? 'border-[var(--accent,#059669)] bg-emerald-50/70 dark:bg-emerald-950/20'
                : 'border-slate-300 bg-slate-50 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-950/40'
            }`}
            onDragOver={(event) => {
              event.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragActive(false)
              void onImport(event.dataTransfer.files)
            }}
          >
            <FileImage className="h-7 w-7 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              {dragActive ? t('etablissement.mediaDropActive') : t('etablissement.galleryEmpty')}
            </p>
            <p className="mt-1 text-xs text-slate-500">{t('etablissement.mediaSizeHint')}</p>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
              className="sr-only"
              disabled={uploading}
              onChange={(event) => {
                void onImport(event.target.files)
                event.currentTarget.value = ''
              }}
            />
          </label>
        ) : (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
            {t('etablissement.galleryEmpty')}
          </p>
        )
      ) : visibleItems.length === 0 ? (
        <p className="mt-4 rounded-lg bg-slate-50 px-3 py-8 text-center text-xs font-semibold text-slate-500 dark:bg-slate-950/50 dark:text-slate-400">
          {t('etablissement.mediaFilterEmpty')}
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {visibleItems.map((item) => {
            const source = imgUrl(item.contentUrl) || item.contentUrl
            const itemUrl = (imgUrl(item.contentUrl) || item.contentUrl).replace(/\/+$/, '').toLowerCase()
            const isCover = Boolean(normalizedCoverUrl && normalizedCoverUrl === itemUrl)
            const hidden = item.isPublic === false
            return (
              <div key={item.id} className={`group relative aspect-[4/3] overflow-hidden rounded-xl border bg-slate-100 dark:bg-slate-800 ${isCover ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200 dark:border-slate-700'} ${hidden ? 'opacity-75' : ''}`}>
                {item.kind === 'video' ? (
                  <>
                    {item.thumbnailUrl ? (
                       
                      <img src={item.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <video src={source} muted preload="metadata" className="h-full w-full object-cover" />
                    )}
                    <Video className="pointer-events-none absolute left-2 top-2 h-5 w-5 text-white" />
                    {item.provider && (
                      <span className="absolute bottom-8 left-2 rounded-full bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                        {item.provider}
                      </span>
                    )}
                  </>
                ) : (
                  <img src={source} alt={item.originalName || t('etablissement.mediaImage')} className="h-full w-full object-cover" />
                )}
                {hidden && (
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                    <EyeOff className="h-3 w-3" />
                    {t('etablissement.mediaHiddenBadge')}
                  </span>
                )}
                {canManageMedia && (
                  <span className="absolute right-2 top-2 flex gap-1.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => onToggleVisibility(item, hidden)}
                      disabled={togglingId === item.id}
                      className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-950/75 text-white transition hover:bg-slate-700"
                      aria-label={hidden ? t('etablissement.mediaShowAlt') : t('etablissement.mediaHideAlt')}
                      title={hidden ? t('etablissement.mediaShowAlt') : t('etablissement.mediaHideAlt')}
                    >
                      {togglingId === item.id
                        ? <Loader2 className="h-4 w-4 animate-spin" />
                        : hidden
                          ? <Eye className="h-4 w-4" />
                          : <EyeOff className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(item)}
                      className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-950/75 text-white transition hover:bg-red-600"
                      aria-label={t('etablissement.mediaDeleteAlt')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </span>
                )}
                {canManageMedia && item.kind === 'image' && (
                  <button
                    type="button"
                    disabled={settingCover}
                    onClick={() => onSetCover(isCover ? null : item)}
                    className={`absolute left-2 top-2 inline-flex min-h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition ${isCover ? 'bg-emerald-600 text-white' : 'bg-white/90 text-slate-700 hover:bg-emerald-50 dark:bg-slate-950/85 dark:text-slate-200 dark:hover:bg-emerald-950/50'}`}
                    aria-pressed={isCover}
                  >
                    <FileImage className="h-3 w-3" />
                    {isCover ? t('etablissement.coverActive') : t('etablissement.setAsCover')}
                  </button>
                )}
                <p className="absolute inset-x-0 bottom-0 truncate bg-slate-950/75 px-2 py-2 text-[11px] font-semibold text-white">
                  {item.originalName || (item.kind === 'video' ? t('etablissement.mediaVideo') : t('etablissement.mediaImage'))}
                </p>
              </div>
            )
          })}
        </div>
      )}
    </GlassCard>
  )
}

/* Modération des avis */

const REVIEW_TONE: Record<ManagedReview['statut'], 'mint' | 'red' | 'amber'> = {
  PUBLIE: 'mint',
  REJETE: 'red',
  EN_ATTENTE: 'amber',
}

function ReviewsPanel({
  items,
  moderatingId,
  loading,
  error,
  onRetry,
  onModerate,
  canModerate,
}: {
  items: ManagedReview[]
  moderatingId: number | null
  loading?: boolean
  error?: boolean
  onRetry?: () => void
  onModerate: (item: ManagedReview, statut: 'PUBLIE' | 'REJETE') => void
  canModerate: boolean
}) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | ManagedReview['statut']>('ALL')
  const [reportedOnly, setReportedOnly] = useState(false)
  const published = items.filter((item) => item.statut === 'PUBLIE').length
  const pending = items.filter((item) => item.statut === 'EN_ATTENTE').length
  const reported = items.filter((item) => item.signale).length
  const withMedia = items.filter((item) => (item.images?.length ?? 0) > 0).length
  const filteredItems = items.filter((item) => {
    const search = query.trim().toLowerCase()
    const matchesQuery =
      !search ||
      `${item.auteurNom ?? ''} ${item.commentaire ?? ''}`.toLowerCase().includes(search)
    return matchesQuery && (statusFilter === 'ALL' || item.statut === statusFilter) && (!reportedOnly || item.signale)
  })

  return (
    <GlassCard as="section" hover className="wdg-anim p-5" delay={340}>
      <SectionHeader
        eyebrow={t('etablissement.moderationDesc', { published, hidden: items.length - published })}
        title={t('etablissement.moderationTitle')}
        action={
          <span className="flex flex-wrap items-center gap-1.5">
          <span className="wdg-chip wdg-chip--amber">
          <Clock className="h-3 w-3" />
              {pending} {t('etablissement.reviewPendingLabel')}
            </span>
            <span className="wdg-chip wdg-chip--red">
            <Flag className="h-3 w-3" />
              {reported} {t('etablissement.reviewReportedLabel')}
            </span>
            <span className="wdg-chip wdg-chip--slate">
            <FileImage className="h-3 w-3" />
              {withMedia} {t('etablissement.reviewWithMediaLabel')}
            </span>
          </span>
        }
      />

      {error ? (
        <PanelState kind="error" onRetry={onRetry} />
      ) : loading && items.length === 0 ? (
        <PanelState kind="loading" />
      ) : null}

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-[var(--accent,#059669)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            placeholder={t('etablissement.reviewSearchPlaceholder')}
          />
        </label>
        <label className="relative block">
          <Filter className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as 'ALL' | ManagedReview['statut'])}
            className="min-h-9 rounded-lg border border-slate-200 bg-white pl-9 pr-7 text-xs font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            aria-label={t('etablissement.reviewStatusFilter')}
          >
            <option value="ALL">{t('etablissement.allStatuses')}</option>
            <option value="EN_ATTENTE">{t('etablissement.reviewPendingLabel')}</option>
            <option value="PUBLIE">{t('etablissement.moderationStatusVisible')}</option>
            <option value="REJETE">{t('etablissement.moderationStatusHidden')}</option>
          </select>
        </label>
        <button
          type="button"
          aria-pressed={reportedOnly}
          onClick={() => setReportedOnly((current) => !current)}
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
            reportedOnly
              ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
          {t('etablissement.reviewReportedOnly')} ({reported})
        </button>
      </div>

      <div className="mt-4 max-h-[28rem] divide-y divide-slate-100 overflow-y-auto rounded-xl border-y border-slate-100 dark:divide-white/10 dark:border-white/10">
        {items.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">{t('etablissement.moderationEmpty')}</p>
        ) : filteredItems.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">{t('etablissement.reviewFilterEmpty')}</p>
        ) : filteredItems.map((item) => (
          <article key={item.id} className="py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <Avatar name={item.auteurNom || 'U'} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {item.auteurNom || t('etablissement.moderationUser')}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                      <Star className="h-3.5 w-3.5 fill-current" />
                      {item.note}/5
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(item.createdAt).toLocaleDateString(i18n.language)}
                    </span>
                  </div>
                </div>
              </div>
              <span className="flex shrink-0 items-center gap-1.5">
                {item.signale && (
                  <span className="wdg-chip wdg-chip--red">
                    <Flag className="h-3 w-3" />
                    {t('etablissement.reviewReportedLabel')}
                  </span>
                )}
                <span className={`wdg-chip ${REVIEW_TONE[item.statut]}`}>
                  {item.statut === 'PUBLIE'
                    ? t('etablissement.moderationStatusVisible')
                    : item.statut === 'EN_ATTENTE'
                      ? t('etablissement.reviewPendingLabel')
                      : t('etablissement.moderationStatusHidden')}
                </span>
              </span>
            </div>
            {item.commentaire && (
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{item.commentaire}</p>
            )}
            {item.images && item.images.length > 0 && (
              <div className="mt-3 grid grid-cols-5 gap-1.5">
                {item.images.map((image) => {
                  const isVideo = image.kind === 'video' || image.mimeType?.startsWith('video/')
                  const source = imgUrl(image.contentUrl) || image.contentUrl
                  return isVideo ? (
                    <span
                      key={image.id}
                      className="relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-700"
                      title={image.originalName || t('etablissement.mediaVideo')}
                    >
                      {image.thumbnailUrl ? (
                         
                        <img src={image.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <video src={source} muted preload="metadata" className="h-full w-full object-cover" aria-hidden="true" />
                      )}
                      <Video className="pointer-events-none absolute left-1.5 top-1.5 h-4 w-4 text-white" aria-hidden="true" />
                      {image.provider && (
                        <span className="absolute bottom-1 left-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                          {image.provider}
                        </span>
                      )}
                    </span>
                  ) : (
                    <a
                      key={image.id}
                      href={source}
                      target="_blank"
                      rel="noreferrer"
                      className="group aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
                      aria-label={image.originalName || t('etablissement.reviewMedia')}
                    >
                      <img
                        src={source}
                        alt={image.originalName || t('etablissement.reviewMedia')}
                        className="h-full w-full object-cover transition group-hover:opacity-80"
                      />
                    </a>
                  )
                })}
              </div>
            )}
            {canModerate ? (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => onModerate(item, 'PUBLIE')}
                  disabled={moderatingId === item.id || item.statut === 'PUBLIE'}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-40 dark:border-white/10 dark:text-slate-200"
                >
                  {moderatingId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                  {t('etablissement.moderationPublish')}
                </button>
                <button
                  type="button"
                  onClick={() => onModerate(item, 'REJETE')}
                  disabled={moderatingId === item.id || item.statut === 'REJETE'}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-40 dark:border-white/10 dark:text-slate-200"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  {t('etablissement.moderationHide')}
                </button>
              </div>
            ) : (
              <p className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                <LockKeyhole className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('etablissement.moderationAdminOnly')}
              </p>
            )}
          </article>
        ))}
      </div>
    </GlassCard>
  )
}

function PanelState({ kind, onRetry }: { kind: 'loading' | 'error'; onRetry?: () => void }) {
  const { t } = useTranslation()
  if (kind === 'loading') {
    return (
      <div className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t('etablissement.loading')}
      </div>
    )
  }
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300">
      <span className="inline-flex items-center gap-2">
        <AlertCircle className="h-4 w-4" />
        {t('etablissement.panelLoadError')}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-red-300 px-2.5 text-[11px] font-semibold hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-950/40"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t('etablissement.retry')}
        </button>
      )}
    </div>
  )
}

/* Personnalisation */

function PersonalizationPanel({
  prefs,
  onChange,
  onReset,
  accent,
  centre,
  media,
  onSetCover,
  onSetLogo,
  onPatchCentre,
  onUploadImage,
  uploadingMedia,
  settingCover,
  canManageBranding,
}: {
  prefs: Prefs
  onChange: (prefs: Prefs) => void
  onReset: () => void
  accent: string
  centre: FicheCentre
  media: ManagedMedia[]
  onSetCover: (item: ManagedMedia | null) => Promise<boolean>
  onSetLogo: (url: string | null) => Promise<boolean>
  onPatchCentre: (payload: Record<string, unknown>, onError?: (message: string) => void) => Promise<FicheCentre | null>
  onUploadImage: (file: File) => Promise<ManagedMedia | null>
  uploadingMedia: boolean
  settingCover: boolean
  canManageBranding: boolean
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const { signature: mySignature, mutate: mutateSignature } = useMySignature()
  const [logoDraft, setLogoDraft] = useState(centre.logoUrl ?? '')
  const [savingLogo, setSavingLogo] = useState(false)
  const [uploadTarget, setUploadTarget] = useState<'logo' | 'cover' | null>(null)
  const [coverQuery, setCoverQuery] = useState('')
  const [coverProvider, setCoverProvider] = useState<'pexels' | 'pixabay'>('pexels')
  const [coverResults, setCoverResults] = useState<CoverSearchResult[]>([])
  const [coverSearching, setCoverSearching] = useState(false)
  const [coverFeedback, setCoverFeedback] = useState<string | null>(null)
  const [importingCoverId, setImportingCoverId] = useState<string | null>(null)
  const imageMedia = media.filter(item => item.kind === 'image')

  const [cachetDraft, setCachetDraft] = useState<string | null>(null)
  const [dirigeantNomDraft, setDirigeantNomDraft] = useState(centre.dirigeantNom ?? '')
  const [dirigeantGradeDraft, setDirigeantGradeDraft] = useState(centre.dirigeantGrade ?? '')
  const [savingCachet, setSavingCachet] = useState(false)
  const [dirSignatureDraft, setDirSignatureDraft] = useState<string | null>(null)
  const [savingMySignature, setSavingMySignature] = useState(false)
  const [processingCachet, setProcessingCachet] = useState(false)

  const persistLogo = async (url: string | null) => {
    if (savingLogo) return
    setSavingLogo(true)
    try {
      const saved = await onSetLogo(url)
      if (saved) setLogoDraft(url ?? '')
    } finally {
      setSavingLogo(false)
    }
  }

  const uploadAndAssign = async (target: 'logo' | 'cover', file: File) => {
    if (uploadingMedia || uploadTarget) return
    setUploadTarget(target)
    try {
      let candidate = file
      if (target === 'logo') {
        // Le logo est détouré avant l'envoi : le PNG transparent devient la
        // source officielle de l'établissement, réutilisée partout sans
        // retraitement. Un échec de détourage ne bloque pas l'envoi.
        try {
          const dataUrl = await removeImageBackground(file, {
            tolerance: 42,
            maxDimension: 900,
            padding: 0.06,
            feather: 1.2,
          })
          const blob = await (await fetch(dataUrl)).blob()
          candidate = new File([blob], 'logo-detoure.png', { type: 'image/png' })
        } catch {
          candidate = file
        }
      }
      const uploaded = await onUploadImage(candidate)
      if (!uploaded || uploaded.kind !== 'image') return
      if (target === 'logo') {
        await persistLogo(uploaded.contentUrl)
      } else {
        await onSetCover(uploaded)
      }
    } finally {
      setUploadTarget(null)
    }
  }

  const persistCachet = async () => {
    if (savingCachet) return
    setSavingCachet(true)
    try {
      const saved = await onPatchCentre(
        {
          cachetUrl: cachetDraft,
          dirigeantNom: dirigeantNomDraft.trim() || null,
          dirigeantGrade: dirigeantGradeDraft.trim() || null,
        },
        (message) => toast.error(message),
      )
      if (saved) {
        setCachetDraft(null)
        toast.success(t('etablissement.stampSaved'))
      }
    } finally {
      setSavingCachet(false)
    }
  }

  const onCachetFile = async (file: File) => {
    if (processingCachet || savingCachet) return
    setProcessingCachet(true)
    try {
      setCachetDraft(await removeImageBackground(file))
    } catch {
      toast.error(t('etablissement.stampProcessingFailed'))
    } finally {
      setProcessingCachet(false)
    }
  }

  const confirmDirectorSignature = async () => {
    if (!mySignature || savingCachet) return
    setSavingCachet(true)
    try {
      const saved = await onPatchCentre(
        {
          dirigeantNom: dirigeantNomDraft.trim() || null,
          dirigeantGrade: dirigeantGradeDraft.trim() || null,
          confirmDirigeantSignature: true,
        },
        (message) => toast.error(message),
      )
      if (saved) {
        toast.success(t('etablissement.directorSignatureConfirmed'))
        await mutateSignature()
      }
    } finally {
      setSavingCachet(false)
    }
  }

  // Enregistrement de la signature personnelle du manager (dirigeant) :
  // sans elle, le bouton « Signer avec ma signature » reste désactivé.
  const saveMySignature = async () => {
    if (!dirSignatureDraft || savingMySignature) return
    setSavingMySignature(true)
    try {
      await api.post('/api/me/signature', {
        imageData: dirSignatureDraft,
        grade: dirigeantGradeDraft.trim() || null,
      })
      await mutateSignature()
      setDirSignatureDraft(null)
      toast.success(t('signature.saved'))
    } catch (err: any) {
      toast.error(apiErrorMessage(err, t('signature.saveError')))
    } finally {
      setSavingMySignature(false)
    }
  }

  const searchCovers = async () => {
    const query = coverQuery.trim()
    if (query.length < 2 || coverSearching) {
      if (query.length < 2) setCoverFeedback(t('etablissement.coverSearchQueryTooShort'))
      return
    }
    setCoverSearching(true)
    setCoverFeedback(null)
    setCoverResults([])
    try {
      const response = await fetch(`/api/cover-search?q=${encodeURIComponent(query)}&provider=${coverProvider}`)
      const data = await response.json() as {
        items?: CoverSearchResult[]
        configurationRequired?: boolean
        error?: string
      }
      if (data.configurationRequired) {
        setCoverFeedback(t('etablissement.coverSearchConfigurationRequired', { provider: coverProvider === 'pexels' ? 'Pexels' : 'Pixabay' }))
        return
      }
      if (!response.ok) {
        setCoverFeedback(t(data.error === 'provider_timeout' ? 'etablissement.coverSearchTimeout' : 'etablissement.coverSearchFailed'))
        return
      }
      const results = data.items ?? []
      setCoverResults(results)
      if (results.length === 0) setCoverFeedback(t('etablissement.coverSearchNoResults'))
    } catch {
      setCoverFeedback(t('etablissement.coverSearchFailed'))
    } finally {
      setCoverSearching(false)
    }
  }

  const importProviderCover = async (result: CoverSearchResult) => {
    if (importingCoverId || settingCover || uploadingMedia) return
    const provider = coverProvider
    setImportingCoverId(result.id)
    setCoverFeedback(null)
    try {
      const response = await fetch('/api/cover-search/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          url: result.url,
          fileName: `${provider}-${result.id}`,
        }),
      })
      if (!response.ok) {
        setCoverFeedback(t('etablissement.coverImportFailed'))
        return
      }

      const image = await response.blob()
      const extension = image.type === 'image/png'
        ? 'png'
        : image.type === 'image/webp'
          ? 'webp'
          : image.type === 'image/gif'
            ? 'gif'
            : 'jpg'
      const file = new File([image], `${provider}-${result.id}.${extension}`, { type: image.type })
      const uploaded = await onUploadImage(file)
      if (!uploaded) return
      await onSetCover(uploaded)
    } catch {
      setCoverFeedback(t('etablissement.coverImportFailed'))
    } finally {
      setImportingCoverId(null)
    }
  }
  return (
    <GlassCard as="section" hover glow className="wdg-anim p-5" delay={400}>
      <SectionHeader
        eyebrow={t('etablissement.personalizationEyebrow')}
        title={t('etablissement.personalizationTitle')}
        description={t('etablissement.personalizationDesc')}
        action={
          <span className="wdg__tile flex h-9 w-9 items-center justify-center rounded-xl text-white" style={{ ['--accent' as never]: accent }}>
          <Palette className="h-4 w-4" />
          </span>
        }
      />

      <p className="mt-5 text-[13px] font-semibold text-slate-500">{t('etablissement.accentColor')}</p>
      <div className="mt-2 flex flex-wrap gap-2.5">
        {ACCENTS.map((color) => (
          <button
            key={color}
            type="button"
            onClick={() => onChange({ ...prefs, accent: color })}
            aria-pressed={prefs.accent === color}
            aria-label={t(`etablissement.accentNames.${ACCENT_NAMES[color] ?? 'emerald'}`)}
            className="flex h-9 w-9 items-center justify-center rounded-full transition focus:outline-none focus-visible:ring-4 focus-visible:ring-slate-300"
            style={{
              backgroundColor: color,
              outline: prefs.accent === color ? `2px solid ${color}` : undefined,
              outlineOffset: prefs.accent === color ? 3 : undefined,
            }}
          >
            {prefs.accent === color && <Check className="h-4 w-4 text-white" />}
          </button>
        ))}
      </div>

      <div className="mt-5 space-y-3">
        <Toggle
          checked={prefs.showSos}
          onChange={(value) => onChange({ ...prefs, showSos: value })}
          label={t('etablissement.showSos')}
          accent
        />
        <Toggle
          checked={prefs.compact}
          onChange={(value) => onChange({ ...prefs, compact: value })}
          label={t('etablissement.compactMode')}
          accent
        />
        <Toggle
          checked={prefs.animations}
          onChange={(value) => onChange({ ...prefs, animations: value })}
          label={t('etablissement.animations')}
          description={t('etablissement.animationsDesc')}
          accent
        />
        <Toggle
          checked={prefs.showHeroCover}
          onChange={(value) => onChange({ ...prefs, showHeroCover: value })}
          label={t('etablissement.showHeroCover')}
          accent
        />
      </div>

      <p className="mt-6 text-[13px] font-semibold text-slate-500">{t('etablissement.notificationsSectionTitle')}</p>
      <div className="mt-2 space-y-3">
        <Toggle
          checked={prefs.notifications.sos}
          onChange={(value) => onChange({ ...prefs, notifications: { ...prefs.notifications, sos: value } })}
          label={t('etablissement.notifSos')}
          description={t('etablissement.notifSosDesc')}
          accent
        />
        <Toggle
          checked={prefs.notifications.avis}
          onChange={(value) => onChange({ ...prefs, notifications: { ...prefs.notifications, avis: value } })}
          label={t('etablissement.notifAvis')}
          description={t('etablissement.notifAvisDesc')}
          accent
        />
        <Toggle
          checked={prefs.notifications.equipe}
          onChange={(value) => onChange({ ...prefs, notifications: { ...prefs.notifications, equipe: value } })}
          label={t('etablissement.notifEquipe')}
          description={t('etablissement.notifEquipeDesc')}
          accent
        />
        <Toggle
          checked={prefs.notifications.affiliations}
          onChange={(value) => onChange({ ...prefs, notifications: { ...prefs.notifications, affiliations: value } })}
          label={t('etablissement.notifAffiliations')}
          description={t('etablissement.notifAffiliationsDesc')}
          accent
        />
      </div>

      <p className="mt-6 text-[13px] font-semibold text-slate-500">{t('etablissement.languageRegionTitle')}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('etablissement.languageLabel')}</span>
          <select
            value={prefs.language}
            onChange={(event) => {
              const language = event.target.value as 'fr' | 'en'
              onChange({ ...prefs, language })
              if (language !== i18n.language?.split('-')[0]) void i18n.changeLanguage(language)
            }}
            className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="fr">{t('etablissement.languageFr')}</option>
            <option value="en">{t('etablissement.languageEn')}</option>
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('etablissement.weekStartLabel')}</span>
          <select
            value={prefs.weekStart}
            onChange={(event) => onChange({ ...prefs, weekStart: event.target.value as 'monday' | 'sunday' })}
            className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="monday">{t('etablissement.weekStartMonday')}</option>
            <option value="sunday">{t('etablissement.weekStartSunday')}</option>
          </select>
        </label>
      </div>

      <p className="mt-6 text-[13px] font-semibold text-slate-500">{t('etablissement.publicProfileTitle')}</p>
      <div className="mt-2">
        <Toggle
          checked={prefs.publicProfile}
          onChange={(value) => onChange({ ...prefs, publicProfile: value })}
          label={t('etablissement.publicProfileLabel')}
          description={t('etablissement.publicProfileDesc')}
          accent
        />
      </div>
      {!canManageBranding ? (
        <p className="mt-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600 dark:border-slate-700 dark:bg-slate-950/30 dark:text-slate-300">
          {t('etablissement.brandingRestricted')}
        </p>
      ) : (
        <>
      <div className="mt-6 grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-700 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-950/30">
          <div className="flex min-w-0 items-start gap-3">
            <EstablishmentLogo src={centre.logoUrl} name={centre.nom} size="lg" shape="rounded" />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-slate-500">{t('etablissement.logoLabel')}</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">{t('etablissement.logoDescription')}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              value={logoDraft}
              onChange={event => setLogoDraft(event.target.value)}
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none transition focus:border-[var(--accent)] dark:border-slate-700 dark:bg-slate-900"
              placeholder="https://..."
              inputMode="url"
            />
            <button
              type="button"
              onClick={() => void persistLogo(logoDraft.trim() || null)}
              disabled={savingLogo}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              style={{ backgroundColor: accent }}
            >
              {savingLogo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}
              {t('etablissement.saveLogo')}
            </button>
          </div>

          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              {uploadTarget === 'logo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {t('etablissement.uploadLogo')}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                disabled={uploadingMedia || uploadTarget !== null}
                className="sr-only"
                onChange={event => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  if (file) void uploadAndAssign('logo', file)
                }}
              />
            </label>
            {imageMedia.length > 0 && (
              <select
                value=""
                disabled={savingLogo}
                onChange={event => {
                  const value = event.target.value
                  if (value) void persistLogo(value)
                }}
                className="min-h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="">{t('etablissement.chooseUploadedLogo')}</option>
                {imageMedia.map(item => (
                  <option key={item.id} value={item.contentUrl}>{item.originalName || item.contentUrl}</option>
                ))}
              </select>
            )}
          </div>

          {centre.logoUrl && (
            <button
              type="button"
              onClick={() => void persistLogo(null)}
              disabled={savingLogo}
              className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:bg-white disabled:opacity-60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('etablissement.removeLogo')}
            </button>
          )}
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-950/30">
          {/* Aperçu panoramique de la couverture */}
          <div className="p-4 pb-0">
            <div className="relative overflow-hidden rounded-xl shadow-inner ring-1 ring-inset ring-black/10 dark:ring-white/10">
              <div className="relative aspect-[21/9] w-full sm:aspect-[21/8]">
                {centre.imageUrl ? (
                  <>
                    <img
                      src={imgUrl(centre.imageUrl) || centre.imageUrl}
                      alt={t('etablissement.currentCoverAlt', { name: centre.nom })}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#081A2E]/85 via-[#081A2E]/25 to-transparent"
                    />
                  </>
                ) : (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#16324F] via-[#1E3A5F] to-[#0B2440]"
                  >
                    <div className="absolute -left-16 -top-20 h-56 w-56 rounded-full bg-emerald-400/20 blur-3xl" />
                    <div className="absolute right-[-3rem] top-1/4 h-48 w-48 rounded-full bg-sky-400/15 blur-3xl" />
                    <div className="absolute inset-0 grid place-items-center p-3">
                      <div className="text-center">
                        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-white/15 bg-white/10 shadow-lg backdrop-blur-sm">
                          <ImageIcon className="h-5 w-5 text-white/80" />
                        </div>
                        <p className="mt-2 font-display text-xs font-semibold text-white">
                          {t('etablissement.heroCoverEmptyTitle')}
                        </p>
                        <p className="mx-auto mt-1 max-w-[17rem] text-[10px] leading-4 text-white/60">
                          {t('etablissement.heroCoverEmptyDescription')}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Identité de l’établissement superposée */}
                <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-3 sm:p-4">
                  <div className="shrink-0 overflow-hidden rounded-xl border-2 border-white/90 bg-white shadow-lg">
                    <EstablishmentLogo src={centre.logoUrl} name={centre.nom} size="md" shape="rounded" />
                  </div>
                  <div className="min-w-0 flex-1 pb-0.5">
                    <p className="truncate font-display text-sm font-semibold text-white drop-shadow-sm sm:text-base">
                      {centre.nom}
                    </p>
                    {centre.ville ? (
                      <p className="mt-0.5 truncate text-[10px] font-medium text-white/85 sm:text-[11px]">
                        {centre.ville}
                      </p>
                    ) : null}
                  </div>
                  {centre.imageUrl ? (
                    <span className="mb-0.5 hidden shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-black/35 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-sm md:inline-flex">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      {t('etablissement.coverActive')}
                    </span>
                  ) : null}
                </div>

                {uploadTarget === 'cover' || settingCover ? (
                  <div className="absolute inset-0 grid place-items-center bg-[#081A2E]/55 backdrop-blur-[2px]">
                    <Loader2 className="h-6 w-6 animate-spin text-white" aria-hidden="true" />
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div className="p-4">
            <p className="text-[13px] font-semibold text-slate-600 dark:text-slate-300">{t('etablissement.heroCoverLabel')}</p>
            <p className="mt-0.5 text-xs leading-5 text-slate-500">{t('etablissement.heroCoverDescription')}</p>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label
                className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 dark:brightness-110"
                style={{ backgroundColor: accent }}
              >
                {uploadTarget === 'cover' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {t('etablissement.uploadCover')}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  disabled={uploadingMedia || uploadTarget !== null || settingCover}
                  className="sr-only"
                  onChange={event => {
                    const file = event.currentTarget.files?.[0]
                    event.currentTarget.value = ''
                    if (file) void uploadAndAssign('cover', file)
                  }}
                />
              </label>
              {imageMedia.length > 0 && (
                <select
                  disabled={settingCover}
                  value=""
                  onChange={event => {
                    const item = imageMedia.find(candidate => candidate.contentUrl === event.target.value)
                    if (item) void onSetCover(item)
                  }}
                  className="min-h-10 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="">{t('etablissement.chooseUploadedCover')}</option>
                  {imageMedia.map(item => (
                    <option key={item.id} value={item.contentUrl}>{item.originalName || item.contentUrl}</option>
                  ))}
                </select>
              )}
            </div>

            <p className="mt-2.5 text-[11px] leading-4 text-slate-400 dark:text-slate-500">
              {t('etablissement.heroCoverHint')}
            </p>

            {centre.imageUrl && (
              <button
                type="button"
                onClick={() => void onSetCover(null)}
                disabled={settingCover}
                className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-xl border border-red-200 px-3 text-xs font-semibold text-red-700 transition hover:border-red-300 hover:bg-red-50 disabled:opacity-60 dark:border-red-500/25 dark:text-red-300 dark:hover:bg-red-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('etablissement.removeCover')}
              </button>
            )}
          </div>
        </section>
      </div>

      <section className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-950/30">
        <div className="flex items-center gap-2">
          <Stamp className="h-4 w-4 text-slate-400" />
          <p className="text-[13px] font-semibold text-slate-500">{t('etablissement.stampSectionTitle')}</p>
        </div>
        <p className="mt-1 text-xs leading-5 text-slate-500">{t('etablissement.stampSectionDescription')}</p>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <div className="flex items-start gap-3">
              <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                {cachetDraft ? (
                  <img src={cachetDraft} alt={t('etablissement.stampPreviewAlt')} className="max-h-20 max-w-28 object-contain" />
                ) : centre.cachetUrl ? (
                  <img src={imgUrl(centre.cachetUrl) || centre.cachetUrl} alt={t('etablissement.stampPreviewAlt')} className="max-h-20 max-w-28 object-contain" />
                ) : (
                  <Stamp className="h-8 w-8 text-slate-300 dark:text-slate-600" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{t('etablissement.stampLabel')}</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">{t('etablissement.stampDescription')}</p>
              </div>
            </div>

            <label className="mt-3 inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              {processingCachet ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {processingCachet ? t('etablissement.stampProcessing') : t('etablissement.stampUpload')}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={processingCachet || savingCachet}
                className="sr-only"
                onChange={event => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  if (file) void onCachetFile(file)
                }}
              />
            </label>
            <p className="mt-1 text-[11px] text-slate-400">{t('etablissement.stampBackgroundRemovedHint')}</p>
          </div>

          <div>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('etablissement.directorNameLabel')}</span>
              <input
                type="text"
                value={dirigeantNomDraft}
                onChange={event => setDirigeantNomDraft(event.target.value)}
                maxLength={150}
                className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                placeholder={t('etablissement.directorNamePlaceholder')}
              />
            </label>
            <label className="mt-3 block">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('etablissement.directorGradeLabel')}</span>
              <input
                type="text"
                value={dirigeantGradeDraft}
                onChange={event => setDirigeantGradeDraft(event.target.value)}
                maxLength={120}
                className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                placeholder={t('etablissement.directorGradePlaceholder')}
              />
            </label>

            {centre.dirigeantSignature ? (
              <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-mint-600 dark:text-mint-400">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  {t('etablissement.directorSignedLabel')}
                </p>
                <img src={centre.dirigeantSignature.imageData} alt={t('etablissement.directorSignedLabel')} className="mt-2 max-h-14 w-auto" />
                <p className="mt-1 text-[11px] text-slate-400">
                  {centre.dirigeantSignature.hashShort} · {new Date(centre.dirigeantSignature.signedAt).toLocaleDateString('fr-FR')}
                </p>
              </div>
            ) : null}

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void persistCachet()}
                disabled={savingCachet || (!cachetDraft && dirigeantNomDraft.trim() === (centre.dirigeantNom ?? '') && dirigeantGradeDraft.trim() === (centre.dirigeantGrade ?? ''))}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
                style={{ backgroundColor: accent }}
              >
                {savingCachet ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                {t('etablissement.stampSave')}
              </button>
              <button
                type="button"
                onClick={() => void confirmDirectorSignature()}
                disabled={!mySignature || savingCachet}
                title={mySignature ? t('etablissement.directorSignHint') : t('signature.noneYet')}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
              >
                {centre.dirigeantSignature ? <BadgeCheck className="h-3.5 w-3.5" /> : <PenLine className="h-3.5 w-3.5" />}
                {centre.dirigeantSignature ? t('etablissement.directorSignAgain') : t('etablissement.directorSign')}
              </button>
            </div>
            {!mySignature && (
              <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-white p-3 dark:border-slate-600 dark:bg-slate-900">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{t('etablissement.directorPadTitle')}</p>
                <p className="mt-1 text-[11px] leading-5 text-slate-500">{t('etablissement.directorPadDescription')}</p>
                <div className="mt-2">
                  <SignaturePad value={dirSignatureDraft} onChange={setDirSignatureDraft} />
                </div>
                <button
                  type="button"
                  onClick={() => void saveMySignature()}
                  disabled={!dirSignatureDraft || savingMySignature}
                  className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ backgroundColor: accent }}
                >
                  {savingMySignature ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  {savingMySignature ? t('signature.saving') : t('signature.save')}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mt-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <p className="text-[13px] font-semibold text-slate-500">{t('etablissement.coverLibraryTitle')}</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">{t('etablissement.coverLibraryDescription')}</p>
          </div>
          <span className="text-[11px] font-semibold text-slate-400">
            {t('etablissement.coverProviderAttribution', { provider: coverProvider === 'pexels' ? 'Pexels' : 'Pixabay' })}
          </span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <input
            value={coverQuery}
            onChange={event => setCoverQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void searchCovers()
              }
            }}
            className="min-h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none transition focus:border-[var(--accent)] dark:border-slate-700 dark:bg-slate-900"
            placeholder={t('etablissement.coverSearchPlaceholder')}
            maxLength={100}
          />
          <select
            value={coverProvider}
            onChange={event => {
              setCoverProvider(event.target.value as 'pexels' | 'pixabay')
              setCoverResults([])
              setCoverFeedback(null)
            }}
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="pexels">Pexels</option>
            <option value="pixabay">Pixabay</option>
          </select>
          <button
            type="button"
            onClick={() => void searchCovers()}
            disabled={coverSearching || coverQuery.trim().length < 2}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
          >
            {coverSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            {coverSearching ? t('etablissement.searching') : t('etablissement.search')}
          </button>
        </div>

        {coverFeedback && (
          <p role="status" className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-xs leading-5 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
            {coverFeedback}
          </p>
        )}

        {coverResults.length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {coverResults.map((result) => (
              <article key={`${coverProvider}:${result.id}`} className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => void importProviderCover(result)}
                  disabled={settingCover || uploadingMedia || importingCoverId !== null}
                  className="group block w-full text-left disabled:cursor-wait disabled:opacity-60"
                >
                  <img
                    src={result.previewUrl}
                    alt={t('etablissement.coverResultAlt', { author: result.author })}
                    className="aspect-[4/3] w-full object-cover transition duration-200"
                  />
                  <span className="block truncate px-2.5 pt-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {importingCoverId === result.id ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {t('etablissement.coverImporting')}
                      </span>
                    ) : t('etablissement.useThisCover')}
                  </span>
                </button>
                <a
                  href={result.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-7 items-center gap-1 truncate px-2.5 pb-2 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {result.author}
                  <ArrowUpRight className="h-3 w-3 shrink-0" />
                </a>
              </article>
            ))}
          </div>
        )}
      </section>
        </>
      )}
      <button
        type="button"
        onClick={onReset}
        className="mt-5 inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        {t('etablissement.resetSettings')}
      </button>
    </GlassCard>
  )
}
