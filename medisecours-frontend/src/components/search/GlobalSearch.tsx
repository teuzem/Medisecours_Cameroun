'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import useSWR from 'swr'
import {
  Activity,
  ArrowRight,
  Building2,
  ChevronRight,
  Clock,
  Cross,
  FileText,
  LayoutGrid,
  Search,
  Star,
  Stethoscope,
  TriangleAlert,
  UserRound,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  GROUP_ORDER,
  MIN_QUERY_LENGTH,
  normalizeQuery,
  searchGlobal,
  totalResults,
  type SearchGroupKey,
  type SearchResultItem,
} from '@/lib/search/globalSearch'
import { highlightText } from '@/lib/highlight'
import { clearRecentSearches, getRecentSearches, rememberSearch, removeRecentSearch } from '@/lib/recentSearches'
import styles from './GlobalSearch.module.css'

const GROUP_META: Record<SearchGroupKey, { labelKey: string; icon: typeof Stethoscope }> = {
  medecins: { labelKey: 'visitor.search.groupDoctors', icon: Stethoscope },
  personnels: { labelKey: 'visitor.search.groupPersonnel', icon: UserRound },
  etablissements: { labelKey: 'visitor.search.groupEstablishments', icon: Building2 },
  maladies: { labelKey: 'visitor.search.groupDiseases', icon: Activity },
  premiersSoins: { labelKey: 'visitor.search.groupFirstAid', icon: Cross },
  categories: { labelKey: 'visitor.search.groupCategories', icon: LayoutGrid },
  pages: { labelKey: 'visitor.search.groupPages', icon: FileText },
}

const GROUP_ICONS = new Map(GROUP_ORDER.map((key) => [key, GROUP_META[key].icon]))

function initialsOf(item: SearchResultItem): string {
  const parts = item.title.split(' ').filter(Boolean)
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
}

function Avatar({ item }: { item: SearchResultItem }) {
  if (item.photoProfil) {
    // vignette distante (photo de profil), pas une image locale
    return <img className={styles.avatarImg} src={item.photoProfil} alt="" loading="lazy" />
  }
  return <span className={styles.avatarFallback} aria-hidden="true">{initialsOf(item) || '·'}</span>
}

// Détection plateforme sans flash d'hydratation : le snapshot serveur
// (false = raccourci « Ctrl K ») est cohérent, puis le client rebase.
const subscribePlatform = () => () => {}
const getPlatformSnapshot = () => /Mac|iPhone|iPad/i.test(window.navigator.userAgent)
const getServerPlatformSnapshot = () => false

