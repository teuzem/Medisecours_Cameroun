'use client'

/**
 * Rappels patient du service - panneau temps réel pour les soignants.
 *
 * Affiche les échéances à venir et en retard (CPN/ANC, DPA, consultation
 * postnatale, doses EPI) des patientes suivies dans l'établissement, avec
 * relance manuelle idempotente (une relance maximum par jour et échéance).
 *
 * Filtré par type de rappel : VACCIN sur /personnel/vaccinations,
 * ANC/DPA/CPON sur /personnel/maternite.
 */

import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  AlertCircle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Package,
  Phone,
  Stethoscope,
  Syringe,
} from 'lucide-react'

import api from '../../api/axios'
import { useToast } from '../ui/Toast'
import { apiErrorMessage } from '../../lib/apiError'

export type RappelType = 'ANC' | 'DPA' | 'CPON' | 'VACCIN' | 'PHARMACIE'

export type Rappel = {
  type: RappelType
  referenceId: number
  grossesseId: number
  titre: string
  detail: string
  date: string
  dateDay: string
  joursAvant: number
  enRetard: boolean
  patient: { id: string; nom: string | null; prenom: string | null; telephone?: string | null }
  dose?: string | null
}

type Props = {
  /** Types de rappels affichés (tout si absent). */
  types?: RappelType[]
  /** Nombre maximum de lignes visibles avant « voir plus ». */
  maxVisible?: number
  className?: string
}

const TYPE_ICON: Record<RappelType, typeof Syringe> = {
  ANC: Stethoscope,
  DPA: CalendarClock,
  CPON: CalendarClock,
  VACCIN: Syringe,
  PHARMACIE: Package,
}

const TYPE_TONE: Record<RappelType, string> = {
  ANC: 'text-sky-700 bg-sky-50 dark:text-sky-300 dark:bg-sky-500/10',
  DPA: 'text-violet-700 bg-violet-50 dark:text-violet-300 dark:bg-violet-500/10',
  CPON: 'text-teal-700 bg-teal-50 dark:text-teal-300 dark:bg-teal-500/10',
  VACCIN: 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-500/10',
  PHARMACIE: 'text-[#1E3A5F] bg-[#EAF0F7] dark:text-emerald-300 dark:bg-white/5',
}

