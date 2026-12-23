'use client'

/**
 * Recherche de lieux en temps réel pour les événements.
 *
 * Chaîne de fournisseurs, du plus précis au repli toujours disponible :
 * Google Places (nouvelle API) → Google hérité → Mapbox → Nominatim
 * (OpenStreetMap, sans clé). Si Google échoue (clé absente au build,
 * facturation Places non activée, quota…), la recherche ne reste plus
 * silencieusement vide : quartiers et localités s'affichent quand même.
 */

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

async function googleSuggestions(query: string, language: string): Promise<Suggestion[]> {
  const google = await loadGoogleMaps()
  if (!google.loaded || !window.google?.maps) return []
  const places = (await window.google.maps.importLibrary('places')) as google.maps.PlacesLibrary & {
    AutocompleteService?: new () => {
      getPlacePredictions: (
        request: Record<string, unknown>,
        callback: (predictions: Array<Record<string, any>> | null, status: string) => void,
      ) => void
    }
  }

  // 1) Nouvelle API Places.
  const AutocompleteSuggestion = (places as unknown as { AutocompleteSuggestion?: {
    fetchAutocompleteSuggestions: (r: Record<string, unknown>) => Promise<{ suggestions: Array<{ placePrediction?: any }> }>
  } }).AutocompleteSuggestion
  if (AutocompleteSuggestion?.fetchAutocompleteSuggestions) {
    try {
      const response = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: query,
        // Monde entier : un événement peut se tenir partout.
        language,
      })
      const items = (response?.suggestions ?? []).flatMap(({ placePrediction }: { placePrediction?: any }) => {
        if (!placePrediction) return []
        const label = placePrediction.mainText?.toString() ?? placePrediction.text.toString()
        return [{
          id: String(placePrediction.placeId ?? label),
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
              formattedAddress: String(placePrediction.text.toString()),
            }
          },
        }]
      })
      if (items.length) return items
    } catch { /* on tente le repli hérité */ }
  }

  // 2) API héritée (AutocompleteService), encore exposée par la librairie places.
  if (places.AutocompleteService) {
    const predictions = await new Promise<Array<Record<string, any>>>((resolve) => {
      try {
        const ServiceClass = places.AutocompleteService
        if (!ServiceClass) { resolve([]); return }
        new ServiceClass().getPlacePredictions(
          // Aucune restriction de pays : lieux mondiaux.
          { input: query },
          (preds, status) => resolve(status === 'OK' && preds ? preds : []),
        )
      } catch { resolve([]) }
    })
    return predictions.map((prediction) => {
      const label = String(prediction.structured_formatting?.main_text ?? prediction.description ?? '')
      return {
        id: String(prediction.place_id ?? label),
        label,
        detail: String(prediction.structured_formatting?.secondary_text ?? ''),
        resolve: async () => {
          const geocoder = new window.google!.maps.Geocoder()
          const result = await geocoder.geocode({ placeId: String(prediction.place_id) })
          const first = result.results[0]
          if (!first?.geometry?.location) throw new Error('Lieu sans coordonnées')
          return {
            name: String(first.formatted_address ?? label),
            latitude: first.geometry.location.lat(),
            longitude: first.geometry.location.lng(),
            placeId: String(prediction.place_id),
            formattedAddress: String(first.formatted_address ?? ''),
          }
        },
      }
    })
  }
  return []
}

async function mapboxSuggestions(query: string, signal: AbortSignal): Promise<Suggestion[]> {
  const token = getMapboxToken()
  if (!token) return []
  const params = new URLSearchParams({
    q: query, autocomplete: 'true', limit: '6', access_token: token,
  })
  const response = await fetch(`https://api.mapbox.com/search/geocode/v6/forward?${params}`, { signal })
  if (!response.ok) throw new Error('Recherche indisponible')
  const data = await response.json()
  return (data.features ?? []).map((feature: any) => ({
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

async function nominatimSuggestions(query: string, signal: AbortSignal): Promise<Suggestion[]> {
  const params = new URLSearchParams({
    q: query, format: 'jsonv2', limit: '6',
    'accept-language': 'fr', addressdetails: '1',
  })
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    signal,
    headers: { 'Accept-Language': 'fr' },
  })
  if (!response.ok) throw new Error('Recherche indisponible')
  const data = await response.json() as Array<{ place_id?: number; display_name?: string; lat?: string; lon?: string }>
  return (data ?? []).map((item) => {
    const full = String(item.display_name ?? '')
    const [label, ...rest] = full.split(',')
    return {
      id: String(item.place_id ?? full),
      label: label.trim() || query,
      detail: rest.join(',').trim(),
      resolve: async () => ({
        name: label.trim() || query,
        latitude: Number(item.lat),
        longitude: Number(item.lon),
        formattedAddress: full,
      }),
    }
  }).filter((s) => s.label)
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
      let items: Suggestion[] = []
      let lastError: unknown = null
      const providers: Array<() => Promise<Suggestion[]>> = [
        () => googleSuggestions(query, i18n.language.toLowerCase().startsWith('en') ? 'en' : 'fr'),
        () => mapboxSuggestions(query, controller.signal),
        () => nominatimSuggestions(query, controller.signal),
      ]
      for (const provider of providers) {
        if (id !== requestId.current || controller.signal.aborted) return
        try {
          items = await provider()
          if (items.length) break
        } catch (e) {
          lastError = e
        }
      }
      if (id !== requestId.current) return
      setSuggestions(items.slice(0, 6))
      setBusy(false)
      if (!items.length && lastError && !controller.signal.aborted) {
        setError(t('messaging.eventRsvp.searchError'))
      }
      if (items.length) setOpen(true)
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
