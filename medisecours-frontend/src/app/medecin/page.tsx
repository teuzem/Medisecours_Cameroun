'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarCheck,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  HeartPulse,
  MessageSquare,
  Siren,
  Star,
  Stethoscope,
  Users,
} from 'lucide-react'
import api from '../../api/axios'
import StoriesDashboardWidget from '../../components/stories/StoriesDashboardWidget'
import RemindersCard from '../../components/reminders/RemindersCard'
import GlassCard from '../../components/ui/GlassCard'
import StatCard from '../../components/ui/StatCard'
import Avatar from '../../components/ui/Avatar'
import UserAvatar from '../../components/ui/UserAvatar'
import VerifiedMark from '../../components/ui/VerifiedMark'
import Toggle from '../../components/ui/Toggle'
import { useAuth } from '../../hooks/useAuth'
import { useWebSocket } from '../../hooks/useWebSocket'
import { imgUrl } from '../../lib/config'
import { useToast } from '../../components/ui/Toast'
import LoadingSpinner from '../../components/ui/LoadingSpinner'
import DashboardAnalytics from '../../components/medecin/dashboard/DashboardAnalytics'
import DashboardAlerts from '../../components/medecin/dashboard/DashboardAlerts'
import DashboardMotifsCloud from '../../components/medecin/dashboard/DashboardMotifsCloud'
import DashboardBloodAllergies from '../../components/medecin/dashboard/DashboardBloodAllergies'
import DashboardRatingsDistrib from '../../components/medecin/dashboard/DashboardRatingsDistrib'
import DashboardCatalogueSearch from '../../components/medecin/dashboard/DashboardCatalogueSearch'
import DashboardPresenceStatus from '../../components/medecin/dashboard/DashboardPresenceStatus'
import MedecinHero from '../../components/medecin/dashboard/MedecinHero'
import AffiliationsCard from '../../components/medecin/AffiliationsCard'
import { DASHBOARD_KEY } from '../../lib/keys'
import type { DashboardData, Consultation, Patient } from '../../types/api'

async function dashboardFetcher(url: string): Promise<DashboardData> {
  try {
    const res = await api.get(url)
    return res.data as DashboardData
  } catch (err: any) {
    if (err?.response?.status === 401 && typeof window !== 'undefined') {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/login')
    }
    throw err
  }
}

const CAL_LABEL_KEYS = [
  'medecin.dayShort.dimanche',
  'medecin.dayShort.lundi',
  'medecin.dayShort.mardi',
  'medecin.dayShort.mercredi',
  'medecin.dayShort.jeudi',
  'medecin.dayShort.vendredi',
  'medecin.dayShort.samedi',
]

function getCalendarDays(t: (key: string) => string) {
  const today = new Date()
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today)
    day.setDate(today.getDate() + index - 2)
    return { day: day.getDate(), label: t(CAL_LABEL_KEYS[day.getDay()]), isToday: index === 2, date: day }
  })
}

