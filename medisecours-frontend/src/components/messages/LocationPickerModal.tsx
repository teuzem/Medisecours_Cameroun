'use client'

/** Partage d'une position GPS réelle, avec lien Google Maps réel. */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, MapPin, Navigation } from 'lucide-react'
import { useGeolocation } from '@/hooks/useGeolocation'

export type SharedLocation = { latitude: number; longitude: number; label: string; accuracy?: number; mapsUrl: string }

export default function LocationPickerModal({ onPick, onClose }: { onPick: (loc: SharedLocation) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const { position, accuracy, error, loading, locate } = useGeolocation()
  const [label, setLabel] = useState('')
  const started = useRef(false)

  useEffect(() => { if (!started.current) { started.current = true; locate() } }, [locate])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (position) setLabel(`${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`)
  }, [position])

  const lat = position?.lat
  const lng = position?.lng
  const mapsUrl = lat !== undefined && lng !== undefined
    ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
    : ''

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(11,20,26,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, padding: 18, width: 'min(460px,100%)', boxShadow: '0 20px 60px rgba(0,0,0,.25)' }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#0f2c52', display: 'flex', alignItems: 'center', gap: 8 }}>
          <MapPin size={18} color="#00a884" /> {t('messaging.shareLocation', 'Partager une position')}
        </h3>

        {loading && <p style={{ color: '#667781', fontSize: 13, display: 'flex', gap: 8, alignItems: 'center' }}><Loader2 size={15} className="spin" /> {t('messaging.locating', 'Localisation en cours…')}</p>}
        {error && <p style={{ color: '#b42318', fontSize: 13 }}>{error}</p>}

        {lat !== undefined && lng !== undefined && (
          <>
            <div style={{ background: '#eef7f3', borderRadius: 10, padding: 14, margin: '10px 0' }}>
              <div style={{ fontWeight: 600, color: '#123b2f' }}>{t('messaging.currentPosition', 'Position actuelle')}</div>
              <div style={{ fontSize: 12, color: '#3c6b5a', marginTop: 4 }}>
                {lat.toFixed(5)}, {lng.toFixed(5)} {accuracy ? `· ±${Math.round(accuracy)} m` : ''}
              </div>
              <a href={mapsUrl} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12, color: '#075e54', fontWeight: 600 }}>
                <Navigation size={13} /> {t('messaging.openInMaps', 'Ouvrir dans Google Maps')}
              </a>
            </div>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t('messaging.locationLabel', 'Libellé (facultatif)')}
              style={{ width: '100%', padding: '9px 11px', border: '1px solid #e9edef', borderRadius: 8, fontSize: 14, outline: 'none' }} />
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button onClick={onClose} style={{ border: '1px solid #e9edef', background: '#fff', borderRadius: 8, padding: '7px 14px', cursor: 'pointer' }}>{t('common.cancel', 'Annuler')}</button>
          <button disabled={lat === undefined || lng === undefined}
            onClick={() => lat !== undefined && lng !== undefined && onPick({ latitude: lat, longitude: lng, label: label || `${lat},${lng}`, accuracy, mapsUrl })}
            style={{ border: 'none', background: '#00a884', color: '#fff', borderRadius: 8, padding: '7px 14px', cursor: 'pointer', fontWeight: 600 }}>
            {t('messaging.send', 'Envoyer')}
          </button>
        </div>
      </div>
    </div>
  )
}
