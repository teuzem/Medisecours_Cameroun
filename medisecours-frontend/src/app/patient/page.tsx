'use client'

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  Baby,
  BellRing,
  Building2,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  FolderOpen,
  Heart,
  MessageSquare,
  Bell,
  Navigation,
  Settings,
  Siren,
  Star,
  Syringe,
} from 'lucide-react'
import useSWR from 'swr'
import { useGreeting } from '../../hooks/useGreeting'
import { fetcher, fetcherIds } from '../../lib/fetcher'
import {
  CONSULTATIONS_KEY,
  ETABLISSEMENTS_KEY,
  FAVORIS_KEY,
  PATIENT_CONSULTATIONS_STATS_KEY,
  PATIENT_MATERNITE_KEY,
  PATIENT_RAPPELS_KEY,
  PATIENT_VACCINATIONS_KEY,
  UNREAD_MESSAGES_KEY,
  UNREAD_NOTIFICATIONS_KEY,
} from '../../lib/keys'
import StoriesDashboardWidget from '../../components/stories/StoriesDashboardWidget'
import GlassCard from '../../components/ui/GlassCard'
import RemindersCard from '../../components/reminders/RemindersCard'
import StatCard from '../../components/ui/StatCard'
import EstablishmentCard from '../../components/patient/EstablishmentCard'
import PatientAnalytics from '../../components/patient/PatientAnalytics'
import type { CarteCentre } from '../../lib/carte'
import { haversineKm } from '../../lib/carte'
import { extractArray } from '../../lib/api'

type ConsultationStats = { total: number; pending: number; inProgress: number; finished: number; cancelled: number }

type Rappel = {
  type: 'ANC' | 'DPA' | 'CPON' | 'VACCIN'
  referenceId: number
  grossesseId: number
  code?: string | null
  titre: string
  date: string
  dateDay: string
  joursAvant: number
  enRetard: boolean
  linkPath: string
  googleCalendarUrl: string
}

type Maternity = {
  grossesses: Array<{
    id: number
    statut: 'SUIVI' | 'ACCOUCHEE' | 'CLOTUREE'
    sa: number
    progression: number
    joursAvantDpa: number
    dpa: string
    prochainContact?: { numero: number; sa: number; dateAttendue: string } | null
    vaccination?: { administrees: number; total: number; retards: number; complet: boolean } | null
  }>
}

type Vaccinations = {
  enfants: Array<{
    grossesseId: number
    dosesAdministrees: number
    dosesTotal: number
    progression: number
    complet: boolean
    prochaineDose?: { label: string; ageLabel: string; datePrevue: string; joursAvant: number; enRetard: boolean } | null
  }>
}

const RAPPEL_ICON = { ANC: CalendarDays, DPA: Baby, CPON: Heart, VACCIN: Syringe } as const

