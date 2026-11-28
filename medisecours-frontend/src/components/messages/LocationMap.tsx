'use client'

/**
 * Carte de localisation réelle. Utilise Google Maps officiel quand la clé est
 * disponible, sinon Leaflet avec tuiles OpenStreetMap. Le lien d'ouverture
 * pointe toujours vers Google Maps réel.
 */

import { useEffect, useRef, useState } from 'react'
import { MapPin } from 'lucide-react'
import { loadGoogleMaps, isGoogleMapsLoaded } from '@/lib/googleMaps'

type Props = { latitude: number; longitude: number; label?: string; height?: number; interactive?: boolean; zoom?: number }

export function googleMapsUrl(latitude: number, longitude: number, placeId?: string | null): string {
  const base = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`
  return placeId ? `${base}&query_place_id=${encodeURIComponent(placeId)}` : base
}

export default function LocationMap({ latitude, longitude, label, height = 160, interactive = false, zoom = 15 }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [provider, setProvider] = useState<'loading' | 'google' | 'leaflet' | 'none'>('loading')

  useEffect(() => {
    if (!host.current) return
    let cancelled = false

    const renderGoogle = () => {
      if (cancelled || !host.current || !window.google?.maps) return
      const center = { lat: latitude, lng: longitude }
      const map = new window.google.maps.Map(host.current, {
        center,
        zoom,
        disableDefaultUI: !interactive,
        zoomControl: interactive,
        gestureHandling: interactive ? 'auto' : 'none',
        scrollwheel: false,
        mapTypeControl: false,
        streetViewControl: false,
      })
      new window.google.maps.Marker({
        position: center,
        map,
        title: label ?? 'Position partagée',
      })
      setProvider('google')
    }

    const renderLeaflet = async () => {
      if (cancelled || !host.current) return
      try {
        const L = (await import('leaflet')).default
        await import('leaflet/dist/leaflet.css')
        L.Icon.Default.mergeOptions({
          iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
          iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
          shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
        })
        if (cancelled || !host.current) return
        const map = L.map(host.current, {
          center: [latitude, longitude],
          zoom,
          zoomControl: interactive,
          scrollWheelZoom: false,
          dragging: interactive,
          attributionControl: true,
        })
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap',
          maxZoom: 19,
        }).addTo(map)
        L.marker([latitude, longitude]).addTo(map).bindPopup(label ?? 'Position partagée')
        setProvider('leaflet')
        setTimeout(() => map.invalidateSize(), 120)
      } catch {
        setProvider('none')
      }
    }

    if (isGoogleMapsLoaded()) {
      renderGoogle()
    } else {
      void loadGoogleMaps().then((result) => {
        if (cancelled) return
        if (result.loaded && isGoogleMapsLoaded()) renderGoogle()
        else void renderLeaflet()
      }).catch(() => { if (!cancelled) void renderLeaflet() })
    }

    return () => { cancelled = true }
  }, [latitude, longitude, label, interactive, zoom])

  return (
    <div style={{ position: 'relative', height, width: '100%', borderRadius: 8, overflow: 'hidden', background: '#dfe7e3' }}>
      <div ref={host} style={{ height: '100%', width: '100%' }} />
      {provider === 'loading' && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#dfe7e3', color: '#667781', fontSize: 12 }}>
          Chargement de la carte…
        </div>
      )}
      {provider === 'none' && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#dfe7e3', gap: 6 }}>
          <MapPin size={28} color="#00a884" />
          <a href={googleMapsUrl(latitude, longitude)} target="_blank" rel="noreferrer" style={{ color: '#075e54', fontSize: 12, fontWeight: 600 }}>
            Ouvrir dans Google Maps
          </a>
        </div>
      )}
    </div>
  )
}
