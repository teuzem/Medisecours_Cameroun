'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  FlaskConical,
  Loader2,
  Microscope,
  RefreshCw,
  ShieldCheck,
  Siren,
  Timer,
  Users,
} from 'lucide-react'

import api from '../../api/axios'
import GlassCard from '../ui/GlassCard'
import SectionHeader from '../ui/SectionHeader'

type LabRecent = {
  id: number
  numero: string
  typeExamen: string
  libelle: string
  statut: string
  priorite: string
  createdAt: string
  resultatAt: string | null
  valideAt: string | null
  publieAt: string | null
  patient: { nom: string; prenom: string } | null
  dossier: { numero: string } | null
  technicien: string | null
}

type LabOverview = {
  parStatut: Record<string, number>
  total: number
  enAttente: number
  enAnalyse: number
  aValider: number
  publiesJour: number
  urgents: number
  delaiMoyenValidationMin: number | null
  techniciens: number
  equipeActive: number
  recent: LabRecent[]
}

const FLUX_STATUTS = ['DEMANDE', 'PRELEVE', 'EN_ANALYSE', 'A_VALIDER', 'VALIDE', 'PUBLIE'] as const

const STATUT_COLORS: Record<string, string> = {
  DEMANDE: '#f59e0b',
  PRELEVE: '#0ea5e9',
  EN_ANALYSE: '#6366f1',
  A_VALIDER: '#8b5cf6',
  VALIDE: '#10b981',
  PUBLIE: '#059669',
  ANNULE: '#94a3b8',
}

const STATUT_CHIPS: Record<string, string> = {
  DEMANDE:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
  PRELEVE:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200',
  EN_ANALYSE:
    'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200',
  A_VALIDER:
    'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200',
  VALIDE:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
  PUBLIE:
    'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-100',
  ANNULE: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/50',
}

const PRIORITY_DOTS: Record<string, string> = {
  NORMALE: 'bg-emerald-500',
  URGENTE: 'bg-amber-500',
  STAT: 'bg-red-500',
}

function patientName(patient: LabRecent['patient']): string {
  if (!patient) return ''
  return `${patient.prenom ?? ''} ${patient.nom ?? ''}`.trim()
}

function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale.startsWith('fr') ? 'fr-FR' : 'en-GB').format(value)
}

