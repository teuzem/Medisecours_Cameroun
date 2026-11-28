'use client'

/** Page publique d'un événement partagé : détails, carte et confirmation de présence. */

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, CalendarDays, Check, Copy, MapPin, Users } from 'lucide-react'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import UserAvatar from '@/components/messages/UserAvatar'
import LocationMap, { googleMapsUrl } from '@/components/messages/LocationMap'

type Statut = 'OUI' | 'NON' | 'PEUT_ETRE'
type EventData = {
  id: number
  titre: string
  description?: string | null
  dateDebut?: string | null
  dateFin?: string | null
  lieu?: { name?: string; latitude?: number; longitude?: number; placeId?: string }
  organisateur?: { displayName?: string; photoProfil?: string | null }
  shareUrl?: string
  shareToken?: string
  lienAppelUrl?: string | null
  rsvp?: { counts: Record<Statut, number>; attendees: Array<{ id: string; displayName: string; photoProfil?: string | null; statut: Statut }>; mine: Statut | null }
}

export default function EvenementPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const [event, setEvent] = useState<EventData | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const loaded = useRef(false)

  const load = useCallback(async () => {
    const token = new URLSearchParams(window.location.search).get('token')
    if (!token) { setError(t('messaging.eventRsvp.notFound')); return }
    try {
      const { data } = await api.get(`/api/evenements/token/${encodeURIComponent(token)}`)
      setEvent(data.event)
    } catch {
      setError(t('messaging.eventRsvp.notFound'))
    }
  }, [t])

  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    void Promise.resolve().then(load)
  }, [load])

  const answer = async (statut: Statut) => {
    if (!event || busy) return
    setBusy(true)
    try {
      const { data } = await api.post(`/api/evenements/${event.id}/rsvp`, { statut })
      setEvent((current) => current ? { ...current, ...data.event } : current)
      toast.success(t('messaging.eventRsvp.saved'))
    } catch {
      toast.error(t('messaging.error', 'Une erreur est survenue.'))
    } finally { setBusy(false) }
  }

  const copyLink = async () => {
    if (!event?.shareUrl) return
    const url = event.shareUrl.startsWith('http') ? event.shareUrl : `${window.location.origin}${event.shareUrl}`
    try { await navigator.clipboard.writeText(url); toast.success(t('messaging.eventRsvp.linkCopied')) }
    catch { toast.error(url) }
  }

  if (error) return <div style={{ padding: 40, textAlign: 'center', color: '#b42318' }}>{error}</div>
  if (!event) return <div style={{ padding: 40, textAlign: 'center', color: '#667781' }}>{t('messaging.settings.loading')}</div>

  const label = (statut: Statut) => statut === 'OUI' ? t('messaging.eventRsvp.yes') : statut === 'NON' ? t('messaging.eventRsvp.no') : t('messaging.eventRsvp.maybe')

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '28px 20px 60px' }}>
      <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#00a884', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
        <ArrowLeft size={17} /> {t('messaging.back', 'Retour')}
      </Link>
      <div style={{ background: '#fff', borderRadius: 16, padding: 28, marginTop: 18, boxShadow: '0 2px 16px rgba(0,0,0,.05)' }}>
        <h1 style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 0, fontSize: 24, color: '#111b21' }}><CalendarDays size={22} color="#00a884" /> {event.titre}</h1>
        {event.description && <p style={{ color: '#54656f', lineHeight: 1.6 }}>{event.description}</p>}
        {event.dateDebut && <p style={{ color: '#667781', fontSize: 14 }}>{new Date(event.dateDebut).toLocaleString('fr-FR')}{event.dateFin ? ` → ${new Date(event.dateFin).toLocaleString('fr-FR')}` : ''}</p>}
        {event.organisateur?.displayName && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <UserAvatar user={event.organisateur as any} size={32} />
            <span style={{ fontSize: 13, color: '#54656f' }}>{t('messaging.eventRsvp.organizer')} {event.organisateur.displayName}</span>
          </div>
        )}
        {event.lieu?.name && (
          <div style={{ marginTop: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}><MapPin size={16} color="#00a884" /> {event.lieu.name}</div>
            {Number(event.lieu.latitude) !== 0 && (
              <>
                <div style={{ marginTop: 10 }}><LocationMap latitude={Number(event.lieu.latitude)} longitude={Number(event.lieu.longitude)} label={event.lieu.name} height={260} interactive zoom={17} /></div>
                <a href={googleMapsUrl(Number(event.lieu.latitude), Number(event.lieu.longitude), event.lieu.placeId)} target="_blank" rel="noreferrer" style={{ color: '#00a884', fontSize: 13, display: 'inline-block', marginTop: 6 }}>{t('messaging.openInMaps', 'Ouvrir dans Google Maps')}</a>
              </>
            )}
          </div>
        )}

        <div style={{ marginTop: 24 }}>
          <h3 style={{ fontSize: 15, margin: '0 0 10px' }}>{t('messaging.eventRsvp.coming')}</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(['OUI', 'PEUT_ETRE', 'NON'] as Statut[]).map((statut) => (
              <button key={statut} disabled={busy} onClick={() => void answer(statut)}
                style={{ border: 'none', borderRadius: 20, padding: '9px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer', background: event.rsvp?.mine === statut ? '#00a884' : '#f0f2f5', color: event.rsvp?.mine === statut ? '#fff' : '#54656f' }}>
                {label(statut)} {event.rsvp?.counts?.[statut] ? `(${event.rsvp.counts[statut]})` : ''}
              </button>
            ))}
          </div>
          {event.rsvp?.attendees?.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
              <Users size={15} color="#8696a0" />
              {event.rsvp.attendees.map((person) => <UserAvatar key={person.id} user={person as any} size={26} />)}
            </div>
          )}
          {event.rsvp?.mine && <p style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#00a884', fontSize: 13 }}><Check size={15} /> {label(event.rsvp.mine)}</p>}
        </div>

        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 24 }}>
          <button onClick={() => void copyLink()} style={{ display: 'flex', alignItems: 'center', gap: 6, border: 'none', background: '#00a884', color: '#fff', borderRadius: 22, padding: '10px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            <Copy size={15} /> {t('messaging.eventRsvp.copyLink')}
          </button>
          {event.lienAppelUrl && <a href={event.lienAppelUrl} target="_blank" rel="noreferrer" style={{ color: '#00a884', fontSize: 13, fontWeight: 600, alignSelf: 'center' }}>{t('messaging.rejoinCall', 'Rejoindre l’appel')}</a>}
        </div>
      </div>
    </div>
  )
}
