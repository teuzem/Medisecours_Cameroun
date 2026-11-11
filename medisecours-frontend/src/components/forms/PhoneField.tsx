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
 * Numéro de téléphone international : sélecteur de pays avec indicatif,
 * formatage progressif et validation libphonenumber en temps réel. Le
 * formulaire reçoit le numéro au format E.164 dès qu'il est valide.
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

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    const timer = window.setTimeout(() => searchRef.current?.focus(), 20)
    return () => {
      document.removeEventListener('mousedown', close)
      window.clearTimeout(timer)
    }
  }, [open])

  const update = (raw: string) => {
    onChange(formatPhone(raw, country))
  }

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
      ? check.state === 'invalid' && check.reason === 'wrong-country'
        ? t('visitor.fields.phoneWrongCountry', { country: countryName(country, i18n.language) })
        : t('visitor.fields.phoneInvalid', { country: countryName(country, i18n.language) })
      : hint ?? '')

  return (
    <div ref={wrapRef} className="relative">
      {label ? (
        <label htmlFor={inputId} className="mb-1.5 block text-xs font-semibold text-[#33475B] dark:text-white/70">
          {label}
          {required ? <span className="ml-0.5 text-[#B23A2E]">*</span> : null}
        </label>
      ) : null}

      <div className="flex">
        <div className="relative shrink-0">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen((current) => !current)}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={t('visitor.fields.countryAria')}
            className="flex h-full min-h-12 items-center gap-1.5 rounded-l-lg border border-r-0 border-[#D8D2C5] bg-[#FBFAF6] px-3 text-[13px] font-semibold text-[#0F2C52] transition hover:bg-white disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-white"
          >
            <span className="tabular-nums">{country}</span>
            <span className="tabular-nums text-[#5D6C80] dark:text-white/55">
              {check.state === 'valid' ? check.callingCode : options.find((option) => option.code === country)?.callingCode}
            </span>
            <ChevronDown className={`h-3.5 w-3.5 text-[#7B889A] transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>

          {open ? (
            <div className="absolute left-0 top-full z-50 mt-1 w-[292px] rounded-lg border border-[#D8D2C5] bg-white dark:border-white/10 dark:bg-[#0B1A33]">
              <div className="border-b border-[#EDE8DC] p-2 dark:border-white/10">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A97A8]" aria-hidden="true" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t('visitor.fields.countrySearch')}
                    className="h-9 w-full rounded-md border border-[#E1DCD0] bg-[#FBFAF6] pl-8 pr-2 text-xs text-[#0F2C52] outline-none focus:border-[#1E3A5F] dark:border-white/10 dark:bg-white/5 dark:text-white"
                  />
                </div>
              </div>
              <ul id={listId} role="listbox" aria-label={t('visitor.fields.countryAria')} className="max-h-60 overflow-y-auto p-1">
                {visible.length === 0 ? (
                  <li className="px-3 py-2 text-xs text-[#6B7C93]">{t('visitor.fields.countryEmpty')}</li>
                ) : (
                  visible.map((option) => (
                    <li key={option.code} role="option" aria-selected={option.code === country}>
                      <button
                        type="button"
                        onClick={() => pickCountry(option.code)}
                        className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-xs transition ${
                          option.code === country
                            ? 'bg-[#EAF0F7] font-semibold text-[#0F2C52] dark:bg-white/10 dark:text-white'
                            : 'text-[#33475B] hover:bg-[#F3F6F9] dark:text-white/70 dark:hover:bg-white/5'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="w-7 shrink-0 rounded border border-[#D8D2C5] text-center text-[11px] font-semibold leading-4 text-[#5D6C80] dark:border-white/15 dark:text-white/60">
                            {option.code}
                          </span>
                          <span className="truncate">{option.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-[#5D6C80] dark:text-white/50">{option.callingCode}</span>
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
          placeholder={placeholder ?? t('visitor.fields.phonePlaceholder')}
          className={`${inputClass} min-h-12 rounded-l-none rounded-r-lg border-l-0`}
        />
      </div>

      {message ? (
        <p
          className={`mt-1.5 flex items-start gap-1.5 text-[11px] leading-4 ${
            error || invalid
              ? 'text-[#B23A2E]'
              : valid
                ? 'text-[#14735A]'
                : 'text-[#6B7C93] dark:text-white/45'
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
