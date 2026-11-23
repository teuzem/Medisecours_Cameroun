'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ChevronDown,
  Grid2X2,
  HeartPulse,
  Hospital,
  LayoutList,
  Loader2,
  PenLine,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Stethoscope,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import StoryCard from '../../components/stories/StoryCard'
import StoriesBreadcrumb from '../../components/stories/StoriesBreadcrumb'
import { useAuth } from '../../hooks/useAuth'
import { canWriteStories, type Story, type TiptapNode } from '../../lib/stories'

type RoleFilter = '' | 'patient' | 'medecin' | 'personnel' | 'etablissement'
type SortFilter = 'recent' | 'popular' | 'oldest' | 'title'
type PeriodFilter = '' | '7' | '30' | '365'
type LengthFilter = '' | 'short' | 'medium' | 'long'

const ROLE_FILTERS: Array<{ value: RoleFilter; label: string; icon: typeof Users }> = [
  { value: '', label: 'Tous', icon: Users },
  { value: 'patient', label: 'Patients', icon: UserRound },
  { value: 'medecin', label: 'Médecins', icon: Stethoscope },
  { value: 'personnel', label: 'Personnels', icon: HeartPulse },
  { value: 'etablissement', label: 'Établissements', icon: Hospital },
]

const SORTS: Array<{ value: SortFilter; label: string }> = [
  { value: 'recent', label: 'Plus récents' },
  { value: 'popular', label: 'Les plus lus' },
  { value: 'oldest', label: 'Plus anciens' },
  { value: 'title', label: 'Ordre alphabétique' },
]

function wordCount(story: Story): number {
  const walk = (node: TiptapNode): number =>
    (node.text ? node.text.split(/\s+/).length : 0) + (node.content ?? []).reduce((sum, child) => sum + walk(child), 0)
  return (story.contenu?.content ?? []).reduce((sum, node) => sum + walk(node), 0)
}

function hasVideo(story: Story): boolean {
  const walk = (node: TiptapNode): boolean =>
    node.type === 'youtube' || (node.content ?? []).some(walk)
  return (story.contenu?.content ?? []).some(walk)
}

function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}

