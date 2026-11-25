'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, ChevronDown, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  checkPhone,
  countryName,
  countryOptions,
  filterCountries,
  formatPhone,
  type CountryCode,
} from '@/lib/phone'
import CountryFlag from './CountryFlag'

type Props = {
  value: string
  onChange: (value: string) => void
  country: CountryCode
  onCountryChange: (country: CountryCode) => void
  label?: string
  error?: string
  hint?: string
  placeholder?: string
  inputClass?: string
  id?: string
  disabled?: boolean
  required?: boolean
  autoComplete?: string
  onBlur?: () => void
}

/**
 * Numéro de téléphone international. Le pays est représenté par son drapeau,
 * pas par un code ISO. Le sélecteur et la saisie forment un seul contrôle avec
 * une seule bordure et un seul état de focus.
 */
export default function PhoneField({
  value,
  onChange,
  country,
  onCountryChange,
  label,
  error,
  hint,
  placeholder,
  inputClass = '',
  id,
  disabled = false,
  required = false,
  autoComplete = 'tel',
  onBlur,
}: Props) {
  const { t, i18n } = useTranslation()
  const [touched, setTouched] = useState(false)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const inputId = id ?? 'phone-field'
  const listId = `${inputId}-countries`
  const display = formatPhone(value, country)

  const options = useMemo(() => countryOptions(i18n.language), [i18n.language])
  const visible = useMemo(() => filterCountries(options, query).slice(0, 80), [options, query])
  const check = useMemo(() => checkPhone(display, country), [country, display])
  const selected = options.find((option) => option.code === country)

  useEffect(() => {
    if (!open) return
    const closeOnOutside = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    const timer = window.setTimeout(() => searchRef.current?.focus(), 20)
    return () => {
      document.removeEventListener('mousedown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
      window.clearTimeout(timer)
    }
  }, [open])

  const update = (raw: string) => onChange(formatPhone(raw, country))

  const normalizeOnBlur = () => {
    const result = checkPhone(display, country)
    if (result.state === 'valid' && result.e164 !== value) onChange(result.e164)
    setTouched(true)
    onBlur?.()
  }

  const pickCountry = (code: CountryCode) => {
    setOpen(false)
    setQuery('')
    onCountryChange(code)
    onChange(formatPhone(display, code))
  }

  const digits = display.replace(/\D/g, '')
  const showInvalid = touched || digits.length >= 7
  const valid = check.state === 'valid'
  const invalid = check.state === 'invalid' && showInvalid
  const message = error || (valid
    ? t('visitor.fields.phoneValid')
    : invalid
      ? check.reason === 'wrong-country'
        ? t('visitor.fields.phoneWrongCountry', { country: countryName(country, i18n.language) })
        : t('visitor.fields.phoneInvalid', { country: countryName(country, i18n.language) })
      : hint ?? '')

  return (
    <div ref={wrapRef} className="relative min-w-0">
      {label ? (
        <label htmlFor={inputId} className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
          {label}
          {required ? <span className="ml-0.5 text-urgence-600">*</span> : null}
        </label>
      ) : null}

      <div className={`flex min-h-12 items-stretch rounded-[4px] border bg-white transition focus-within:ring-2 focus-within:ring-mint-500/20 dark:bg-white/5 ${
        error || invalid
          ? 'border-urgence-500 focus-within:border-urgence-600'
          : 'border-slate-200 focus-within:border-mint-600 dark:border-white/10'
      }`}>
        <div className="relative shrink-0">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen((current) => !current)}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={t('visitor.fields.countryAria')}
            className="flex h-12 items-center gap-2 rounded-l-[3px] border-r border-slate-200 px-3 transition hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:hover:bg-white/5"
          >
            <CountryFlag code={country} />
            <span className="tabular-nums text-[13px] font-semibold text-[#0F2C52] dark:text-white">
              {check.state === 'valid' ? check.callingCode : selected?.callingCode}
            </span>
            <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>

          {open ? (
            <div className="absolute left-0 top-full z-[60] mt-2 w-[300px] max-w-[calc(100vw-32px)] rounded-[4px] border border-slate-200 bg-white shadow-lg dark:border-white/10 dark:bg-[#0B1A33]">
              <div className="border-b border-slate-100 p-2 dark:border-white/10">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t('visitor.fields.countrySearch')}
                    className="h-9 w-full rounded-[4px] border border-slate-200 bg-sable/60 pl-8 pr-2 text-xs text-[#0F2C52] outline-none focus:border-mint-600 dark:border-white/10 dark:bg-white/5 dark:text-white"
                  />
                </div>
              </div>
              <ul id={listId} role="listbox" aria-label={t('visitor.fields.countryAria')} className="max-h-60 overflow-y-auto p-1">
                {visible.length === 0 ? (
                  <li className="px-3 py-2 text-xs text-slate-500">{t('visitor.fields.countryEmpty')}</li>
                ) : (
                  visible.map((option) => (
                    <li key={option.code} role="option" aria-selected={option.code === country}>
                      <button
                        type="button"
                        onClick={() => pickCountry(option.code)}
                        className={`flex w-full items-center gap-3 rounded-[3px] px-2.5 py-2 text-left text-xs transition ${
                          option.code === country
                            ? 'bg-primary-50 font-semibold text-[#0F2C52] dark:bg-white/10 dark:text-white'
                            : 'text-slate-600 hover:bg-slate-50 dark:text-white/70 dark:hover:bg-white/5'
                        }`}
                      >
                        <CountryFlag code={option.code} />
                        <span className="min-w-0 flex-1 truncate">{option.name}</span>
                        <span className="shrink-0 tabular-nums text-slate-500 dark:text-white/50">{option.callingCode}</span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          ) : null}
        </div>

        <input
          id={inputId}
          value={display}
          onChange={(event) => update(event.target.value)}
          onBlur={normalizeOnBlur}
          disabled={disabled}
          required={required}
          autoComplete={autoComplete}
          inputMode="tel"
          aria-invalid={Boolean(error || invalid)}
          aria-describedby={message ? `${inputId}-message` : undefined}
          placeholder={placeholder ?? t('visitor.fields.phonePlaceholder')}
          className={`!h-12 !min-h-12 !w-auto !min-w-0 !flex-1 !rounded-none !border-0 !bg-transparent !px-3 !text-sm !shadow-none !outline-none !ring-0 ${inputClass}`}
        />
      </div>

      {message ? (
        <p
          id={`${inputId}-message`}
          className={`mt-1.5 flex items-start gap-1.5 text-[11px] leading-4 ${
            error || invalid
              ? 'text-urgence-600'
              : valid
                ? 'text-mint-700 dark:text-mint-300'
                : 'text-slate-500 dark:text-white/45'
          }`}
        >
          {valid && !error ? <Check className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /> : null}
          {invalid && !error ? <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /> : null}
          {message}
        </p>
      ) : null}
    </div>
  )
}
