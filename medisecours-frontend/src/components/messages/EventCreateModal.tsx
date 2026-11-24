'use client'

/** Création d'un événement partagé dans la conversation, avec lieu Google Maps. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin, Plus, Send, Smile, Video, X } from 'lucide-react'
import EmojiPicker from './EmojiPicker'
import LocationMap, { googleMapsUrl } from './LocationMap'
import styles from './WhatsAppChat.module.css'

type Props = { onClose: () => void; onCreate: (event: any) => void }
type Place = { name: string; latitude: number; longitude: number }

export default function EventCreateModal({ onClose, onCreate }: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [place, setPlace] = useState<Place | null>(null)
  const [callLink, setCallLink] = useState(false)
  const [emojiFor, setEmojiFor] = useState<'name' | 'desc' | null>(null)

  const submit = () => {
    if (!name.trim()) return
    onCreate({
      titre: name.trim(),
      description: description.trim(),
      dateDebut: startDate && startTime ? `${startDate}T${startTime}:00` : null,
      dateFin: startDate && endTime ? `${startDate}T${endTime}:00` : null,
      lieu: place,
      lienAppel: callLink,
    })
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
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} style={{ flex: 1, border: 'none', outline: 'none', fontSize: 14, color: '#111b21' }} />
              </label>
              <label style={{ flex: 1, display: 'flex', alignItems: 'center', borderBottom: '1px solid #9aa5ab', paddingBottom: 6 }}>
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} style={{ flex: 1, border: 'none', outline: 'none', fontSize: 14, color: '#111b21' }} />
              </label>
            </div>
            <button onClick={() => setEndTime(endTime ? '' : (startTime || '23:00'))} style={{ display: 'flex', alignItems: 'center', gap: 8, border: 'none', background: 'transparent', color: '#00a884', fontWeight: 600, fontSize: 13, cursor: 'pointer', padding: '10px 0' }}>
              <Plus size={16} /> {t('messaging.addEndTime', 'Ajouter une heure de fin')}
            </button>
            {endTime && (
              <div style={{ display: 'flex', gap: 14, marginBottom: 8 }}>
                <label style={{ flex: 1, borderBottom: '1px solid #9aa5ab', paddingBottom: 6 }}>
                  <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} style={{ border: 'none', outline: 'none', fontSize: 14, width: '100%' }} />
                </label>
              </div>
            )}
          </div>

          <div style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid #9aa5ab', paddingBottom: 6 }}>
              <MapPin size={18} color="#54656f" />
              <input value={place?.name ?? ''} onChange={(e) => setPlace((p) => p ? { ...p, name: e.target.value } : { name: e.target.value, latitude: 3.87, longitude: 11.52 })} placeholder={t('messaging.eventPlace', 'Lieu (facultatif)')}
                style={{ flex: 1, border: 'none', outline: 'none', fontSize: 14 }} />
            </div>
            <button onClick={() => navigator.geolocation?.getCurrentPosition((pos) => {
              setPlace({ name: place?.name || t('messaging.myPosition', 'Ma position'), latitude: pos.coords.latitude, longitude: pos.coords.longitude })
            })} style={{ display: 'flex', alignItems: 'center', gap: 8, border: 'none', background: 'transparent', color: '#00a884', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: '8px 0' }}>
              <MapPin size={16} /> {t('messaging.useCurrentPosition', 'Utiliser ma position actuelle (Google Maps)')}
            </button>
            {place && (
              <div style={{ marginTop: 6 }}>
                <LocationMap latitude={place.latitude} longitude={place.longitude} label={place.name} height={140} interactive />
                <a href={googleMapsUrl(place.latitude, place.longitude)} target="_blank" rel="noreferrer" style={{ color: '#00a884', fontSize: 11.5, display: 'inline-block', marginTop: 4 }}>{t('messaging.openInMaps', 'Ouvrir dans Google Maps')}</a>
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
            <button onClick={() => void submit()} disabled={!name.trim()}
              style={{ width: 54, height: 54, borderRadius: '50%', border: 'none', background: '#00a884', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: name.trim() ? 1 : .5 }}>
              <Send size={24} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