export default function RappelsPatients({ types, maxVisible = 8, className = '' }: Props) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language?.startsWith('en') ? 'en-GB' : 'fr-FR'
  const toast = useToast()

  const { data, isLoading, error, mutate } = useSWR<{ rappels: Rappel[]; total: number }>(
    '/api/personnel/rappels?horizon=120&retards=120',
    (url: string) => api.get(url).then((res) => res.data),
    { refreshInterval: 45000, keepPreviousData: true, shouldRetryOnError: false },
  )

  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [relances, setRelances] = useState<Set<string>>(new Set())
  const [showAll, setShowAll] = useState(false)

  const rappels = useMemo(() => {
    const all = data?.rappels ?? []
    if (!types || types.length === 0) return all
    return all.filter((r) => types.includes(r.type))
  }, [data, types])

  const visible = showAll ? rappels : rappels.slice(0, maxVisible)

  const envoyerRelance = useCallback(
    async (rappel: Rappel) => {
      const id = `${rappel.type}-${rappel.grossesseId}-${rappel.referenceId}`
      setBusyKey(id)
      try {
        const res = await api.post('/api/personnel/rappels/relancer', {
          grossesseId: rappel.grossesseId,
          type: rappel.type,
          referenceId: rappel.referenceId,
        })
        if (res.data?.dejaEnvoyeAujourdhui) {
          toast.success(t('personnel.rappels.dejaRelance'))
        } else {
          toast.success(t('personnel.rappels.relanceEnvoyee'))
        }
        setRelances((prev) => new Set(prev).add(id))
        await mutate()
      } catch (err) {
        toast.error(apiErrorMessage(err, t('personnel.rappels.relanceErreur')))
      } finally {
        setBusyKey(null)
      }
    },
    [mutate, t, toast],
  )

  const formatDate = useCallback(
    (value: string) => {
      try {
        return new Date(value).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
      } catch {
        return value
      }
    },
    [locale],
  )

  return (
    <section className={`rounded-2xl border border-[#E5E7EB] bg-white dark:border-white/10 dark:bg-white/5 ${className}`} aria-label={t('personnel.rappels.titre')}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0EFEB] px-4 py-3 dark:border-white/5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[#132B45] dark:text-white">
          <BellRing className="h-4 w-4 text-[#14735A]" aria-hidden="true" />
          {t('personnel.rappels.titre')}
          <span className="rounded-full bg-[#E7F7F0] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#14735A] dark:bg-emerald-500/10 dark:text-emerald-300">
            {rappels.length}
          </span>
        </h3>
        <p className="text-[11px] text-[#8A9BAE] dark:text-white/40">{t('personnel.rappels.sousTitre')}</p>
      </div>

      {isLoading && !data ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#6B7280] dark:text-white/50">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          {t('personnel.rappels.chargement')}
        </div>
      ) : error ? (
        <p className="flex items-center justify-center gap-2 px-4 py-8 text-center text-xs text-[#6B7280] dark:text-white/50">
          <AlertCircle className="h-4 w-4 shrink-0 text-[#1E3A5F] dark:text-emerald-300" aria-hidden="true" />
          {t('personnel.rappels.erreur')}
        </p>
      ) : rappels.length === 0 ? (
        <p className="flex flex-col items-center justify-center gap-2 py-8 text-center">
          <CheckCircle2 className="h-6 w-6 text-emerald-500" aria-hidden="true" />
          <span className="text-xs font-medium text-[#6B7280] dark:text-white/50">{t('personnel.rappels.aucun')}</span>
        </p>
      ) : (
        <ul className="divide-y divide-[#F0EFEB] dark:divide-white/5">
          {visible.map((rappel) => {
            const id = `${rappel.type}-${rappel.grossesseId}-${rappel.referenceId}`
            const Icon = TYPE_ICON[rappel.type] ?? CalendarClock
            const relanceFaite = relances.has(id)
            const patientName = `${rappel.patient.prenom ?? ''} ${rappel.patient.nom ?? ''}`.trim() || '-'
            return (
              <li key={id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${TYPE_TONE[rappel.type]}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-[#132B45] dark:text-white">
                    {patientName}
                    {rappel.patient.telephone ? (
                      <a href={`tel:${rappel.patient.telephone}`} className="ml-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#14735A] hover:underline dark:text-emerald-300">
                        <Phone className="h-3 w-3" aria-hidden="true" />
                        {rappel.patient.telephone}
                      </a>
                    ) : null}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#6B7280] dark:text-white/45" title={rappel.detail}>
                    {rappel.titre}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                      rappel.enRetard
                        ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
                        : rappel.joursAvant === 0
                          ? 'bg-[#EAF0F7] text-[#1E3A5F] dark:bg-white/10 dark:text-emerald-300'
                          : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-white/10 dark:text-white/60'
                    }`}
                  >
                    {rappel.enRetard
                      ? t('personnel.rappels.enRetard', { count: Math.abs(rappel.joursAvant) })
                      : rappel.joursAvant === 0
                        ? t('personnel.rappels.aujourdhui')
                        : t('personnel.rappels.dansJours', { count: rappel.joursAvant })}
                    {' · '}
                    {formatDate(rappel.dateDay)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void envoyerRelance(rappel)}
                    disabled={busyKey === id || relanceFaite}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#14735A]/30 bg-white px-2.5 text-[11px] font-bold text-[#14735A] transition hover:bg-[#E7F7F0] disabled:cursor-not-allowed disabled:opacity-60 dark:border-emerald-400/30 dark:bg-transparent dark:text-emerald-300 dark:hover:bg-emerald-500/10"
                  >
                    {busyKey === id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : relanceFaite ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {relanceFaite ? t('personnel.rappels.relanceFaite') : t('personnel.rappels.relancer')}
                  </button>
                </div>
              </li>
            )
          })}
          {rappels.length > maxVisible ? (
            <li className="px-4 py-2 text-center">
              <button type="button" onClick={() => setShowAll((v) => !v)} className="text-[11px] font-bold text-[#14735A] hover:underline dark:text-emerald-300">
                {showAll ? t('personnel.rappels.reduire') : t('personnel.rappels.voirTous', { count: rappels.length })}
              </button>
            </li>
          ) : null}
        </ul>
      )}
    </section>
  )
}