export default function GlobalSearch() {
  const { t } = useTranslation()
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [recent, setRecent] = useState<string[]>([])
  const isMac = useSyncExternalStore(subscribePlatform, getPlatformSnapshot, getServerPlatformSnapshot)

  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const listboxRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<Element | null>(null)

  const normalized = normalizeQuery(query)
  const hasMinLength = normalized.length >= MIN_QUERY_LENGTH

  /* Fermer la palette quand la navigation a eu lieu (ajustement pendant le rendu). */
  const [prevPathname, setPrevPathname] = useState(pathname)
  if (prevPathname !== pathname) {
    setPrevPathname(pathname)
    if (open) setOpen(false)
  }

  /* Ouverture : mémorise l'historique local, verrouille le défilement, focus input. */
  const openPalette = useCallback(() => {
    setRecent(getRecentSearches())
    setOpen(true)
  }, [])

  const close = useCallback(() => {
    setOpen(false)
  }, [])

  useEffect(() => {
    if (!open) return
    previousFocusRef.current = document.activeElement
    document.body.style.overflow = 'hidden'
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => {
      document.body.style.overflow = ''
      window.cancelAnimationFrame(frame)
      previousFocusRef.current instanceof HTMLElement && previousFocusRef.current.focus()
    }
  }, [open])

  /* Raccourci global : ⌘K / Ctrl+K ouvre et ferme, « / » ouvre. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const editable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable

      const modifier = event.metaKey || event.ctrlKey
      if (modifier && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (open) close()
        else openPalette()
        return
      }
      if (!open && !editable && event.key === '/' && !modifier && !event.altKey) {
        event.preventDefault()
        openPalette()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, openPalette, close])

  /* Debounce de la requête. */
  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedQuery(query.trim()), 180)
    return () => window.clearTimeout(handle)
  }, [query])

  /* Toute nouvelle requête validée repasse la sélection sur le premier résultat. */
  const [prevDebounced, setPrevDebounced] = useState(debouncedQuery)
  if (prevDebounced !== debouncedQuery) {
    setPrevDebounced(debouncedQuery)
    if (activeIndex !== 0) setActiveIndex(0)
  }

  /* Recherche temps réel - SWR dédoublonne et tolère les réponses désordonnées. */
  const debouncedMinReached = normalizeQuery(debouncedQuery).length >= MIN_QUERY_LENGTH
  const searchKey = open && debouncedMinReached ? ['global-search', normalizeQuery(debouncedQuery), debouncedQuery.trim()] : null
  const {
    data: searchData,
    error: searchError,
    isLoading,
    mutate,
  } = useSWR(
    searchKey,
    ([, , term]) => searchGlobal(term as string),
    {
      keepPreviousData: true,
      dedupingInterval: 2000,
      shouldRetryOnError: false,
      revalidateOnFocus: false,
    },
  )
  const tookMs = searchData?.tookMs ?? null

  /* Sous le seuil minimal, la liste est masquée : état dérivé, sans effet. */
  const visibleStatus: 'idle' | 'loading' | 'success' | 'error' = !debouncedMinReached
    ? 'idle'
    : searchError
      ? 'error'
      : isLoading && !searchData
        ? 'loading'
        : 'success'
  const visibleGroups = useMemo(
    () => (debouncedMinReached ? (searchData?.groups ?? []) : []),
    [debouncedMinReached, searchData],
  )
  const visibleTotal = useMemo(() => totalResults(visibleGroups), [visibleGroups])

  const flatItems = useMemo(() => {
    const items: { id: string; url: string }[] = []
    for (const group of visibleGroups) {
      for (const item of group.results) {
        items.push({ id: `gsearch-option-${items.length}`, url: item.url })
      }
    }
    return items
  }, [visibleGroups])

  const clampedActiveIndex = Math.min(activeIndex, Math.max(flatItems.length - 1, 0))
  const activeOptionId = debouncedMinReached ? flatItems[clampedActiveIndex]?.id : undefined

  /* Maintien de l'option active dans la zone visible. */
  useEffect(() => {
    if (!activeOptionId) return
    listboxRef.current
      ?.querySelector(`[id="${activeOptionId}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeOptionId])

  const trimmedQuery = query.trim()
  const seeAllUrl = `/recherche?q=${encodeURIComponent(trimmedQuery)}`

  const activate = useCallback(
    (url: string) => {
      if (normalized.length >= MIN_QUERY_LENGTH) rememberSearch(trimmedQuery)
      close()
      router.push(url)
    },
    [close, normalized.length, router, trimmedQuery],
  )

  const focusInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      document.getElementById('gsearch-input')?.focus()
    })
  }, [])

  const applyQuery = useCallback((value: string) => {
    setQuery(value)
    focusInput()
  }, [focusInput])

  const clearQuery = useCallback(() => {
    setQuery('')
    focusInput()
  }, [focusInput])

  const handleRecentDismiss = useCallback((value: string) => {
    removeRecentSearch(value)
    setRecent(getRecentSearches())
  }, [])

  const handleRecentClearAll = useCallback(() => {
    clearRecentSearches()
    setRecent([])
  }, [])

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActiveIndex((index) => Math.min(index + 1, Math.max(flatItems.length - 1, 0)))
        return
      case 'ArrowUp':
        event.preventDefault()
        setActiveIndex((index) => Math.max(index - 1, 0))
        return
      case 'Home':
        event.preventDefault()
        setActiveIndex(0)
        return
      case 'End':
        event.preventDefault()
        setActiveIndex(Math.max(flatItems.length - 1, 0))
        return
      case 'Enter': {
        event.preventDefault()
        const target = flatItems[clampedActiveIndex]
        if (target) {
          activate(target.url)
          return
        }
        if (hasMinLength) {
          rememberSearch(trimmedQuery)
          close()
          router.push(seeAllUrl)
        }
        return
      }
      case 'Escape':
        event.preventDefault()
        close()
        return
      default:
        return
    }
  }

  /* Piège à focus simple dans la boîte de dialogue. */
  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !panelRef.current) return
    const focusables = panelRef.current.querySelectorAll<HTMLElement>(
      'input, button, a[href], [tabindex]:not([tabindex="-1"])',
    )
    if (focusables.length === 0) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const suggestions = (t('visitor.search.suggestions') as string).split('|').map((s) => s.trim()).filter(Boolean)

  const renderOption = (item: SearchResultItem, groupKey: SearchGroupKey, globalIndex: number) => {
    const selected = globalIndex === clampedActiveIndex
    const id = `gsearch-option-${globalIndex}`
    const GroupIcon = GROUP_ICONS.get(groupKey) ?? FileText
    const title = item.titleKey ? t(item.titleKey) : item.title

    return (
      <li key={`${groupKey}-${item.id}`} role="presentation">
        <Link
          id={id}
          role="option"
          aria-selected={selected}
          href={item.url}
          className={`${styles.option} ${selected ? styles.optionActive : ''}`}
          onMouseMove={() => setActiveIndex(globalIndex)}
          onClick={(event) => {
            event.preventDefault()
            activate(item.url)
          }}
        >
          {groupKey === 'medecins' || groupKey === 'personnels' ? (
            <Avatar item={item} />
          ) : (
            <span className={styles.tile} aria-hidden="true"><GroupIcon size={18} strokeWidth={1.8} /></span>
          )}
          <span className={styles.optionText}>
            <span className={styles.optionTitle}>{highlightText(title, debouncedQuery)}</span>
            {item.subtitle && <span className={styles.optionSubtitle}>{highlightText(item.subtitle, debouncedQuery)}</span>}
          </span>
          <span className={styles.optionMeta}>
            {item.noteMoyenne !== undefined && item.noteMoyenne > 0 && (
              <span className={styles.note} title={t('visitor.search.noteAverage')}>
                <Star size={12} fill="currentColor" aria-hidden="true" />{item.noteMoyenne.toFixed(1)}
              </span>
            )}
            {item.badge && <span className={`${styles.badge} ${item.badgeTone === 'danger' ? styles.badgeDanger : ''}`}>{item.badge}</span>}
            <ChevronRight size={16} className={styles.chevron} aria-hidden="true" />
          </span>
        </Link>
      </li>
    )
  }

  const renderGroups = () => {
    let index = 0
    return (
      <ul className={styles.resultList} role="presentation">
        {visibleGroups.filter((group) => group.results.length > 0).map((group) => {
          const GroupIcon = GROUP_ICONS.get(group.key) ?? FileText
          const label = t(GROUP_META[group.key].labelKey)
          const startIndex = index
          index += group.results.length
          return (
            <li key={group.key} role="presentation" className={styles.group}>
              <div className={styles.groupHeader} role="presentation">
                <GroupIcon size={14} strokeWidth={2} aria-hidden="true" />
                <span className={styles.groupLabel}>{label}</span>
                <span className={styles.groupCount}>{group.results.length}</span>
              </div>
              <ul className={styles.groupList} role="presentation">
                {group.results.map((item, offset) => renderOption(item, group.key, startIndex + offset))}
              </ul>
            </li>
          )
        })}
      </ul>
    )
  }

  const renderSkeleton = () => (
    <div className={styles.skeleton} aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className={styles.skeletonRow}>
          <span className={styles.skeletonTile} />
          <span className={styles.skeletonLines}>
            <span className={styles.skeletonLine} style={{ width: `${62 - i * 6}%` }} />
            <span className={styles.skeletonLineSmall} style={{ width: `${38 - i * 3}%` }} />
          </span>
        </div>
      ))}
    </div>
  )

  const renderIdle = () => (
    <div className={styles.idle}>
      {recent.length > 0 && (
        <section className={styles.idleSection} aria-label={t('visitor.search.recentTitle')}>
          <div className={styles.idleHeader}>
            <span className={styles.idleTitle}>{t('visitor.search.recentTitle')}</span>
            <button type="button" className={styles.textButton} onClick={handleRecentClearAll}>
              {t('visitor.search.clearRecent')}
            </button>
          </div>
          <ul className={styles.recentList}>
            {recent.map((entry) => (
              <li key={entry} className={styles.recentItem}>
                <button type="button" className={styles.recentButton} onClick={() => applyQuery(entry)}>
                  <Clock size={16} aria-hidden="true" />
                  <span>{entry}</span>
                </button>
                <button
                  type="button"
                  className={styles.recentRemove}
                  aria-label={t('visitor.search.removeRecent', { query: entry })}
                  onClick={() => handleRecentDismiss(entry)}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={styles.idleSection} aria-label={t('visitor.search.suggestionsTitle')}>
        <span className={styles.idleTitle}>{t('visitor.search.suggestionsTitle')}</span>
        <div className={styles.chips}>
          {suggestions.map((suggestion) => (
            <button key={suggestion} type="button" className={styles.chip} onClick={() => applyQuery(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
      </section>
      <p className={styles.tinyHint}>
        <kbd className={styles.hintKbd}>/</kbd> {t('visitor.search.prefixHint')}
      </p>
    </div>
  )

  const renderEmpty = () => (
    <div className={styles.emptyState}>
      <span className={styles.emptyIcon} aria-hidden="true"><Search size={26} strokeWidth={1.6} /></span>
      <p className={styles.emptyTitle}>{t('visitor.search.noResultsTitle', { query: debouncedQuery })}</p>
      <p className={styles.emptyHint}>{t('visitor.search.noResultsHint')}</p>
      <div className={styles.chips}>
        {suggestions.slice(0, 4).map((suggestion) => (
          <button key={suggestion} type="button" className={styles.chip} onClick={() => applyQuery(suggestion)}>
            {suggestion}
          </button>
        ))}
      </div>
    </div>
  )

  const renderError = () => (
    <div className={styles.emptyState} role="alert">
      <span className={`${styles.emptyIcon} ${styles.emptyIconDanger}`} aria-hidden="true"><TriangleAlert size={26} strokeWidth={1.6} /></span>
      <p className={styles.emptyTitle}>{t('visitor.search.errorTitle')}</p>
      <p className={styles.emptyHint}>{t('visitor.search.errorHint')}</p>
      <button type="button" className={styles.retryButton} onClick={() => mutate()}>
        {t('visitor.search.retry')}
      </button>
    </div>
  )

  const body = (
    <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}>
      <div
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={t('visitor.search.title')}
        onKeyDown={onPanelKeyDown}
      >
        <div className={styles.inputRow}>
          <Search size={20} className={styles.inputIcon} aria-hidden="true" />
          <input
            ref={inputRef}
            id="gsearch-input"
            className={styles.input}
            type="text"
            value={query}
            placeholder={t('visitor.search.placeholder')}
            aria-label={t('visitor.search.placeholder')}
            aria-expanded="true"
            aria-controls="gsearch-listbox"
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            role="combobox"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={100}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
          />
          {query && (
            <button type="button" className={styles.clearButton} onClick={clearQuery} aria-label={t('visitor.search.clear')}>
              <X size={18} aria-hidden="true" />
            </button>
          )}
          <kbd className={styles.escKbd}>Esc</kbd>
        </div>

        <div
          id="gsearch-listbox"
          role={visibleStatus === 'success' && visibleTotal > 0 ? 'listbox' : undefined}
          aria-label={t('visitor.search.resultsLabel')}
          className={styles.body}
          ref={listboxRef}
          aria-busy={visibleStatus === 'loading'}
          aria-live="polite"
        >
          {visibleStatus === 'loading' && visibleTotal === 0 && renderSkeleton()}
          {visibleStatus === 'error' && renderError()}
          {visibleStatus === 'success' && visibleTotal === 0 && renderEmpty()}
          {visibleStatus === 'idle' && renderIdle()}
          {/* Résultats : conservés pendant le rafraîchissement pour éviter le clignotement. */}
          {(visibleStatus === 'success' || (visibleStatus === 'loading' && visibleTotal > 0)) && visibleTotal > 0 && renderGroups()}
        </div>

        <div className={styles.footer}>
          {hasMinLength ? (
            <Link
              href={seeAllUrl}
              className={styles.seeAll}
              onClick={() => {
                rememberSearch(trimmedQuery)
                close()
              }}
            >
              <span>{t('visitor.search.seeAll', { query: trimmedQuery })}</span>
              {tookMs !== null && <span className={styles.tookMs}>{t('visitor.search.tookMs', { ms: tookMs })}</span>}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ) : (
            <span className={styles.footerNote}>{t('visitor.search.footerNote')}</span>
          )}
          <div className={styles.hints} aria-hidden="true">
            <span><kbd className={styles.hintKbd}>↑↓</kbd> {t('visitor.search.hintNavigate')}</span>
            <span><kbd className={styles.hintKbd}>↵</kbd> {t('visitor.search.hintOpen')}</span>
            <span><kbd className={styles.hintKbd}>{isMac ? '⌘K' : 'Ctrl K'}</kbd></span>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        onClick={openPalette}
        aria-haspopup="dialog"
        aria-label={t('visitor.search.placeholder')}
        title={t('visitor.search.open')}
      >
        <Search size={18} className={styles.triggerIcon} aria-hidden="true" />
        <span className={styles.triggerPlaceholder}>{t('visitor.search.placeholder')}</span>
        <kbd className={styles.triggerKbd}>{isMac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      {open && typeof document !== 'undefined' && createPortal(body, document.body)}
    </>
  )
}
