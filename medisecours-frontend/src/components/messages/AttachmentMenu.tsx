'use client'

/**
 * Menu d'attachement WhatsApp : document, photos et vidéos, caméra, audio,
 * contact, position, sondage, événement et sticker. Les actions dépendent du
 * rôle : un patient ne peut pas, par exemple, envoyer un contact professionnel.
 */

import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BarChart3, CalendarDays, Camera, Contact, FileText, Image as ImageIcon,
  MapPin, Mic, Plus, Sticker,
} from 'lucide-react'

type Props = {
  onFile: (file: File, kind: 'document' | 'media' | 'camera' | 'audio') => void
  onSingleMedia?: (file: File) => void
  onPhotos: (files: File[]) => void
  onContact: () => void
  onLocation: () => void
  onPoll: () => void
  onEvent: () => void
  onSticker: () => void
  role?: string
}

/** Couleurs officielles des icônes du menu WhatsApp. */
const ICON_COLORS = {
  document: '#7C5CE7',
  media: '#2196F3',
  camera: '#E91E8C',
  audio: '#FF8A00',
  contact: '#2196F3',
  location: '#E91E8C',
  poll: '#FF9F0A',
  event: '#E91E63',
  sticker: '#00A884',
}

export default function AttachmentMenu({ onFile, onSingleMedia, onPhotos, onContact, onLocation, onPoll, onEvent, onSticker, role }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const docRef = useRef<HTMLInputElement>(null)
  const mediaRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)

  const close = () => setOpen(false)
  const pick = (ref: React.RefObject<HTMLInputElement>) => { ref.current?.click(); close() }
  const canContact = role !== 'patient'

  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t('messaging.attach', 'Joindre')}
        aria-expanded={open}
        style={{ border: 'none', background: 'transparent', color: '#54656f', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <Plus size={24} />
      </button>

      <input ref={docRef} type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.md,.csv,.rtf,.zip"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f, 'document'); e.target.value = '' }} />
      <input ref={mediaRef} type="file" hidden multiple accept="image/*,video/*"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          const images = files.filter((f) => f.type.startsWith('image/'))
          if (onSingleMedia && files.length === 1 && images.length === 0) onSingleMedia(files[0])
          else if (images.length > 0 && images.length === files.length) onPhotos(images.slice(0, 20))
          else files.forEach((f) => onFile(f, 'media'))
          e.target.value = ''
        }} />
      <input ref={audioRef} type="file" hidden accept="audio/*"
        onChange={(e) => { const f = e.target.files?.[0]; if (f && onSingleMedia) onSingleMedia(f); else if (f) onFile(f, 'audio'); e.target.value = '' }} />
      <input ref={cameraRef} type="file" hidden accept="image/*,video/*;capture=camera" capture="environment"
        onChange={(e) => { const f = e.target.files?.[0]; if (f && onSingleMedia) onSingleMedia(f); else if (f) onFile(f, 'camera'); e.target.value = '' }} />

      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={close} />
          <div style={{
            position: 'absolute', bottom: 42, left: 0, zIndex: 41, width: 250,
            background: '#fff', borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,.18)', overflow: 'hidden', padding: 6,
          }}>
            <Item icon={<FileText size={20} color={ICON_COLORS.document} />} label={t('messaging.attachDocument', 'Document')} onClick={() => pick(docRef)} />
            <Item icon={<ImageIcon size={20} color={ICON_COLORS.media} />} label={t('messaging.attachPhotosVideos', 'Photos et vidéos')} onClick={() => pick(mediaRef)} />
            <Item icon={<Camera size={20} color={ICON_COLORS.camera} />} label={t('messaging.attachCamera', 'Caméra')} onClick={() => pick(cameraRef)} />
            <Item icon={<Mic size={20} color={ICON_COLORS.audio} />} label={t('messaging.attachAudio', 'Audio')} onClick={() => pick(audioRef)} />
            {canContact && <Item icon={<Contact size={20} color={ICON_COLORS.contact} />} label={t('messaging.attachContact', 'Contact')} onClick={() => { onContact(); close() }} />}
            <Item icon={<MapPin size={20} color={ICON_COLORS.location} />} label={t('messaging.attachLocation', 'Position')} onClick={() => { onLocation(); close() }} />
            <Item icon={<BarChart3 size={20} color={ICON_COLORS.poll} />} label={t('messaging.attachPoll', 'Sondage')} onClick={() => { onPoll(); close() }} />
            <Item icon={<CalendarDays size={20} color={ICON_COLORS.event} />} label={t('messaging.attachEvent', 'Événement')} onClick={() => { onEvent(); close() }} />
            <Item icon={<Sticker size={20} color={ICON_COLORS.sticker} />} label={t('messaging.attachSticker', 'Nouveau sticker')} onClick={() => { onSticker(); close() }} />
          </div>
        </>
      )}
    </div>
  )
}

function Item({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{
      display: 'flex', alignItems: 'center', gap: 14, width: '100%', textAlign: 'left',
      padding: '10px 12px', border: 'none', background: 'transparent', borderRadius: 8,
      cursor: 'pointer', color: '#111b21', fontSize: 14,
    }}
      onMouseEnter={(e) => { e.currentTarget.style.background = '#f5f6f6' }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
    >
      {icon}<span>{label}</span>
    </button>
  )
}
