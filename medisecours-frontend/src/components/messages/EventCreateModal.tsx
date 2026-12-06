'use client'

/** Création d'un événement partagé avec lieu Google Maps et lien public réel. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin, Plus, Send, Smile, Video, X } from 'lucide-react'
import api from '@/api/axios'
import { useToast } from '../ui/Toast'
import EmojiPicker from './EmojiPicker'
import LocationMap, { googleMapsUrl } from './LocationMap'
import PlaceAutocomplete, { type SelectedPlace } from './PlaceAutocomplete'
import styles from './WhatsAppChat.module.css'

type Props = { conversationId?: number | null; onClose: () => void; onCreate: (event: any) => void }
type Place = SelectedPlace

export default function EventCreateModal({ conversationId, onClose, onCreate }: Props) {
  const { t } = useTranslation()
  const toast = useToast()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endDate, setEndDate] = useState('')
  const [endTime, setEndTime] = useState('')
  const [placeName, setPlaceName] = useState('')
  const [place, setPlace] = useState<Place | null>(null)
  const [callLink, setCallLink] = useState(false)
  const [emojiFor, setEmojiFor] = useState<'name' | 'desc' | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!name.trim() || saving) return
    setSaving(true)
    try {
      let callUrl = ''
      if (callLink) {
        const { data: link } = await api.post('/api/calls/link', { kind: 'VIDEO' })
        callUrl = String(link.url ?? '')
      }
      // Lieu saisi librement sans suggestion choisie : on tente de le
      // géocoder pour que le lien « Ouvrir dans Google Maps » soit réel.
      let resolvedPlace: Place | null = place
      if (!resolvedPlace && placeName.trim()) {
        try {
          const params = new URLSearchParams({
            q: placeName.trim(), format: 'jsonv2', limit: '1', countrycodes: 'cm', 'accept-language': 'fr',
          })
          const geo = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { 'Accept-Language': 'fr' } })
          if (geo.ok) {
            const hits = await geo.json() as Array<{ lat?: string; lon?: string; display_name?: string }>
            if (hits[0]?.lat && hits[0]?.lon) {
              resolvedPlace = {
                name: placeName.trim(),
                latitude: Number(hits[0].lat),
                longitude: Number(hits[0].lon),
                formattedAddress: String(hits[0].display_name ?? ''),
              }
            }
          }
        } catch { /* le nom seul reste accepté */ }
      }
      const payload = {
        titre: name.trim(),
        description: description.trim(),
        dateDebut: startDate && startTime ? `${startDate}T${startTime}:00` : null,
        dateFin: endDate && endTime ? `${endDate}T${endTime}:00` : null,
        lieu: resolvedPlace ?? (placeName.trim() ? { name: placeName.trim() } : null),
        lienAppel: callLink,
        lienAppelUrl: callUrl,
        conversationId: conversationId ?? null,
      }
      const { data } = await api.post('/api/evenements', payload)
      onCreate(data.event)
    } catch (error: any) {
      toast.error(error?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, width: 'min(520px,100%)', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,.28)' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px', borderBottom: '1px solid #e9edef' }}>
          <button onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={22} color="#54656f" /></button>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: '#111b21' }}>{t('messaging.createEvent', 'Créer un événement')}</h3>
        </div>

        <div style={{ padding: '18px 22px' }}>
          <div style={{ borderBottom: '2px solid #00a884', paddingBottom: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('messaging.eventName', 'Nom de l’événement')}
                style={{ flex: 1, border: 'none', outline: 'none', fontSize: 16, padding: '8px 0', color: '#111b21' }} />
              <button onClick={() => setEmojiFor(emojiFor === 'name' ? null : 'name')} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><Smile size={20} color="#54656f" /></button>
            </div>
            {emojiFor === 'name' && <EmojiPicker placement="inline" onPick={(e) => setName((v) => v + e)} onClose={() => setEmojiFor(null)} />}
          </div>

          <div style={{ background: '#f7f8fa', borderRadius: 8, padding: '10px 12px', marginTop: 16 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('messaging.eventDescription', 'Description (facultative)')}
                style={{ flex: 1, minHeight: 70, border: 'none', outline: 'none', background: 'transparent', resize: 'vertical', fontSize: 14, color: '#111b21' }} />
              <button onClick={() => setEmojiFor(emojiFor === 'desc' ? null : 'desc')} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><Smile size={20} color="#54656f" /></button>
            </div>
            {emojiFor === 'desc' && <EmojiPicker placement="inline" onPick={(e) => setDescription((v) => v + e)} onClose={() => setEmojiFor(null)} />}
          </div>

          <div style={{ marginTop: 18 }}>
            <div style={{ fontSize: 13, color: '#54656f', marginBottom: 6 }}>{t('messaging.startDateTime', 'Date et heure du début')}</div>
            <div style={{ display: 'flex', gap: 14 }}>
              <label style={{ flex: 1, display: 'flex', alignItems: 'center', borderBottom: '1px solid #9aa5ab', paddingBottom: 6 }}>
                <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); if (!endDate) setEndDate(e.target.value) }} style={{ flex: 1, border: 'none', outline: 'none', fontSize: 14, color: '#111b21' }} />
              </label>
              <label style={{ flex: 1, display: 'flex', alignItems: 'center', borderBottom: '1px solid #9aa5ab', paddingBottom: 6 }}>
                <input type="time" value={startTime} onChange={(e) => { setStartTime(e.target.value); if (!endTime) setEndTime(e.target.value) }} style={{ flex: 1, border: 'none', outline: 'none', fontSize: 14, color: '#111b21' }} />
              </label>
            </div>
            <button onClick={() => setEndTime(endTime ? '' : (startTime || '23:00'))} style={{ display: 'flex', alignItems: 'center', gap: 8, border: 'none', background: 'transparent', color: '#00a884', fontWeight: 600, fontSize: 13, cursor: 'pointer', padding: '10px 0' }}>
              <Plus size={16} /> {t('messaging.addEndTime', 'Ajouter une heure de fin')}
            </button>
            {endTime && (
              <div style={{ display: 'flex', gap: 14, marginBottom: 8 }}>
                <label style={{ flex: 1, borderBottom: '1px solid #9aa5ab', paddingBottom: 6 }}>
                  <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} style={{ border: 'none', outline: 'none', fontSize: 14, width: '100%' }} />
                </label>
                <label style={{ flex: 1, borderBottom: '1px solid #9aa5ab', paddingBottom: 6 }}>
                  <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} style={{ border: 'none', outline: 'none', fontSize: 14, width: '100%' }} />
                </label>
              </div>
            )}
          </div>

          <div style={{ marginTop: 12 }}>
            <PlaceAutocomplete
              value={placeName}
              onChange={(value) => { setPlaceName(value); if (place && place.name !== value) setPlace(null) }}
              onSelect={(selected) => { setPlace(selected); setPlaceName(selected.name) }}
            />
            <button onClick={() => {
              if (!navigator.geolocation) {
                toast.error(t('messaging.eventRsvp.searchError', 'Recherche indisponible.'))
                return
              }
              navigator.geolocation.getCurrentPosition((pos) => {
                const label = t('messaging.myPosition', 'Ma position')
                setPlace({ name: label, latitude: pos.coords.latitude, longitude: pos.coords.longitude })
                setPlaceName(label)
              }, () => toast.error(t('messaging.locatingError', 'Position indisponible.')))
            }} style={{ display: 'flex', alignItems: 'center', gap: 8, border: 'none', background: 'transparent', color: '#00a884', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: '8px 0' }}>
              <MapPin size={16} /> {t('messaging.useCurrentPosition', 'Utiliser ma position actuelle (Google Maps)')}
            </button>
            {place && (
              <div style={{ marginTop: 6 }}>
                <LocationMap latitude={place.latitude} longitude={place.longitude} label={place.name} height={150} interactive zoom={17} />
                <a href={googleMapsUrl(place.latitude, place.longitude, place.placeId)} target="_blank" rel="noreferrer" style={{ color: '#00a884', fontSize: 11.5, display: 'inline-block', marginTop: 4 }}>{t('messaging.openInMaps', 'Ouvrir dans Google Maps')}</a>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#111b21' }}><Video size={18} /> {t('messaging.callLink', 'Lien d’appel')}</span>
            <button onClick={() => setCallLink((v) => !v)} role="switch" aria-checked={callLink}
              style={{ width: 46, height: 26, borderRadius: 13, border: 'none', background: callLink ? '#00a884' : '#cfd4d6', position: 'relative', cursor: 'pointer' }}>
              <span style={{ position: 'absolute', top: 3, left: callLink ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff' }} />
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
            <button onClick={() => void submit()} disabled={!name.trim() || saving}
              style={{ width: 54, height: 54, borderRadius: '50%', border: 'none', background: '#00a884', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: name.trim() && !saving ? 1 : .5 }}>
              <Send size={24} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