export default function StoriesPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<RoleFilter>('')
  const [sort, setSort] = useState<SortFilter>('recent')
  const [limit, setLimit] = useState(20)
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [year, setYear] = useState('')
  const [period, setPeriod] = useState<PeriodFilter>('')
  const [length, setLength] = useState<LengthFilter>('')
  const [minViews, setMinViews] = useState('0')
  const [withCover, setWithCover] = useState(false)
  const [withVideo, setWithVideo] = useState(false)
  const debouncedQuery = useDebounced(query, 280)

  const key = useMemo(() => `/api/stories?limit=${limit}&q=${encodeURIComponent(debouncedQuery)}&role=${role}&sort=${sort}`, [limit, debouncedQuery, role, sort])

  const { data, isLoading, isValidating, error } = useSWR<{ items: Story[]; total: number }>(key, async (url: string) => {
    const response = await api.get(url)
    return response.data as { items: Story[]; total: number }
  }, { revalidateOnFocus: false, keepPreviousData: true })

  const stories = useMemo(() => {
    let items = data?.items ?? []
    const now = Date.now()
    if (year) items = items.filter((s) => (s.publishedAt ?? s.createdAt ?? '').startsWith(year))
    if (period) {
      const days = Number(period)
      items = items.filter((s) => now - new Date(s.publishedAt ?? s.createdAt ?? '').getTime() <= days * 86_400_000)
    }
    if (withCover) items = items.filter((s) => Boolean(s.couverture))
    if (withVideo) items = items.filter(hasVideo)
    if (minViews !== '0') items = items.filter((s) => (s.vues ?? 0) >= Number(minViews))
    if (length) {
      items = items.filter((s) => {
        const words = wordCount(s)
        return length === 'short' ? words < 120 : length === 'medium' ? words >= 120 && words < 300 : words >= 300
      })
    }
    return items
  }, [data, year, period, withCover, withVideo, minViews, length])

  const years = useMemo(() => {
    const set = new Set<string>()
    ;(data?.items ?? []).forEach((s) => set.add((s.publishedAt ?? s.createdAt ?? '').slice(0, 4)))
    return Array.from(set).filter(Boolean).sort().reverse()
  }, [data])

  const reset = useCallback(() => {
    setQuery(''); setRole(''); setSort('recent'); setYear(''); setPeriod(''); setLength(''); setMinViews('0'); setWithCover(false); setWithVideo(false); setLimit(20)
  }, [])

  const activeFilters = [query, role, year, period, length, withCover, withVideo, minViews !== '0' ? minViews : '', sort !== 'recent' ? sort : ''].filter(Boolean).length

  return (
    <main className="ms-page min-h-screen bg-[var(--color-ms-50)] pb-14 dark:bg-[#08131f]">
      <StoriesBreadcrumb />
      <section className="relative overflow-hidden border-b border-[#E7E4DD] bg-white px-5 py-12 dark:border-white/10 dark:bg-[#0a1622] sm:px-8 sm:py-16 lg:px-14">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-32 h-80 w-80 rounded-full bg-[#3085A2]/10 blur-3xl" />
        <div className="relative mx-auto max-w-[1000px] text-center">
          <h1 className="font-display text-[clamp(19px,5.4vw,27px)] font-extrabold leading-[1.16] tracking-[-0.035em] text-[#102237] dark:text-white sm:text-[3rem] xl:text-[3.6rem]">
            {t('stories.titleTop')} <span className="text-[#E33745] dark:text-rose-300">{t('stories.titleMiddle')}</span>{' '}
            <span className="text-[#3085A2] dark:text-mint-300">{t('stories.titleAccent')}</span>
          </h1>
          <p className="mx-auto mt-6 max-w-[760px] hyphens-auto text-justify text-[0.95rem] leading-[1.75] text-[#35506B] dark:text-white/75 sm:text-[1.1rem] xl:text-center">
            {t('stories.intro')}
          </p>
          {canWriteStories(user) && (
            <div className="mt-8">
              <Link href="/stories/me" className="inline-flex items-center gap-2 bg-[#1A3958] px-5 py-3 text-[13px] font-bold text-white transition hover:bg-[#102237]">
                <PenLine className="h-4 w-4" /> {t('stories.write')}
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto mt-6 max-w-[1320px] px-4 sm:px-8 lg:px-14">
        <div className="story-search-bar flex flex-wrap items-center gap-2 border border-[#DCE4EA] bg-white p-2.5 dark:border-white/10 dark:bg-[#0c1a28]">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9DB1C8]" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un témoignage, un auteur, un mot…"
              aria-label="Rechercher un témoignage"
              className="h-10 w-full border border-[#E1E8ED] bg-white pl-9 pr-9 text-[13px] outline-none focus:border-[#3085A2] dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Effacer" className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9DB1C8] hover:text-[#B3261E]">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="relative">
            <select value={sort} onChange={(e) => setSort(e.target.value as SortFilter)} aria-label="Trier" className="h-10 appearance-none border border-[#E1E8ED] bg-white pl-3 pr-8 text-[12px] font-semibold text-[#1A3958] outline-none dark:border-white/10 dark:bg-white/5 dark:text-white">
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8AA0B4]" />
          </div>
          <button type="button" onClick={() => setFiltersOpen((o) => !o)} className="inline-flex h-10 items-center gap-2 border border-[#E1E8ED] px-3 text-[12px] font-semibold text-[#1A3958] hover:border-[#3085A2] dark:border-white/10 dark:text-white">
            <SlidersHorizontal className="h-4 w-4" /> Filtres
            {activeFilters > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#3085A2] px-1 text-[10px] text-white">{activeFilters}</span>}
          </button>
          <div className="ml-auto flex border border-[#E1E8ED] dark:border-white/10">
            <button type="button" onClick={() => setView('grid')} aria-label="Vue grille" className={`flex h-10 w-10 items-center justify-center ${view === 'grid' ? 'bg-[#1A3958] text-white' : 'text-[#8AA0B4]'}`}><Grid2X2 className="h-4 w-4" /></button>
            <button type="button" onClick={() => setView('list')} aria-label="Vue liste" className={`flex h-10 w-10 items-center justify-center ${view === 'list' ? 'bg-[#1A3958] text-white' : 'text-[#8AA0B4]'}`}><LayoutList className="h-4 w-4" /></button>
          </div>
        </div>

        {filtersOpen && (
          <div className="mt-3 border border-[#DCE4EA] bg-white p-4 dark:border-white/10 dark:bg-[#0c1a28]">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8AA0B4]">Qui a témoigné</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ROLE_FILTERS.map(({ value, label, icon: Icon }) => (
                <button key={value || 'all'} type="button" onClick={() => setRole(value)} className={`inline-flex items-center gap-1.5 border px-3 py-2 text-[11px] font-semibold transition ${role === value ? 'border-[#3085A2] bg-[#EAF5F8] text-[#1A3958]' : 'border-[#DCE4EA] text-[#6B8199] hover:border-[#3085A2]'}`}>
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8AA0B4]">Année</span>
                <select value={year} onChange={(e) => setYear(e.target.value)} className="mt-1.5 h-9 w-full border border-[#DCE4EA] bg-white px-2 text-[12px] dark:border-white/10 dark:bg-white/5 dark:text-white">
                  <option value="">Toutes les années</option>
                  {years.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8AA0B4]">Période</span>
                <select value={period} onChange={(e) => setPeriod(e.target.value as PeriodFilter)} className="mt-1.5 h-9 w-full border border-[#DCE4EA] bg-white px-2 text-[12px] dark:border-white/10 dark:bg-white/5 dark:text-white">
                  <option value="">Toutes les dates</option>
                  <option value="7">7 derniers jours</option>
                  <option value="30">30 derniers jours</option>
                  <option value="365">12 derniers mois</option>
                </select>
              </label>
              <label className="block">
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8AA0B4]">Longueur du récit</span>
                <select value={length} onChange={(e) => setLength(e.target.value as LengthFilter)} className="mt-1.5 h-9 w-full border border-[#DCE4EA] bg-white px-2 text-[12px] dark:border-white/10 dark:bg-white/5 dark:text-white">
                  <option value="">Toutes les longueurs</option>
                  <option value="short">Court, moins de 2 min</option>
                  <option value="medium">Moyen, 2 à 5 min</option>
                  <option value="long">Long, plus de 5 min</option>
                </select>
              </label>
              <label className="block">
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8AA0B4]">Nombre de lectures</span>
                <select value={minViews} onChange={(e) => setMinViews(e.target.value)} className="mt-1.5 h-9 w-full border border-[#DCE4EA] bg-white px-2 text-[12px] dark:border-white/10 dark:bg-white/5 dark:text-white">
                  <option value="0">Tous</option>
                  <option value="10">10 lectures et plus</option>
                  <option value="100">100 lectures et plus</option>
                  <option value="500">500 lectures et plus</option>
                </select>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-[#35506B] dark:text-white/70">
                <input type="checkbox" checked={withCover} onChange={(e) => setWithCover(e.target.checked)} className="accent-[#3085A2]" />
                Avec image de couverture
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-[#35506B] dark:text-white/70">
                <input type="checkbox" checked={withVideo} onChange={(e) => setWithVideo(e.target.checked)} className="accent-[#3085A2]" />
                Avec vidéo
              </label>
              {activeFilters > 0 && (
                <button type="button" onClick={reset} className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-bold text-[#B3261E]">
                  <RotateCcw className="h-3.5 w-3.5" /> Réinitialiser
                </button>
              )}
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-[12px] text-[#6B8199] dark:text-white/60">
            {isValidating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <strong className="text-[#102237] dark:text-white">{stories.length}</strong> témoignage{stories.length > 1 ? 's' : ''}
            {debouncedQuery && <> pour « <span className="font-semibold text-[#3085A2]">{debouncedQuery}</span> »</>}
          </p>
          {(query || role || year || period || length || withCover || withVideo || minViews !== '0') && (
            <div className="flex flex-wrap gap-1.5">
              {query && <button type="button" onClick={() => setQuery('')} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">« {query} » <X className="h-3 w-3" /></button>}
              {role && <button type="button" onClick={() => setRole('')} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">{ROLE_FILTERS.find((f) => f.value === role)?.label} <X className="h-3 w-3" /></button>}
              {year && <button type="button" onClick={() => setYear('')} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">{year} <X className="h-3 w-3" /></button>}
              {period && <button type="button" onClick={() => setPeriod('')} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">{period} jours <X className="h-3 w-3" /></button>}
              {withCover && <button type="button" onClick={() => setWithCover(false)} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">Avec image <X className="h-3 w-3" /></button>}
              {withVideo && <button type="button" onClick={() => setWithVideo(false)} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">Avec vidéo <X className="h-3 w-3" /></button>}
            </div>
          )}
        </div>

        {isLoading && !data && (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-56 animate-pulse border border-[#E1E8ED] bg-white" />)}
          </div>
        )}
        {error && <p className="mt-10 text-center text-[13px] text-[#B3261E]">{t('stories.error')}</p>}
        {!isLoading && !error && stories.length === 0 && (
          <div className="mt-10 border border-dashed border-[#DCE4EA] bg-white py-14 text-center dark:border-white/10 dark:bg-[#0c1a28]">
            <Search className="mx-auto h-7 w-7 text-[#B9C9D6]" />
            <p className="mt-3 text-[13px] font-semibold text-[#35506B] dark:text-white/70">Aucun témoignage ne correspond à votre recherche.</p>
            <button type="button" onClick={reset} className="mt-3 text-[11px] font-bold text-[#3085A2] underline">Réinitialiser les filtres</button>
          </div>
        )}
        {stories.length > 0 && (
          <div className={`mt-5 grid gap-4 ${view === 'grid' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'grid-cols-1'}`}>
            {stories.map((story) => <StoryCard key={story.id} story={story} compact={view === 'list'} />)}
          </div>
        )}

        {(data?.total ?? 0) > stories.length && (
          <div className="mt-7 text-center">
            <button type="button" onClick={() => setLimit((l) => l + 20)} className="inline-flex items-center gap-2 border border-[#1A3958] px-5 py-3 text-[12px] font-bold text-[#1A3958] hover:bg-[#1A3958] hover:text-white dark:border-white/20 dark:text-white">
              Voir plus de témoignages <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        )}
      </section>
    </main>
  )
}
