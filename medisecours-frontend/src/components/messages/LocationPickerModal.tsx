'use client'

/**
 * Partage de position : modal sombre façon WhatsApp avec carte réelle.
 * Utilise le fond de carte Leaflet/Google selon le fournisseur disponible,
 * et produit un lien Google Maps réel.
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, MapPin, Navigation, RotateCcw, Search, X } from 'lucide-react'
import { useGeolocation } from '@/hooks/useGeolocation'
import LocationMap, { googleMapsUrl } from './LocationMap'
import styles from './WhatsAppChat.module.css'

export type SharedLocation = { latitude: number; longitude: number; label: string; accuracy?: number; mapsUrl: string; live?: boolean }

export default function LocationPickerModal({ onPick, onClose, onShareLive }: { onPick: (loc: SharedLocation) => void; onClose: () => void; onShareLive?: () => void }) {
  const { t } = useTranslation()
  const { position, accuracy, error, loading, locate } = useGeolocation()
  const [label, setLabel] = useState('')
  const [address, setAddress] = useState('')
  const started = useRef(false)

  useEffect(() => { if (!started.current) { started.current = true; locate() } }, [locate])
  useEffect(() => {
    if (position) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLabel(`${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`)
      // Reverse geocoding via Google/Mapbox when available.
      void reverse(position.lat, position.lng).then((name) => { if (name) setAddress(name) }).catch(() => {})
    }
  }, [position])

  const lat = position?.lat
  const lng = position?.lng
  const mapsUrl = lat !== undefined && lng !== undefined ? googleMapsUrl(lat, lng) : ''

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div className={styles.locationModal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.locationModalHeader}>
          <button onClick={onClose} style={{ border: 'none', background: '#2a3942', color: '#e9edef', width: 34, height: 34, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={20} /></button>
          <span className={styles.locationModalTitle}>{t('messaging.shareLocation', 'Envoyer ma localisation')}</span>
          <button onClick={() => locate()} style={{ border: 'none', background: '#2a3942', color: '#00a884', width: 34, height: 34, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><RotateCcw size={18} /></button>
        </div>

        <div className={styles.locationSearch}><Search size={15} style={{ verticalAlign: 'middle', marginRight: 8 }} />{t('messaging.searchAddress', 'Cherchez ou saisissez une adresse')}</div>

        <div className={styles.locationMapLarge} style={{ padding: 0 }}>
          {loading && <div style={{ position: 'absolute', inset: 0, zIndex: 2, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', background: 'rgba(31,44,52,.6)', color: '#fff', fontSize: 13 }}><Loader2 size={16} className={styles.spin} /> {t('messaging.locating', 'Localisation en cours…')}</div>}
          {!loading && lat !== undefined && lng !== undefined && (
            <LocationMap latitude={lat} longitude={lng} label={address || label} height={320} interactive />
          )}
          {error && <p style={{ position: 'absolute', zIndex: 3, color: '#ff8a80', fontSize: 12, padding: 16, textAlign: 'center', width: '100%' }}>{error}</p>}
        </div>

        <div className={styles.locationActions}>
          {onShareLive && <button className={styles.locationAction} onClick={() => { onShareLive(); onClose() }}><Navigation size={20} />{t('messaging.shareLive', 'Partager la localisation en direct')}</button>}
          <button className={styles.locationAction} onClick={() => { if (lat !== undefined && lng !== undefined) onPick({ latitude: lat, longitude: lng, label: label || `${lat},${lng}`, accuracy, mapsUrl, live: true }); onClose() }}>
            <MapPin size={20} />{t('messaging.shareCurrent', 'Partager ma localisation actuelle')}
          </button>
          <div className={styles.locationSection}>{t('messaging.nearby', 'Lieux à proximité')}</div>
          {address && <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 8px', color: '#e9edef', fontSize: 13 }}><MapPin size={14} color="#00a884" /> {address}</div>}
          <div style={{ padding: '10px 8px', color: '#aeb8bd', fontSize: 12 }}>
            {lat !== undefined && lng !== undefined ? `${lat.toFixed(5)}, ${lng.toFixed(5)} ${accuracy ? `· ±${Math.round(accuracy)} m` : ''}` : t('messaging.noPosition', 'Position indisponible')}
          </div>
        </div>
      </div>
    </div>
  )
}

async function reverse(lat: number, lng: number): Promise<string | null> {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`, { headers: { 'Accept-Language': 'fr' } })
    if (!r.ok) return null
    const d = await r.json()
    return d.display_name ? String(d.display_name).slice(0, 120) : null
  } catch { return null }
}
