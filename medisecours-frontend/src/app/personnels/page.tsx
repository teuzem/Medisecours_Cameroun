'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useDeferredValue, useMemo, useState } from 'react'
import useSWR from 'swr'
import {
  ArrowLeft,
  Building2,
  Filter,
  LoaderCircle,
  MapPin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Users,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import PersonnelCard from '@/components/personnel/PersonnelCard'
import { extractArray } from '@/lib/api'
import type { CarteCentre } from '@/lib/carte'
import {
  PERSONNEL_TYPES,
  type PersonnelPublic,
  type PersonnelType,
} from '@/lib/personnel'

type PersonnelsResponse = { items: PersonnelPublic[]; total: number }

async function fetchPersonnels(url: string): Promise<PersonnelsResponse> {
  const res = await api.get(url)
  return {
    items: Array.isArray(res.data?.items) ? (res.data.items as PersonnelPublic[]) : [],
    total: Number(res.data?.total ?? 0),
  }
}

async function fetchCentres(url: string) {
  const res = await api.get(url)
  return extractArray(res.data) as CarteCentre[]
}

/**
 * Annuaire public des professionnels de santé.
 *
 * Recherche plein texte, filtre par métier et par établissement, carte
 * professionnelle par soignant : le patient retrouve la personne qui l'a
 * pris en charge, consulte son profil et peut la noter après une rencontre
 * réelle. Toutes les données viennent de l'API, jamais d'un jeu figé.
 */
export default function PersonnelsPublicsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F3EC] dark:bg-[#071225]">
          <LoaderCircle className="h-8 w-8 animate-spin text-[#1E3A5F] dark:text-emerald-400" aria-hidden="true" />
        </div>
      }
    >
      <PersonnelsDirectoryWithParams />
    </Suspense>
  )
}

/**
 * Lit les filtres passés dans l'URL (`?centre=12&type=INFIRMIER`) et remonte
 * l'annuaire avec une clé dérivée : quand un lien profond change les
 * paramètres, la vue repart des nouveaux filtres sans effet de synchronisation.
 */
function PersonnelsDirectoryWithParams() {
  const searchParams = useSearchParams()
  const typeParam = searchParams.get('type') ?? ''
  const initialType = (PERSONNEL_TYPES as readonly string[]).includes(typeParam)
    ? (typeParam as PersonnelType)
    : ''

  return (
    <PersonnelsDirectory
      key={searchParams.toString()}
      initialSearch={searchParams.get('q') ?? ''}
      initialCentre={searchParams.get('centre') ?? ''}
      initialType={initialType}
      initialOnlineOnly={searchParams.get('enLigne') === '1'}
    />
  )
}

