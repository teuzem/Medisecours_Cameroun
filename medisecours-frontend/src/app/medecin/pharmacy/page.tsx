'use client'

import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Pill,
  RefreshCw,
  Search,
  Send,
  Store,
} from 'lucide-react'
import api from '../../../api/axios'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../components/ui/Toast'
import { fetcher } from '../../../lib/fetcher'
import { extractArray } from '../../../lib/api'
import { PRESCRIPTIONS_KEY } from '../../../lib/keys'
import { ETABLISSEMENTS_KEY } from '../../../lib/keys'
import type { Prescription } from '../../../types/api'
import { idStrFromRelation } from '../../../types/api'
import type { CarteCentre } from '../../../lib/carte'

import { apiErrorMessage } from '../../../lib/apiError'
const PHARMACIES_KEY = `${ETABLISSEMENTS_KEY}?estActif=true&type=pharmacie&order[nom]=asc`

type MedecinPrescription = Prescription & {
  patient?: {
    id?: number
    prenom?: string
    nom?: string
    telephone?: string | null
  } | null
}

function patientName(prescription: MedecinPrescription): string {
  const patient = prescription.patient
  return `${patient?.prenom ?? ''} ${patient?.nom ?? ''}`.replace(/\s+/g, ' ').trim()
}

function formatDate(value: string | null | undefined, locale: string): string {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function PharmacyPage() {
  const { user } = useAuth()
  const toast = useToast()
  const { t, i18n } = useTranslation()
  const locale = i18n.language?.startsWith('en') ? 'en-GB' : 'fr-FR'

  const [query, setQuery] = useState('')
  const [sendingId, setSendingId] = useState<number | null>(null)

  const {
    data: prescriptionsData,
    isLoading: loadingPrescriptions,
    error: prescriptionsError,
    mutate: mutatePrescriptions,
  } = useSWR(PRESCRIPTIONS_KEY, fetcher, { revalidateOnFocus: false, keepPreviousData: true })

  const {
    data: pharmaciesData,
    isLoading: loadingPharmacies,
    error: pharmaciesError,
  } = useSWR(PHARMACIES_KEY, fetcher, { revalidateOnFocus: false, keepPreviousData: true })

  const prescriptions = useMemo(() => {
    const list = Array.isArray(prescriptionsData) ? (prescriptionsData as MedecinPrescription[]) : []
    return list
      .filter((prescription) => idStrFromRelation(prescription.medecin) === String(user?.id ?? ''))
      .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())
  }, [prescriptionsData, user?.id])

  const toSend = useMemo(
    () => prescriptions.filter((prescription) => prescription.statut === 'SIGNEE'),
    [prescriptions],
  )

  const sent = useMemo(
    () => prescriptions.filter((prescription) => prescription.statut === 'TRANSMISE').slice(0, 8),
    [prescriptions],
  )

  const pharmacies = useMemo(() => {
    const all = extractArray(pharmaciesData as any) as CarteCentre[]
    const needle = query.trim().toLowerCase()
    if (!needle) return all
    return all.filter((pharmacy) =>
      [pharmacy.nom, pharmacy.ville, pharmacy.adresse, pharmacy.region]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    )
  }, [pharmaciesData, query])

  const sendPrescription = useCallback(
    async (prescription: MedecinPrescription) => {
      setSendingId(prescription.id)
      try {
        await api.post(`/api/prescriptions/${prescription.id}/send`)
        toast.success(t('medecin.pharmacy.transmittedToast', { reference: prescription.reference }))
        await mutatePrescriptions()
      } catch (error: any) {
        toast.error(apiErrorMessage(error, t('medecin.pharmacy.transmitError')))
      } finally {
        setSendingId(null)
      }
    },
    [mutatePrescriptions, t, toast],
  )

  return (
    <div className="w-full py-6 lg:py-8">
      <div className="medecin-consultations-header mb-8">
        <h1 className="font-display text-2xl font-semibold">{t('medecin.pharmacy.title')}</h1>
        <p className="mt-1 max-w-3xl">{t('medecin.pharmacy.description')}</p>
      </div>

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="medecin-consultation-stat">
          <div className="medecin-consultation-stat-top">
            <span className="medecin-consultation-stat-label">{t('medecin.pharmacy.statPharmacies')}</span>
            <div className="medecin-consultation-stat-icon-wrapper">
              <Store className="h-4 w-4 text-emerald-500" />
            </div>
          </div>
          <div className="medecin-consultation-stat-value">
            {loadingPharmacies ? <Loader2 className="h-5 w-5 animate-spin" /> : extractArray(pharmaciesData as any).length}
          </div>
        </div>
        <div className="medecin-consultation-stat">
          <div className="medecin-consultation-stat-top">
            <span className="medecin-consultation-stat-label">{t('medecin.pharmacy.statToSend')}</span>
            <div className="medecin-consultation-stat-icon-wrapper">
              <Send className="h-4 w-4 text-amber-500" />
            </div>
          </div>
          <div className="medecin-consultation-stat-value">{loadingPrescriptions ? '-' : toSend.length}</div>
        </div>
        <div className="medecin-consultation-stat">
          <div className="medecin-consultation-stat-top">
            <span className="medecin-consultation-stat-label">{t('medecin.pharmacy.statSent')}</span>
            <div className="medecin-consultation-stat-icon-wrapper">
              <CheckCircle2 className="h-4 w-4 text-primary-500" />
            </div>
          </div>
          <div className="medecin-consultation-stat-value">
            {loadingPrescriptions
              ? '-'
              : prescriptions.filter((prescription) => prescription.statut === 'TRANSMISE').length}
          </div>
        </div>
      </div>

      <section className="mb-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-primary-900 dark:text-white">
              {t('medecin.pharmacy.prescriptionsTitle')}
            </h2>
            <p className="mt-1 text-sm text-primary-300 dark:text-slate-400">
              {t('medecin.pharmacy.prescriptionsDesc')}
            </p>
          </div>
          <Link
            href="/medecin/prescriptions"
            className="medecin-consultation-btn-outline whitespace-nowrap"
          >
            <ClipboardList className="h-4 w-4" />
            {t('medecin.pharmacy.managePrescriptions')}
          </Link>
        </div>

        {prescriptionsError ? (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {t('medecin.pharmacy.prescriptionsLoadError')}
          </div>
        ) : loadingPrescriptions ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-primary-300">
            <Loader2 className="h-5 w-5 animate-spin" />
            {t('medecin.pharmacy.loading')}
          </div>
        ) : toSend.length === 0 ? (
          <div className="rounded-xl border border-dashed border-primary-100 bg-white/60 px-6 py-10 text-center dark:border-white/10 dark:bg-white/5">
            <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
            <p className="mt-3 text-sm font-semibold text-primary-900 dark:text-white">
              {t('medecin.pharmacy.noToSendTitle')}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-primary-300 dark:text-slate-400">
              {t('medecin.pharmacy.noToSendDesc')}
            </p>
          </div>
        ) : (
          <div className="medecin-consultations-grid">
            {toSend.map((prescription) => {
              const name = patientName(prescription) || t('medecin.pharmacy.unknownPatient')
              const medicines = Array.isArray(prescription.medicaments) ? prescription.medicaments : []
              const sending = sendingId === prescription.id
              return (
                <article key={prescription.id} className="medecin-consultation-card">
                  <div className="medecin-consultation-card-header">
                    <span className="medecin-consultation-card-id">
                      {prescription.reference || `ORD-${String(prescription.id).padStart(5, '0')}`}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                      {t('medecin.pharmacy.toTransmit')}
                    </span>
                  </div>

                  <div className="medecin-consultation-details">
                    <div className="medecin-consultation-detail-item" style={{ gridColumn: 'span 2' }}>
                      <span className="medecin-consultation-detail-label">{t('medecin.pharmacy.patient')}</span>
                      <span className="medecin-consultation-detail-value">
                        <Pill className="h-3.5 w-3.5 shrink-0 text-primary-500" />
                        {name}
                      </span>
                    </div>
                    <div className="medecin-consultation-detail-item" style={{ gridColumn: 'span 2' }}>
                      <span className="medecin-consultation-detail-label">{t('medecin.pharmacy.diagnostic')}</span>
                      <span className="medecin-consultation-detail-value truncate">
                        {prescription.diagnostic || t('common.none')}
                      </span>
                    </div>
                    <div className="medecin-consultation-detail-item">
                      <span className="medecin-consultation-detail-label">{t('medecin.pharmacy.medicines')}</span>
                      <span className="medecin-consultation-detail-value">
                        {t('medecin.pharmacy.medicinesCount', { count: medicines.length })}
                      </span>
                    </div>
                    <div className="medecin-consultation-detail-item">
                      <span className="medecin-consultation-detail-label">{t('medecin.pharmacy.signedOn')}</span>
                      <span className="medecin-consultation-detail-value">
                        <Clock className="h-3.5 w-3.5 text-primary-400" />
                        {formatDate(prescription.signedAt ?? prescription.createdAt, locale)}
                      </span>
                    </div>
                  </div>

                  <div className="medecin-consultation-actions">
                    <button
                      type="button"
                      onClick={() => void sendPrescription(prescription)}
                      disabled={sending}
                      className="medecin-consultation-btn-accent"
                    >
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      {sending ? t('medecin.pharmacy.transmitting') : t('medecin.pharmacy.transmit')}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {sent.length > 0 ? (
          <div className="mt-6">
            <p className="mb-2 text-[11px] font-semibold text-primary-300">
              {t('medecin.pharmacy.recentlySent')}
            </p>
            <div className="divide-y divide-primary-50 overflow-hidden rounded-xl border border-primary-100 bg-white dark:divide-white/5 dark:border-white/10 dark:bg-primary-900">
              {sent.map((prescription) => (
                <div key={prescription.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-primary-900 dark:text-white">
                      {patientName(prescription) || t('medecin.pharmacy.unknownPatient')}
                      <span className="ml-2 text-xs font-normal text-primary-300">
                        {prescription.reference || `ORD-${String(prescription.id).padStart(5, '0')}`}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-primary-300 dark:text-slate-400">
                      {t('medecin.pharmacy.sentOn', {
                        date: formatDate(prescription.sentAt ?? prescription.updatedAt, locale),
                      })}
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                    {t('medecin.pharmacy.statusSent')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-primary-900 dark:text-white">
              {t('medecin.pharmacy.directoryTitle')}
            </h2>
            <p className="mt-1 text-sm text-primary-300 dark:text-slate-400">
              {t('medecin.pharmacy.directoryDesc')}
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-300" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('medecin.pharmacy.searchPlaceholder')}
              className="w-full rounded-xl border border-primary-100 bg-white py-2 pl-9 pr-4 text-sm text-primary-900 placeholder:text-primary-300 dark:border-white/10 dark:bg-primary-900 dark:text-sable"
            />
          </div>
        </div>

        {pharmaciesError ? (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {t('medecin.pharmacy.directoryLoadError')}
          </div>
        ) : loadingPharmacies ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-primary-300">
            <Loader2 className="h-5 w-5 animate-spin" />
            {t('medecin.pharmacy.loading')}
          </div>
        ) : pharmacies.length === 0 ? (
          <div className="rounded-xl border border-dashed border-primary-100 bg-white/60 px-6 py-10 text-center dark:border-white/10 dark:bg-white/5">
            <Building2 className="mx-auto h-7 w-7 text-primary-200" />
            <p className="mt-3 text-sm font-semibold text-primary-900 dark:text-white">
              {query ? t('medecin.pharmacy.noResultTitle') : t('medecin.pharmacy.noPharmacyTitle')}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-primary-300 dark:text-slate-400">
              {query ? t('medecin.pharmacy.noResultDesc') : t('medecin.pharmacy.noPharmacyDesc')}
            </p>
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-primary-600 hover:underline dark:text-mint-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t('medecin.pharmacy.clearSearch')}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {pharmacies.map((pharmacy) => (
              <article
                key={pharmacy.id}
                className="flex min-w-0 flex-col rounded-2xl border border-primary-100 bg-white p-5 transition hover:border-mint-300 dark:border-white/10 dark:bg-primary-900"
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <Pill className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-primary-900 dark:text-white" title={pharmacy.nom}>
                      {pharmacy.nom}
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-primary-300 dark:text-slate-400">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {[pharmacy.adresse, pharmacy.ville].filter(Boolean).join(', ') || t('medecin.pharmacy.addressUnknown')}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="mt-4 space-y-2 text-xs text-primary-600 dark:text-slate-300">
                  {pharmacy.telephone ? (
                    <a href={`tel:${pharmacy.telephone}`} className="flex items-center gap-2 hover:text-emerald-600">
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      {pharmacy.telephone}
                    </a>
                  ) : (
                    <p className="flex items-center gap-2 text-primary-300 dark:text-slate-500">
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      {t('medecin.pharmacy.phoneUnknown')}
                    </p>
                  )}
                  {pharmacy.region ? (
                    <p className="flex items-center gap-2">
                      <Navigation className="h-3.5 w-3.5 shrink-0" />
                      {pharmacy.region}
                    </p>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-primary-50 pt-4 dark:border-white/5">
                  <Link
                    href={`/carte?centre=${pharmacy.id}`}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-primary-100 px-3 text-xs font-semibold text-primary-700 transition hover:bg-primary-50 dark:border-white/10 dark:text-mint-300 dark:hover:bg-white/5"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    {t('medecin.pharmacy.viewOnMap')}
                  </Link>
                  <Link
                    href={`/etablissements/${pharmacy.id}`}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-primary-100 px-3 text-xs font-semibold text-primary-700 transition hover:bg-primary-50 dark:border-white/10 dark:text-mint-300 dark:hover:bg-white/5"
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    {t('medecin.pharmacy.viewSheet')}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
