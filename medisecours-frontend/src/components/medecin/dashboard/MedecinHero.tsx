'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, ArrowUpRight, Building2, CalendarClock, Check, ChevronDown, Siren } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '../../../api/axios'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../ui/Toast'

type Contexte = {
  etablissementActifId: number | null
  etablissementActifNom: string | null
  etablissements: Array<{
    id: number
    etablissementId: number
    nom: string
    ville?: string | null
    fonction?: string | null
  }>
  specialites?: string[]
}

type Breakdown = { etablissementId: number | null; nom: string; count: number }

export default function MedecinHero({
  pending,
  active,
  urgent,
  etablissementBreakdown,
}: {
  pending: number
  active: number
  urgent: number
  etablissementBreakdown: Breakdown[]
}) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const router = useRouter()
  const toast = useToast()
  const [contexte, setContexte] = useState<Contexte | null>(null)
  const [open, setOpen] = useState(false)
  const [switching, setSwitching] = useState(false)

  const charger = () => api.get('/api/medecin/contexte').then((r) => setContexte(r.data as Contexte)).catch(() => undefined)
  useEffect(() => { void charger() }, [])

  const now = new Date()
  const hour = now.getHours()
  const greetingKey = hour < 12 ? 'greetingMorning' : hour < 18 ? 'greetingAfternoon' : 'greetingEvening'
  const displayName = `${user?.prenom ?? ''} ${user?.nom ?? ''}`.replace(/\s+/g, ' ').trim()
    || user?.email?.split('@')[0]
    || ''
  const dateLine = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(now)
  const greeting = t(`medecin.overview.${greetingKey}`, { name: displayName })

  // Les affiliations sont la source de vérité. Quand le médecin n'a pas encore
  // de rattachement accepté, le dashboard fournit quand même la structure où il
  // exerce réellement : on l'utilise pour ne pas afficher un hero vide.
  const affiliations = contexte?.etablissements ?? []
  const facilities = affiliations.length > 0
    ? affiliations
    : etablissementBreakdown
      .filter((item) => item.etablissementId !== null)
      .map((item) => ({
        id: item.etablissementId as number,
        etablissementId: item.etablissementId as number,
        nom: item.nom,
        ville: null,
        fonction: null,
      }))
  const canSwitch = affiliations.length > 1
  const activeName = contexte?.etablissementActifNom
    ?? facilities.find((f) => f.etablissementId === contexte?.etablissementActifId)?.nom
    ?? facilities[0]?.nom
    ?? ''
  const services = useMemo(() => {
    const current = affiliations.find((f) => f.etablissementId === contexte?.etablissementActifId)
    return [current?.fonction, ...(contexte?.specialites ?? [])].filter(Boolean).slice(0, 2)
  }, [contexte, affiliations])

  const switchFacility = async (id: number) => {
    setSwitching(true)
    try {
      await api.patch(`/api/medecin/affiliations/${id}/actif`)
      setOpen(false)
      await charger()
      router.refresh()
      toast.success(t('medecin.overview.heroSwitched'))
    } catch {
      toast.error(t('medecin.overview.dataUnavailable'))
    } finally {
      setSwitching(false)
    }
  }

  return (
    <section className="relative overflow-hidden rounded-md bg-[#0B1A33] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -right-24 -top-32 h-80 w-80 rounded-full bg-[#14735A]/25 blur-3xl" />
        <div className="absolute -bottom-28 right-1/3 h-64 w-64 rounded-full bg-[#1E3A5F]/60 blur-3xl" />
        <div className="absolute inset-0 opacity-[0.1]" style={{ backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
        <svg viewBox="0 0 220 64" className="absolute bottom-6 right-6 hidden h-16 w-56 opacity-70 lg:block" fill="none" aria-hidden="true">
          <path d="M2 34h38l8-16 9 26 10-38 10 46 9-18h46l8-13 9 22 10-33 9 33h56" stroke="#34d399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="420" strokeDashoffset="420">
            <animate attributeName="stroke-dashoffset" from="420" to="0" dur="1.6s" begin="0.15s" fill="freeze" />
          </path>
          <circle cx="206" cy="34" r="3.5" fill="#34d399">
            <animate attributeName="opacity" values="1;0.2;1" dur="1.2s" repeatCount="indefinite" />
          </circle>
        </svg>
      </div>

      <div className="relative flex flex-col gap-6 p-6 sm:p-7 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium capitalize text-mint-300/90">{dateLine}</p>
          <h1 className="ms-display mt-2 text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.5rem]">
            {greeting}
          </h1>
          <p className="mt-2 max-w-[880px] text-[14px] leading-7 text-white/80 sm:text-[15px] lg:whitespace-nowrap">
            {t('medecin.overview.heroSub')}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5 text-[13px]">
            <div className="relative">
              <button
                type="button"
                onClick={() => canSwitch && setOpen((v) => !v)}
                aria-expanded={open}
                className="inline-flex max-w-full items-center gap-2.5 rounded-md border border-mint-400/30 bg-mint-400/10 px-3 py-2 text-left transition hover:bg-mint-400/15"
              >
                <Building2 className="h-[18px] w-[18px] shrink-0 text-mint-200" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-[10px] font-medium uppercase tracking-wide text-mint-200/70">
                    {t('medecin.overview.heroFacility')}
                  </span>
                  <span className="block truncate text-[14px] font-semibold text-white">
                    {activeName || t('medecin.overview.heroNoFacility')}
                  </span>
                </span>
                {canSwitch && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-mint-200" aria-hidden="true" />}
              </button>
              <AnimatePresence>
                {open && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="absolute left-0 top-full z-20 mt-2 w-[280px] rounded-md border border-white/15 bg-[#102237] p-1.5 shadow-xl"
                  >
                    {affiliations.map((facility) => {
                      const isActive = facility.etablissementId === contexte?.etablissementActifId
                      return (
                        <button
                          key={facility.id}
                          type="button"
                          disabled={switching}
                          onClick={() => void switchFacility(facility.id)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] text-white/80 hover:bg-white/10 disabled:opacity-50"
                        >
                          {isActive ? <Check className="h-3.5 w-3.5 shrink-0 text-mint-300" /> : <span className="h-3.5 w-3.5 shrink-0" />}
                          <span className="min-w-0 flex-1 truncate">{facility.nom}</span>
                          {facility.ville && <span className="shrink-0 text-white/40">{facility.ville}</span>}
                        </button>
                      )
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {services.map((service) => (
              <span key={String(service)} className="rounded-md border border-white/15 bg-white/5 px-3 py-2 text-[12px] text-white/75">{service}</span>
            ))}
            {canSwitch && (
              <span className="text-[12px] text-white/50">{affiliations.length} {t('medecin.overview.heroFacilities')}</span>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2.5 text-[13px]">
            <span className="inline-flex items-center gap-2 rounded-md border border-red-400/25 bg-red-500/10 px-3 py-2 text-red-100">
              <AlertTriangle className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span className="text-[15px] font-semibold tabular-nums">{t('medecin.overview.urgentCases', { count: urgent })}</span>
            </span>
            <span className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.06] px-3 py-2 text-white/80">
              <CalendarClock className="h-[18px] w-[18px] shrink-0 text-mint-300" aria-hidden="true" />
              <span><strong className="text-[16px] font-semibold tabular-nums text-white">{pending}</strong> {t('medecin.overview.heroPending')}</span>
            </span>
            <span className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.06] px-3 py-2 text-white/80">
              <Siren className="h-[18px] w-[18px] shrink-0 text-mint-300" aria-hidden="true" />
              <span><strong className="text-[16px] font-semibold tabular-nums text-white">{active}</strong> {t('medecin.overview.heroActive')}</span>
            </span>
          </div>
        </div>

        <Link
          href="/medecin/alertes"
          className="group relative mx-auto flex h-28 w-28 shrink-0 flex-col items-center justify-center rounded-full bg-red-600 shadow-[0_0_60px_rgba(220,38,38,0.35)] transition hover:bg-red-500 md:mx-0"
          aria-label={t('medecin.overview.heroSos')}
        >
          <span className="absolute inset-0 animate-ping rounded-full bg-red-600/30" />
          <Siren className="relative h-9 w-9" aria-hidden="true" />
          <span className="relative mt-1 text-[10px] font-bold uppercase tracking-[0.2em]">SOS</span>
          <ArrowUpRight className="absolute -right-1 -top-1 h-6 w-6 rounded-full bg-white/15 p-1 opacity-0 transition group-hover:opacity-100" aria-hidden="true" />
        </Link>
      </div>
    </section>
  )
}
