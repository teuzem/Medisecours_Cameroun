'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  Grid2X2,
  LayoutList,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import TeamCard from '@/components/team/TeamCard'
import StoriesBreadcrumb from '@/components/stories/StoriesBreadcrumb'
import { SOCIAL_NETWORKS, type TeamMember } from '@/lib/team'

type RoleFilter = '' | 'founder' | 'team'
type SortFilter = 'order' | 'name' | 'founders'

const ROLE_FILTERS: Array<{ value: RoleFilter; labelKey: string; icon: typeof Users }> = [
  { value: '', labelKey: 'visitor.teamDirectory.all', icon: Users },
  { value: 'founder', labelKey: 'visitor.teamDirectory.founders', icon: UserRound },
  { value: 'team', labelKey: 'visitor.teamDirectory.team', icon: Users },
]

const SORTS: Array<{ value: SortFilter; labelKey: string }> = [
  { value: 'order', labelKey: 'visitor.teamDirectory.sortOrder' },
  { value: 'name', labelKey: 'visitor.teamDirectory.sortName' },
  { value: 'founders', labelKey: 'visitor.teamDirectory.sortFounders' },
]

function useDebounced<T>(value: T, delay = 280): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}

export default function TeamDirectoryPage() {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<RoleFilter>('')
  const [sort, setSort] = useState<SortFilter>('order')
  const [network, setNetwork] = useState('')
  const [withPhoto, setWithPhoto] = useState(false)
  const [withBio, setWithBio] = useState(false)
  const [withLink, setWithLink] = useState(false)
  const [limit, setLimit] = useState(12)
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [filtersOpen, setFiltersOpen] = useState(false)

  const debouncedQuery = useDebounced(query)
  const { data, isLoading, isValidating, error } = useSWR<{ items: TeamMember[]; total: number }>(
    '/api/public/team-members',
    async (url: string) => {
      const response = await api.get(url)
      return response.data as { items: TeamMember[]; total: number }
    },
    { revalidateOnFocus: false, keepPreviousData: true },
  )

  const members = useMemo(() => {
    const needle = debouncedQuery.trim().toLocaleLowerCase()
    let items = (data?.items ?? []).filter((member) => {
      if (role === 'founder' && !member.isFounder) return false
      if (role === 'team' && member.isFounder) return false
      if (withPhoto && !member.photo) return false
      if (withBio && !member.bio) return false
      const links = Object.entries(member.socialLinks ?? {})
      if (withLink && links.length === 0) return false
      if (network && !links.some(([key, url]) => key === network && typeof url === 'string' && url !== '')) return false
      if (!needle) return true
      const haystack = [member.fullName, member.role, member.bio ?? '', ...links.flatMap(([key, url]) => [key, url])]
        .join(' ')
        .toLocaleLowerCase()
      return haystack.includes(needle)
    })

    items = [...items].sort((a, b) => {
      if (sort === 'name') return a.fullName.localeCompare(b.fullName)
      if (sort === 'founders') return Number(b.isFounder) - Number(a.isFounder) || a.displayOrder - b.displayOrder || a.fullName.localeCompare(b.fullName)
      return a.displayOrder - b.displayOrder || Number(b.isFounder) - Number(a.isFounder)
    })
    return items
  }, [data, debouncedQuery, role, network, withPhoto, withBio, withLink, sort])

  const visible = members.slice(0, limit)
  const activeFilters = [query, role, network, withPhoto, withBio, withLink, sort !== 'order' ? sort : ''].filter(Boolean).length

  const reset = useCallback(() => {
    setQuery('')
    setRole('')
    setNetwork('')
    setWithPhoto(false)
    setWithBio(false)
    setWithLink(false)
    setSort('order')
    setLimit(12)
  }, [])

  return (
    <main className="ms-page min-h-screen bg-[var(--color-ms-50)] pb-14 dark:bg-[#08131f]">
      <StoriesBreadcrumb section={t('visitor.footer.teamItem') as string} sectionHref="/equipe" />

      <section className="relative overflow-hidden border-b border-[#E7E4DD] bg-white px-5 py-12 dark:border-white/10 dark:bg-[#0a1622] sm:px-8 sm:py-16 lg:px-14">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-32 h-80 w-80 rounded-full bg-[#3085A2]/10 blur-3xl" />
        <div className="relative mx-auto max-w-[1000px] text-center">
          <h1 className="font-display text-[clamp(19px,5.4vw,27px)] font-extrabold leading-[1.16] tracking-[-0.035em] text-[#102237] dark:text-white sm:text-[3rem] xl:text-[3.6rem]">
            {t('visitor.teamDirectory.titleTop')} <span className="text-[#E33745] dark:text-rose-300">{t('visitor.teamDirectory.titleMiddle')}</span>{' '}
            <span className="text-[#3085A2] dark:text-mint-300">{t('visitor.teamDirectory.titleAccent')}</span>
          </h1>
          <p className="mx-auto mt-6 max-w-[760px] hyphens-auto text-justify text-[0.95rem] leading-[1.75] text-[#35506B] dark:text-white/75 sm:text-[1.1rem] xl:text-center">
            {t('visitor.teamDirectory.intro')}
          </p>
        </div>
      </section>

      <section className="mx-auto mt-6 max-w-[1320px] px-4 sm:px-8 lg:px-14">
        <div className="story-search-bar flex flex-wrap items-center gap-2 border border-[#DCE4EA] bg-white p-2.5 dark:border-white/10 dark:bg-[#0c1a28]">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9DB1C8]" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('visitor.teamDirectory.searchPlaceholder') as string}
              aria-label={t('visitor.teamDirectory.searchAria') as string}
              className="h-10 w-full border border-[#E1E8ED] bg-white pl-9 pr-9 text-[13px] outline-none focus:border-[#3085A2] dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')} aria-label={t('visitor.footer.resetAria', { defaultValue: 'Effacer' }) as string} className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9DB1C8] hover:text-[#B3261E]">
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <div className="relative">
            <select value={sort} onChange={(event) => setSort(event.target.value as SortFilter)} aria-label={t('visitor.teamDirectory.sortLabel') as string} className="h-10 appearance-none border border-[#E1E8ED] bg-white pl-3 pr-8 text-[12px] font-semibold text-[#1A3958] outline-none dark:border-white/10 dark:bg-white/5 dark:text-white">
              {SORTS.map((item) => <option key={item.value} value={item.value}>{t(item.labelKey)}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8AA0B4]" />
          </div>
          <button type="button" onClick={() => setFiltersOpen((open) => !open)} className="inline-flex h-10 items-center gap-2 border border-[#E1E8ED] px-3 text-[12px] font-semibold text-[#1A3958] hover:border-[#3085A2] dark:border-white/10 dark:text-white">
            <SlidersHorizontal className="h-4 w-4" /> {t('visitor.teamDirectory.filters')}
            {activeFilters > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#3085A2] px-1 text-[10px] text-white">{activeFilters}</span>}
          </button>
          <div className="ml-auto flex border border-[#E1E8ED] dark:border-white/10">
            <button type="button" onClick={() => setView('grid')} aria-label={t('visitor.teamDirectory.gridView') as string} className={`flex h-10 w-10 items-center justify-center ${view === 'grid' ? 'bg-[#1A3958] text-white' : 'text-[#8AA0B4]'}`}><Grid2X2 className="h-4 w-4" /></button>
            <button type="button" onClick={() => setView('list')} aria-label={t('visitor.teamDirectory.listView') as string} className={`flex h-10 w-10 items-center justify-center ${view === 'list' ? 'bg-[#1A3958] text-white' : 'text-[#8AA0B4]'}`}><LayoutList className="h-4 w-4" /></button>
          </div>
        </div>

        {filtersOpen ? (
          <div className="mt-3 border border-[#DCE4EA] bg-white p-4 dark:border-white/10 dark:bg-[#0c1a28]">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8AA0B4]">{t('visitor.teamDirectory.filterRole')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ROLE_FILTERS.map(({ value, labelKey, icon: Icon }) => (
                <button key={value || 'all'} type="button" onClick={() => setRole(value)} className={`inline-flex items-center gap-1.5 border px-3 py-2 text-[11px] font-semibold transition ${role === value ? 'border-[#3085A2] bg-[#EAF5F8] text-[#1A3958]' : 'border-[#DCE4EA] text-[#6B8199] hover:border-[#3085A2]'}`}>
                  <Icon className="h-3.5 w-3.5" /> {t(labelKey)}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <label className="block">
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8AA0B4]">{t('visitor.teamDirectory.filterNetwork')}</span>
                <select value={network} onChange={(event) => setNetwork(event.target.value)} className="mt-1.5 h-9 w-full border border-[#DCE4EA] bg-white px-2 text-[12px] dark:border-white/10 dark:bg-white/5 dark:text-white">
                  <option value="">{t('visitor.teamDirectory.anyNetwork')}</option>
                  {SOCIAL_NETWORKS.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-[#35506B] dark:text-white/70">
                <input type="checkbox" checked={withPhoto} onChange={(event) => setWithPhoto(event.target.checked)} className="accent-[#3085A2]" />
                {t('visitor.teamDirectory.withPhoto')}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-[#35506B] dark:text-white/70">
                <input type="checkbox" checked={withBio} onChange={(event) => setWithBio(event.target.checked)} className="accent-[#3085A2]" />
                {t('visitor.teamDirectory.withBio')}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-[#35506B] dark:text-white/70">
                <input type="checkbox" checked={withLink} onChange={(event) => setWithLink(event.target.checked)} className="accent-[#3085A2]" />
                {t('visitor.teamDirectory.withLink')}
              </label>
              {activeFilters > 0 ? (
                <button type="button" onClick={reset} className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-bold text-[#B3261E]">
                  <RotateCcw className="h-3.5 w-3.5" /> {t('visitor.teamDirectory.reset')}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-[12px] text-[#6B8199] dark:text-white/60">
            {isValidating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <strong className="text-[#102237] dark:text-white">{members.length}</strong> {members.length > 1 ? t('visitor.teamDirectory.resultMany') : t('visitor.teamDirectory.resultOne')}
            {debouncedQuery ? <span> {t('visitor.teamDirectory.resultFor', { query: debouncedQuery })}</span> : null}
          </p>
          {activeFilters > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {query ? <button type="button" onClick={() => setQuery('')} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">« {query} » <X className="h-3 w-3" /></button> : null}
              {role ? <button type="button" onClick={() => setRole('')} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">{t(ROLE_FILTERS.find((item) => item.value === role)?.labelKey ?? '')} <X className="h-3 w-3" /></button> : null}
              {network ? <button type="button" onClick={() => setNetwork('')} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">{network} <X className="h-3 w-3" /></button> : null}
              {withPhoto ? <button type="button" onClick={() => setWithPhoto(false)} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">{t('visitor.teamDirectory.withPhoto')} <X className="h-3 w-3" /></button> : null}
              {withBio ? <button type="button" onClick={() => setWithBio(false)} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">{t('visitor.teamDirectory.withBio')} <X className="h-3 w-3" /></button> : null}
              {withLink ? <button type="button" onClick={() => setWithLink(false)} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">{t('visitor.teamDirectory.withLink')} <X className="h-3 w-3" /></button> : null}
              {sort !== 'order' ? <button type="button" onClick={() => setSort('order')} className="inline-flex items-center gap-1 border border-[#DCE4EA] px-2 py-1 text-[10px] text-[#35506B]">{t(SORTS.find((item) => item.value === sort)?.labelKey ?? '')} <X className="h-3 w-3" /></button> : null}
            </div>
          ) : null}
        </div>

        {isLoading && !data ? (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => <div key={index} className="h-72 animate-pulse border border-[#E1E8ED] bg-white" />)}
          </div>
        ) : null}
        {error ? <p className="mt-10 text-center text-[13px] text-[#B3261E]">{t('visitor.teamDirectory.error')}</p> : null}
        {!isLoading && !error && members.length === 0 ? (
          <div className="mt-10 border border-dashed border-[#DCE4EA] bg-white py-14 text-center dark:border-white/10 dark:bg-[#0c1a28]">
            <Search className="mx-auto h-7 w-7 text-[#B9C9D6]" />
            <p className="mt-3 text-[13px] font-semibold text-[#35506B] dark:text-white/70">{t('visitor.teamDirectory.emptyTitle')}</p>
            <button type="button" onClick={reset} className="mt-3 text-[11px] font-bold text-[#3085A2] underline">{t('visitor.teamDirectory.emptyReset')}</button>
          </div>
        ) : null}
        {visible.length > 0 ? (
          <div className={`mt-5 grid gap-4 ${view === 'grid' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'grid-cols-1'}`}>
            {visible.map((member) => <TeamCard key={member.id} member={member} compact={view === 'list'} />)}
          </div>
        ) : null}

        {members.length > visible.length ? (
          <div className="mt-7 text-center">
            <button type="button" onClick={() => setLimit((current) => current + 12)} className="inline-flex items-center gap-2 border border-[#1A3958] px-5 py-3 text-[12px] font-bold text-[#1A3958] hover:bg-[#1A3958] hover:text-white dark:border-white/20 dark:text-white">
              {t('visitor.teamDirectory.loadMore')} <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </section>
    </main>
  )
}
