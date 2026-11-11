'use client'

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  Activity,
  ClipboardList,
  Gauge,
  LoaderCircle,
  Package,
  RefreshCw,
  Siren,
  Users,
  type LucideIcon,
} from 'lucide-react'

import api from '../../../api/axios'
import GlassCard from '../../../components/ui/GlassCard'
import SectionHeader from '../../../components/ui/SectionHeader'

async function suiviFetcher(url: string) {
  const res = await api.get(url)
  return res.data
}

type SuiviData = {
  compteurs?: Record<string, number>
  dernieresActions?: Array<{
    id: number
    type: string
    titre: string
    dossierId?: number | null
    patient?: string | null
    auteur?: string | null
    createdAt: string
  }>
}

type Compteur = { key: string; icon: LucideIcon; tone: string; labelKey: string }

const COMPTEURS: Compteur[] = [
  { key: 'admissionsJour', icon: Users, tone: 'bg-[#EAF0F7] text-[#1E3A5F]', labelKey: 'personnel.suivi.admissionsJour' },
  { key: 'dossiersOuverts', icon: ClipboardList, tone: 'bg-[#E7F7F0] text-[#14735A]', labelKey: 'personnel.suivi.dossiersOuverts' },
  { key: 'soinsPlanifies', icon: Activity, tone: 'bg-[#FFF4DA] text-[#8A5A00]', labelKey: 'personnel.suivi.soinsPlanifies' },
  { key: 'pharmacieEnAttente', icon: Package, tone: 'bg-[#F1ECFF] text-[#5140A8]', labelKey: 'personnel.suivi.pharmacieEnAttente' },
  { key: 'sosOuvertes', icon: Siren, tone: 'bg-[#FFEDEA] text-[#B23A2E]', labelKey: 'personnel.suivi.sosOuvertes' },
]

/**
 * Suivi en temps réel de l'établissement.
 *
 * Les chiffres viennent de `GET /api/personnel/suivi` (données live) et
 * chaque action tracée au dossier publie l'événement WebSocket
 * `dossier_mis_a_jour`, qui revalide les caches SWR sans rechargement de
 * page. Le polling à 15 s couvre les connexions sans WebSocket.
 */
export default function PersonnelSuiviPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const { data, isLoading, mutate } = useSWR<SuiviData>('/api/personnel/suivi', suiviFetcher, {
    revalidateOnFocus: true,
    refreshInterval: 15000,
    keepPreviousData: true,
  })

  const compteurs = data?.compteurs ?? {}
  const actions = useMemo(() => data?.dernieresActions ?? [], [data])

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeader title={t('personnel.suivi.titre')} description={t('personnel.suivi.sousTitre')} />
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7F0] px-3 py-1.5 text-[11px] font-semibold text-[#14735A] dark:bg-emerald-500/10 dark:text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            {t('personnel.suivi.live')}
          </span>
          <button
            type="button"
            onClick={() => void mutate()}
            aria-label={t('personnel.suivi.actualiser')}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5E7EB] text-[#6B7280] transition hover:bg-[#F3F4F6] dark:border-white/10 dark:text-[#9CA3AF] dark:hover:bg-white/5"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {COMPTEURS.map((compteur) => {
          const Icon = compteur.icon
          return (
            <div
              key={compteur.key}
              className="rounded-xl border border-[#E3DED2] bg-white p-4 dark:border-white/10 dark:bg-[#0B1A33]"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[12px] font-medium text-[#8A9BAE] dark:text-white/45">
                  {t(compteur.labelKey)}
                </p>
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${compteur.tone}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-[1.6rem] font-bold leading-none tabular-nums text-[#0F2C52] dark:text-white">
                {compteurs[compteur.key] ?? 0}
              </p>
            </div>
          )
        })}
      </div>

      <GlassCard className="p-4 sm:p-5">
        <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#0F2C52] dark:text-white">
          <Gauge className="h-4 w-4 text-[#14735A]" aria-hidden="true" />
          {t('personnel.suivi.dernieresActions')}
        </h2>

        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[#6B7280]">
            <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
          </div>
        ) : actions.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.suivi.vide')}</p>
        ) : (
          <ol className="mt-3 space-y-3">
            {actions.map((action) => (
              <li key={action.id} className="flex items-start gap-3 border-b border-[#EDF3F8] pb-3 last:border-0 last:pb-0 dark:border-white/10">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#F1F6FA] text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#0F2C52] dark:text-white">{action.titre}</p>
                  <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {action.patient ? `${action.patient} · ` : ''}
                    {action.auteur ? `${action.auteur} · ` : ''}
                    {new Date(action.createdAt).toLocaleString(locale)}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[#F1F6FA] px-2 py-0.5 text-[11px] font-medium text-[#466F99] dark:bg-white/5 dark:text-white/50">
                  {t(`personnel.dossiers.types.${action.type}`)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </GlassCard>
    </div>
  )
}