function PersonnelsDirectory({
  initialSearch,
  initialCentre,
  initialType,
  initialOnlineOnly,
}: {
  initialSearch: string
  initialCentre: string
  initialType: PersonnelType | ''
  initialOnlineOnly: boolean
}) {
  const { t } = useTranslation()

  const [search, setSearch] = useState(initialSearch)
  const deferredSearch = useDeferredValue(search)
  const [type, setType] = useState<PersonnelType | ''>(initialType)
  const [centre, setCentre] = useState(initialCentre)
  const [onlineOnly, setOnlineOnly] = useState(initialOnlineOnly)

  const params = useMemo(() => {
    const query = new URLSearchParams()
    if (deferredSearch.trim()) query.set('q', deferredSearch.trim())
    if (type) query.set('type', type)
    if (centre) query.set('centre', centre)
    query.set('limit', '100')
    return query.toString()
  }, [deferredSearch, type, centre])

  const { data, isLoading, error } = useSWR<PersonnelsResponse>(
    `/api/personnels-publics?${params}`,
    fetchPersonnels,
    { revalidateOnFocus: false, keepPreviousData: true },
  )

  const { data: centresData } = useSWR<CarteCentre[]>(
    '/api/carte/etablissements?limit=100',
    fetchCentres,
    { revalidateOnFocus: false },
  )

  const centres = useMemo(() => {
    const seen = new Set<number>()
    return (centresData ?? []).filter((item) => {
      if (seen.has(item.id)) return false
      seen.add(item.id)
      return true
    })
  }, [centresData])

  const items = useMemo(() => {
    const list = data?.items ?? []
    return onlineOnly ? list.filter((personnel) => personnel.estEnLigne) : list
  }, [data, onlineOnly])

  const stats = useMemo(() => {
    const etablissements = new Set(items.map((personnel) => personnel.etablissement?.id).filter(Boolean))
    const notes = items.filter((personnel) => personnel.totalAvis > 0).map((personnel) => personnel.noteMoyenne)
    const moyenne = notes.length > 0 ? notes.reduce((sum, note) => sum + note, 0) / notes.length : 0

    return {
      // Le total de l'API reste exact au-delà de la page chargée ; le filtre
      // « en ligne » étant appliqué côté client, il se base sur les éléments
      // réellement affichés.
      professionnels: onlineOnly ? items.length : (data?.total ?? items.length),
      etablissements: etablissements.size,
      moyenne,
    }
  }, [data?.total, items, onlineOnly])

  const hasFilters = search.trim() !== '' || type !== '' || centre !== '' || onlineOnly

  const reset = () => {
    setSearch('')
    setType('')
    setCentre('')
    setOnlineOnly(false)
  }

  return (
    <div className="min-h-screen bg-[#F4F0E8] dark:bg-[#071225]">
      <header className="border-b border-[#E1DCD0] dark:border-white/10">
        <div className="mx-auto max-w-[1440px] px-4 pb-9 pt-7 sm:px-6 sm:pb-12 lg:px-8">
          <Link
            href="/carte"
            className="inline-flex min-h-10 items-center gap-2 text-[13px] font-semibold text-[#5D6C80] transition hover:text-[#0F2C52] dark:text-white/60 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('personnel.annuaire.retourCarte')}
          </Link>

          <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div>
              <p className="text-[12px] font-semibold text-[#14735A]">
                {t('personnel.annuaire.eyebrow')}
              </p>
              <h1 className="mt-2 max-w-3xl font-display text-[2.1rem] font-bold leading-[1.08] tracking-[-0.035em] text-[#0F2C52] dark:text-white sm:text-[2.7rem]">
                {t('personnel.annuaire.titrePage')}
              </h1>
              <p className="mt-3 max-w-2xl text-[14px] leading-7 text-[#5D6C80] dark:text-white/60">
                {t('personnel.annuaire.sousTitrePage')}
              </p>
            </div>

            <dl className="grid grid-cols-3 gap-5 border-t border-[#DCD6C9] pt-5 dark:border-white/10 lg:min-w-[340px] lg:border-t-0 lg:pt-0">
              {[
                { icon: Users, value: stats.professionnels, label: t('personnel.annuaire.statProfessionnels') },
                { icon: Building2, value: stats.etablissements, label: t('personnel.annuaire.statEtablissements') },
                { icon: Star, value: stats.moyenne > 0 ? stats.moyenne.toFixed(1) : '-', label: t('personnel.annuaire.statNote') },
              ].map((stat) => (
                <div key={stat.label}>
                  <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#7B889A] dark:text-white/45">
                    <stat.icon className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-emerald-300" aria-hidden="true" />
                    {stat.label}
                  </dt>
                  <dd className="mt-1.5 text-[1.55rem] font-bold leading-none tabular-nums text-[#0F2C52] dark:text-white">
                    {stat.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-7 sm:px-6 lg:px-8">
        <section className="rounded-2xl border border-[#E1DCD0] bg-white p-4 shadow-[0_14px_40px_-34px_rgba(15,35,58,0.5)] dark:border-white/10 dark:bg-[#0B1A33] sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <label className="relative flex-1">
              <span className="sr-only">{t('personnel.annuaire.recherchePlaceholder')}</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A9BAE]" aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('personnel.annuaire.recherchePlaceholder')}
                className="min-h-11 w-full rounded-xl border border-[#D8D2C5] bg-[#FBFAF6] pl-10 pr-3 text-[13px] text-[#0F2C52] outline-none transition placeholder:text-[#96A1B0] focus:border-[#1E3A5F] focus:bg-white focus:ring-4 focus:ring-[#1E3A5F]/10 dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-white/35"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <label className="relative">
                <span className="sr-only">{t('personnel.annuaire.tousEtablissements')}</span>
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A9BAE]" aria-hidden="true" />
                <select
                  value={centre}
                  onChange={(event) => setCentre(event.target.value)}
                  className="min-h-11 max-w-[260px] rounded-xl border border-[#D8D2C5] bg-[#FBFAF6] pl-9 pr-8 text-[13px] font-semibold text-[#0F2C52] outline-none transition focus:border-[#1E3A5F] focus:ring-4 focus:ring-[#1E3A5F]/10 dark:border-white/10 dark:bg-white/5 dark:text-white"
                >
                  <option value="">{t('personnel.annuaire.tousEtablissements')}</option>
                  {centres.map((item) => (
                    <option key={item.id} value={String(item.id)}>
                      {item.nom}
                      {item.ville ? ` · ${item.ville}` : ''}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => setOnlineOnly((value) => !value)}
                aria-pressed={onlineOnly}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-[13px] font-semibold transition ${
                  onlineOnly
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300'
                    : 'border-[#D8D2C5] bg-[#FBFAF6] text-[#5D6C80] hover:border-[#BFC8D4] dark:border-white/10 dark:bg-white/5 dark:text-white/60'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${onlineOnly ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-white/30'}`} aria-hidden="true" />
                {t('personnel.annuaire.enLigneSeulement')}
              </button>

              {hasFilters ? (
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#D8D2C5] bg-white px-3.5 text-[13px] font-semibold text-[#5D6C80] transition hover:border-[#BFC8D4] hover:text-[#0F2C52] dark:border-white/10 dark:bg-white/5 dark:text-white/60"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.annuaire.reinitialiser')}
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#EEF1F4] pt-4 dark:border-white/10">
            <span className="mr-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#7B889A] dark:text-white/40">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {t('personnel.annuaire.filtrerType')}
            </span>
            <button
              type="button"
              onClick={() => setType('')}
              aria-pressed={type === ''}
              className={`inline-flex min-h-8 items-center rounded-full px-3 text-[11px] font-semibold transition ${
                type === ''
                  ? 'bg-[#1E3A5F] text-white dark:bg-emerald-600'
                  : 'bg-[#F3F0E8] text-[#5D6C80] hover:bg-[#EAE5DA] dark:bg-white/5 dark:text-white/60'
              }`}
            >
              {t('personnel.annuaire.tous')}
            </button>
            {PERSONNEL_TYPES.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setType(value)}
                aria-pressed={type === value}
                className={`inline-flex min-h-8 items-center rounded-full px-3 text-[11px] font-semibold transition ${
                  type === value
                    ? 'bg-[#1E3A5F] text-white dark:bg-emerald-600'
                    : 'bg-[#F3F0E8] text-[#5D6C80] hover:bg-[#EAE5DA] dark:bg-white/5 dark:text-white/60'
                }`}
              >
                {t(`personnel.annuaire.types.${value}`)}
              </button>
            ))}
            <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-medium text-[#7B889A] dark:text-white/45">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              {t('personnel.annuaire.resultats', { count: items.length })}
            </span>
          </div>
        </section>

        {isLoading && !data ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="h-[268px] animate-pulse rounded-2xl border border-[#E1DCD0] bg-white/70 dark:border-white/10 dark:bg-white/5" />
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#DCD6C9] bg-white/70 p-10 text-center dark:border-white/10 dark:bg-white/5">
            <p className="font-display text-lg font-bold text-[#0F2C52] dark:text-white">{t('personnel.annuaire.erreur')}</p>
            <button
              type="button"
              onClick={reset}
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#0F2C52] px-4 text-sm font-bold text-white dark:bg-emerald-600"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {t('personnel.annuaire.reinitialiser')}
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#DCD6C9] bg-white/70 p-10 text-center dark:border-white/10 dark:bg-white/5">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#EAF0F7] text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
              <Users className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="mt-4 font-display text-lg font-bold text-[#0F2C52] dark:text-white">{t('personnel.annuaire.aucunResultat')}</p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#6B7C93] dark:text-white/50">
              {t('personnel.annuaire.aucunResultatAide')}
            </p>
            {hasFilters ? (
              <button
                type="button"
                onClick={reset}
                className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#0F2C52] px-4 text-sm font-bold text-white dark:bg-emerald-600"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t('personnel.annuaire.reinitialiser')}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {items.map((personnel) => (
              <PersonnelCard key={personnel.id} personnel={personnel} />
            ))}
          </div>
        )}

        <aside className="mt-10 flex flex-col gap-4 rounded-2xl border border-[#DCE8E1] bg-[#F4FAF7] p-5 dark:border-white/10 dark:bg-white/5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E7F7F0] text-[#14735A] dark:bg-emerald-500/10 dark:text-emerald-300">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-sm font-bold text-[#0F2C52] dark:text-white">{t('personnel.annuaire.noteTitre')}</p>
              <p className="mt-1 max-w-2xl text-xs leading-6 text-[#6B7C93] dark:text-white/50">{t('personnel.annuaire.noteTexte')}</p>
            </div>
          </div>
          <Link
            href="/patient/etablissements"
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-[#DCE6F0] px-4 text-sm font-bold text-[#1E3A5F] transition hover:border-[#B9CCDD] hover:bg-[#F8FBFE] dark:border-white/10 dark:text-white"
          >
            {t('personnel.annuaire.voirEtablissements')}
            <ArrowLeft className="h-4 w-4 rotate-180" aria-hidden="true" />
          </Link>
        </aside>

        {isLoading ? (
          <p className="mt-4 flex items-center justify-center gap-2 text-xs font-semibold text-[#8A9BAE]">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {t('personnel.annuaire.actualisation')}
          </p>
        ) : null}
      </main>
    </div>
  )
}
