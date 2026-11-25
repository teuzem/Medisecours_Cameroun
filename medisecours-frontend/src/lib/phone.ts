import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js'

export type { CountryCode }

/** Pays affichés en tête de liste, dans l'ordre des usages de la plateforme. */
export const PRIORITY_COUNTRIES: CountryCode[] = [
  'CM',
  'CF',
  'TD',
  'CG',
  'GA',
  'GQ',
  'NG',
  'GH',
  'CI',
  'SN',
  'FR',
  'BE',
  'US',
  'CA',
  'GB',
]

export type PhoneCheck =
  | { state: 'empty' }
  | { state: 'invalid'; reason: 'too-short' | 'too-long' | 'wrong-country' | 'unknown' }
  | { state: 'valid'; e164: string; national: string; international: string; callingCode: string }

export function parsePhone(value: string, country: CountryCode) {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return parsePhoneNumberFromString(trimmed, country)
}

/**
 * Validation alignée sur libphonenumber : un numéro local est interprété avec
 * l'indicatif du pays choisi, un numéro international doit correspondre au pays
 * sélectionné pour éviter les saisies incohérentes.
 */
export function checkPhone(value: string, country: CountryCode): PhoneCheck {
  const trimmed = value.trim()
  if (!trimmed) return { state: 'empty' }
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 4) return { state: 'invalid', reason: 'too-short' }
  if (digits.length > 17) return { state: 'invalid', reason: 'too-long' }

  const parsed = parsePhoneNumberFromString(trimmed, country)
  if (!parsed) return { state: 'invalid', reason: 'unknown' }
  if (trimmed.startsWith('+') && parsed.country && parsed.country !== country) {
    return { state: 'invalid', reason: 'wrong-country' }
  }
  if (!parsed.isValid()) {
    return { state: 'invalid', reason: parsed.isPossible() ? 'unknown' : 'too-short' }
  }
  return {
    state: 'valid',
    e164: parsed.number,
    national: parsed.formatNational(),
    international: parsed.formatInternational(),
    callingCode: `+${parsed.countryCallingCode}`,
  }
}

export function e164Phone(value: string, country: CountryCode): string | null {
  const result = checkPhone(value, country)
  return result.state === 'valid' ? result.e164 : null
}

/** Déduit l'indicatif pays d'un numéro déjà enregistré (E.164). */
export function countryFromPhone(value?: string | null, fallback: CountryCode = 'CM'): CountryCode {
  if (!value) return fallback
  return parsePhoneNumberFromString(value)?.country ?? fallback
}

export function formatPhone(value: string, country: CountryCode): string {
  if (!value.trim()) return ''
  return new AsYouType(country).input(value)
}

export function phoneExample(country: CountryCode, international = false): string {
  const parsed = parsePhoneNumberFromString(
    country === 'CM' ? '+237612345678' : `+${getCountryCallingCode(country)}`,
    country,
  )
  if (!parsed) return `+${getCountryCallingCode(country)}`
  return international ? parsed.formatInternational() : parsed.formatNational()
}

export type CountryOption = {
  code: CountryCode
  name: string
  callingCode: string
}

const displayNamesCache = new Map<string, Intl.DisplayNames | null>()

function regionNames(language: string): Intl.DisplayNames | null {
  const locale = language.startsWith('en') ? 'en' : 'fr'
  if (displayNamesCache.has(locale)) return displayNamesCache.get(locale) ?? null
  try {
    const names = new Intl.DisplayNames([locale], { type: 'region' })
    displayNamesCache.set(locale, names)
    return names
  } catch {
    displayNamesCache.set(locale, null)
    return null
  }
}

export function countryName(code: CountryCode, language: string): string {
  try {
    return regionNames(language)?.of(code) ?? code
  } catch {
    return code
  }
}

export function countryOptions(language: string): CountryOption[] {
  const options = getCountries().map((code) => ({
    code,
    name: countryName(code, language),
    callingCode: `+${getCountryCallingCode(code)}`,
  }))
  options.sort((a, b) => a.name.localeCompare(b.name, language.startsWith('en') ? 'en' : 'fr'))
  const priority = PRIORITY_COUNTRIES.map((code) => options.find((option) => option.code === code)).filter(
    (option): option is CountryOption => Boolean(option),
  )
  const priorityCodes = new Set(priority.map((option) => option.code))
  return [...priority, ...options.filter((option) => !priorityCodes.has(option.code))]
}

export function filterCountries(options: CountryOption[], query: string): CountryOption[] {
  const needle = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
  if (!needle) return options
  return options.filter((option) => {
    const name = option.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    return name.includes(needle) || option.code.toLowerCase().includes(needle) || option.callingCode.includes(needle)
  })
}
