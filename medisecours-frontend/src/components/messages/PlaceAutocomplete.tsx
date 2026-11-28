'use client'

/** Recherche de lieux en temps réel (Google Places, repli Mapbox) avec sélection précise. */

import { useEffect, useId, useRef, useState } from 'react'
import { MapPin } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { loadGoogleMaps } from '@/lib/googleMaps'
import { getMapboxToken } from '@/lib/mapboxMaps'

export type SelectedPlace = {
  name: string
  latitude: number
  longitude: number
  placeId?: string
  formattedAddress?: string
}

type Suggestion = {
  id: string
  label: string
  detail: string
  resolve: () => Promise<SelectedPlace>
}

export default function PlaceAutocomplete({ value, onChange, onSelect, placeholder }: {
  value: string
  onChange: (value: string) => void
  onSelect: (place: SelectedPlace) => void
  placeholder?: string
}) {
  const { t, i18n } = useTranslation()
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  useEffect(() => {
    const id = ++requestId.current
    const controller = new AbortController()
    const query = value.trim()
    if (query.length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSuggestions([])
      setBusy(false)
      return
    }
    const timer = setTimeout(async () => {
      setBusy(true)
      setError('')
      try {
        const google = await loadGoogleMaps()
        let items: Suggestion[] = []
        if (google.loaded && window.google?.maps) {
          const places = (await window.google.maps.importLibrary('places')) as google.maps.PlacesLibrary
          const response = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: query,
            includedRegionCodes: ['cm'],
            language: i18n.language.toLowerCase().startsWith('en') ? 'en' : 'fr',
          })
          items = response.suggestions.flatMap(({ placePrediction }) => {
            if (!placePrediction) return []
            const label = placePrediction.mainText?.toString() ?? placePrediction.text.toString()
            return [{
              id: placePrediction.placeId,
              label,
              detail: placePrediction.secondaryText?.toString() ?? '',
              resolve: async () => {
                const place = placePrediction.toPlace()
                await place.fetchFields({ fields: ['location', 'displayName', 'formattedAddress', 'addressComponents'] })
                if (!place.location) throw new Error('Lieu sans coordonnées')
                return {
                  name: String(place.displayName ?? label),
                  latitude: place.location.lat(),
                  longitude: place.location.lng(),
                  placeId: placePrediction.placeId,
                  formattedAddress: String((place as any).formattedAddress ?? placePrediction.text.toString()),
                }
              },
            }]
          })
        } else if (getMapboxToken()) {
          const params = new URLSearchParams({
            q: query, country: 'cm', autocomplete: 'true', limit: '6', access_token: getMapboxToken(),
          })
          const response = await fetch(`https://api.mapbox.com/search/geocode/v6/forward?${params}`, { signal: controller.signal })
          if (!response.ok) throw new Error('Recherche indisponible')
          const data = await response.json()
          items = (data.features ?? []).map((feature: any) => ({
            id: String(feature.properties?.mapbox_id ?? feature.id),
            label: String(feature.properties?.name ?? ''),
            detail: String(feature.properties?.full_address ?? feature.properties?.place_formatted ?? ''),
            resolve: async () => ({
              name: String(feature.properties?.name ?? query),
              latitude: feature.geometry.coordinates[1],
              longitude: feature.geometry.coordinates[0],
              formattedAddress: String(feature.properties?.full_address ?? ''),
            }),
          }))
        }
        if (id === requestId.current) {
          setSuggestions(items.slice(0, 6))
          setOpen(true)
        }
      } catch {
        if (id === requestId.current && !controller.signal.aborted) setError(t('messaging.eventRsvp.searchError'))
      } finally {
        if (id === requestId.current) setBusy(false)
      }
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [i18n.language, t, value])

  const choose = async (item: Suggestion) => {
    try {
      const place = await item.resolve()
      onChange(place.name)
      onSelect(place)
      setSuggestions([])
      setOpen(false)
      setError('')
    } catch {
      setError(t('messaging.eventRsvp.resolveError'))
    }
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <div style={{ position: 'relative' }}>
        <MapPin size={16} color="#8696a0" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
        <input
          value={value}
          onChange={(event) => { onChange(event.target.value); setOpen(true) }}
          placeholder={placeholder ?? t('messaging.eventPlace', 'Lieu (facultatif)')}
          role="combobox"
          aria-expanded={open && value.trim().length >= 2}
          aria-controls={listId}
          aria-autocomplete="list"
          style={{ width: '100%', border: '1px solid #d9dee1', borderRadius: 8, padding: '10px 12px 10px 34px', fontSize: 14, outline: 'none' }}
        />
      </div>
      {busy && <p style={{ fontSize: 12, color: '#667781', marginTop: 4 }}>{t('messaging.eventRsvp.searching')}</p>}
      {error && <p style={{ fontSize: 12, color: '#b42318', marginTop: 4 }}>{error}</p>}
      {open && value.trim().length >= 2 && suggestions.length > 0 && (
        <ul id={listId} role="listbox" style={{ position: 'absolute', insetInlineStart: 0, insetInlineEnd: 0, top: '100%', zIndex: 60, margin: '4px 0 0', padding: 4, listStyle: 'none', maxHeight: 240, overflowY: 'auto', background: '#fff', border: '1px solid #e9edef', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.12)' }}>
          {suggestions.map((item) => (
            <li key={item.id} role="option" aria-selected={false}>
              <button type="button" onClick={() => void choose(item)} style={{ display: 'flex', gap: 10, width: '100%', padding: '9px 10px', border: 'none', background: 'transparent', borderRadius: 6, cursor: 'pointer', textAlign: 'left' }}>
                <MapPin size={15} color="#00a884" style={{ flexShrink: 0, marginTop: 2 }} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, color: '#111b21' }}>{item.label}</span>
                  {item.detail && <span style={{ display: 'block', fontSize: 12, color: '#667781' }}>{item.detail}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
