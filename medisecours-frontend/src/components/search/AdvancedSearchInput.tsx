'use client'

/**
 * Champ de recherche avancée réutilisable, avec debounce temps réel.
 *
 * - Debounce interne (250 ms par défaut) : le parent reçoit la valeur
 *   stabilisée, jamais une requête par frappe.
 * - Bouton d'effacement intégré et état de chargement optionnel.
 * - Accessibilité : landmark role="search", label masqué, aria-busy.
 */

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react'
import { Search, X, Loader2 } from 'lucide-react'

export type AdvancedSearchInputProps = {
  /** Appelé avec la valeur stabilisée (débouncée). */
  onSearch: (value: string) => void
  /** Valeur initiale (non contrôlée). */
  defaultValue?: string
  placeholder?: string
  /** Debounce en millisecondes (défaut 250). */
  debounceMs?: number
  /** État de chargement affiché à droite du champ. */
  loading?: boolean
  /** Chips/actions avancées rendues sous le champ (filtres rapides, etc.). */
  children?: ReactNode
  className?: string
  inputClassName?: string
  ariaLabel?: string
  id?: string
  maxLength?: number
}

export type AdvancedSearchInputHandle = {
  clear: () => void
  focus: () => void
  setQuery: (value: string) => void
}

const AdvancedSearchInput = forwardRef<AdvancedSearchInputHandle, AdvancedSearchInputProps>(
  function AdvancedSearchInput(
    {
      onSearch,
      defaultValue = '',
      placeholder,
      debounceMs = 250,
      loading = false,
      children,
      className = '',
      inputClassName = '',
      ariaLabel,
      id,
      maxLength = 120,
    },
    ref,
  ) {
    const [query, setQuery] = useState(defaultValue)
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const inputRef = useRef<HTMLInputElement>(null)
    const lastEmitted = useRef(defaultValue)

    useEffect(() => {
      return () => {
        if (timer.current) clearTimeout(timer.current)
      }
    }, [])

    const emit = (value: string) => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        lastEmitted.current = value
        onSearch(value.trim())
      }, debounceMs)
    }

    const handleChange = (value: string) => {
      setQuery(value)
      emit(value)
    }

    const clear = () => {
      setQuery('')
      if (timer.current) clearTimeout(timer.current)
      lastEmitted.current = ''
      onSearch('')
      inputRef.current?.focus()
    }

    useImperativeHandle(ref, () => ({
      clear,
      focus: () => inputRef.current?.focus(),
      setQuery: (value: string) => {
        setQuery(value)
        emit(value)
      },
    }))

    return (
      <div role="search" className={`min-w-0 ${className}`}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden="true" />
          <input
            ref={inputRef}
            id={id}
            type="search"
            value={query}
            onChange={(event) => handleChange(event.target.value)}
            placeholder={placeholder}
            aria-label={ariaLabel ?? placeholder}
            maxLength={maxLength}
            autoComplete="off"
            spellCheck={false}
            className={
              inputClassName ||
              'w-full rounded-lg border border-[#E5E7EB] bg-white py-2.5 pl-10 pr-10 text-sm text-[#111827] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#14735A] focus:ring-2 focus:ring-[#14735A]/20 dark:border-white/10 dark:bg-[#0B1A33] dark:text-white'
            }
          />
          {loading ? (
            <Loader2 className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#14735A]" aria-hidden="true" />
          ) : query ? (
            <button
              type="button"
              onClick={clear}
              className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-[#9CA3AF] transition hover:bg-[#F3F4F6] hover:text-[#111827] dark:hover:bg-white/10 dark:hover:text-white"
              aria-label="Effacer la recherche"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {children ? <div className="mt-2 flex flex-wrap items-center gap-2">{children}</div> : null}
      </div>
    )
  },
)

export default AdvancedSearchInput
