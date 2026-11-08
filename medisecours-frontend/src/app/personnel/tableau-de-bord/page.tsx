'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  Activity,
  Ambulance,
  ArrowUpRight,
  BadgeCheck,
  ClipboardList,
  Package,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Stethoscope,
  TrendingUp,
  Users,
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
import { usePhotoSrc } from '../../../hooks/usePhotoSrc'
import { personnelInitials } from '../../../lib/personnel'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'

async function dashboardFetcher(url: string) {
  const res = await api.get(url)
  return res.data
}

const CHART_COLORS = ['#1E3A5F', '#10B981', '#F59E0B', '#8B5CF6', '#EF4444']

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

type KpiTone = 'navy' | 'mint' | 'amber' | 'rose'

const KPI_TONES: Record<KpiTone, string> = {
  navy: 'bg-[#EAF0F7] text-[#1E3A5F]',
  mint: 'bg-[#E7F7F0] text-[#14735A]',
  amber: 'bg-[#FFF4DA] text-[#8A5A00]',
  rose: 'bg-[#FFEDEA] text-[#B23A2E]',
}

/** Tuile d'indicateur : valeur lisible, icône teintée, survol discret. */
function KpiCard({
  icon: Icon,
  label,
  value,
  tone = 'navy',
  caption,
}: {
  icon: LucideIcon
  label: string
  value: number | string
  tone?: KpiTone
  caption?: string
}) {
  return (
    <div className="group rounded-2xl border border-[#DCE6F0] bg-white p-4 shadow-[0_1px_2px_rgba(12,26,44,0.04)] transition duration-300 hover:-translate-y-0.5 hover:border-[#B9CCDD] hover:shadow-[0_18px_40px_-28px_rgba(12,26,44,0.45)] dark:border-white/10 dark:bg-[#0B1A33]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.09em] text-[#8A9BAE] dark:text-white/40">
            {label}
          </p>
          <p className="mt-2 font-display text-3xl font-extrabold tabular-nums tracking-[-0.02em] text-[#0F2C52] dark:text-white">
            {value}
          </p>
          {caption ? (
            <p className="mt-1 text-[11px] font-semibold text-[#6B7C93] dark:text-white/45">{caption}</p>
          ) : null}
        </div>
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${KPI_TONES[tone]}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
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
        icon={ClipboardList}
        tone="navy"
      />
      <KpiCard
        label={t('personnel.dashboard.admissionsJour')}
        value={stats?.admissionsJour ?? 0}
        icon={Users}
        tone="mint"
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
        icon={Activity}
        tone="navy"
      />
      <KpiCard
        label={t('personnel.dashboard.soinsRealisesJour')}
        value={stats?.realisesJour ?? 0}
        icon={ClipboardList}
        tone="mint"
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
        icon={Package}
        tone="navy"
      />
      <KpiCard
        label={t('personnel.dashboard.enAttentePaiement')}
        value={stats?.ordonnances?.FACTUREE ?? 0}
        icon={ClipboardList}
        tone="amber"
      />
      <KpiCard
        label={t('personnel.dashboard.aAdministrer')}
        value={stats?.ordonnances?.A_ADMINISTRER ?? 0}
        icon={Activity}
        tone="mint"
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
        icon={Ambulance}
        tone="rose"
      />
      <KpiCard
        label={t('personnel.dashboard.sosEnCours')}
        value={stats?.sos?.EN_COURS ?? stats?.sos?.EN_COURSE ?? 0}
        icon={Activity}
        tone="amber"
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
        icon={Activity}
        tone="navy"
      />
      <KpiCard
        label={t('personnel.dashboard.documentsJour')}
        value={stats?.documentsJour ?? 0}
        icon={ClipboardList}
        tone="mint"
      />
      <KpiCard
        label={t('personnel.dashboard.dossiersOuverts')}
        value={stats?.dossiersOuverts ?? 0}
        icon={Users}
        tone="amber"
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
                <stop offset="0%" stopColor="#1E3A5F" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#1E3A5F" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="soinGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#10B981" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
            <XAxis dataKey="jour" tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip
              contentStyle={{
                borderRadius: 12,
                border: '1px solid #DCE6F0',
                fontSize: 12,
                boxShadow: '0 18px 40px -24px rgba(12,26,44,0.45)',
              }}
              labelStyle={{ fontWeight: 700, color: '#0F2C52' }}
            />
            <Area
              type="monotone"
              dataKey="admissions"
              name={t('personnel.dashboard.admissions')}
              stroke="#1E3A5F"
              strokeWidth={2}
              fill="url(#admGradient)"
            />
            <Area
              type="monotone"
              dataKey="soins"
              name={t('personnel.dashboard.soins')}
              stroke="#10B981"
              strokeWidth={2}
              fill="url(#soinGradient)"
            />
            <Area
              type="monotone"
              dataKey="consultations"
              name={t('personnel.dashboard.consultations')}
              stroke="#F59E0B"
              strokeWidth={2}
              fillOpacity={0}
            />
            <Area
              type="monotone"
              dataKey="pharmacie"
              name={t('personnel.dashboard.pharmacie')}
              stroke="#8B5CF6"
              strokeWidth={2}
              fillOpacity={0}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-[#EDF3F8] pt-3 dark:border-white/10">
        {[
          { color: '#1E3A5F', label: t('personnel.dashboard.admissions') },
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
            >
              {data.map((entry, index) => (
                <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                borderRadius: 12,
                border: '1px solid #DCE6F0',
                fontSize: 12,
                boxShadow: '0 18px 40px -24px rgba(12,26,44,0.45)',
              }}
              labelStyle={{ fontWeight: 700, color: '#0F2C52' }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-extrabold tabular-nums text-[#0F2C52] dark:text-white">
            {dossiers?.total ?? 0}
          </span>
          <span className="text-[10px] font-black uppercase tracking-[0.08em] text-[#8A9BAE] dark:text-white/40">
            {t('personnel.dashboard.dossiers')}
          </span>
        </div>
      </div>
      <ul className="mt-2 space-y-1.5">
        {data.map((entry, index) => (
          <li key={entry.name} className="flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold text-[#466F99] dark:text-white/60">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART_COLORS[index] }} aria-hidden="true" />
              {entry.name}
            </span>
            <span className="font-bold tabular-nums text-[#0F2C52] dark:text-white">{entry.value}</span>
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
        note: `${note}★`,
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
          <XAxis dataKey="note" tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              borderRadius: 12,
              border: '1px solid #DCE6F0',
              fontSize: 12,
              boxShadow: '0 18px 40px -24px rgba(12,26,44,0.45)',
            }}
            labelStyle={{ fontWeight: 700, color: '#0F2C52' }}
            cursor={{ fill: 'rgba(30,58,95,0.05)' }}
          />
          <Bar dataKey="total" name={t('personnel.dashboard.avis')} radius={[6, 6, 0, 0]} maxBarSize={38}>
            {data.map((entry, index) => (
              <Cell key={entry.note} fill={CHART_COLORS[index % CHART_COLORS.length]} />
            ))}
          </Bar>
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
    { href: '/personnel/accueil', labelKey: 'personnel.layout.accueil', icon: Users },
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/soins', labelKey: 'personnel.layout.soins', icon: Activity },
  ],
  PHARMACIEN: [
    { href: '/personnel/pharmacie', labelKey: 'personnel.layout.pharmacie', icon: Package },
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
  ],
  AMBULANCIER: [
    { href: '/personnel/ambulance', labelKey: 'personnel.layout.ambulance', icon: Ambulance },
  ],
  SAGE_FEMME: [
    { href: '/personnel/accueil', labelKey: 'personnel.layout.accueil', icon: Users },
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/soins', labelKey: 'personnel.layout.soins', icon: Activity },
    { href: '/personnel/documents', labelKey: 'personnel.layout.documents', icon: ClipboardList },
  ],
  TECHNICIEN_LABO: [
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/documents', labelKey: 'personnel.layout.documents', icon: ClipboardList },
    { href: '/personnel/suivi', labelKey: 'personnel.layout.suivi', icon: Activity },
  ],
  MANIPULATEUR_RADIO: [
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/documents', labelKey: 'personnel.layout.documents', icon: ClipboardList },
    { href: '/personnel/suivi', labelKey: 'personnel.layout.suivi', icon: Activity },
  ],
  ARCHIVISTE: [
    { href: '/personnel/dossiers', labelKey: 'personnel.layout.dossiers', icon: ClipboardList },
    { href: '/personnel/documents', labelKey: 'personnel.layout.documents', icon: ClipboardList },
    { href: '/personnel/suivi', labelKey: 'personnel.layout.suivi', icon: Activity },
  ],
}

export default function PersonnelDashboardPage() {
  const { t } = useTranslation()
  const { data, isLoading, error } = useSWR<DashboardData>('/api/personnel/dashboard', dashboardFetcher, {
    revalidateOnFocus: false,
    keepPreviousData: true,
  })

  const identite = data?.identite ?? {}
  const { src: photo, onError: onPhotoError } = usePhotoSrc(identite.photoProfil)
  const { src: cover } = usePhotoSrc(identite.photoCouverture)

  if (isLoading) {
    return <div className="flex justify-center py-24"><LoadingSpinner /></div>
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="rounded-2xl border border-[#DCE6F0] bg-white p-6 text-center text-sm text-[#6B7C93] dark:border-white/10 dark:bg-[#0B1A33] dark:text-white/55">
          {t('personnel.commun.erreur')}
        </div>
      </div>
    )
  }

  const type = data?.typePersonnel
  const stats = data?.stats ?? {}
  const notation = data?.notation ?? {}
  const noteMoyenne = Number(notation.noteMoyenne ?? 0)
  const totalAvis = Number(notation.totalAvis ?? 0)
  const fullName = `${identite.prenom ?? ''} ${identite.nom ?? ''}`.replace(/\s+/g, ' ').trim()
  const initiales = personnelInitials({ prenom: identite.prenom ?? '', nom: identite.nom ?? '' })
  const actions = (type ? QUICK_ACTIONS[type] : undefined) ?? []
  const roleLabel = type ? t(`personnel.layout.poste.${type}`) : ''

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      {/* ── Identité et confiance des patients ─────────────────────────── */}
      <section className="relative isolate overflow-hidden rounded-3xl border border-[#DCE6F0] bg-[#0B1A33] text-white shadow-[0_32px_90px_-58px_rgba(12,26,44,0.95)] dark:border-white/10">
        {cover ? (
          <Image src={cover} alt="" fill unoptimized sizes="100vw" className="object-cover opacity-30" />
        ) : null}
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#0B1A33]/95 via-[#12345A]/90 to-[#1E6B58]/80"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 opacity-30"
          aria-hidden="true"
          style={{
            backgroundImage:
              'radial-gradient(circle at 15% 20%, rgba(255,255,255,.35) 0, transparent 42%), radial-gradient(circle at 88% 80%, rgba(52,211,153,.45) 0, transparent 42%)',
          }}
        />

        <div className="relative flex flex-col gap-5 p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-white/70 bg-[#E7F7F0] text-xl font-black text-[#14735A] shadow-lg sm:h-20 sm:w-20">
              {photo ? (
                <Image src={photo} alt={fullName} fill unoptimized sizes="80px" className="object-cover" onError={onPhotoError} />
              ) : (
                <span className="flex h-full w-full items-center justify-center">{initiales}</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="inline-flex flex-wrap items-center gap-2 text-[11px] font-black uppercase tracking-[0.12em] text-emerald-200/80">
                <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                {roleLabel}
                {data?.etablissement?.nom ? <span className="text-white/45">· {data.etablissement.nom}</span> : null}
              </p>
              <h1 className="mt-1.5 break-words font-display text-2xl font-extrabold tracking-[-0.02em] sm:text-3xl">
                {fullName || t('personnel.layout.espace')}
              </h1>
              <p className="mt-1 text-xs leading-5 text-white/60">{t('personnel.dashboard.heroSousTitre')}</p>
              <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-white/65">
                <BadgeCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                {t('personnel.profil.compteCertifie')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2 backdrop-blur">
              <Star className="h-5 w-5 fill-amber-400 text-amber-400" aria-hidden="true" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-white/55">
                  {t('personnel.dashboard.notationRecue')}
                </p>
                <p className="text-sm font-extrabold">
                  {noteMoyenne > 0 ? noteMoyenne.toFixed(1) : '—'}
                  <span className="ml-1 font-semibold text-white/55">({totalAvis})</span>
                </p>
              </div>
            </div>

            {identite.id ? (
              <Link
                href={`/personnel/${identite.id}`}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-emerald-400 px-4 text-sm font-bold text-[#062018] transition hover:bg-emerald-300"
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

      {/* ── Indicateurs du poste ───────────────────────────────────────── */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(type === 'RECEPTIONNISTE' || type === 'ARCHIVISTE') && <ReceptionStats stats={stats} />}
        {(type === 'INFIRMIER' || type === 'AIDE_SOIGNANT' || type === 'SAGE_FEMME') && <CareStats stats={stats} />}
        {type === 'PHARMACIEN' && <PharmacyStats stats={stats} />}
        {type === 'AMBULANCIER' && <AmbulanceStats stats={stats} />}
        {(type === 'TECHNICIEN_LABO' || type === 'MANIPULATEUR_RADIO') && <SpecialisedStats stats={stats} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* ── Activité ─────────────────────────────────────────────────── */}
        <section className="rounded-2xl border border-[#DCE6F0] bg-white p-4 shadow-[0_1px_2px_rgba(12,26,44,0.04)] dark:border-white/10 dark:bg-[#0B1A33] sm:p-5">
          <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-sm font-extrabold text-[#0F2C52] dark:text-white">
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
          {/* ── Actions rapides ────────────────────────────────────────── */}
          {actions.length > 0 ? (
            <section className="rounded-2xl border border-[#DCE6F0] bg-white p-4 shadow-[0_1px_2px_rgba(12,26,44,0.04)] dark:border-white/10 dark:bg-[#0B1A33] sm:p-5">
              <h2 className="flex items-center gap-2 font-display text-sm font-extrabold text-[#0F2C52] dark:text-white">
                <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                {t('personnel.dashboard.actionsRapides')}
              </h2>
              <div className="mt-3 grid gap-2">
                {actions.map((action) => {
                  const Icon = action.icon
                  return (
                    <Link
                      key={action.href}
                      href={action.href}
                      className="group flex items-center justify-between gap-3 rounded-xl border border-[#EDF3F8] px-3 py-2.5 transition hover:border-[#B9CCDD] hover:bg-[#F8FBFE] dark:border-white/10 dark:hover:border-white/20 dark:hover:bg-white/5"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#F1F6FA] text-[#1E3A5F] transition group-hover:bg-[#E7F7F0] group-hover:text-[#14735A] dark:bg-white/5 dark:text-emerald-300">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="text-sm font-bold text-[#0F2C52] dark:text-white">{t(action.labelKey)}</span>
                      </span>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-[#8A9BAE] transition group-hover:text-[#14735A] dark:text-white/35" aria-hidden="true" />
                    </Link>
                  )
                })}
              </div>
            </section>
          ) : null}

          {/* ── Identité professionnelle ───────────────────────────────── */}
          <section className="rounded-2xl border border-[#DCE6F0] bg-white p-4 shadow-[0_1px_2px_rgba(12,26,44,0.04)] dark:border-white/10 dark:bg-[#0B1A33] sm:p-5">
            <h2 className="font-display text-sm font-extrabold text-[#0F2C52] dark:text-white">
              {t('personnel.dashboard.identiteProfessionnelle')}
            </h2>
            <dl className="mt-3 space-y-2.5">
              <div className="flex items-start justify-between gap-3 border-b border-[#EDF3F8] pb-2.5 dark:border-white/10">
                <dt className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#8A9BAE] dark:text-white/40">
                  {t('personnel.dashboard.fonction')}
                </dt>
                <dd className="max-w-[60%] text-right text-sm font-bold text-[#0F2C52] dark:text-white">
                  {identite.fonction || '—'}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#8A9BAE] dark:text-white/40">
                  {t('personnel.dashboard.numeroOrdre')}
                </dt>
                <dd className="max-w-[60%] text-right text-sm font-bold text-[#0F2C52] dark:text-white">
                  {identite.numeroOrdre || '—'}
                </dd>
              </div>
            </dl>

            <div className="mt-4 rounded-xl bg-[#E7F7F0] p-3 dark:bg-emerald-500/10">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#14735A] dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.dashboard.profilPublie')}
              </p>
              <p className="mt-1 text-xs leading-5 text-[#466F99] dark:text-white/55">
                {t('personnel.dashboard.profilPublieAvertissement')}
              </p>
              {identite.id ? (
                <Link
                  href={`/personnel/${identite.id}`}
                  className="mt-2 inline-flex min-h-8 items-center gap-1 text-xs font-bold text-[#14735A] hover:underline dark:text-emerald-300"
                >
                  {t('personnel.dashboard.monProfilPublic')}
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          </section>
        </div>
      </div>

      {/* ── Dossiers et notation ───────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#DCE6F0] bg-white p-4 shadow-[0_1px_2px_rgba(12,26,44,0.04)] dark:border-white/10 dark:bg-[#0B1A33] sm:p-5">
          <h2 className="font-display text-sm font-extrabold text-[#0F2C52] dark:text-white">
            {t('personnel.dashboard.repartitionDossiers')}
          </h2>
          <DossiersChart dossiers={data?.dossiers} />
        </section>

        <section className="rounded-2xl border border-[#DCE6F0] bg-white p-4 shadow-[0_1px_2px_rgba(12,26,44,0.04)] dark:border-white/10 dark:bg-[#0B1A33] sm:p-5">
          <h2 className="font-display text-sm font-extrabold text-[#0F2C52] dark:text-white">
            {t('personnel.dashboard.notesRecues')}
          </h2>
          <NotationChart notation={notation} />
        </section>
      </div>
    </div>
  )
}
