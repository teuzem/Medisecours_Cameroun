'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import { useMapProvider } from '../../hooks/useMapProvider'
import { getMapboxToken } from '../../lib/mapboxMaps'
import { normalizeSosCoord, sosPulseActif } from '../../lib/sosCoords'

/**
 * Carte de position d'une alerte SOS.
 *
 * Fournisseur : Google/Forge → Mapbox → Leaflet, comme la carte principale.
 * Le marqueur rouge pulse uniquement pour une alerte active ou dont la sirène
 * est en cours. Aucun fond n'est empilé : un seul fond par fournisseur.
 */
const STYLE_ID = 'sos-map-style'

const STYLE_CSS = `
.sos-map { position: relative; background: #eef2f6; }
.sos-map .leaflet-container { font: inherit; background: #eef2f6; }
.sos-map .leaflet-control-attribution { background: rgba(255,255,255,.82); font-size:9px; color:#64748b; padding:1px 6px; }
.sos-map .leaflet-bar a { border-radius:8px; color:#0f172a; }
.sos-map .leaflet-bar { border:0; box-shadow:0 1px 2px rgba(15,23,42,.12),0 8px 24px rgba(15,23,42,.10); }
@keyframes sosHalo { 0%{transform:scale(.5);opacity:.6} 70%{transform:scale(2.8);opacity:0} 100%{transform:scale(2.8);opacity:0} }
.sos-pin { display:block; position:relative; width:30px; height:30px; }
.sos-pin__halo { display:block; position:absolute; inset:0; border-radius:50%; background:rgba(220,38,38,.5); animation:sosHalo 1.8s cubic-bezier(.2,.65,.35,1) infinite; }
.sos-pin__halo--off { display:none; }
.sos-pin__ring { display:block; position:absolute; inset:6px; border-radius:50%; background:#dc2626; border:2px solid #fff; box-shadow:0 1px 2px rgba(15,23,42,.35),0 0 0 1px rgba(220,38,38,.35); }
.sos-popup { font-size:12px; line-height:1.45; color:#0f172a; margin:2px; }
.sos-popup strong { display:block; font-size:12px; }
.sos-popup span { color:#64748b; font-variant-numeric:tabular-nums; }
`

function markerHtml(pulse: boolean): string {
  return `<span class="sos-pin"><span class="sos-pin__halo${pulse ? '' : ' sos-pin__halo--off'}"></span><span class="sos-pin__ring"></span></span>`
}