const STATUT_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  OUVERTE: { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-400' },
  'En attente': { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-400' },
  EN_COURS: { bg: 'bg-mint-50', text: 'text-primary-600', dot: 'bg-mint-400' },
  'En cours': { bg: 'bg-mint-50', text: 'text-primary-600', dot: 'bg-mint-400' },
  TERMINEE: { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' },
  'Terminée': { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' },
  ANNULEE: { bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-400' },
}

const PRIORITE_BADGE: Record<string, { bg: string; text: string }> = {
  CRITIQUE: { bg: 'bg-red-100', text: 'text-red-700' },
  URGENTE: { bg: 'bg-amber-100', text: 'text-amber-700' },
  NORMALE: { bg: 'bg-slate-100', text: 'text-slate-600' },
}

/** Interrupteur réel d'éligibilité aux alertes SOS urgentes et critiques. */
function SosDisponibiliteCard({ t }: { t: (key: string) => string }) {
  const toast = useToast()
  const [actif, setActif] = useState(true)
  const [charge, setCharge] = useState(true)
  const [bascule, setBascule] = useState(false)

  useEffect(() => {
    let annule = false
    api.get('/api/me/disponibilite')
      .then(({ data }) => { if (!annule && typeof data?.sosAlertesActive === 'boolean') setActif(data.sosAlertesActive) })
      .catch(() => undefined)
      .finally(() => { if (!annule) setCharge(false) })
    return () => { annule = true }
  }, [])

  const toggle = async (next: boolean) => {
    if (bascule) return
    setBascule(true)
    try {
      await api.patch('/api/me/disponibilite', { sosAlertesActive: next })
      setActif(next)
    } catch {
      toast.error(t('medecin.overview.sosToggleErreur'))
    } finally {
      setBascule(false)
    }
  }

  if (charge) return null

  return (
    <GlassCard className="p-4">
      <div className="flex items-center gap-3">
        <Siren className={`h-5 w-5 shrink-0 ${actif ? 'text-red-600 dark:text-red-400' : 'text-slate-400'}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <Toggle
            checked={actif}
            onChange={(next) => void toggle(next)}
            label={t('medecin.overview.sosToggleTitle')}
            description={t('medecin.overview.sosToggleDesc')}
          />
        </div>
      </div>
    </GlassCard>
  )
}

export default function MedecinDashboard() {
  const { user, token } = useAuth()
  const router = useRouter()
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const [analyticsPeriod, setAnalyticsPeriod] = useState(30)
  const { data, error, isLoading, mutate } = useSWR<DashboardData>(
    `${DASHBOARD_KEY}?period=${analyticsPeriod}`,
    dashboardFetcher,
    { revalidateOnFocus: false, errorRetryCount: 3, keepPreviousData: true }
  )
  const handlePeriodChange = useCallback((period: number) => setAnalyticsPeriod(period), [])

  const wsHandlers = {
    onConsultationCreated: () => mutate(),
    onConsultationAccepted: () => mutate(),
    onConsultationClosed: () => mutate(),
  }
  useWebSocket(user?.id || '', token || '', wsHandlers, user?.roles?.[0])

  const kpis = data?.kpis ?? { totalPatients: 0, casActifs: 0, consultations: 0, enAttente: 0, terminees: 0 }
  const noteMoyenne = data?.noteMoyenne ?? 0
  const totalAvis = data?.totalAvis ?? 0
  const activeConsultations = (data?.activeConsultations ?? []) as Consultation[]
  const riskConsultations = (data?.riskConsultations ?? []) as Consultation[]
  const upcomingAppointments = (data?.upcomingAppointments ?? []) as Consultation[]
  const recentPatients = (data?.recentPatients ?? []) as Patient[]
  const calDays = getCalendarDays(t)

  if (isLoading) return <LoadingSpinner label={t('medecin.overview.loading')} />

  const quickActions = [
    { href: '/medecin/alertes', icon: Siren, label: 'medecin.overview.quickSos', desc: 'medecin.overview.quickSosDesc', urgent: true },
    { href: '/medecin/consultations', icon: CalendarClock, label: 'medecin.overview.quickConsultations', desc: 'medecin.overview.quickConsultationsDesc' },
    { href: '/medecin/patients', icon: Users, label: 'medecin.overview.quickPatients', desc: 'medecin.overview.quickPatientsDesc' },
    { href: '/medecin/verification', icon: Stethoscope, label: 'verification.nav.medecin', desc: 'verification.subtitle.medecin' },
  ]

  return (
    <div className="mx-auto w-full min-w-0 py-6">
      {error && !data && (
        <div className="mb-4 flex items-center gap-3 border border-primary-100 bg-primary-50 p-3 text-sm text-amber-700 dark:border-primary-800 dark:bg-primary-900/30">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('medecin.overview.dataUnavailable')} <button type="button" onClick={() => mutate()} className="font-semibold underline">{t('medecin.overview.retry')}</button></span>
        </div>
      )}

      <MedecinHero
        pending={kpis.enAttente}
        active={kpis.casActifs}
        urgent={riskConsultations.length}
        etablissementBreakdown={data?.etablissementBreakdown ?? []}
      />

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link href="/medecin/patients"><StatCard className="!rounded-md" icon={Users} label={t('medecin.overview.kpiPatients')} value={kpis.totalPatients} tile="blue" delay={0} /></Link>
        <Link href="/medecin/alertes"><StatCard className="!rounded-md" icon={Activity} label={t('medecin.overview.kpiActiveCases')} value={kpis.casActifs} tile="red" delay={60} /></Link>
        <Link href="/medecin/consultations"><StatCard className="!rounded-md" icon={HeartPulse} label={t('medecin.overview.kpiConsultations')} value={kpis.consultations} tile="mint" delay={120} /></Link>
        <Link href="/medecin/consultations"><StatCard className="!rounded-md" icon={CalendarCheck} label={t('medecin.overview.kpiPending')} value={kpis.enAttente} tile="sky" delay={180} /></Link>
      </div>

      <div className="mt-4"><SosDisponibiliteCard t={t} /></div>

      <GlassCard className="mt-4 p-5">
        <p className="mb-3 text-sm font-semibold text-[#0F2C52] dark:text-white">{t('medecin.overview.heroQuick')}</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {quickActions.map(({ href, icon: Icon, label, desc, urgent }) => (
            <Link key={href} href={href} className="group flex items-center gap-3 rounded-md border border-slate-200 bg-white p-3 transition hover:border-primary-300 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:hover:border-mint-400/40">
              <Icon className={`h-[18px] w-[18px] shrink-0 ${urgent ? 'text-red-600' : 'text-primary-700 dark:text-mint-300'}`} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-[#102237] dark:text-white">{t(label)}</span>
                <span className="block truncate text-[11px] text-[#6B8199]">{t(desc)}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-[#B9C9D6] transition group-hover:text-primary-500" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </GlassCard>

      <div className="mt-6 space-y-4">
          <AffiliationsCard />
          <DashboardAnalytics data={data} period={analyticsPeriod} onPeriodChange={handlePeriodChange} />

          <div className="grid gap-4 md:grid-cols-2">
            <DashboardAlerts alerts={data?.alerts} />
            <DashboardMotifsCloud motifsCount={data?.motifsCount ?? []} />
            <DashboardBloodAllergies bloodDistribution={data?.bloodDistribution ?? {}} allergies={data?.allergies} />
            <DashboardRatingsDistrib ratingsDistribution={data?.ratingsDistribution ?? {}} totalAvis={totalAvis} noteMoyenne={noteMoyenne} />
          </div>

          <GlassCard className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('medecin.overview.trackingTitle')}</h2>
              <Link href="/medecin/consultations" className="flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline">
                {t('medecin.overview.seeAll')} <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
            {activeConsultations.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-100 text-left text-[11px] font-medium text-[#9CA3AF]">
                      <th className="pb-3 pr-4">{t('medecin.overview.tablePatient')}</th>
                      <th className="pb-3 pr-4">{t('medecin.overview.tableMotif')}</th>
                      <th className="pb-3 pr-4">{t('medecin.overview.tablePriority')}</th>
                      <th className="pb-3 pr-4">{t('medecin.overview.tableStatus')}</th>
                      <th className="pb-3">{t('medecin.overview.tableAction')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeConsultations.slice(0, 6).map((consultation) => {
                      const patient = typeof consultation.patient === 'object' ? consultation.patient : null
                      const status = STATUT_COLORS[consultation.statut] ?? STATUT_COLORS.EN_COURS
                      const priority = PRIORITE_BADGE[consultation.priorite] ?? PRIORITE_BADGE.NORMALE
                      const isRisk = consultation.priorite === 'CRITIQUE' || consultation.priorite === 'URGENTE'
                      return (
                        <tr key={consultation.id} className={`border-b border-gray-100 text-sm ${isRisk ? 'bg-amber-50/60' : ''}`}>
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-2.5">
                              <Avatar name={`${patient?.prenom || ''} ${patient?.nom || ''}`} size="sm" src={patient?.photoProfil ? imgUrl(patient.photoProfil) : null} />
                              <div className="min-w-0">
                                <p className="text-[13px] font-semibold text-[#0F2C52]">{patient?.prenom} {patient?.nom}</p>
                                <p className="text-[11px] text-[#9CA3AF]">{patient?.telephone || patient?.email || ''}</p>
                              </div>
                            </div>
                          </td>
                          <td className="max-w-[160px] truncate py-3 pr-4 text-[13px] text-[#374151]">{consultation.motif || t('common.none')}</td>
                          <td className="py-3 pr-4">
                            <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${priority.bg} ${priority.text}`}>{consultation.priorite}</span>
                          </td>
                          <td className="py-3 pr-4">
                            <span className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold ${status.bg} ${status.text}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} /> {consultation.statut}
                            </span>
                          </td>
                          <td className="py-3">
                            <button type="button" onClick={() => router.push(`/medecin/consultations?id=${consultation.id}`)} className="flex items-center gap-1 text-xs font-semibold text-primary-500 hover:text-primary-600">
                              {t('medecin.overview.view')} <ChevronRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex h-[120px] flex-col items-center justify-center">
                <ClipboardList className="mb-2 h-7 w-7 text-[#D1D5DB]" aria-hidden="true" />
                <p className="text-sm text-[#9CA3AF]">{t('medecin.overview.noActiveConsultations')}</p>
              </div>
            )}
          </GlassCard>

          {riskConsultations.length > 0 && (
            <GlassCard className="p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  {t('medecin.overview.riskPatients')}
                </h2>
                <span className="rounded-md bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-600">{t('medecin.overview.cases', { count: riskConsultations.length })}</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {riskConsultations.slice(0, 4).map((consultation) => {
                  const patient = typeof consultation.patient === 'object' ? consultation.patient : null
                  const isCritique = consultation.priorite === 'CRITIQUE'
                  return (
                    <button
                      key={consultation.id}
                      type="button"
                      onClick={() => router.push(`/medecin/consultations?id=${consultation.id}`)}
                      className={`flex items-center gap-3 rounded-md border p-3 text-left transition ${isCritique ? 'border-red-100 bg-red-50' : 'border-amber-100 bg-amber-50'}`}
                    >
                      <Avatar name={`${patient?.prenom || ''} ${patient?.nom || ''}`} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[#0F2C52]">{patient?.prenom} {patient?.nom}</span>
                        <span className="block truncate text-[11px] text-[#6B7280]">{consultation.motif || '-'}</span>
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${isCritique ? 'bg-red-200 text-red-800' : 'bg-amber-200 text-amber-800'}`}>{consultation.priorite}</span>
                    </button>
                  )
                })}
              </div>
            </GlassCard>
          )}

          <RemindersCard className="mt-4" />
          <StoriesDashboardWidget />

          <div className="grid gap-4 lg:grid-cols-2">
          <GlassCard className="p-5 text-center">
            <div className="relative mx-auto mb-2 inline-block">
              <UserAvatar name={`${user?.prenom ?? ''} ${user?.nom ?? ''}`} photo={user?.photoProfil} size="lg" />
              <span className="absolute bottom-0 right-0 h-4 w-4 rounded-full border-2 border-white bg-emerald-400" aria-hidden="true" />
            </div>
            <div className="flex items-center justify-center gap-1.5">
              <h2 className="font-display text-[15px] font-semibold text-[#0F2C52] dark:text-white">Dr. {user?.prenom} {user?.nom}</h2>
              {user?.estValide ? <VerifiedMark className="ml-1 inline-block h-4 w-4 shrink-0 align-[-0.1em]" /> : null}
            </div>
            <p className="mt-1 text-[11px] text-[#6B8199]">{user?.specialite || t('medecin.overview.doctorFallback')}</p>
            <Link href="/medecin/profil" className="mt-2 inline-block text-[11px] font-semibold text-primary-500 hover:underline">{t('medecin.overview.viewProfile')}</Link>
            <div className="mt-3 flex items-center justify-center gap-0.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star key={star} className={`h-3.5 w-3.5 ${star <= Math.round(noteMoyenne) ? 'text-amber-400' : 'text-gray-200'}`} fill="currentColor" aria-hidden="true" />
              ))}
              <span className="ml-1 text-[11px] text-[#6B8199]">{noteMoyenne.toFixed(1)} ({totalAvis})</span>
            </div>
          </GlassCard>

          <DashboardPresenceStatus user={user} />

          <GlassCard className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('medecin.overview.schedule')}</h2>
              <span className="flex items-center gap-1 text-[11px] font-semibold text-primary-500">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                {new Date().toLocaleDateString(locale, { month: 'long' })}
              </span>
            </div>
            <div className="flex gap-1.5">
              {calDays.map((day) => {
                const count = upcomingAppointments.filter((consultation) => new Date(consultation.dateConsultation || consultation.createdAt).toDateString() === day.date.toDateString()).length
                return (
                  <div key={day.date.toISOString()} aria-current={day.isToday ? 'date' : undefined} title={`${day.day} ${day.label}${count ? ` · ${count}` : ''}`} className={`flex flex-1 flex-col items-center rounded-lg py-2 text-center ${day.isToday ? 'bg-primary-500 text-white' : 'bg-slate-50 text-[#374151]'}`}>
                    <span className={`text-[11px] ${day.isToday ? 'text-white/70' : 'text-[#9CA3AF]'}`}>{day.label}</span>
                    <span className="text-sm font-semibold">{day.day}</span>
                    <span className={`mt-0.5 min-w-4 rounded-full px-1 text-[11px] font-semibold tabular-nums ${count ? day.isToday ? 'bg-white/20 text-white' : 'bg-mint-100 text-primary-600' : day.isToday ? 'text-white/40' : 'text-[#C3C9D2]'}`}>{count || '·'}</span>
                  </div>
                )
              })}
            </div>
          </GlassCard>

          <GlassCard className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('medecin.overview.upcomingAppointments')}</h2>
              <Link href="/medecin/consultations" className="text-[11px] font-semibold text-primary-500 hover:underline">{t('medecin.overview.all')}</Link>
            </div>
            {upcomingAppointments.length ? (
              <div className="divide-y divide-slate-100">
                {upcomingAppointments.slice(0, 4).map((consultation) => {
                  const patient = typeof consultation.patient === 'object' ? consultation.patient : null
                  const date = new Date(consultation.dateConsultation || consultation.createdAt)
                  return (
                    <button key={consultation.id} type="button" onClick={() => router.push(`/medecin/consultations?id=${consultation.id}`)} className="flex w-full items-center gap-2.5 py-2 text-left">
                      <Avatar name={`${patient?.prenom || ''} ${patient?.nom || ''}`} size="sm" src={patient?.photoProfil ? imgUrl(patient.photoProfil) : null} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-semibold text-[#0F2C52]">{patient?.prenom} {patient?.nom}</span>
                        <span className="block truncate text-[11px] text-[#9CA3AF]">{consultation.motif || t('medecin.overview.motifFallback')}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[11px] font-semibold text-[#374151]">{date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}</span>
                        <span className="block text-[11px] text-[#9CA3AF]">{date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <p className="py-4 text-center text-[12px] text-[#9CA3AF]">{t('medecin.overview.noAppointments')}</p>
            )}
          </GlassCard>

          <GlassCard className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('medecin.overview.recentPatients')}</h2>
              <Link href="/medecin/patients" className="text-[11px] font-semibold text-primary-500 hover:underline">{t('medecin.overview.all')}</Link>
            </div>
            {recentPatients.length ? (
              <div className="divide-y divide-slate-100">
                {recentPatients.slice(0, 5).map((patient) => {
                  const patientId = patient.id || patient['@id']?.split('/').pop()
                  return (
                    <div key={patientId} className="flex items-center gap-2.5 py-2">
                      <Avatar name={`${patient.prenom || ''} ${patient.nom || ''}`} size="sm" src={patient.photoProfil ? imgUrl(patient.photoProfil) : null} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-semibold text-[#0F2C52]">{patient.prenom} {patient.nom}</p>
                        <p className="truncate text-[11px] text-[#9CA3AF]">{patient.telephone || patient.email || '-'}</p>
                      </div>
                      <button type="button" onClick={() => router.push(`/medecin/messages?patient=${patientId}`)} className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary-50 text-primary-500 hover:bg-primary-100" title={t('medecin.overview.message')}>
                        <MessageSquare className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => router.push(`/medecin/consultations?patient=${patientId}`)} className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100" title={t('medecin.overview.consultation')}>
                        <Stethoscope className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="py-4 text-center text-[12px] text-[#9CA3AF]">{t('medecin.overview.noRecentPatients')}</p>
            )}
          </GlassCard>

          <DashboardCatalogueSearch />

          <GlassCard className="p-5 lg:col-span-2">
            <h2 className="mb-3 text-sm font-semibold text-[#0F2C52] dark:text-white">{t('medecin.overview.quickSummary')}</h2>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <div className="rounded-lg bg-primary-50 p-3 text-center dark:bg-primary-900/30"><p className="text-lg font-semibold text-primary-500">{kpis.terminees}</p><p className="text-[11px] text-[#6B8199]">{t('medecin.overview.finished')}</p></div>
              <div className="rounded-lg bg-emerald-50 p-3 text-center dark:bg-mint-400/10"><p className="text-lg font-semibold text-emerald-600">{totalAvis}</p><p className="text-[11px] text-[#6B8199]">{t('medecin.overview.receivedReviews')}</p></div>
              <div className="rounded-lg bg-primary-50 p-3 text-center dark:bg-primary-900/30"><p className="text-lg font-semibold text-primary-600">{kpis.enAttente}</p><p className="text-[11px] text-[#6B8199]">{t('medecin.overview.pending')}</p></div>
              <div className="rounded-lg bg-pink-50 p-3 text-center dark:bg-rose-500/10"><p className="text-lg font-semibold text-pink-600">{riskConsultations.length}</p><p className="text-[11px] text-[#6B8199]">{t('medecin.overview.urgent')}</p></div>
            </div>
          </GlassCard>
          </div>
      </div>
    </div>
  )
}