function formatTime(value: string, locale: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale.startsWith('fr') ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function KpiTile({
  icon: Icon,
  label,
  value,
  caption,
  tone,
  delay,
}: {
  icon: typeof Clock3
  label: string
  value: string
  caption?: string
  tone: string
  delay: number
}) {
  return (
    <div
      className="wdg-anim rounded-xl border border-slate-200/80 bg-white/75 p-3.5 dark:border-white/10 dark:bg-white/[0.04]"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
          {label}
        </p>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white ${tone}`}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-2 font-display text-2xl font-bold leading-none text-slate-900 dark:text-white">{value}</p>
      {caption && <p className="mt-1.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">{caption}</p>}
    </div>
  )
}

/**
 * Pilotage du laboratoire pour la direction.
 *
 * La direction voit la charge du circuit et les derniers bulletins de son
 * établissement. La saisie, la signature et la publication restent réservées
 * aux techniciens de laboratoire : cet écran observe, il ne remplace pas le
 * poste de travail.
 */
export default function LaboratoirePanel({ centreId }: { centreId: number }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? i18n.language ?? 'fr'

  const [data, setData] = useState<LabOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [erreur, setErreur] = useState(false)
  const [forbidden, setForbidden] = useState(false)
  const [maj, setMaj] = useState<string | null>(null)

  const charger = useCallback(() => {
    return api
      .get<LabOverview>('/api/personnel/laboratoire/etablissement/tableau', {
        params: { centre: centreId },
      })
      .then(({ data: overview }) => {
        setData(overview)
        setErreur(false)
        setMaj(new Date().toISOString())
      })
      .catch((error: any) => {
        if (error?.response?.status === 403) {
          setForbidden(true)
          return
        }
        setErreur(true)
      })
      .finally(() => {
        setLoading(false)
        setRefreshing(false)
      })
  }, [centreId])

  useEffect(() => {
    void charger()
    const interval = window.setInterval(() => {
      void charger()
    }, 60_000)
    return () => window.clearInterval(interval)
  }, [charger])

  const serie = useMemo(() => {
    if (!data) return []
    return FLUX_STATUTS.map((statut) => ({
      statut,
      total: data.parStatut?.[statut] ?? 0,
    })).filter((row) => row.total > 0)
  }, [data])

  if (forbidden) return null

  if (loading && !data) {
    return (
      <GlassCard className="p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
            <FlaskConical className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <div className="h-3.5 w-44 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
            <div className="mt-2 h-2.5 w-64 max-w-full animate-pulse rounded bg-slate-100 dark:bg-white/5" />
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="h-[92px] animate-pulse rounded-xl border border-slate-100 bg-slate-50 dark:border-white/5 dark:bg-white/[0.03]"
            />
          ))}
        </div>
      </GlassCard>
    )
  }

  if (!data) {
    return (
      <GlassCard className="p-5">
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="max-w-md text-sm font-semibold text-slate-700 dark:text-slate-200">
            {t('etablissement.labo.erreur')}
          </p>
          <button
            type="button"
            onClick={() => {
              setRefreshing(true)
              void charger()
            }}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            {t('etablissement.labo.reessayer')}
          </button>
        </div>
      </GlassCard>
    )
  }

  const total = data.total ?? 0
  const recent = data.recent ?? []
  const delai = data.delaiMoyenValidationMin

  return (
    <GlassCard className="p-5">
      <SectionHeader
        title={t('etablissement.labo.titre')}
        eyebrow={t('etablissement.labo.description')}
        action={
          <div className="flex items-center gap-2">
            {maj && (
              <span className="hidden text-[10px] font-medium text-slate-400 sm:inline dark:text-slate-500">
                {t('etablissement.labo.maj', { time: formatTime(maj, locale) })}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setRefreshing(true)
                void charger()
              }}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-800 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              {refreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {t('etablissement.labo.actualiser')}
            </button>
          </div>
        }
      />

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiTile
          icon={Clock3}
          label={t('etablissement.labo.kpi.attente')}
          value={formatNumber(data.enAttente ?? 0, locale)}
          caption={t('etablissement.labo.attenteDetail')}
          tone="bg-amber-500"
          delay={0}
        />
        <KpiTile
          icon={Microscope}
          label={t('etablissement.labo.kpi.analyse')}
          value={formatNumber(data.enAnalyse ?? 0, locale)}
          caption={t('etablissement.labo.analyseDetail')}
          tone="bg-sky-600"
          delay={40}
        />
        <KpiTile
          icon={ShieldCheck}
          label={t('etablissement.labo.kpi.aValider')}
          value={formatNumber(data.aValider ?? 0, locale)}
          caption={t('etablissement.labo.aValiderDetail')}
          tone="bg-violet-600"
          delay={80}
        />
        <KpiTile
          icon={CheckCircle2}
          label={t('etablissement.labo.kpi.publies')}
          value={formatNumber(data.publiesJour ?? 0, locale)}
          caption={t('etablissement.labo.publiesDetail')}
          tone="bg-emerald-600"
          delay={120}
        />
        <KpiTile
          icon={Siren}
          label={t('etablissement.labo.kpi.urgents')}
          value={formatNumber(data.urgents ?? 0, locale)}
          caption={t('etablissement.labo.urgentsDetail')}
          tone="bg-red-600"
          delay={160}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <div className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
              {t('etablissement.labo.fluxTitre')}
            </h3>
            <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              {t('etablissement.labo.fluxDescription', { total: formatNumber(total, locale) })}
            </span>
          </div>

          {total === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center dark:border-white/10">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t('etablissement.labo.aucun')}
              </p>
              <p className="mt-1 text-[11px] leading-5 text-slate-400 dark:text-slate-500">
                {t('etablissement.labo.aucunAide')}
              </p>
            </div>
          ) : (
            <>
              <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                {serie.map((row) => (
                  <span
                    key={row.statut}
                    className="h-full transition-all duration-500"
                    style={{
                      width: `${Math.max(4, (row.total / total) * 100)}%`,
                      background: STATUT_COLORS[row.statut],
                    }}
                    title={`${t(`personnel.laboratoire.statuts.${row.statut}`)} : ${row.total}`}
                  />
                ))}
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
                {serie.map((row) => (
                  <div key={row.statut} className="flex items-center justify-between gap-2">
                    <dt className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: STATUT_COLORS[row.statut] }}
                      />
                      <span className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {t(`personnel.laboratoire.statuts.${row.statut}`)}
                      </span>
                    </dt>
                    <dd className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {formatNumber(row.total, locale)}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-[11px] font-medium text-slate-400 dark:border-white/5 dark:text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                  {delai != null
                    ? t('etablissement.labo.delaiValeur', { minutes: formatNumber(delai, locale) })
                    : t('etablissement.labo.delaiIndisponible')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('etablissement.labo.equipeValeur', { value: formatNumber(data.techniciens ?? 0, locale) })}
                </span>
              </div>
              <p className="mt-1.5 text-[10px] leading-4 text-slate-400 dark:text-slate-500">
                {t('etablissement.labo.delaiAide')}
              </p>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
              {t('etablissement.labo.recentTitre')}
            </h3>
            <a
              href="#dashboard-personnel"
              className="text-[11px] font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-300"
            >
              {t('etablissement.labo.ouvrirPersonnel')}
            </a>
          </div>

          {recent.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center dark:border-white/10">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t('etablissement.labo.aucun')}
              </p>
              <p className="mt-1 text-[11px] leading-5 text-slate-400 dark:text-slate-500">
                {t('etablissement.labo.aucunAide')}
              </p>
            </div>
          ) : (
            <ul className="mt-2 max-h-[268px] divide-y divide-slate-100 overflow-y-auto pr-1 dark:divide-white/5">
              {recent.map((examen) => {
                const nom = patientName(examen.patient)
                return (
                  <li key={examen.id} className="flex items-start gap-2.5 py-2.5">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        PRIORITY_DOTS[examen.priorite] ?? 'bg-slate-300'
                      }`}
                      title={t(`personnel.laboratoire.priorites.${examen.priorite}`)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {nom || t('etablissement.labo.patient')}
                        </p>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            STATUT_CHIPS[examen.statut] ?? STATUT_CHIPS.DEMANDE
                          }`}
                        >
                          {t(`personnel.laboratoire.statuts.${examen.statut}`)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {examen.libelle}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-slate-400 dark:text-slate-500">
                        {examen.dossier?.numero ? `${t('etablissement.labo.dossier')} ${examen.dossier.numero} · ` : ''}
                        {formatTime(examen.publieAt ?? examen.valideAt ?? examen.createdAt, locale)}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      {erreur && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          {t('etablissement.labo.erreurActualisation')}
        </p>
      )}
    </GlassCard>
  )
}
