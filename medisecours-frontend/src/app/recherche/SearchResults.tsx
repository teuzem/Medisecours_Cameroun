'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import useSWR from 'swr'
import {
  Activity,
  ArrowRight,
  Building2,
  ChevronRight,
  Cross,
  ExternalLink,
  FileText,
  Globe,
  LayoutGrid,
  Search,
  Star,
  Stethoscope,
  TriangleAlert,
  UserRound,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import {
  MIN_QUERY_LENGTH,
  normalizeQuery,
  searchGlobal,
  totalResults,
  type SearchGroupKey,
  type SearchResultItem,
} from '@/lib/search/globalSearch'
import { highlightText } from '@/lib/highlight'
import { rememberSearch } from '@/lib/recentSearches'
import styles from './SearchResults.module.css'

const GROUP_ICONS: Record<SearchGroupKey, typeof Stethoscope> = {
  medecins: Stethoscope,
  personnels: UserRound,
  etablissements: Building2,
  maladies: Activity,
  premiersSoins: Cross,
  categories: LayoutGrid,
  pages: FileText,
}

const GROUP_LABEL_KEYS: Record<SearchGroupKey, string> = {
  medecins: 'visitor.search.groupDoctors',
  personnels: 'visitor.search.groupPersonnel',
  etablissements: 'visitor.search.groupEstablishments',
  maladies: 'visitor.search.groupDiseases',
  premiersSoins: 'visitor.search.groupFirstAid',
  categories: 'visitor.search.groupCategories',
  pages: 'visitor.search.groupPages',
}

interface WebResult {
  id: number
  title: string
  snippet: string
  url: string
  source: string
}

export default function SearchResults() {
  const { t } = useTranslation()
  const router = useRouter()
  const searchParams = useSearchParams()
  const urlQuery = searchParams.get('q') ?? ''

  const [query, setQuery] = useState(urlQuery)
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery)
  const inputRef = useRef<HTMLInputElement>(null)
  const lastRememberedRef = useRef('')

  const normalized = normalizeQuery(debouncedQuery)
  const hasQuery = normalized.length >= MIN_QUERY_LENGTH

  /* Navigation arrière/avant : l'URL fait foi. Ajustement d'état pendant le
     rendu (pattern officiel), pas d'effet de synchronisation. */
  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery)
  if (prevUrlQuery !== urlQuery) {
    setPrevUrlQuery(urlQuery)
    setQuery(urlQuery)
    setDebouncedQuery(urlQuery)
  }

  /* Champ → URL (débounce, sans défilement). */
  useEffect(() => {
    const handle = window.setTimeout(() => {
      const trimmed = query.trim()
      setDebouncedQuery(trimmed)
      const next = trimmed ? `/recherche?q=${encodeURIComponent(trimmed)}` : '/recherche'
      router.replace(next, { scroll: false })
    }, 250)
    return () => window.clearTimeout(handle)
  }, [query, router])

  /* Recherche plateforme - SWR dédoublonne et annule l'attente visuelle. */
  const searchKey = hasQuery ? ['global-search', normalized, debouncedQuery.trim()] : null
  const {
    data: searchData,
    error: searchError,
    isLoading,
    mutate,
  } = useSWR(
    searchKey,
    ([, , term]) => searchGlobal(term),
    {
      keepPreviousData: true,
      dedupingInterval: 2000,
      shouldRetryOnError: false,
      revalidateOnFocus: false,
    },
  )

  const groups = useMemo(() => searchData?.groups ?? [], [searchData])
  const tookMs = searchData?.tookMs ?? null
  const status: 'idle' | 'loading' | 'success' | 'error' = !hasQuery
    ? 'idle'
    : searchError
      ? 'error'
      : isLoading && !searchData
        ? 'loading'
        : 'success'

  const total = useMemo(() => totalResults(groups), [groups])
  const filledGroups = useMemo(() => groups.filter((group) => group.results.length > 0), [groups])

  /* Mémorise la recherche aboutie une seule fois chacune. */
  useEffect(() => {
    if (searchData && searchData.query && lastRememberedRef.current !== searchData.query) {
      rememberSearch(searchData.query)
      lastRememberedRef.current = searchData.query
    }
  }, [searchData])

  /* Résultats du web (Wikipédia) - indépendants, tolérants aux pannes. */
  const shouldFetchWeb = hasQuery && normalized.length >= 3
  const { data: webData, error: webError, isLoading: webLoading } = useSWR(
    shouldFetchWeb ? ['search-external', debouncedQuery.trim()] : null,
    ([, term]) =>
      api
        .get('/api/search-external', { params: { query: term }, timeout: 5000 })
        .then(({ data }) => (Array.isArray(data) ? (data as WebResult[]) : [])),
    {
      dedupingInterval: 30_000,
      shouldRetryOnError: false,
      revalidateOnFocus: false,
      keepPreviousData: true,
    },
  )
  const webStatus: 'idle' | 'loading' | 'success' | 'error' = !shouldFetchWeb
    ? 'idle'
    : webError
      ? 'error'
      : webLoading && !webData
        ? 'loading'
        : 'success'

  /* « / » focus le champ. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const editable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      if (!editable && event.key === '/') {
        event.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const suggestions = (t('visitor.search.suggestions') as string).split('|').map((s) => s.trim()).filter(Boolean)

  const applyQuery = useCallback((value: string) => {
    setQuery(value)
    inputRef.current?.focus()
  }, [])

  const renderResultRow = (item: SearchResultItem, groupKey: SearchGroupKey) => {
    const title = item.titleKey ? t(item.titleKey) : item.title
    const GroupIcon = GROUP_ICONS[groupKey]

    return (
      <li key={`${groupKey}-${item.id}`} className={styles.resultItem}>
        <Link href={item.url} className={styles.resultLink}>
          {groupKey === 'medecins' || groupKey === 'personnels' ? (
            item.photoProfil ? (
              <img className={styles.resultAvatar} src={item.photoProfil} alt="" loading="lazy" />
            ) : (
              <span className={styles.resultAvatarFallback} aria-hidden="true">
                {title.split(' ').slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}
              </span>
            )
          ) : (
            <span className={styles.resultTile} aria-hidden="true"><GroupIcon size={19} strokeWidth={1.8} /></span>
          )}
          <span className={styles.resultMain}>
            <span className={styles.resultTitle}>{highlightText(title, debouncedQuery)}</span>
            {item.subtitle && <span className={styles.resultSubtitle}>{highlightText(item.subtitle, debouncedQuery)}</span>}
          </span>
          <span className={styles.resultTail}>
            {item.noteMoyenne !== undefined && item.noteMoyenne > 0 && (
              <span className={styles.resultNote} title={t('visitor.search.noteAverage')}>
                <Star size={12} fill="currentColor" aria-hidden="true" />{item.noteMoyenne.toFixed(1)}
                {item.totalAvis !== undefined && item.totalAvis > 0 && (
                  <span className={styles.resultNoteCount}>· {t('visitor.search.reviewCount', { count: item.totalAvis })}</span>
                )}
              </span>
            )}
            {item.badge && <span className={`${styles.resultBadge} ${item.badgeTone === 'danger' ? styles.resultBadgeDanger : ''}`}>{item.badge}</span>}
            <ChevronRight size={17} className={styles.resultChevron} aria-hidden="true" />
          </span>
        </Link>
      </li>
    )
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t('visitor.search.pageTitle')}</h1>
        <form
          className={styles.searchForm}
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            const trimmed = query.trim()
            if (trimmed.length >= MIN_QUERY_LENGTH) rememberSearch(trimmed)
          }}
        >
          <Search size={22} className={styles.searchIcon} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className={styles.searchInput}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('visitor.search.placeholder')}
            aria-label={t('visitor.search.placeholder')}
            autoFocus
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={100}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                if (query) setQuery('')
                else inputRef.current?.blur()
              }
            }}
          />
          {query && (
            <button type="button" className={styles.searchClear} onClick={() => { setQuery(''); inputRef.current?.focus() }} aria-label={t('visitor.search.clear')}>
              <X size={20} aria-hidden="true" />
            </button>
          )}
          <kbd className={styles.searchKbd} aria-hidden="true">Esc</kbd>
        </form>
        {status === 'success' && (
          <p className={styles.summary} role="status">
            {total > 0
              ? t('visitor.search.summary', { count: total, query: debouncedQuery })
              : t('visitor.search.summaryZero', { query: debouncedQuery })}
            {tookMs !== null && <span className={styles.summaryMs}>{t('visitor.search.tookMs', { ms: tookMs })}</span>}
          </p>
        )}
      </header>

      {!hasQuery && (
        <section className={styles.suggestBlock} aria-label={t('visitor.search.suggestionsTitle')}>
          <p className={styles.suggestHint}>{t('visitor.search.pageEmptyHint')}</p>
          <div className={styles.chips}>
            {suggestions.map((suggestion) => (
              <button key={suggestion} type="button" className={styles.chip} onClick={() => applyQuery(suggestion)}>
                {suggestion}
              </button>
            ))}
          </div>
        </section>
      )}

      {hasQuery && status === 'loading' && groups.length === 0 && (
        <div className={styles.skeleton} aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={styles.skeletonRow}>
              <span className={styles.skeletonTile} />
              <span className={styles.skeletonLines}>
                <span className={styles.skeletonLine} style={{ width: `${68 - i * 7}%` }} />
                <span className={styles.skeletonLineSmall} style={{ width: `${40 - i * 3}%` }} />
              </span>
            </div>
          ))}
        </div>
      )}

      {hasQuery && status === 'error' && (
        <div className={styles.notice} role="alert">
          <TriangleAlert size={24} aria-hidden="true" />
          <div>
            <p className={styles.noticeTitle}>{t('visitor.search.errorTitle')}</p>
            <p className={styles.noticeText}>{t('visitor.search.errorHint')}</p>
          </div>
          <button type="button" className={styles.noticeButton} onClick={() => mutate()}>
            {t('visitor.search.retry')}
          </button>
        </div>
      )}

      {hasQuery && status === 'success' && total === 0 && (
        <div className={styles.notice}>
          <Search size={24} aria-hidden="true" />
          <div>
            <p className={styles.noticeTitle}>{t('visitor.search.noResultsTitle', { query: debouncedQuery })}</p>
            <p className={styles.noticeText}>{t('visitor.search.noResultsHint')}</p>
          </div>
        </div>
      )}

      {hasQuery && filledGroups.length > 0 && (
        <div className={styles.groups}>
          {filledGroups.map((group) => {
            const GroupIcon = GROUP_ICONS[group.key]
            return (
              <section key={group.key} className={styles.group} aria-label={t(GROUP_LABEL_KEYS[group.key])}>
                <div className={styles.groupHeader}>
                  <GroupIcon size={16} strokeWidth={2} aria-hidden="true" />
                  <h2 className={styles.groupTitle}>{t(GROUP_LABEL_KEYS[group.key])}</h2>
                  <span className={styles.groupCount}>{group.results.length}</span>
                </div>
                <ul className={styles.resultList}>
                  {group.results.map((item) => renderResultRow(item, group.key))}
                </ul>
              </section>
            )
          })}
        </div>
      )}

      {hasQuery && webStatus !== 'idle' && (
        <section className={styles.group} aria-label={t('visitor.search.webTitle')}>
          <div className={styles.groupHeader}>
            <Globe size={16} strokeWidth={2} aria-hidden="true" />
            <h2 className={styles.groupTitle}>{t('visitor.search.webTitle')}</h2>
            <span className={styles.webSource}>{t('visitor.search.webSource')}</span>
          </div>
          {webStatus === 'loading' && (
            <div className={styles.webLoading}>{t('visitor.search.webLoading')}</div>
          )}
          {webStatus === 'error' && (
            <div className={styles.webLoading}>{t('visitor.search.webUnavailable')}</div>
          )}
          {webStatus === 'success' && webData && webData.length === 0 && (
            <div className={styles.webLoading}>{t('visitor.search.webEmpty')}</div>
          )}
          {webStatus === 'success' && webData && webData.length > 0 && (
            <>
              <ul className={styles.webList}>
                {webData.map((result) => (
                  <li key={result.id} className={styles.webItem}>
                    <a href={result.url} target="_blank" rel="noopener noreferrer" className={styles.webLink}>
                      <span className={styles.webTitleRow}>
                        <span className={styles.webTitle}>{result.title}</span>
                        <ExternalLink size={15} aria-hidden="true" />
                      </span>
                      <span className={styles.webSnippet}>{result.snippet}</span>
                      <span className={styles.webUrl}>fr.wikipedia.org</span>
                    </a>
                  </li>
                ))}
              </ul>
              <p className={styles.webAttribution}>
                {t('visitor.search.webAttribution')}{' '}
                <a href="https://www.mediawiki.org/wiki/Wikipedia_API" target="_blank" rel="noopener noreferrer">
                  Wikipédia · CC BY-SA 4.0
                </a>
              </p>
            </>
          )}
        </section>
      )}

      {hasQuery && (
        <p className={styles.disclaimer}>{t('visitor.search.disclaimer')}</p>
      )}

      {hasQuery && (
        <div className={styles.footerLinks}>
          <Link href="/maladies" className={styles.footerLink}>{t('visitor.search.linkDiseases')} <ArrowRight size={14} aria-hidden="true" /></Link>
          <Link href="/carte" className={styles.footerLink}>{t('visitor.search.linkMap')} <ArrowRight size={14} aria-hidden="true" /></Link>
          <Link href="/premiers-soins" className={styles.footerLink}>{t('visitor.search.linkFirstAid')} <ArrowRight size={14} aria-hidden="true" /></Link>
        </div>
      )}
    </main>
  )
}