function googleIcon(pulse: boolean): string {
  const halo = pulse
    ? `<circle cx="32" cy="32" r="14" fill="#dc2626" opacity="0.45"><animate attributeName="r" values="14;30" dur="1.8s" repeatCount="indefinite"/><animate attributeName="opacity" values="0.55;0" dur="1.8s" repeatCount="indefinite"/></circle>`
    : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${halo}<circle cx="32" cy="32" r="11" fill="#dc2626" stroke="#fff" stroke-width="3"/></svg>`
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg)
}

function GoogleSosMap({ lat, lng, zoom, libelle, pulse }: { lat: number; lng: number; zoom: number; libelle: string; pulse: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const api = (window as any).google?.maps
    if (!host.current || !api) return
    const map = new api.Map(host.current, {
      center: { lat, lng }, zoom, mapTypeId: 'roadmap',
      zoomControl: true, gestureHandling: 'cooperative', clickableIcons: false,
    })
    const marker = new api.Marker({
      position: { lat, lng }, map, title: libelle,
      icon: { url: googleIcon(pulse), scaledSize: new api.Size(64, 64), anchor: new api.Point(32, 32) },
    })
    const info = new api.InfoWindow({ content: `<div class="sos-popup"><strong>${libelle}</strong><span>${lat.toFixed(5)}, ${lng.toFixed(5)}</span></div>` })
    marker.addListener('click', () => info.open({ map, anchor: marker }))
    return () => { marker.setMap(null); info.close() }
  }, [lat, lng, zoom, libelle, pulse])
  return <div ref={host} className="h-full w-full" />
}

function MapboxSosMap({ lat, lng, zoom, libelle, pulse }: { lat: number; lng: number; zoom: number; libelle: string; pulse: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const gl = (window as any).mapboxgl
    if (!host.current || !gl || !getMapboxToken()) return
    gl.accessToken = getMapboxToken()
    const map = new gl.Map({
      container: host.current,
      style: 'mapbox://styles/mapbox/streets-v12',
      center: [lng, lat], zoom,
    })
    map.addControl(new gl.NavigationControl({ showCompass: false }), 'bottom-right')
    const element = document.createElement('div')
    element.innerHTML = markerHtml(pulse)
    const marker = new gl.Marker({ element }).setLngLat([lng, lat]).addTo(map)
    const popup = new gl.Popup({ offset: 18 }).setHTML(`<div class="sos-popup"><strong>${libelle}</strong><span>${lat.toFixed(5)}, ${lng.toFixed(5)}</span></div>`)
    marker.setPopup(popup)
    return () => { marker.remove(); map.remove() }
  }, [lat, lng, zoom, libelle, pulse])
  return <div ref={host} className="h-full w-full" />
}

function Recenter({ latitude, longitude }: { latitude: number; longitude: number }) {
  const map = useMap()
  useEffect(() => {
    map.setView([latitude, longitude], map.getZoom(), { animate: false })
  }, [map, latitude, longitude])
  return null
}

function Resize({ latitude, longitude }: { latitude: number; longitude: number }) {
  const map = useMap()
  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize({ animate: false })
      map.setView([latitude, longitude], map.getZoom(), { animate: false })
    }, 150)
    return () => window.clearTimeout(timer)
  }, [map, latitude, longitude])
  return null
}

export default function SosMap({
  latitude,
  longitude,
  zoom = 16,
  libelle,
  sireneActive,
  statut,
}: {
  latitude: unknown
  longitude: unknown
  zoom?: number
  libelle?: string | null
  sireneActive?: boolean
  statut?: string | null
}) {
  const { t } = useTranslation()
  const provider = useMapProvider()
  const lat = normalizeSosCoord(latitude)
  const lng = normalizeSosCoord(longitude)
  const pulse = sosPulseActif(Boolean(sireneActive), statut)
  const titre = libelle || t('sos.positionCarteTitre')
  const icone = useMemo(() => L.divIcon({
    className: 'sos-marker',
    html: markerHtml(pulse),
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  }), [pulse])

  useEffect(() => {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return
    const style = document.createElement('style')
    style.id = STYLE_ID
    style.textContent = STYLE_CSS
    document.head.appendChild(style)
  }, [])

  if (lat === null || lng === null) {
    return <div className="sos-map flex h-44 w-full items-center justify-center rounded-xl border border-slate-200 text-xs text-slate-400 dark:border-white/10">Position indisponible</div>
  }

  if (provider.state === 'ready' && provider.provider === 'google') {
    return <div className="sos-map h-44 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-white/10"><GoogleSosMap lat={lat} lng={lng} zoom={zoom} libelle={titre} pulse={pulse} /></div>
  }
  if (provider.state === 'ready' && provider.provider === 'mapbox') {
    return <div className="sos-map h-44 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-white/10"><MapboxSosMap lat={lat} lng={lng} zoom={zoom} libelle={titre} pulse={pulse} /></div>
  }

  return (
    <div className="sos-map h-44 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-white/10">
      <MapContainer center={[lat, lng]} zoom={zoom} scrollWheelZoom dragging touchZoom attributionControl style={{ height: '100%', width: '100%' }}>
        <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}" attribution="Esri" />
        <Marker position={[lat, lng]} icon={icone} zIndexOffset={1000} title={titre}>
          <Popup closeButton={false} offset={[0, -6]}>
            <div className="sos-popup"><strong>{titre}</strong><span>{lat.toFixed(5)}, {lng.toFixed(5)}</span></div>
          </Popup>
        </Marker>
        <Recenter latitude={lat} longitude={lng} />
        <Resize latitude={lat} longitude={lng} />
      </MapContainer>
    </div>
  )
}
