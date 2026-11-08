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
  Sparkles,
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
    <div className="min-h-screen bg-[#F6F3EC] dark:bg-[#071225]">
      {/* ── Bandeau éditorial ─────────────────────────────────────────── */}
      <header className="relative overflow-hidden border-b border-[#DCE6F0] bg-[#F6F3EC] dark:border-white/10 dark:bg-[#071225]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-90"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 60% 60% at 12% 10%, rgba(30,58,95,0.12), transparent 60%), radial-gradient(ellipse 50% 55% at 88% 0%, rgba(16,185,129,0.12), transparent 55%)',
          }}
        />
        <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-10">
          <Link
            href="/carte"
            className="inline-flex min-h-10 items-center gap-2 text-sm font-bold text-[#466F99] transition hover:text-[#0F2C52] dark:text-white/60 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('personnel.annuaire.retourCarte')}
          </Link>

          <div className="mt-6 grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.12em] text-[#1E3A5F] ring-1 ring-inset ring-[#DCE6F0] backdrop-blur dark:bg-white/5 dark:text-white/70 dark:ring-white/10">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                {t('personnel.annuaire.eyebrow')}
              </p>
              <h1 className="mt-4 max-w-2xl font-display text-3xl font-extrabold tracking-[-0.03em] text-[#0F2C52] dark:text-white sm:text-4xl lg:text-[2.75rem] lg:leading-[1.05]">
                {t('personnel.annuaire.titrePage')}
              </h1>
              <p className="mt-4 max-w-2xl text-[15px] leading-7 text-[#466F99] dark:text-white/60">
                {t('personnel.annuaire.sousTitrePage')}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { icon: Users, value: stats.professionnels, label: t('personnel.annuaire.statProfessionnels') },
                { icon: Building2, value: stats.etablissements, label: t('personnel.annuaire.statEtablissements') },
                { icon: Star, value: stats.moyenne > 0 ? stats.moyenne.toFixed(1) : '—', label: t('personnel.annuaire.statNote') },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-white/70 bg-white/70 p-3 shadow-[0_8px_24px_-18px_rgba(12,26,44,0.5)] backdrop-blur-md dark:border-white/10 dark:bg-white/5"
                >
                  <stat.icon className="h-4 w-4 text-[#1E3A5F] dark:text-emerald-300" aria-hidden="true" />
                  <p className="mt-2 text-xl font-extrabold tabular-nums text-[#0F2C52] dark:text-white">{stat.value}</p>
                  <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-[#6B7C93] dark:text-white/45">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6">
        {/* ── Recherche + filtres ──────────────────────────────────────── */}
        <section className="rounded-2xl border border-[#DCE6F0] bg-white p-4 shadow-[0_12px_35px_-28px_rgba(12,26,44,0.55)] dark:border-white/10 dark:bg-[#0B1A33] sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <label className="relative flex-1">
              <span className="sr-only">{t('personnel.annuaire.recherchePlaceholder')}</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A9BAE]" aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('personnel.annuaire.recherchePlaceholder')}
                className="min-h-11 w-full rounded-xl border border-[#DCE6F0] bg-[#F8FBFE] pl-10 pr-3 text-sm text-[#0F2C52] outline-none transition placeholder:text-[#8A9BAE] focus:border-[#1E3A5F] focus:bg-white focus:ring-4 focus:ring-[#1E3A5F]/10 dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-white/35"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <label className="relative">
                <span className="sr-only">{t('personnel.annuaire.tousEtablissements')}</span>
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A9BAE]" aria-hidden="true" />
                <select
                  value={centre}
                  onChange={(event) => setCentre(event.target.value)}
                  className="min-h-11 max-w-[260px] rounded-xl border border-[#DCE6F0] bg-[#F8FBFE] pl-9 pr-8 text-sm font-semibold text-[#0F2C52] outline-none transition focus:border-[#1E3A5F] focus:ring-4 focus:ring-[#1E3A5F]/10 dark:border-white/10 dark:bg-white/5 dark:text-white"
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
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-bold transition ${
                  onlineOnly
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300'
                    : 'border-[#DCE6F0] bg-[#F8FBFE] text-[#466F99] hover:border-[#B9CCDD] dark:border-white/10 dark:bg-white/5 dark:text-white/60'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${onlineOnly ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-white/30'}`} aria-hidden="true" />
                {t('personnel.annuaire.enLigneSeulement')}
              </button>

              {hasFilters ? (
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#DCE6F0] bg-white px-3.5 text-sm font-bold text-[#466F99] transition hover:border-[#B9CCDD] hover:text-[#0F2C52] dark:border-white/10 dark:bg-white/5 dark:text-white/60"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.annuaire.reinitialiser')}
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#EDF3F8] pt-4 dark:border-white/10">
            <span className="mr-1 inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.08em] text-[#8A9BAE] dark:text-white/40">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {t('personnel.annuaire.filtrerType')}
            </span>
            <button
              type="button"
              onClick={() => setType('')}
              className={`inline-flex min-h-8 items-center rounded-full px-3 text-xs font-bold transition ${
                type === ''
                  ? 'bg-[#0F2C52] text-white dark:bg-emerald-600'
                  : 'bg-[#F1F6FA] text-[#466F99] hover:bg-[#E6EEF6] dark:bg-white/5 dark:text-white/60'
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
                className={`inline-flex min-h-8 items-center rounded-full px-3 text-xs font-bold transition ${
                  type === value
                    ? 'bg-[#0F2C52] text-white dark:bg-emerald-600'
                    : 'bg-[#F1F6FA] text-[#466F99] hover:bg-[#E6EEF6] dark:bg-white/5 dark:text-white/60'
                }`}
              >
                {t(`personnel.annuaire.types.${value}`)}
              </button>
            ))}
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B7C93] dark:text-white/45">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              {t('personnel.annuaire.resultats', { count: items.length })}
            </span>
          </div>
        </section>

        {/* ── Résultats ────────────────────────────────────────────────── */}
        {isLoading && !data ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-72 animate-pulse rounded-2xl border border-[#DCE6F0] bg-white/70 dark:border-white/10 dark:bg-white/5" />
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#DCE6F0] bg-white/70 p-10 text-center dark:border-white/10 dark:bg-white/5">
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
          <div className="mt-8 rounded-2xl border border-dashed border-[#DCE6F0] bg-white/70 p-10 text-center dark:border-white/10 dark:bg-white/5">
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
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((personnel) => (
              <PersonnelCard key={personnel.id} personnel={personnel} />
            ))}
          </div>
        )}

        {/* ── Note de confiance ────────────────────────────────────────── */}
        <aside className="mt-10 flex flex-col gap-4 rounded-2xl border border-[#DCE6F0] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33] sm:flex-row sm:items-center sm:justify-between">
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
