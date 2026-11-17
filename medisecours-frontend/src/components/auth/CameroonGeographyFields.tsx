'use client'

import { useMemo, useState } from 'react'
import { LocateFixed, LoaderCircle, MapPin, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { getMapboxToken } from '../../lib/mapboxMaps'
import { loadGoogleMaps } from '../../lib/googleMaps'
import {
  CAMEROON_ARRONDISSEMENTS,
  CAMEROON_DEPARTMENTS,
  CAMEROON_REGIONS,
  isCameroonCoordinate,
  matchesGeography,
  normalizeGeographySearch,
  type CameroonArrondissement,
  type CameroonDepartment,
  type CameroonRegion,
} from '../../lib/cameroonGeography'

export type GeographyValue = {
  region: string
  regionCode: string
  departement: string
  departementCode: string
  arrondissement: string
  arrondissementCode: string
  latitude?: number
  longitude?: number
}

type Props = {
  value: GeographyValue
  onChange: (value: GeographyValue) => void
  inputClass: string
  error?: string
  compact?: boolean
}

function label(item: { nameLocal: string; nameEn: string }, language: string) {
  return language.startsWith('fr') ? item.nameLocal : item.nameEn
}

type LocalityMatch = {
  item: CameroonArrondissement
  department?: CameroonDepartment
  region?: CameroonRegion
}

const LOCALITY_INDEX = CAMEROON_ARRONDISSEMENTS.map((item) => {
  const department = CAMEROON_DEPARTMENTS.find((entry) => entry.id === item.departmentId)
  const region = CAMEROON_REGIONS.find((entry) => entry.id === item.regionId)
  return {
    item,
    department,
    region,
    haystack: normalizeGeographySearch(
      [item.nameLocal, item.nameEn, department?.nameLocal, department?.nameEn, region?.nameLocal, region?.nameEn]
        .filter(Boolean)
        .join(' '),
    ),
  }
})

export default function CameroonGeographyFields({ value, onChange, inputClass, error, compact = false }: Props) {
  const { t, i18n } = useTranslation()
  const [regionQuery, setRegionQuery] = useState('')
  const [departmentQuery, setDepartmentQuery] = useState('')
  const [arrondissementQuery, setArrondissementQuery] = useState('')
  const [localityQuery, setLocalityQuery] = useState('')
  const [localityOpen, setLocalityOpen] = useState(false)
  const [locating, setLocating] = useState(false)
  const [locationMessage, setLocationMessage] = useState('')
  const region = CAMEROON_REGIONS.find((item) => item.id === value.regionCode)
  const departments = useMemo(
    () => CAMEROON_DEPARTMENTS.filter((item) => item.regionId === value.regionCode && matchesGeography(item, departmentQuery)).slice(0, 40),
    [departmentQuery, value.regionCode],
  )
  const arrondissements = useMemo(
    () => CAMEROON_ARRONDISSEMENTS.filter((item) => item.departmentId === value.departementCode && matchesGeography(item, arrondissementQuery)).slice(0, 40),
    [arrondissementQuery, value.departementCode],
  )
  const regions = useMemo(
    () => CAMEROON_REGIONS.filter((item) => matchesGeography(item, regionQuery)),
    [regionQuery],
  )
  const localityResults = useMemo<LocalityMatch[]>(() => {
    const normalized = normalizeGeographySearch(localityQuery)
    if (normalized.length < 2) return []
    return LOCALITY_INDEX.filter((entry) => entry.haystack.includes(normalized))
      .slice(0, 8)
      .map(({ item, department, region: entryRegion }) => ({ item, department, region: entryRegion }))
  }, [localityQuery])

  const update = (next: Partial<GeographyValue>) => onChange({
    region: next.region ?? value.region,
    regionCode: next.regionCode ?? value.regionCode,
    departement: next.departement ?? value.departement,
    departementCode: next.departementCode ?? value.departementCode,
    arrondissement: next.arrondissement ?? value.arrondissement,
    arrondissementCode: next.arrondissementCode ?? value.arrondissementCode,
    latitude: next.latitude ?? value.latitude,
    longitude: next.longitude ?? value.longitude,
  })

  const chooseRegion = (item: CameroonRegion) => update({
    region: item.nameLocal,
    regionCode: item.id,
    departement: '',
    departementCode: '',
    arrondissement: '',
    arrondissementCode: '',
  })
  const chooseDepartment = (item: CameroonDepartment) => update({
    departement: item.nameLocal,
    departementCode: item.id,
    arrondissement: '',
    arrondissementCode: '',
  })
  const chooseArrondissement = (item: CameroonArrondissement) => update({
    arrondissement: item.nameLocal,
    arrondissementCode: item.id,
  })

  const chooseManualRegion = (name: string) => update({
    region: name,
    regionCode: '',
    departement: '',
    departementCode: '',
    arrondissement: '',
    arrondissementCode: '',
  })
  const chooseManualDepartment = (name: string) => update({
    departement: name,
    departementCode: '',
    arrondissement: '',
    arrondissementCode: '',
  })
  const chooseManualArrondissement = (name: string) => update({
    arrondissement: name,
    arrondissementCode: '',
  })

  const chooseLocality = (match: LocalityMatch) => {
    onChange({
      ...value,
      region: match.region?.nameLocal ?? value.region,
      regionCode: match.region?.id ?? value.regionCode,
      departement: match.department?.nameLocal ?? '',
      departementCode: match.department?.id ?? '',
      arrondissement: match.item.nameLocal,
      arrondissementCode: match.item.id,
    })
    setLocalityQuery('')
    setLocalityOpen(false)
  }

  const reverseGeocode = async (latitude: number, longitude: number) => {
    const token = getMapboxToken()
    if (token) {
      const params = new URLSearchParams({
        longitude: String(longitude),
        latitude: String(latitude),
        language: i18n.language.startsWith('fr') ? 'fr' : 'en',
        access_token: token,
      })
      const response = await fetch(`https://api.mapbox.com/search/geocode/v6/reverse?${params}`)
      if (response.ok) {
        const data = await response.json()
        const feature = data.features?.[0]
        const context = feature?.properties?.context ?? {}
        return {
          region: context.region?.name ?? '',
          departement: context.district?.name ?? context.county?.name ?? '',
          arrondissement: context.locality?.name ?? context.place?.name ?? '',
          adresse: feature?.properties?.full_address ?? feature?.properties?.name ?? '',
        }
      }
    }
    try {
      const google = await loadGoogleMaps()
      if (google.loaded) {
        const geocoder = new window.google.maps.Geocoder()
        const response = await geocoder.geocode({ location: { lat: latitude, lng: longitude } })
        const components = response.results[0]?.address_components ?? []
        const get = (types: string[]) => components.find((item) => types.some((type) => item.types.includes(type)))?.long_name ?? ''
        return {
          region: get(['administrative_area_level_1']),
          departement: get(['administrative_area_level_2']),
          arrondissement: get(['administrative_area_level_3', 'locality']),
          adresse: response.results[0]?.formatted_address ?? '',
        }
      }
    } catch {
      // Manual selection remains available when reverse geocoding is unavailable.
    }
    return null
  }

  const locate = () => {
    if (!navigator.geolocation) {
      setLocationMessage(t('visitor.register.geolocationUnavailable'))
      return
    }
    setLocating(true)
    setLocationMessage('')
    navigator.geolocation.getCurrentPosition(async (position) => {
      const latitude = position.coords.latitude
      const longitude = position.coords.longitude
      if (!isCameroonCoordinate(latitude, longitude)) {
        setLocationMessage(t('visitor.register.geolocationOutsideCameroon'))
        setLocating(false)
        return
      }
      const resolved = await reverseGeocode(latitude, longitude)
      if (resolved) {
        const regionMatch = CAMEROON_REGIONS.find((item) => matchesGeography(item, resolved.region))
        const departmentMatch = CAMEROON_DEPARTMENTS.find((item) => item.regionId === regionMatch?.id && matchesGeography(item, resolved.departement))
        const arrondissementMatch = CAMEROON_ARRONDISSEMENTS.find((item) => item.departmentId === departmentMatch?.id && matchesGeography(item, resolved.arrondissement))
        update({
          region: regionMatch?.nameLocal ?? value.region,
          regionCode: regionMatch?.id ?? value.regionCode,
          departement: departmentMatch?.nameLocal ?? value.departement,
          departementCode: departmentMatch?.id ?? value.departementCode,
          arrondissement: arrondissementMatch?.nameLocal ?? value.arrondissement,
          arrondissementCode: arrondissementMatch?.id ?? value.arrondissementCode,
          latitude,
          longitude,
        })
        setLocationMessage(t('visitor.register.geolocationSuccess'))
      } else {
        update({ latitude, longitude })
        setLocationMessage(t('visitor.register.geolocationCoordinatesOnly'))
      }
      setLocating(false)
    }, () => {
      setLocating(false)
      setLocationMessage(t('visitor.register.geolocationDenied'))
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 })
  }

  return (
    <div className={`space-y-4 ${compact ? '' : 'rounded-xl border border-slate-100 bg-slate-50/60 p-4 sm:p-5 dark:border-white/10 dark:bg-primary-900/30'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-base font-semibold text-slate-900 dark:text-white">{t('visitor.register.geographyTitle')}</p>
          <p className="mt-0.5 text-xs leading-5 text-slate-500 sm:text-[13px] dark:text-slate-300">{t('visitor.register.geographyHint')}</p>
        </div>
        <button type="button" onClick={locate} disabled={locating} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-mint-200 bg-white px-4 text-sm font-semibold text-primary-600 transition hover:border-mint-300 hover:bg-mint-50 disabled:opacity-60 dark:border-white/10 dark:bg-primary-800 dark:text-mint-300 dark:hover:bg-primary-700">
          {locating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
          {locating ? t('visitor.register.geolocating') : t('visitor.register.useCurrentLocation')}
        </button>
      </div>
      <div
        className="relative"
        onFocus={() => setLocalityOpen(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setLocalityOpen(false)
        }}
      >
        <label className="block text-sm font-semibold text-slate-600 dark:text-slate-200">
          {t('visitor.register.geographySearchLabel')}
          <div className="relative mt-1.5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={localityQuery}
              onChange={(event) => setLocalityQuery(event.target.value)}
              placeholder={t('visitor.register.geographySearchPlaceholder')}
              className={`${inputClass} pl-9`}
              autoComplete="off"
              type="search"
            />
          </div>
        </label>
        {localityOpen && localityQuery.trim().length >= 2 ? (
          <div role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-primary-800">
            {localityResults.length > 0 ? localityResults.map((match) => (
              <button
                key={match.item.id}
                type="button"
                role="option"
                aria-selected={value.arrondissementCode === match.item.id}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => chooseLocality(match)}
                className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
              >
                <span className="font-semibold">{label(match.item, i18n.language)}</span>
                <span className="ml-1.5 text-slate-500">
                  {[match.department ? label(match.department, i18n.language) : '', match.region ? label(match.region, i18n.language) : '']
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
            )) : (
              <p className="px-3 py-2 text-sm text-slate-500">{t('visitor.register.geographySearchEmpty')}</p>
            )}
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <SearchableSelect label={t('visitor.register.regionLabel')} query={regionQuery} setQuery={setRegionQuery} value={region ? label(region, i18n.language) : value.region} placeholder={t('visitor.register.regionPlaceholder')} items={regions} onSelect={chooseRegion} onManual={chooseManualRegion} inputClass={inputClass} disabled={false} />
        <SearchableSelect label={t('visitor.register.departmentLabel')} query={departmentQuery} setQuery={setDepartmentQuery} value={value.departement} placeholder={value.region ? t('visitor.register.departmentPlaceholder') : t('visitor.register.selectRegionFirst')} items={departments} onSelect={chooseDepartment} onManual={chooseManualDepartment} inputClass={inputClass} disabled={!value.regionCode && !value.region} />
        <SearchableSelect label={t('visitor.register.arrondissementLabel')} query={arrondissementQuery} setQuery={setArrondissementQuery} value={value.arrondissement} placeholder={value.departement ? t('visitor.register.arrondissementPlaceholder') : t('visitor.register.selectDepartmentFirst')} items={arrondissements} onSelect={chooseArrondissement} onManual={chooseManualArrondissement} inputClass={inputClass} disabled={!value.departementCode && !value.departement} />
      </div>
      <p className="text-xs leading-5 text-slate-500 sm:text-[13px] dark:text-slate-300">{t('visitor.register.geographyManualHint')}</p>
      {(value.latitude != null && value.longitude != null) && (
        <p className="flex items-center gap-1.5 text-xs text-primary-600 sm:text-[13px] dark:text-mint-300"><MapPin className="h-4 w-4" />{t('visitor.register.coordinatesDetected', { lat: value.latitude.toFixed(5), lng: value.longitude.toFixed(5) })}</p>
      )}
      {locationMessage && <p role="status" className="text-xs text-slate-600 sm:text-[13px] dark:text-slate-300">{locationMessage}</p>}
      {error && <p className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
      <p className="text-xs leading-5 text-slate-400 sm:text-[13px] dark:text-slate-400">{t('visitor.register.geographySource')}</p>
    </div>
  )
}

function SearchableSelect<T extends { id: string; nameLocal: string; nameEn: string }>({
  label,
  query,
  setQuery,
  value,
  placeholder,
  items,
  onSelect,
  onManual,
  inputClass,
  disabled,
}: {
  label: string
  query: string
  setQuery: (value: string) => void
  value: string
  placeholder: string
  items: T[]
  onSelect: (item: T) => void
  onManual: (value: string) => void
  inputClass: string
  disabled: boolean
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const trimmed = query.trim()
  const normalized = normalizeGeographySearch(trimmed)
  const hasExactMatch = items.some((item) =>
    normalizeGeographySearch(item.nameLocal) === normalized || normalizeGeographySearch(item.nameEn) === normalized,
  )
  const showManual = trimmed.length >= 2 && !hasExactMatch
  const showList = open && !disabled && (items.length > 0 || showManual)

  return (
    <div
      className="relative"
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <label className="block text-sm font-semibold text-slate-600 dark:text-slate-200">
        {label}
        <div className="relative mt-1.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            disabled={disabled}
            value={query || value}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setOpen(true)}
            placeholder={placeholder}
            className={`${inputClass} pl-9`}
            autoComplete="off"
          />
        </div>
      </label>
      {showList ? (
        <div role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-primary-800">
          {items.map((item) => (
            <button
              type="button"
              key={item.id}
              role="option"
              aria-selected={false}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => { onSelect(item); setQuery(''); setOpen(false) }}
              className="block w-full rounded-md px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
            >
              {i18n.language.startsWith('fr') ? item.nameLocal : item.nameEn}
            </button>
          ))}
          {showManual ? (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => { onManual(trimmed); setQuery(''); setOpen(false) }}
              className="mt-0.5 block w-full rounded-md border-t border-slate-100 px-3 py-2 text-left text-sm font-semibold text-primary-600 transition hover:bg-mint-50 dark:border-white/10 dark:text-mint-300 dark:hover:bg-white/5"
            >
              {t('visitor.register.addManualValue', { value: trimmed })}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
