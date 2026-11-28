'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { useGreeting } from '@/hooks/useGreeting'
import {
  Activity,
  Ambulance,
  Archive,
  ArrowUpRight,
  Baby,
  ClipboardList,
  FileText,
  FlaskConical,
  Globe,
  Package,
  ScanLine,
  Settings,
  Star,
  Stethoscope,
  Syringe,
  TrendingUp,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import api from '../../../api/axios'
import StoriesDashboardWidget from '../../../components/stories/StoriesDashboardWidget'
import RemindersCard from '../../../components/reminders/RemindersCard'
import { usePhotoSrc } from '../../../hooks/usePhotoSrc'
import { personnelInitials } from '../../../lib/personnel'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'

async function dashboardFetcher(url: string) {
  const res = await api.get(url)
  return res.data
}

const CHART_COLORS = ['var(--dashboard-accent)', '#10B981']

/** Types de personnel disposant d'un jeu de KPI dédié. */
const KNOWN_TYPES = [
  'RECEPTIONNISTE',
  'INFIRMIER',
  'AIDE_SOIGNANT',
  'SAGE_FEMME',
  'PHARMACIEN',
  'AMBULANCIER',
  'TECHNICIEN_LABO',
  'MANIPULATEUR_RADIO',
  'ARCHIVISTE',
]

type ActivitePoint = {
  date: string
  admissions: number
  soins: number
  consultations: number
  pharmacie: number
}

type DashboardData = {
  typePersonnel?: string
  etablissement?: { id?: number; nom?: string } | null
  stats?: Record<string, any>
  activite?: ActivitePoint[]
  dossiers?: { statuts?: Record<string, number>; total?: number; visites?: number }
  notation?: { noteMoyenne?: number; totalAvis?: number; distribution?: Record<string, number> }
  identite?: {
    id?: string
    photoProfil?: string | null
    photoCouverture?: string | null
    fonction?: string | null
    numeroOrdre?: string | null
    nom?: string | null
    prenom?: string | null
  }
}

function KpiCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="dashboard-panel min-h-28 rounded-xl border p-5">
      <p className="text-sm text-[var(--dashboard-text-muted)]">{label}</p>
      <p className="mt-3 font-mono text-3xl font-medium leading-none tabular-nums">{value}</p>
    </div>
  )
}

