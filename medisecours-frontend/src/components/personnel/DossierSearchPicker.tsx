'use client'

/**
 * Sélecteur avancé de dossier patient (recherche serveur temps réel).
 *
 * - Recherche débouncée (250 ms) sur /api/personnel/dossiers?q=
 * - Navigation clavier complète (↑ ↓ Entrée Échap)
 * - Résultat affiché : patient, numéro, statut, nombre de visites
 * - Un dossier sélectionné gèle la recherche ; le bouton efface la sélection
 *
 * Utilisé par : soins, nursing, laboratoire, imagerie, maternité (nouveau
 * dossier), accueil/dossiers pour l'association aux actes.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Search, X, ClipboardList } from 'lucide-react'

import api from '../../api/axios'

export type DossierOption = {
  id: number
  numero: string
  statut?: string
  patient?: { id?: string; prenom?: string | null; nom?: string | null } | null
  nombreVisites?: number
}

type Props = {
  /** Dossier sélectionné (ou null = champ de recherche actif). */
  value: DossierOption | null
  onChange: (dossier: DossierOption | null) => void
  placeholder?: string
  id?: string
  autoFocus?: boolean
  disabled?: boolean
  className?: string
}

export default function DossierSearchPicker({ value, onChange, placeholder, id, autoFocus, disabled, className = '' }: Props) {
  const { t } = useTranslation()
  const generatedId = useId()
  const inputId = id ?? generatedId
  const listboxId = `${inputId}-listbox`

  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<DossierOption[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [error, setError] = useState(false)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const requestSeq = useRef(0)

  const runSearch = useCallback((needle: string) => {
    if (searchTimer.current) clearTimeout(searchTimer.current)
    const q = needle.trim()
    const seq = ++requestSeq.current
    setLoading(true)
    setError(false)
    searchTimer.current = setTimeout(() => {
      api
        .get('/api/personnel/dossiers', { params: q ? { q } : undefined })
        .then((res) => {
          if (seq !== requestSeq.current) return
          setOptions(res.data?.dossiers ?? [])
          setActiveIndex(0)
        })
        .catch(() => {
          if (seq !== requestSeq.current) return
          setOptions([])
          setError(true)
        })
        .finally(() => {
          if (seq === requestSeq.current) setLoading(false)
        })
    }, 250)
  }, [])

  useEffect(() => () => {
    if (searchTimer.current) clearTimeout(searchTimer.current)
  }, [])

  /* Fermer la liste au clic en dehors. */
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  const select = (dossier: DossierOption) => {
    onChange(dossier)
    setOpen(false)
    setQuery('')
  }

  const clearSelection = () => {
    onChange(null)
    setQuery('')
    setOptions([])
  }

  const selectedLabel = value
    ? value.patient
      ? `${value.patient.prenom ?? ''} ${value.patient.nom ?? ''}`.trim()
      : value.numero
    : ''

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) => {
        if (options.length === 0) return 0
        const delta = event.key === 'ArrowDown' ? 1 : -1
        return (index + delta + options.length) % options.length
      })
      return
    }
    if (event.key === 'Enter' && open && options[activeIndex]) {
      event.preventDefault()
      select(options[activeIndex])
      return
    }
    if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div ref={containerRef} className={`relative min-w-0 ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden="true" />
      <input
        id={inputId}
        type="text"
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        role="combobox"
        aria-expanded={open && !value}
        aria-controls={listboxId}
        aria-activedescendant={open && options[activeIndex] ? `${listboxId}-option-${options[activeIndex].id}` : undefined}
        aria-autocomplete="list"
        value={value ? selectedLabel : query}
        onFocus={() => {
          if (!value && options.length === 0) runSearch(query)
          setOpen(true)
        }}
        onChange={(event) => {
          onChange(null)
          setQuery(event.target.value)
          setOpen(true)
          runSearch(event.target.value)
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder ?? t('personnel.pickers.dossierPlaceholder')}
        className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2 pl-9 pr-9 text-sm text-[#111827] outline-none transition focus:border-[#14735A] focus:ring-2 focus:ring-[#14735A]/20 disabled:opacity-60 dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
      />
      {value ? (
        <button
          type="button"
          onClick={clearSelection}
          className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[#9CA3AF] transition hover:bg-[#F3F4F6] hover:text-[#111827] dark:hover:bg-white/10 dark:hover:text-white"
          aria-label={t('personnel.pickers.effacer')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : loading ? (
        <Loader2 className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#14735A]" aria-hidden="true" />
      ) : null}

      {open && !value ? (
        <div
          id={listboxId}
          role="listbox"
          aria-label={t('personnel.pickers.listeDossiers')}
          className="absolute z-30 mt-1.5 max-h-72 w-full overflow-auto rounded-xl border border-[#E5E7EB] bg-white shadow-lg dark:border-white/10 dark:bg-[#101F35]"
        >
          {error ? (
            <div className="px-4 py-3 text-xs text-red-600 dark:text-red-300">
              {t('personnel.pickers.erreurChargement')}
              <button type="button" onClick={() => runSearch(query)} className="ml-2 font-semibold underline">
                {t('personnel.pickers.reessayer')}
              </button>
            </div>
          ) : options.length === 0 && !loading ? (
            <p className="px-4 py-3 text-xs text-[#6B7280] dark:text-white/50">{t('personnel.pickers.aucunDossier')}</p>
          ) : (
            options.map((option, index) => {
              const patientName = option.patient
                ? `${option.patient.prenom ?? ''} ${option.patient.nom ?? ''}`.trim()
                : '-'
              return (
                <button
                  key={option.id}
                  id={`${listboxId}-option-${option.id}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => select(option)}
                  className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition ${
                    index === activeIndex ? 'bg-[#F0FDF6] dark:bg-emerald-500/10' : ''
                  }`}
                >
                  <ClipboardList className="h-4 w-4 shrink-0 text-[#9CA3AF]" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-[#132B45] dark:text-white">{patientName}</span>
                    <span className="mt-0.5 block text-[11px] text-[#6B7280] dark:text-white/45">
                      {t('personnel.pickers.numero')} {option.numero}
                      {typeof option.nombreVisites === 'number' ? ` · ${t('personnel.pickers.visites', { count: option.nombreVisites })}` : ''}
                    </span>
                  </span>
                </button>
              )
            })
          )}
        </div>
      ) : null}
    </div>
  )
}