export default function PatientHomePage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const { data: stats } = useSWR<ConsultationStats>(PATIENT_CONSULTATIONS_STATS_KEY, fetcher)
  const { data: favoris } = useSWR<number[]>(FAVORIS_KEY, fetcherIds)
  const { data: unreadMessages } = useSWR<{ unreadCount?: number }>(UNREAD_MESSAGES_KEY, fetcher)
  const { data: unreadNotifs } = useSWR<{ unreadCount?: number }>(UNREAD_NOTIFICATIONS_KEY, fetcher)
  const { data: recentConsultations } = useSWR(`${CONSULTATIONS_KEY}?itemsPerPage=3&order[createdAt]=desc`, fetcher)
  const { data: nearby } = useSWR(`${ETABLISSEMENTS_KEY}?estActif=true&itemsPerPage=20`, fetcher)
  const { data: rappelsData, error: rappelsError, mutate: mutateRappels } = useSWR<{ rappels: Rappel[] }>(PATIENT_RAPPELS_KEY, fetcher, { shouldRetryOnError: false })
  const { data: materniteData, error: materniteError, mutate: mutateMaternite } = useSWR<Maternity>(PATIENT_MATERNITE_KEY, fetcher, { shouldRetryOnError: false })
  const { data: vaccinationsData, error: vaccinationsError, mutate: mutateVaccinations } = useSWR<Vaccinations>(PATIENT_VACCINATIONS_KEY, fetcher, { shouldRetryOnError: false })
  const isForbidden = (err: unknown): boolean =>
    Boolean((err as { response?: { status?: number } } | undefined)?.response?.status === 403)
  // Seule une réponse 403 explicite bloque le module ; une erreur réseau affiche l'état habituel.
  const materniteEntitled = !isForbidden(materniteError)
  const vaccinationsEntitled = !isForbidden(vaccinationsError)
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null)
  const [locating, setLocating] = useState(false)
  const [locError, setLocError] = useState(false)

  const consultationList = useMemo(() => {
    if (!recentConsultations) return []
    const raw = (recentConsultations as any)['hydra:member'] ?? recentConsultations
    return Array.isArray(raw) ? raw : []
  }, [recentConsultations])

  const nearbyList = useMemo(() => {
    const list = extractArray(nearby as any) as CarteCentre[]
    if (!position) return list.slice(0, 3)
    return list
      .map((centre) => {
        const distance = haversineKm(position, { lat: centre.latitude, lng: centre.longitude })
        return distance != null ? { ...centre, distance } : centre
      })
      .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
      .slice(0, 3)
  }, [nearby, position])

  const favoriteCount = Array.isArray(favoris) ? favoris.length : 0

  /* Module santé (rappels / maternité / vaccinations) non encore déployé sur
     cette instance (404 côté backend) : on l'affiche franchement au lieu
     d'un espace vide inexpliqué. */
  const healthModuleMissing = Boolean(rappelsError && materniteError && vaccinationsError)
  const retryHealthModule = () => {
    void mutateRappels()
    void mutateMaternite()
    void mutateVaccinations()
  }

  const greeting = useGreeting()
  const dateLine = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())
  const rappelsSemaine = (rappelsData?.rappels ?? []).filter((r) => r.joursAvant >= 0 && r.joursAvant <= 7).length

  const rappels = useMemo(() => {
    const list = rappelsData?.rappels ?? []
    return [...list].sort((a, b) => a.dateDay.localeCompare(b.dateDay)).slice(0, 4)
  }, [rappelsData])

  const grossesseSuivie = useMemo(
    () => (materniteData?.grossesses ?? []).find((g) => g.statut === 'SUIVI') ?? null,
    [materniteData],
  )
  const grossesseAccouchee = useMemo(
    () => (materniteData?.grossesses ?? []).find((g) => g.statut === 'ACCOUCHEE') ?? null,
    [materniteData],
  )
  const enfant = useMemo(() => (vaccinationsData?.enfants ?? [])[0] ?? null, [vaccinationsData])
  const hasMaternity = Boolean(grossesseSuivie || grossesseAccouchee || enfant)

  const locate = () => {
    if (locating) return
    if (!navigator.geolocation) {
      setLocError(true)
      return
    }
    setLocating(true)
    setLocError(false)
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setPosition({ lat: result.coords.latitude, lng: result.coords.longitude })
        setLocating(false)
      },
      () => {
        setLocError(true)
        setLocating(false)
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    )
  }

  const quickActions = [
    { href: '/patient/etablissements', icon: Building2, title: t('patient.home.actionFindEstablishment'), desc: t('patient.home.actionFindEstablishmentDesc') },
    { href: '/patient/consultations?new=1', icon: ClipboardList, title: t('patient.home.actionNewConsultation'), desc: t('patient.home.actionNewConsultationDesc') },
    { href: '/patient/dossier', icon: FolderOpen, title: t('patient.home.actionDossier'), desc: t('patient.home.actionDossierDesc') },
    ...(materniteEntitled
      ? [{ href: '/patient/maternite', icon: Baby, title: t('patient.home.actionMaternite'), desc: t('patient.home.actionMaterniteDesc') }]
      : []),
    { href: '/carte#sos', icon: Siren, title: t('patient.home.actionSos'), desc: t('patient.home.actionSosDesc'), urgent: true },
    { href: '/patient/avis', icon: Star, title: t('patient.home.actionMyReviews'), desc: t('patient.home.actionMyReviewsDesc') },
    { href: '/patient/favoris', icon: Heart, title: t('patient.home.actionFavorites'), desc: t('patient.home.actionFavoritesDesc') },
    { href: '/patient/parametres', icon: Settings, title: t('patient.home.actionSettings'), desc: t('patient.home.actionSettingsDesc') },
  ]

  const statConsultations = stats?.total ?? 0
  const statUnreadMessages = unreadMessages?.unreadCount ?? 0
  const statUnreadNotifs = unreadNotifs?.unreadCount ?? 0

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Héro : salutation + date + statut du jour + déclencheur SOS */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0B1A33] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -right-20 -top-28 h-80 w-80 rounded-full bg-[#14735A]/25 blur-3xl" />
          <div className="absolute -bottom-28 right-1/3 h-64 w-64 rounded-full bg-[#1E3A5F]/60 blur-3xl" />
          <div className="absolute inset-0 opacity-[0.1]" style={{ backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
        </div>
        <div className="relative flex flex-col gap-6 p-6 sm:p-7 md:flex-row md:items-center md:justify-between">
          {/* Courbe ECG décorative */}
          <svg aria-hidden="true" viewBox="0 0 220 64" className="pointer-events-none absolute bottom-6 right-6 hidden h-16 w-56 opacity-80 md:block" fill="none">
            <path d="M2 34h38l8-16 9 26 10-38 10 46 9-18h46l8-13 9 22 10-33 9 33h56" stroke="#34d399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="420" strokeDashoffset="420">
              <animate attributeName="stroke-dashoffset" from="420" to="0" dur="1.6s" begin="0.15s" fill="freeze" />
            </path>
            <circle cx="206" cy="34" r="3.5" fill="#34d399">
              <animate attributeName="opacity" values="1;0.2;1" dur="1.2s" repeatCount="indefinite" />
            </circle>
          </svg>
          <div className="max-w-xl">
            <p className="text-[12px] font-medium capitalize text-mint-300/90">{dateLine}</p>
            <h1 className="mt-1.5 font-display text-[1.65rem] font-semibold leading-[1.15] tracking-tight sm:text-4xl">
              {greeting}
            </h1>
            <p className="mt-2 max-w-md text-[13px] leading-6 text-white/75">{t('patient.home.heroSub')}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-mint-400/25 bg-mint-400/10 px-3 py-1.5 font-medium text-mint-200">
                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                {rappelsSemaine > 0 ? t('patient.home.rappelsChip', { count: rappelsSemaine }) : t('patient.home.rappelsNone')}
              </span>
            </div>
          </div>
          <Link
            href="/carte#sos"
            className="group relative mx-auto flex h-28 w-28 shrink-0 flex-col items-center justify-center rounded-full bg-red-600 text-white shadow-[0_0_60px_rgba(220,38,38,0.35)] transition hover:bg-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-300 sm:h-32 sm:w-32 md:mx-0"
            aria-label={t('patient.home.sosTrigger')}
          >
            <span className="absolute inset-0 animate-ping rounded-full bg-red-600/30" aria-hidden="true" />
            <Siren className="relative h-9 w-9 sm:h-10 sm:w-10" aria-hidden="true" strokeWidth={1.8} />
            <span className="relative mt-1 text-[10px] font-bold uppercase tracking-[0.22em] text-white/90">SOS</span>
          </Link>
        </div>
      </section>

      {/* KPI band */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link href="/patient/consultations" className="block min-w-0 rounded-xl">
          <StatCard icon={ClipboardList} label={t('patient.home.statConsultations')} value={statConsultations} tile="accent" delay={0} />
        </Link>
        <Link href="/patient/favoris" className="block min-w-0 rounded-xl">
          <StatCard icon={Heart} label={t('patient.home.statFavorites')} value={favoriteCount} tile="red" delay={60} />
        </Link>
        <Link href="/patient/messages" className="block min-w-0 rounded-xl">
          <StatCard icon={MessageSquare} label={t('patient.home.statUnreadMessages')} value={statUnreadMessages} tile="mint" delay={120} />
        </Link>
        <Link href="/patient/notifications" className="block min-w-0 rounded-xl">
          <StatCard icon={Bell} label={t('patient.home.statUnreadNotifications')} value={statUnreadNotifs} tile="sky" delay={180} />
        </Link>
      </div>

      {stats && (stats.pending > 0 || stats.inProgress > 0 || stats.finished > 0) && (
        <GlassCard className="mt-4 p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('patient.home.consultationStatusTitle', { defaultValue: 'Suivi de vos consultations' })}</h2>
              <p className="text-[11px] text-slate-500">{t('patient.home.consultationStatusHint', { defaultValue: 'Répartition en temps réel de vos demandes.' })}</p>
            </div>
            <span className="text-lg font-semibold tabular-nums text-[#0F8A6D]">{stats.total}</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            {[
              ['pending', t('consultations.pending')],
              ['inProgress', t('consultations.inProgress')],
              ['finished', t('consultations.finished')],
              ['cancelled', t('consultations.cancelled')],
            ].map(([key, label]) => (
              <div key={key} className="rounded-md border border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-white/10 dark:bg-white/5">
                <p className="truncate text-[11px] font-medium text-slate-500">{label}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-[#0F2C52] dark:text-white">{(stats as any)[key] ?? 0}</p>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {/* Module santé indisponible sur cette instance (backend non déployé) */}
      {healthModuleMissing ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-100 bg-primary-50 p-4 dark:border-primary-800 dark:bg-primary-900/30">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-primary-600 dark:text-mint-400" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold text-primary-900 dark:text-primary-100">{t('patient.home.healthModuleUnavailable')}</p>
              <p className="mt-0.5 text-[11px] text-primary-900/75 dark:text-primary-100/70">{t('patient.home.healthModuleUnavailableDesc')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={retryHealthModule}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-primary-200 px-3 text-xs font-semibold text-primary-900 transition hover:bg-primary-100 dark:border-primary-800 dark:text-primary-100 dark:hover:bg-primary-900/40"
          >
            {t('patient.home.retry')}
          </button>
        </div>
      ) : null}

      {/* Rappels de santé : la priorité du jour */}
      <GlassCard className="mt-4 overflow-hidden p-0">
        <div className="flex items-center justify-between gap-3 border-b border-[#EDE9DF] px-5 py-3.5 dark:border-white/10">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
            <BellRing className="h-4 w-4 text-[#0E7A5F]" aria-hidden="true" />
            {t('patient.home.rappels')}
          </h2>
          <Link href="/patient/maternite" className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-500 dark:text-mint-200">
            {t('patient.home.rappelsViewAll')}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        {rappels.length === 0 ? (
          <p className="px-5 py-4 text-xs text-[#8A97A8]">{t('patient.home.rappelsEmpty')}</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {rappels.map((rappel, index) => {
              const Icon = RAPPEL_ICON[rappel.type] ?? CalendarDays
              const when = rappel.enRetard
                ? t('patient.home.rappelsOverdue', { count: Math.abs(rappel.joursAvant) })
                : rappel.joursAvant === 0
                  ? t('patient.home.today')
                  : t('patient.home.inDays', { count: rappel.joursAvant })
              return (
                <li key={`${rappel.type}-${rappel.referenceId}-${rappel.dateDay}`} className="flex items-center gap-3 px-5 py-3">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${rappel.enRetard ? 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300' : 'bg-mint-50 text-primary-700 dark:bg-primary-500/10 dark:text-mint-200'}`}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <Link href={rappel.linkPath} className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{rappel.titre}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {new Date(`${rappel.dateDay}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}
                      {' · '}
                      <span className={rappel.enRetard ? 'font-semibold text-red-700 dark:text-red-300' : ''}>{when}</span>
                    </p>
                  </Link>
                  <a
                    href={rappel.googleCalendarUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#1E3A5F] transition hover:bg-[#EAF0F7] dark:text-mint-200 dark:hover:bg-white/5"
                    title={t('patient.home.addToGoogleCalendar')}
                    aria-label={t('patient.home.addToGoogleCalendar')}
                  >
                    <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                  </a>
                </li>
              )
            })}
          </ul>
        )}
      </GlassCard>

      {/* Notifications push persistantes + Google Agenda automatique */}
      <RemindersCard className="mt-4" />

      {/* Maternité et enfant : suivi actif */}
      {hasMaternity ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {materniteEntitled && (grossesseSuivie || grossesseAccouchee) ? (
            <Link href="/patient/maternite" className="group block">
              <GlassCard className="h-full p-5 transition group-hover:border-primary-200">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
                    <Baby className="h-4 w-4 text-mint-600" aria-hidden="true" />
                    {t('patient.home.maternalTitle')}
                  </h2>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 dark:text-mint-200">
                    {t('patient.home.maternalCta')}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                {grossesseSuivie ? (
                  <>
                    <p className="mt-3 font-display text-3xl font-bold text-[#0F2C52] dark:text-white">
                      {t('patient.maternite.saShort', { weeks: grossesseSuivie.sa })}
                    </p>
                    <p className="mt-1 text-[11px] text-[#51617A] dark:text-slate-300">
                      {grossesseSuivie.joursAvantDpa >= 0
                        ? t('patient.maternite.daysBeforeDpa', { count: grossesseSuivie.joursAvantDpa })
                        : t('patient.maternite.dpaPassed')}
                    </p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#EDE9DF] dark:bg-white/10">
                      <div className="h-full rounded-full bg-[#0E7A5F]" style={{ width: `${grossesseSuivie.progression}%` }} />
                    </div>
                    {grossesseSuivie.prochainContact ? (
                      <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                        {t('patient.maternite.nextContactTitle')} : {new Date(grossesseSuivie.prochainContact.dateAttendue).toLocaleDateString(locale, { day: 'numeric', month: 'long' })}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-3 text-sm leading-6 text-[#4A5568] dark:text-slate-300">{t('patient.home.maternalAfterBirth')}</p>
                )}
              </GlassCard>
            </Link>
          ) : null}
          {vaccinationsEntitled && enfant ? (
            <Link href="/patient/vaccination-enfant" className="group block">
              <GlassCard className="h-full p-5 transition group-hover:border-primary-200">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
                    <Syringe className="h-4 w-4 text-[#0E7A5F]" aria-hidden="true" />
                    {t('patient.home.childVaccineTitle')}
                  </h2>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 dark:text-mint-200">
                    {t('patient.home.childVaccineCta')}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-[#0F2C52] dark:text-white">
                  {t('patient.home.childVaccineDoneOf', { done: enfant.dosesAdministrees, total: enfant.dosesTotal })}
                </p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#EDE9DF] dark:bg-white/10">
                  <div className="h-full rounded-full bg-[#0E7A5F]" style={{ width: `${enfant.progression}%` }} />
                </div>
                {enfant.complet ? (
                  <p className="mt-3 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">{t('patient.home.childVaccineComplete')}</p>
                ) : enfant.prochaineDose ? (
                  <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                    {t('patient.home.childVaccineNext')} : <span className="font-semibold text-slate-700 dark:text-slate-200">{enfant.prochaineDose.label}</span>
                    {' · '}{new Date(enfant.prochaineDose.datePrevue).toLocaleDateString(locale, { day: 'numeric', month: 'long' })}
                  </p>
                ) : null}
              </GlassCard>
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* Quick actions */}
      <GlassCard className="mt-4 p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{t('patient.home.quickActions')}</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {quickActions.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="group flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 transition hover:border-primary-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-primary-500/40 dark:hover:bg-slate-900/60"
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  action.urgent
                    ? 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300'
                    : 'bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-mint-200'
                }`}
              >
                <action.icon className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{action.title}</span>
                <span className="block truncate text-[11px] text-slate-400 dark:text-slate-500">{action.desc}</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-300 transition group-hover:text-primary-500 dark:text-slate-600" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </GlassCard>

      {/* Recent consultations */}
      <GlassCard className="mt-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{t('patient.home.recentConsultations')}</h2>
          <Link href="/patient/consultations" className="text-xs font-semibold text-primary-600 hover:text-primary-500 dark:text-mint-200">
            {t('patient.home.viewAll')}
          </Link>
        </div>
        {consultationList.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-slate-200 p-5 text-center dark:border-slate-700">
            <ClipboardList className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">{t('patient.home.emptyConsultations')}</p>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">{t('patient.home.emptyConsultationsDesc')}</p>
            <Link
              href="/patient/consultations?new=1"
              className="mt-3 inline-flex min-h-8 items-center rounded-lg bg-primary-900 px-3 text-xs font-semibold text-white transition hover:bg-primary-800 dark:bg-white dark:text-primary-900"
            >
              {t('patient.home.startConsultation')}
            </Link>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {consultationList.map((c: any) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{c.motif || t('patient.consultations.fallbackTitle')}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {new Date(c.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                    {c.etablissement?.nom ? ` · ${c.etablissement.nom}` : ''}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    c.statut === 'OUVERTE'
                      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200'
                      : c.statut === 'EN_COURS'
                        ? 'border-mint-200 bg-mint-50 text-primary-700 dark:border-primary-500/25 dark:bg-primary-500/10 dark:text-mint-200'
                        : c.statut === 'TERMINEE'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200'
                          : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                  }`}
                >
                  {t(`consultations.${c.statut === 'OUVERTE' ? 'pending' : c.statut === 'EN_COURS' ? 'inProgress' : c.statut === 'TERMINEE' ? 'finished' : 'cancelled'}`)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      <div className="mt-6">
        <PatientAnalytics />
      </div>

      {/* Nearby establishments */}
      <GlassCard className="mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {position ? t('patient.home.nearbyEstablishments') : t('patient.home.availableEstablishments')}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={locate}
              disabled={locating}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold text-[#1E3A5F] transition hover:bg-[#F1F4F7] disabled:opacity-60"
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              {locating ? t('patient.home.locating') : t('patient.home.locateMe')}
            </button>
            <Link href="/patient/etablissements" className="text-xs font-semibold text-primary-600 hover:text-primary-500 dark:text-mint-200">
              {t('patient.home.viewAll')}
            </Link>
          </div>
        </div>
        {locError ? <p className="mt-2 text-[11px] text-amber-700">{t('patient.home.locateError')}</p> : null}
        {nearbyList.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">{t('patient.etablissements.emptyTitle')}</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {nearbyList.map((centre) => (
              <EstablishmentCard key={centre.id} centre={centre} showDistance={Boolean(position)} />
            ))}
          </div>
        )}
      </GlassCard>

      <div className="mt-4">
        <StoriesDashboardWidget />
      </div>
    </div>
  )
}
