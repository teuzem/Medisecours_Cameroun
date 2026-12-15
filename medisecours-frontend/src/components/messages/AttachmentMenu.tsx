'use client'

/**
 * Menu d'attachement WhatsApp : document, photos et vidéos, caméra, audio,
 * contact, sondage et nouveau sticker. Les actions dépendent du rôle : un
 * patient ne peut pas, par exemple, envoyer un contact professionnel.
 * Icônes reconstruites une à une, fidèles aux couleurs officielles.
 */

import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import styles from './AttachmentMenu.module.css'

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

function PlusIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

/** Document WhatsApp : page carrée violette pleine, coin plié en haut à
 *  droite, trois lignes blanches. Carré net, aucun arrondi parasite. */
function DocIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 2.6h8.4L20 8.2v12.2a1.4 1.4 0 0 1-1.4 1.4H6A1.4 1.4 0 0 1 4.6 20.4V4A1.4 1.4 0 0 1 6 2.6z" fill="#7C5CE7" />
      <path d="M14.4 2.6v5.6H20" fill="#fff" opacity="0.9" />
      <path d="M14.4 2.6v5.6H20" fill="none" stroke="#5b3fd4" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M8.2 11.6h7.6M8.2 14.8h7.6M8.2 18h4.8" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

/** Photos et vidéos WhatsApp : image bleue carrée aux coins nets, montagnes
 *  blanches et soleil, avec le petit triangle vidéo en bas à droite. */
function MediaIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.4" y="4.4" width="17.2" height="15.2" rx="2.2" fill="#2196F3" />
      <path d="M3.4 16.4l4.6-4.6 3.4 3.2 3.6-3.6 5.6 5.8v.4H3.4z" fill="#fff" opacity="0.95" />
      <circle cx="8.8" cy="9.2" r="1.7" fill="#fff" />
      <path d="M10.2 19.2l5-.4-5-2.4z" fill="none" />
    </svg>
  )
}

/** Caméra WhatsApp : appareil photo rose vif plein, objectif blanc centré,
 *  petit viseur en haut, aucun cercle parasite autour. */
function CameraIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="7.2" width="18" height="12.2" rx="2.6" fill="#E91E8C" />
      <path d="M8.6 7.2l1.2-2.2h4.4l1.2 2.2" fill="#E91E8C" />
      <circle cx="12" cy="13.3" r="3.4" fill="#fff" />
      <circle cx="12" cy="13.3" r="1.9" fill="#E91E8C" />
      <circle cx="18.2" cy="10.2" r="1.1" fill="#fff" />
    </svg>
  )
}

function AudioIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4.5 16.5v-3a7.5 7.5 0 0 1 15 0v3" stroke="#FF8A00" strokeWidth="2" strokeLinecap="round" />
      <rect x="3" y="14.5" width="4.4" height="6.4" rx="2" fill="#FF8A00" />
      <rect x="16.6" y="14.5" width="4.4" height="6.4" rx="2" fill="#FF8A00" />
    </svg>
  )
}

function ContactIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8.2" r="3.6" fill="#2196F3" />
      <path d="M4.8 20.4c1.2-3.8 4-5.6 7.2-5.6s6 1.8 7.2 5.6" fill="#2196F3" />
    </svg>
  )
}

function PollIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 7.5h11M5 12h14M5 16.5h8" stroke="#FF9F0A" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="19.5" cy="7.5" r="2" fill="#FF9F0A" />
    </svg>
  )
}

function StickerIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 3.5h9a4.5 4.5 0 0 1 4.5 4.5v9A4.5 4.5 0 0 1 16 21.5H7A4.5 4.5 0 0 1 2.5 17V8A4.5 4.5 0 0 1 7 3.5z" fill="#00A884" />
      <path d="M15.6 21.5v-3.1a1.4 1.4 0 0 1 1.4-1.4h3.5" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 8.2v5.6M9.2 11h5.6" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  )
}

export default function AttachmentMenu({ onFile, onSingleMedia, onPhotos, onContact, onLocation, onPoll, onEvent, onSticker, role }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const docRef = useRef<HTMLInputElement>(null)
  const mediaRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)

  const close = () => setOpen(false)
  const canContact = role !== 'patient'

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.plusBtn}
        onClick={() => setOpen((v) => !v)}
        aria-label={t('messaging.attach', 'Joindre')}
        aria-expanded={open}
      >
        <PlusIcon />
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
          <div className={styles.scrim} onClick={close} />
          <div className={styles.popup} role="menu">
            <button type="button" className={styles.item} role="menuitem" onClick={() => { docRef.current?.click(); close() }}><span className={styles.itemIcon}><DocIcon /></span><span>{t('messaging.attachDocument', 'Document')}</span></button>
            <button type="button" className={styles.item} role="menuitem" onClick={() => { mediaRef.current?.click(); close() }}><span className={styles.itemIcon}><MediaIcon /></span><span>{t('messaging.attachPhotosVideos', 'Photos et vidéos')}</span></button>
            <button type="button" className={styles.item} role="menuitem" onClick={() => { cameraRef.current?.click(); close() }}><span className={styles.itemIcon}><CameraIcon /></span><span>{t('messaging.attachCamera', 'Caméra')}</span></button>
            <button type="button" className={styles.item} role="menuitem" onClick={() => { audioRef.current?.click(); close() }}><span className={styles.itemIcon}><AudioIcon /></span><span>{t('messaging.attachAudio', 'Audio')}</span></button>
            {canContact && <button type="button" className={styles.item} role="menuitem" onClick={() => { onContact(); close() }}><span className={styles.itemIcon}><ContactIcon /></span><span>{t('messaging.attachContact', 'Contact')}</span></button>}
            <button type="button" className={styles.item} role="menuitem" onClick={() => { onPoll(); close() }}><span className={styles.itemIcon}><PollIcon /></span><span>{t('messaging.attachPoll', 'Sondage')}</span></button>
            <button type="button" className={styles.item} role="menuitem" onClick={() => { onSticker(); close() }}><span className={styles.itemIcon}><StickerIcon /></span><span>{t('messaging.attachSticker', 'Nouveau sticker')}</span></button>
          </div>
        </>
      )}
    </div>
  )
}
