'use client'

/** Carte d'événement dans une discussion, avec présence et lien partageable. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, CalendarPlus, Check, Copy, MapPin, Users } from 'lucide-react'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { useNotification } from '@/contexts/NotificationContext'
import UserAvatar from './UserAvatar'
import LocationMap, { googleMapsUrl } from './LocationMap'

type Statut = 'OUI' | 'NON' | 'PEUT_ETRE'
type Rsvp = { counts: Record<Statut, number>; attendees: Array<{ id: string; displayName: string; photoProfil?: string | null; statut: Statut }>; mine: Statut | null }
type EventData = {
  id?: number
  titre?: string
  description?: string
  dateDebut?: string
  dateFin?: string
  lieu?: { name?: string; latitude?: number; longitude?: number; placeId?: string }
  organisateur?: { displayName?: string; photoProfil?: string | null }
  shareUrl?: string
  shareToken?: string
  lienAppel?: boolean
  lienAppelUrl?: string | null
  rsvp?: Rsvp
}

export default function EventMessageCard({ payload, notify }: {
  payload: Record<string, any>
  notify?: (message: string, kind?: 'success' | 'error') => void
}) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const meId = String(user?.id ?? '')
  const { subscribeToMessages } = useNotification()
  const initial = useMemo<EventData>(() => ({ ...(payload as EventData), id: (payload as EventData).id ?? (payload as any).eventId }), [payload])
  const [event, setEvent] = useState<EventData>(initial)
  const [busy, setBusy] = useState(false)
  const loaded = useRef(false)

  const load = useCallback(async () => {
    if (!initial.id) return
    try {
      const { data } = await api.get(`/api/evenements/${initial.id}/rsvp`)
      if (data?.event) setEvent({ ...initial, ...data.event })
    } catch { /* le message reste lisible hors ligne */ }
  }, [initial])

  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    void Promise.resolve().then(load)
  }, [load])

  // Temps réel : quand un autre participant répond, la carte se recharge.
  useEffect(() => subscribeToMessages((p: any) => {
    if (p?._type === 'event.updated' && Number(p.eventId) === Number(initial.id)) void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [subscribeToMessages, initial.id])

  const downloadIcs = () => {
    const fmt = (iso?: string) => {
      if (!iso) return ''
      const d = new Date(iso)
      return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
    }
    const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//MediSecours+//Evenements//FR',
      'BEGIN:VEVENT',
      `UID:event-${event.id}@medisecours.local`,
      `DTSTAMP:${fmt(new Date().toISOString())}`,
      event.dateDebut ? `DTSTART:${fmt(event.dateDebut)}` : '',
      event.dateFin ? `DTEND:${fmt(event.dateFin)}` : '',
      `SUMMARY:${esc(String(event.titre ?? ''))}`,
      event.description ? `DESCRIPTION:${esc(String(event.description))}` : '',
      event.lieu?.name ? `LOCATION:${esc(String(event.lieu.name))}` : '',
      'END:VEVENT',
      'END:VCALENDAR',
    ].filter(Boolean)
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${String(event.titre ?? 'evenement').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'evenement'}.ics`
    a.click()
    URL.revokeObjectURL(url)
  }

  const answer = async (statut: Statut) => {
    if (!event.id || busy) return
    // Re-cliquer la réponse active la révoque (indisponibilité, retrait).
    const next: Statut | 'AUCUN' = rsvp?.mine === statut ? 'AUCUN' : statut
    setBusy(true)
    try {
      const { data } = await api.post(`/api/evenements/${event.id}/rsvp`, { statut: next })
      setEvent((current) => ({ ...current, ...data.event }))
      notify?.(next === 'AUCUN' ? t('messaging.eventRsvp.revoked', 'Participation retirée.') : t('messaging.eventRsvp.saved'))
    } catch {
      notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error')
    } finally { setBusy(false) }
  }

  /** Organisateur : retirer un participant de la liste. */
  const removeAttendee = async (personId: string) => {
    if (!event.id || busy) return
    setBusy(true)
    try {
      const { data } = await api.delete(`/api/evenements/${event.id}/participants/${personId}`)
      setEvent((current) => ({ ...current, ...data.event }))
      notify?.(t('messaging.eventRsvp.participantRemoved', 'Participant retiré.'))
    } catch {
      notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error')
    } finally { setBusy(false) }
  }
  const isOrganizer = meId !== '' && String(event.organisateur?.id ?? '') === meId

  const copyLink = async () => {
    if (!event.shareUrl) return
    const url = event.shareUrl.startsWith('http') ? event.shareUrl : `${window.location.origin}${event.shareUrl}`
    try {
      await navigator.clipboard.writeText(url)
      notify?.(t('messaging.eventLinkCopied', 'Lien de l’événement copié.'))
    } catch { notify?.(url) }
  }

  const lieu = event.lieu
  const rsvp = event.rsvp
  const label = (statut: Statut) => statut === 'OUI'
    ? t('messaging.eventRsvp.yes')
    : statut === 'NON' ? t('messaging.eventRsvp.no') : t('messaging.eventRsvp.maybe')

  return (
    <div style={{ minWidth: 240, maxWidth: 340 }}>
      <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, color: '#111b21' }}>
        <CalendarDays size={15} color="#00a884" /> {String(event.titre ?? '')}
      </strong>
      {event.description && <div style={{ fontSize: 12.5, color: '#54656f', margin: '4px 0' }}>{String(event.description)}</div>}
      {event.dateDebut && <div style={{ fontSize: 12, color: '#667781' }}>{new Date(event.dateDebut).toLocaleString('fr-FR')}{event.dateFin ? ` → ${new Date(event.dateFin).toLocaleString('fr-FR')}` : ''}</div>}
      {event.organisateur?.displayName && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
          <UserAvatar user={event.organisateur as any} size={22} />
          <span style={{ fontSize: 11.5, color: '#667781' }}>{t('messaging.eventRsvp.organizer')} {event.organisateur.displayName}</span>
        </div>
      )}
      {lieu?.name && (
        <div style={{ marginTop: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#54656f' }}><MapPin size={13} color="#00a884" /> {lieu.name}</div>
          {Number(lieu.latitude) !== 0 && (
            <>
              <LocationMap latitude={Number(lieu.latitude)} longitude={Number(lieu.longitude)} label={lieu.name} height={130} interactive zoom={17} />
              <a href={googleMapsUrl(Number(lieu.latitude), Number(lieu.longitude), lieu.placeId)} target="_blank" rel="noreferrer" style={{ color: '#00a884', fontSize: 11.5 }}>{t('messaging.openInMaps', 'Ouvrir dans Google Maps')}</a>
            </>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
        {(['OUI', 'PEUT_ETRE', 'NON'] as Statut[]).map((statut) => (
          <button key={statut} disabled={busy} onClick={() => void answer(statut)}
            style={{ border: 'none', borderRadius: 16, padding: '6px 11px', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: rsvp?.mine === statut ? '#00a884' : '#e9edef', color: rsvp?.mine === statut ? '#fff' : '#54656f' }}>
            {label(statut)} {rsvp?.counts?.[statut] ? `(${rsvp.counts[statut]})` : ''}
          </button>
        ))}
      </div>

      {rsvp?.attendees?.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 8, flexWrap: 'wrap' }}>
          <Users size={13} color="#8696a0" />
          {rsvp.attendees.slice(0, 5).map((person) => (
            <span key={person.id} style={{ position: 'relative', display: 'inline-flex' }} title={`${person.displayName} · ${label(person.statut)}`}>
              <UserAvatar user={person as any} size={20} />
              {isOrganizer && (
                <button type="button" disabled={busy} onClick={() => void removeAttendee(person.id)}
                  aria-label={`${t('messaging.eventRsvp.removeParticipant', 'Retirer')} ${person.displayName}`}
                  title={t('messaging.eventRsvp.removeParticipant', 'Retirer')}
                  style={{ position: 'absolute', top: -6, right: -6, width: 15, height: 15, borderRadius: '50%', border: 'none', background: '#e11d48', color: '#fff', fontSize: 10, lineHeight: '15px', padding: 0, cursor: 'pointer' }}>×</button>
              )}
            </span>
          ))}
          <span style={{ fontSize: 11, color: '#667781' }}>{rsvp.attendees.length}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 12, marginTop: 10 }}>
        {event.shareUrl && (
          <button onClick={() => void copyLink()} style={{ display: 'flex', alignItems: 'center', gap: 4, border: 'none', background: 'transparent', color: '#00a884', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
            <Copy size={13} /> {t('messaging.eventRsvp.copyLink')}
          </button>
        )}
        {event.shareToken && (
          <a href={`/evenements?token=${encodeURIComponent(event.shareToken)}`} target="_blank" rel="noreferrer" style={{ color: '#00a884', fontSize: 12, fontWeight: 600 }}>
            {t('messaging.eventRsvp.open')}
          </a>
        )}
        {event.lienAppelUrl && (
          <a href={event.lienAppelUrl} target="_blank" rel="noreferrer" style={{ color: '#00a884', fontSize: 12, fontWeight: 600 }}>
            {t('messaging.rejoinCall', 'Rejoindre l’appel')}
          </a>
        )}
        {event.dateDebut && (
          <button onClick={downloadIcs} style={{ display: 'flex', alignItems: 'center', gap: 4, border: 'none', background: 'transparent', color: '#00a884', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
            <CalendarPlus size={13} /> {t('messaging.eventRsvp.addCalendar', 'Ajouter au calendrier')}
          </button>
        )}
      </div>
      {rsvp?.mine && <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 6, fontSize: 11, color: '#00a884' }}><Check size={12} /> {label(rsvp.mine)}</div>}
    </div>
  )
}