function ReceptionStats({ stats }: { stats: Record<string, number> }) {
  const { t } = useTranslation()
  return (
    <>
      <KpiCard
        label={t('personnel.dashboard.dossiersOuverts')}
        value={stats?.dossiersOuverts ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.admissionsJour')}
        value={stats?.admissionsJour ?? 0}
      />
    </>
  )
}

function CareStats({ stats }: { stats: Record<string, any> }) {
  const { t } = useTranslation()
  return (
    <>
      <KpiCard
        label={t('personnel.dashboard.soinsPlanifies')}
        value={stats?.soins?.PLANIFIE ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.soinsRealisesJour')}
        value={stats?.realisesJour ?? 0}
      />
    </>
  )
}

/** KPIs de la feuille de nursing (aide-soignant) : actes + patients suivis. */
function NursingStats({ stats }: { stats: Record<string, any> }) {
  const { t } = useTranslation()
  return (
    <>
      <KpiCard
        label={t('personnel.dashboard.nursingActesJour')}
        value={stats?.actesJour ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.nursingPatientsJour')}
        value={stats?.patientsVusJour ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.nursingTransmissionsJour')}
        value={stats?.transmissionsJour ?? 0}
      />
    </>
  )
}

function PharmacyStats({ stats }: { stats: Record<string, any> }) {
  const { t } = useTranslation()
  return (
    <>
      <KpiCard
        label={t('personnel.dashboard.ordonnancesRecues')}
        value={stats?.ordonnances?.RECUE ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.enAttentePaiement')}
        value={stats?.ordonnances?.FACTUREE ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.aAdministrer')}
        value={stats?.ordonnances?.A_ADMINISTRER ?? 0}
      />
    </>
  )
}

function AmbulanceStats({ stats }: { stats: Record<string, any> }) {
  const { t } = useTranslation()
  return (
    <>
      <KpiCard
        label={t('personnel.dashboard.interventionsJour')}
        value={stats?.interventionsJour ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.sosEnCours')}
        value={stats?.sos?.EN_COURS ?? stats?.sos?.EN_COURSE ?? 0}
      />
    </>
  )
}

function SpecialisedStats({ stats }: { stats: Record<string, any> }) {
  const { t } = useTranslation()
  return (
    <>
      <KpiCard
        label={t('personnel.dashboard.resultatsJour')}
        value={stats?.resultatsJour ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.documentsJour')}
        value={stats?.documentsJour ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.dossiersOuverts')}
        value={stats?.dossiersOuverts ?? 0}
      />
    </>
  )
}

function MaternityStats({ stats }: { stats: Record<string, any> }) {
  const { t } = useTranslation()
  return (
    <>
      <KpiCard
        label={t('personnel.dashboard.grossessesSuivies')}
        value={stats?.suivies ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.naissancesImminentes')}
        value={stats?.imminentes ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.grossessesARisque')}
        value={stats?.risqueEleve ?? 0}
      />
    </>
  )
}

function ImagingStats({ stats }: { stats: Record<string, any> }) {
  const { t } = useTranslation()
  return (
    <>
      <KpiCard
        label={t('personnel.dashboard.examensProgrammesJour')}
        value={stats?.programmesJour ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.comptesRendusAValider')}
        value={stats?.aValider ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.publiesJour')}
        value={stats?.publiesJour ?? 0}
      />
    </>
  )
}

function ArchiveStats({ stats }: { stats: Record<string, any> }) {
  const { t } = useTranslation()
  return (
    <>
      <KpiCard
        label={t('personnel.dashboard.archivesEnAttente')}
        value={stats?.enAttente ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.archivageEnCours')}
        value={stats?.enCours ?? 0}
      />
      <KpiCard
        label={t('personnel.dashboard.consultationsMois')}
        value={stats?.consultationsMois ?? 0}
      />
    </>
  )
}

/** Courbe d'activité des 14 derniers jours (admissions, soins, consultations). */
function ActiviteChart({ activite }: { activite: ActivitePoint[] }) {
  const { t, i18n } = useTranslation()

  const data = useMemo(
    () =>
      (activite ?? []).map((point) => ({
        ...point,
        jour: new Date(point.date).toLocaleDateString(i18n.language?.startsWith('en') ? 'en-GB' : 'fr-CM', {
          day: '2-digit',
          month: '2-digit',
        }),
      })),
    [activite, i18n.language],
  )

  if (data.length === 0) {
    return <p className="px-2 py-10 text-center text-xs text-[#6B7C93] dark:text-white/45">{t('personnel.dashboard.pasDeDonnees')}</p>
  }

  return (
    <>
      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="admGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--dashboard-text)" stopOpacity={0.35} />
                <stop offset="100%" stopColor="var(--dashboard-text)" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="soinGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#10B981" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
            <XAxis dataKey="jour" tick={{ fontSize: 12, fill: 'var(--dashboard-text-muted)' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 12, fill: 'var(--dashboard-text-muted)' }} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip
              contentStyle={{
                borderRadius: 12,
                border: '1px solid var(--dashboard-border)',
                background: 'var(--dashboard-surface)',
                color: 'var(--dashboard-text)',
                boxShadow: 'none',
                fontSize: 12,
              }}
              labelStyle={{ fontWeight: 500, color: 'var(--dashboard-text)' }}
            />
            <Area
              type="monotone"
              dataKey="admissions"
              name={t('personnel.dashboard.admissions')}
              stroke="var(--dashboard-text)"
              strokeWidth={2}
              isAnimationActive={false}
              fill="url(#admGradient)"
            />
            <Area
              type="monotone"
              dataKey="soins"
              name={t('personnel.dashboard.soins')}
              stroke="#10B981"
              strokeWidth={2}
              isAnimationActive={false}
              fill="url(#soinGradient)"
            />
            <Area
              type="monotone"
              dataKey="consultations"
              name={t('personnel.dashboard.consultations')}
              stroke="#F59E0B"
              strokeWidth={2}
              isAnimationActive={false}
              fillOpacity={0}
            />
            <Area
              type="monotone"
              dataKey="pharmacie"
              name={t('personnel.dashboard.pharmacie')}
              stroke="#8B5CF6"
              strokeWidth={2}
              isAnimationActive={false}
              fillOpacity={0}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-[#EEF1F4] pt-3 dark:border-white/10">
        {[
          { color: 'var(--dashboard-text)', label: t('personnel.dashboard.admissions') },
          { color: '#10B981', label: t('personnel.dashboard.soins') },
          { color: '#F59E0B', label: t('personnel.dashboard.consultations') },
          { color: '#8B5CF6', label: t('personnel.dashboard.pharmacie') },
        ].map((serie) => (
          <span key={serie.label} className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#6B7C93] dark:text-white/50">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: serie.color }} aria-hidden="true" />
            {serie.label}
          </span>
        ))}
      </div>
    </>
  )
}

/** Répartition des dossiers (ouverts / clos) en anneau, total au centre. */
function DossiersChart({ dossiers }: { dossiers: DashboardData['dossiers'] }) {
  const { t } = useTranslation()

  const data = useMemo(
    () => [
      { name: t('personnel.dashboard.dossiersOuverts'), value: dossiers?.statuts?.OUVERT ?? 0 },
      { name: t('personnel.dashboard.dossiersClos'), value: dossiers?.statuts?.CLOS ?? 0 },
    ],
    [dossiers, t],
  )

  if ((dossiers?.total ?? 0) === 0) {
    return <p className="px-2 py-10 text-center text-xs text-[#6B7C93] dark:text-white/45">{t('personnel.dashboard.pasDeDonnees')}</p>
  }

  return (
    <>
      <div className="relative h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="88%"
              paddingAngle={3}
              stroke="none"
              isAnimationActive={false}
            >
              {data.map((entry, index) => (
                <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                borderRadius: 12,
                border: '1px solid var(--dashboard-border)',
                background: 'var(--dashboard-surface)',
                color: 'var(--dashboard-text)',
                boxShadow: 'none',
                fontSize: 12,
              }}
              labelStyle={{ fontWeight: 500, color: 'var(--dashboard-text)' }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-semibold tabular-nums text-[#0F2C52] dark:text-white">
            {dossiers?.total ?? 0}
          </span>
          <span className="text-[11px] font-medium text-[#8A9BAE] dark:text-white/40">
            {t('personnel.dashboard.dossiers')}
          </span>
        </div>
      </div>
      <ul className="mt-2 space-y-1.5">
        {data.map((entry, index) => (
          <li key={entry.name} className="flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold text-[#5D6C80] dark:text-white/60">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART_COLORS[index] }} aria-hidden="true" />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-[#0F2C52] dark:text-white">{entry.value}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Distribution des notes reçues par les patients (1 à 5 étoiles). */
function NotationChart({ notation }: { notation: DashboardData['notation'] }) {
  const { t } = useTranslation()

  const data = useMemo(
    () =>
      [5, 4, 3, 2, 1].map((note) => ({
        note: `${note}/5`,
        total: notation?.distribution?.[note] ?? 0,
      })),
    [notation],
  )

  if ((notation?.totalAvis ?? 0) === 0) {
    return <p className="px-2 py-10 text-center text-xs text-[#6B7C93] dark:text-white/45">{t('personnel.dashboard.pasAvis')}</p>
  }

  return (
    <div className="h-48 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
          <XAxis dataKey="note" tick={{ fontSize: 12, fill: 'var(--dashboard-text-muted)' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 12, fill: 'var(--dashboard-text-muted)' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              borderRadius: 12,
              border: '1px solid var(--dashboard-border)',
              background: 'var(--dashboard-surface)',
              color: 'var(--dashboard-text)',
              boxShadow: 'none',
              fontSize: 12,
            }}
            labelStyle={{ fontWeight: 500, color: 'var(--dashboard-text)' }}
            cursor={{ fill: 'rgba(30,58,95,0.05)' }}
          />
          <Bar dataKey="total" name={t('personnel.dashboard.avis')} fill="var(--dashboard-accent)" radius={[4, 4, 0, 0]} maxBarSize={38} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

type QuickAction = { href: string; labelKey: string; icon: LucideIcon }

const QUICK_ACTIONS: Record<string, QuickAction[]> = {
  RECEPTIONNISTE: [
    { href: '/personnel/accueil', labelKey: 'personnel.layout.accueil', icon: Users },
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
  ],
  INFIRMIER: [
    { href: '/personnel/accueil', labelKey: 'personnel.layout.accueil', icon: Users },
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/soins', labelKey: 'personnel.layout.soins', icon: Activity },
  ],
  AIDE_SOIGNANT: [
    { href: '/personnel/nursing', labelKey: 'personnel.layout.nursing', icon: ClipboardList },
    { href: '/personnel/accueil', labelKey: 'personnel.layout.accueil', icon: Users },
    { href: '/personnel/soins', labelKey: 'personnel.layout.soins', icon: Activity },
  ],
  PHARMACIEN: [
    { href: '/personnel/pharmacie', labelKey: 'personnel.layout.pharmacie', icon: Package },
    { href: '/personnel/documents', labelKey: 'personnel.layout.documents', icon: FileText },
  ],
  AMBULANCIER: [
    { href: '/personnel/ambulance', labelKey: 'personnel.layout.ambulance', icon: Ambulance },
  ],
  SAGE_FEMME: [
    { href: '/personnel/maternite', labelKey: 'personnel.layout.maternite', icon: Baby },
    { href: '/personnel/vaccinations', labelKey: 'personnel.layout.vaccinations', icon: Syringe },
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/documents', labelKey: 'personnel.layout.documents', icon: FileText },
  ],
  TECHNICIEN_LABO: [
    { href: '/personnel/laboratoire', labelKey: 'personnel.layout.laboratoire', icon: FlaskConical },
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/documents', labelKey: 'personnel.layout.documents', icon: FileText },
    { href: '/personnel/suivi', labelKey: 'personnel.layout.suivi', icon: Activity },
  ],
  MANIPULATEUR_RADIO: [
    { href: '/personnel/imagerie', labelKey: 'personnel.layout.imagerie', icon: ScanLine },
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/documents', labelKey: 'personnel.layout.documents', icon: FileText },
    { href: '/personnel/suivi', labelKey: 'personnel.layout.suivi', icon: Activity },
  ],
  ARCHIVISTE: [
    { href: '/personnel/archives', labelKey: 'personnel.layout.archives', icon: Archive },
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/documents', labelKey: 'personnel.layout.documents', icon: FileText },
    { href: '/personnel/suivi', labelKey: 'personnel.layout.suivi', icon: Activity },
  ],
}

export default function PersonnelDashboardPage() {
  const { t } = useTranslation()
  const { data, isLoading, error, mutate, isValidating } = useSWR<DashboardData>('/api/personnel/dashboard', dashboardFetcher, {
    revalidateOnFocus: false,
    keepPreviousData: true,
  })

  const identite = data?.identite ?? {}
  const { src: photo, onError: onPhotoError } = usePhotoSrc(identite.photoProfil)
  const { src: cover } = usePhotoSrc(identite.photoCouverture)

  // Tous les hooks doivent être appelés avant les retours anticipés : sinon
  // React voit un nombre de hooks différent entre le chargement et les données.
  const stats = data?.stats ?? {}
  const statDetails = useMemo(() => {
    const rows: Array<{ label: string; value: number }> = []
    const walk = (value: any, prefix = '') => {
      if (!value || typeof value !== 'object') return
      for (const [key, entry] of Object.entries(value)) {
        const label = prefix ? `${prefix} · ${key}` : key
        if (typeof entry === 'number') rows.push({ label, value: entry })
        else if (entry && typeof entry === 'object') walk(entry, label)
      }
    }
    walk(stats)
    return rows
  }, [stats])
  const greeting = useGreeting()

  if (isLoading) {
    return <div className="flex justify-center py-24"><LoadingSpinner /></div>
  }

  if (error && !data) {
    return (
      <div className="p-6">
        <div role="alert" aria-busy={isValidating} className="dashboard-panel rounded-2xl border p-6 text-center text-sm">
          <p>{t('personnel.commun.erreur')}</p>
          <button
            type="button"
            onClick={() => void mutate()}
            disabled={isValidating}
            className="mt-4 inline-flex min-h-10 items-center rounded-full border border-[#C9D2DE] px-4 text-[13px] font-semibold text-[#0F2C52] transition hover:bg-[#FAF8F3] disabled:opacity-60 dark:border-white/20 dark:text-white dark:hover:bg-white/5"
          >
            {t('personnel.commun.reessayer')}
          </button>
        </div>
      </div>
    )
  }

  const type = data?.typePersonnel
  const knownType = type != null && KNOWN_TYPES.includes(type) ? type : null
  const notation = data?.notation ?? {}
  const noteMoyenne = Number(notation.noteMoyenne ?? 0)
  const totalAvis = Number(notation.totalAvis ?? 0)
  const fullName = `${identite.prenom ?? ''} ${identite.nom ?? ''}`.replace(/\s+/g, ' ').trim()
  const initiales = personnelInitials({ prenom: identite.prenom ?? '', nom: identite.nom ?? '' })
  const actions = (knownType ? QUICK_ACTIONS[knownType] : undefined) ?? []
  const roleLabel = knownType ? t(`personnel.layout.poste.${knownType}`) : t('personnel.layout.espace')

  return (
    <div className="w-full space-y-5 px-0 py-5">
      <section className="relative isolate overflow-hidden rounded-2xl border border-[#E1DCD0] bg-[#0B1A33] text-white dark:border-white/10">
        {cover ? (
          <Image src={cover} alt="" fill unoptimized sizes="100vw" className="object-cover opacity-25" />
        ) : null}

        <div className="relative flex flex-col gap-5 p-5 sm:p-7 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full border border-white/35 bg-[#E7F7F0] text-xl font-semibold text-[#14735A] sm:h-20 sm:w-20">
              {photo ? (
                <Image src={photo} alt={fullName} fill unoptimized sizes="80px" className="object-cover" onError={onPhotoError} />
              ) : (
                <span className="flex h-full w-full items-center justify-center">{initiales}</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="inline-flex flex-wrap items-center gap-2 text-[12px] font-semibold text-emerald-200/85">
                <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                {roleLabel}
                {data?.etablissement?.nom ? <span className="text-white/45">· {data.etablissement.nom}</span> : null}
              </p>
              <h1 className="mt-1.5 break-words font-display text-[1.7rem] font-semibold sm:text-[2rem]">
                {greeting}
              </h1>
              <p className="mt-1 max-w-xl text-[12px] leading-5 text-white/58">{t('personnel.dashboard.heroSousTitre')}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2.5 rounded-xl border border-white/12 bg-white/[0.08] px-3.5 py-2.5">
              <Star className="h-[20px] w-[20px] fill-amber-400 text-amber-400" aria-hidden="true" />
              <div>
                <p className="text-[11px] font-medium text-white/55">
                  {t('personnel.dashboard.notationRecue')}
                </p>
                <p className="text-[13px] font-semibold">
                  {noteMoyenne > 0 ? noteMoyenne.toFixed(1) : '-'}
                  <span className="ml-1.5 font-normal text-white/55">
                    {totalAvis > 0 ? t('personnel.profil.avisCount', { count: totalAvis }) : t('personnel.dashboard.pasAvis')}
                  </span>
                </p>
              </div>
            </div>

            {identite.id ? (
              <Link
                href={`/personnel/${identite.id}`}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-emerald-400 px-4 text-[13px] font-semibold text-[#062018] transition hover:bg-emerald-300"
              >
                {t('personnel.dashboard.voirMonProfil')}
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : null}

            <Link
              href="/personnel/parametres"
              aria-label={t('personnel.layout.parametres')}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {type === 'RECEPTIONNISTE' && <ReceptionStats stats={stats} />}
        {type === 'INFIRMIER' && <CareStats stats={stats} />}
        {type === 'AIDE_SOIGNANT' && <NursingStats stats={stats} />}
        {type === 'SAGE_FEMME' && <MaternityStats stats={stats} />}
        {type === 'PHARMACIEN' && <PharmacyStats stats={stats} />}
        {type === 'AMBULANCIER' && <AmbulanceStats stats={stats} />}
        {type === 'TECHNICIEN_LABO' && <SpecialisedStats stats={stats} />}
        {type === 'MANIPULATEUR_RADIO' && <ImagingStats stats={stats} />}
        {type === 'ARCHIVISTE' && <ArchiveStats stats={stats} />}
        {!knownType && (
          <div role="status" className="col-span-full rounded-xl border border-dashed border-[#D8D3C8] p-5 text-sm text-[#6B7C93] dark:border-white/15 dark:text-white/55">
            {t('personnel.dashboard.typeInconnu')}
          </div>
        )}
      </div>

      {statDetails.length > 0 && (
        <section className="rounded-md border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900/50">
          <h2 className="mb-1 text-[15px] font-semibold text-[#0F2C52] dark:text-white">
            {t('personnel.dashboard.statDetailsTitle', { defaultValue: 'Détails du poste' })}
          </h2>
          <p className="mb-4 text-[12px] text-slate-500">{t('personnel.dashboard.statDetailsHint', { defaultValue: 'Tous les indicateurs transmis par votre établissement.' })}</p>
          <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {statDetails.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-white/5">
                <span className="min-w-0 truncate text-[11px] font-medium text-slate-500">{row.label.replace(/([A-Z])/g, ' $1')}</span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[#0F2C52] dark:text-white">{row.value}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <RemindersCard />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section className="dashboard-panel rounded-2xl border p-4 sm:p-5">
          <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#EAF0F7] text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
              </span>
              {t('personnel.dashboard.activite14j')}
            </h2>
            <span className="text-[11px] font-semibold text-[#6B7C93] dark:text-white/45">
              {t('personnel.dashboard.visitesTotales')} : {data?.dossiers?.visites ?? 0}
            </span>
          </header>
          <ActiviteChart activite={data?.activite ?? []} />
        </section>

        <div className="space-y-4">
          {actions.length > 0 ? (
            <section className="dashboard-panel rounded-2xl border p-4 sm:p-5">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#E7F7F0] text-[#14735A] dark:bg-white/5 dark:text-emerald-300">
                  <Zap className="h-4 w-4" aria-hidden="true" />
                </span>
                {t('personnel.dashboard.actionsRapides')}
              </h2>
              <div className="mt-3 grid gap-2">
                {actions.map((action) => {
                  const Icon = action.icon
                  return (
                    <Link
                      key={action.href}
                      href={action.href}
                      className="group flex items-center justify-between gap-3 rounded-xl border border-[#EEF1F4] px-3 py-2.5 transition hover:border-[#C9D2DE] hover:bg-[#FAF8F3] dark:border-white/10 dark:hover:border-white/20 dark:hover:bg-white/5"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#F3F0E8] text-[#1E3A5F] transition group-hover:bg-[#E7F7F0] group-hover:text-[#14735A] dark:bg-white/5 dark:text-emerald-300">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t(action.labelKey)}</span>
                      </span>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-[#8A9BAE] transition group-hover:text-[#14735A] dark:text-white/35" aria-hidden="true" />
                    </Link>
                  )
                })}
              </div>
            </section>
          ) : null}

          <section className="dashboard-panel rounded-2xl border p-4 sm:p-5">
            <h2 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
              {t('personnel.dashboard.identiteProfessionnelle')}
            </h2>
            <dl className="mt-3 space-y-2.5">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF1F4] pb-2.5 dark:border-white/10">
                <dt className="text-[11px] font-medium text-[#8A9BAE] dark:text-white/40">
                  {t('personnel.dashboard.fonction')}
                </dt>
                <dd className="max-w-[60%] text-right text-[13px] font-semibold text-[#0F2C52] dark:text-white">
                  {identite.fonction || t('personnel.profil.nonRenseigne')}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-[11px] font-medium text-[#8A9BAE] dark:text-white/40">
                  {t('personnel.dashboard.numeroOrdre')}
                </dt>
                <dd className="max-w-[60%] text-right text-[13px] font-semibold text-[#0F2C52] dark:text-white">
                  {identite.numeroOrdre || t('personnel.profil.nonRenseigne')}
                </dd>
              </div>
            </dl>

            <div className="mt-4 rounded-xl bg-[#E7F7F0] p-3 dark:bg-emerald-500/10">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#14735A] dark:text-emerald-300">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.dashboard.profilPublie')}
              </p>
              <p className="mt-1 text-xs leading-5 text-[#5D6C80] dark:text-white/55">
                {t('personnel.dashboard.profilPublieAvertissement')}
              </p>
              {identite.id ? (
                <Link
                  href={`/personnel/${identite.id}`}
                  className="mt-2 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-[#14735A] hover:underline dark:text-emerald-300"
                >
                  {t('personnel.dashboard.monProfilPublic')}
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          </section>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="dashboard-panel rounded-2xl border p-4 sm:p-5">
          <h2 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
            {t('personnel.dashboard.repartitionDossiers')}
          </h2>
          <DossiersChart dossiers={data?.dossiers} />
        </section>

        <section className="dashboard-panel rounded-2xl border p-4 sm:p-5">
          <h2 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
            {t('personnel.dashboard.notesRecues')}
          </h2>
          <NotationChart notation={notation} />
        </section>
      </div>

      <StoriesDashboardWidget />
    </div>
  )
}
