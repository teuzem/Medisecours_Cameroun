'use client'

/**
 * Visionneuse média plein écran façon WhatsApp Web (référence image-3) :
 * expéditeur + date en en-tête, rangée d'actions complète (zoom, répondre,
 * important, épingler, réagir, supprimer, transférer, menu), média courant
 * au centre (zoom/pan, vidéo natives, audio), compteur « N sur M » de
 * l'album, légende, et bande de vignettes de TOUS les médias de la
 * conversation. Ouverte par l'événement `medisecours:open-gallery` ou par
 * clic direct sur une bulle image unique.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ChatMessage } from '@/hooks/useMessaging'
import UserAvatar from './UserAvatar'
import EmojiPicker from './EmojiPicker'
import styles from './GalleryViewer.module.css'

export type GalleryKind = 'image' | 'video' | 'audio'

export type GalleryItem = {
  key: string
  kind: GalleryKind
  url: string
  name?: string
  size?: number
  duration?: number
  poster?: string
  message: ChatMessage
  albumIndex: number
}

type Props = {
  /** Tous les messages de la conversation (bande de vignettes + résolution). */
  messages: ChatMessage[]
  initialMessageId: number | string
  initialIndex?: number
  meId: string
  importantIds?: number[]
  /**
   * Contexte d’ouverture depuis la bibliothèque de médias : la visionneuse
   * est ouverte HORS conversation (image unique d’un message). L’icône
   * « message » apparaît alors et renvoie à l’emplacement exact du message
   * dans sa conversation. Fournir onOpenMessage pour l’activer.
   */
  externalContext?: boolean
  onOpenMessage?: (message: ChatMessage, index?: number) => void
  onClose: () => void
  /** Répondre à l’image ACTIVE (album : index + vignette), pas seulement au message. */
  onReply: (message: ChatMessage, target?: { index: number; kind: 'image' | 'video' | 'audio'; thumb?: string }) => void
  onGoToMessage?: (message: ChatMessage) => void
  onForward: (message: ChatMessage) => void
  onReact: (message: ChatMessage, emoji: string) => void
  /** Bascule l’importance d’UNE image d’album (clé « messageId#index »),
   *  jamais tout l’album d’un coup. Repli local si non fourni. */
  onToggleImportantItem?: (message: ChatMessage, index: number) => void
  /** L’id composite de l’album actif est-il marqué important ? */
  isItemImportant?: (messageId: string | number, index: number) => boolean
  /** Marque/démarque TOUT le message courant (média simple). */
  onToggleImportant: (message: ChatMessage) => void
  onPinToggle: (message: ChatMessage) => void
  onDelete: (message: ChatMessage, opts?: { mode?: 'message' | 'file'; index?: number; deleteLocalFile?: boolean }) => void | Promise<void>
  notify?: (message: string, kind?: 'success' | 'error') => void
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']

/** Libellé de suppression adapté à l’appareil courant (capture WhatsApp) :
 *  téléphone / tablette / PC / Desktop. Ne prétend jamais un chemin local. */
function deviceNoun(): string {
  if (typeof navigator === 'undefined') return 'PC'
  const ua = navigator.userAgent || ''
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  const small = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600
  if (/iPad/i.test(ua) || /Tablet/i.test(ua) || (coarse && /Android/i.test(ua) && !/Mobile|Phone/i.test(ua))) return 'tablette'
  if (/Android|iPhone|iPod|Mobile/i.test(ua) || (coarse && small)) return 'téléphone'
  if (/Windows|Macintosh|Linux|X11/i.test(ua)) return 'PC'
  return 'Desktop'
}

/* ---------------- Icônes WhatsApp (SVG inline, trait #111b21) ---------------- */

function SearchIcon({ minus }: { minus?: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.3 15.3 20.5 20.5" />
      <path d={minus ? 'M8 10.5h5' : 'M8 10.5h5M10.5 8v5'} />
    </svg>
  )
}

function ReplyIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.5 5.5 4 11l5.5 5.5" />
      <path d="M4 11h8.5a5 5 0 0 1 5 5v2.5" />
    </svg>
  )
}

/** Étoile WhatsApp : contour au repos ; quand l’image active est déjà
 *  importante, étoile contour barrée d’un trait (capture : « retirer »). */
function StarIcon({ active }: { active?: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z" />
      {active && <path d="M4.5 4.5 19.5 19.5" />}
    </svg>
  )
}

/** Punaise WhatsApp verticale : tête en T, col resserré, pointe en bas. */
function PinIcon({ active }: { active?: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill={active ? '#111b21' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7.5 4h9M8.6 4v5.2l-2 2.4h10.8l-2-2.4V4" />
      <path d="M12 11.6V21" />
    </svg>
  )
}

function SmileIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.6" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.4 13.8c.8 1.5 2.1 2.3 3.6 2.3s2.8-.8 3.6-2.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="8.8" cy="9.4" r="1.1" fill="currentColor" />
      <circle cx="15.2" cy="9.4" r="1.1" fill="currentColor" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6.5h16" />
      <path d="M9 6.5V4.8A1.3 1.3 0 0 1 10.3 3.5h3.4A1.3 1.3 0 0 1 15 4.8v1.7" />
      <path d="M6 6.5l1 13h10l1-13" />
      <path d="M10 10.5v6M14 10.5v6" />
    </svg>
  )
}

/** Transférer WhatsApp : flèche courbée à droite, deux chapeaux presque
 *  collés avec un petit espace entre eux, queue qui revient vers la gauche
 *  en bas — le miroir exact de l’icône Répondre déjà validée. */
function ForwardIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 5.5 20 11l-5.5 5.5" />
      <path d="M20 11H11.5a5 5 0 0 0-5 5v2.5" />
      <path d="M12.9 8l3.4 3-3.4 3" />
    </svg>
  )
}

function InfoIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8.8" />
      <path d="M12 11v5" />
      <circle cx="12" cy="8" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** Icône « message » (bulle de discussion) : apparaît pour une image
 *  unique ouverte hors galerie (bibliothèque de médias) et renvoie à
 *  l’emplacement exact du message dans sa conversation. */
function MessageIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H12l-4.5 3.8v-3.8H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z" />
    </svg>
  )
}

function GoToMessageIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.2a1.5 1.5 0 0 1-1.5 1.5H12l-4.5 3.8v-3.8H5A1.5 1.5 0 0 1 3.5 15.2V7A1.5 1.5 0 0 1 5 5.5z" />
      <path d="M7.5 9.5h9M7.5 12.8h6" />
    </svg>
  )
}

function StarSmallIcon({ active }: { active?: boolean }) {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill={active ? '#f5c518' : 'none'} stroke={active ? '#e3a008' : 'currentColor'} strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z" />
    </svg>
  )
}

function DownloadMenuIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v10.5M7.5 10.8 12 15.3l4.5-4.5" />
      <path d="M4.5 19.5h15" />
    </svg>
  )
}

function MoreIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="12" cy="19" r="1.9" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M5 5l14 14M19 5L5 19" />
    </svg>
  )
}

function ChevronIcon({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === 'left' ? 'M14.5 4.5 8 12l6.5 7.5' : 'M9.5 4.5 16 12l-6.5 7.5'} />
    </svg>
  )
}

function HeadphonesIcon({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 15v-2.5a8 8 0 0 1 16 0V15" />
      <rect x="3" y="14" width="4.4" height="6.4" rx="2" fill="currentColor" stroke="none" />
      <rect x="16.6" y="14" width="4.4" height="6.4" rx="2" fill="currentColor" stroke="none" />
    </svg>
  )
}

function PlayGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.2v13.6L19 12z" />
    </svg>
  )
}

function BrokenIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <circle cx="9" cy="9.5" r="1.6" />
      <path d="M4 18l5.5-5.5 3.5 3.5 3-3 4 4" />
    </svg>
  )
}

/* ---------------- Construction des items ---------------- */

function kindFromMimeOrName(mime: string | undefined, name: string | undefined, fallback: GalleryKind): GalleryKind {
  const m = (mime ?? '').toLowerCase()
  if (m.startsWith('video/')) return 'video'
  if (m.startsWith('audio/')) return 'audio'
  if (m.startsWith('image/')) return 'image'
  const ext = (name ?? '').split('.').pop()?.toLowerCase() ?? ''
  if (['mp4', 'webm', 'mov', 'm4v', 'mkv'].includes(ext)) return 'video'
  if (['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus'].includes(ext)) return 'audio'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'].includes(ext)) return 'image'
  return fallback
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v)
}

function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** Items média d'UN message : tableau album du payload, sinon média unique. */
export function buildMessageItems(m: ChatMessage): GalleryItem[] {
  if (!m || m.supprimePourTousAt) return []
  const p = (m.payload ?? {}) as Record<string, unknown>
  if (p.viewOnce) return []
  const arr = (['gallery', 'items', 'medias', 'mediaItems'] as const)
    .map((k) => p[k])
    .find((v) => Array.isArray(v) && (v as unknown[]).length > 0) as unknown[] | undefined
  if (arr) {
    const fallback: GalleryKind = m.typeMessage === 'VIDEO' ? 'video' : m.typeMessage === 'VOIX' ? 'audio' : 'image'
    return arr.flatMap((raw, i) => {
      const it = (raw ?? {}) as Record<string, unknown>
      const url = str(it.url ?? it.contentUrl ?? it.src ?? it['@id'])
      if (!url) return []
      const name = str(it.name ?? it.originalName ?? it.fileName) || undefined
      return [{
        key: `${m.id}#${i}`,
        kind: kindFromMimeOrName(str(it.mimeType ?? it.type) || undefined, name, fallback),
        url,
        name,
        size: num(it.size),
        duration: num(it.duration ?? it.duree),
        poster: str(it.poster) || undefined,
        message: m,
        albumIndex: i,
      }]
    })
  }
  const url = m.media?.contentUrl ?? m.media?.['@id'] ?? ''
  if (!url) return []
  if (m.typeMessage === 'IMAGE') {
    return [{ key: `${m.id}#0`, kind: 'image', url, name: m.media?.originalName ?? undefined, size: m.media?.size ?? undefined, message: m, albumIndex: 0 }]
  }
  if (m.typeMessage === 'VIDEO') {
    return [{
      key: `${m.id}#0`, kind: 'video', url,
      name: m.media?.originalName ?? undefined, size: m.media?.size ?? undefined,
      duration: num(p.duration) ?? num(p.duree), poster: str(p.poster) || undefined,
      message: m, albumIndex: 0,
    }]
  }
  if (m.typeMessage === 'VOIX') {
    return [{
      key: `${m.id}#0`, kind: 'audio', url,
      name: m.media?.originalName ?? undefined, size: m.media?.size ?? undefined,
      duration: m.dureeVoix ?? undefined, message: m, albumIndex: 0,
    }]
  }
  return []
}

/** Tous les médias de la conversation, dans l'ordre chronologique. */
export function buildStripItems(messages: ChatMessage[]): GalleryItem[] {
  return (messages ?? []).flatMap((m) => buildMessageItems(m))
}

/* ---------------- Formatages ---------------- */

function fmtDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return ''
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function fmtSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`
}

function fmtDateLabel(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(d)
  return `${day} à ${time}`
}

/* ---------------- Composant ---------------- */

export default function GalleryViewer({
  messages, initialMessageId, initialIndex = 0, meId, importantIds = [], externalContext = false, onOpenMessage,
  onClose, onReply, onGoToMessage, onForward, onReact, onToggleImportant, onToggleImportantItem, isItemImportant,
  onPinToggle, onDelete, notify,
}: Props) {
  const { t } = useTranslation()
  const [contextId, setContextId] = useState<string>(String(initialMessageId))
  const [albumIndex, setAlbumIndex] = useState<number>(Math.max(0, initialIndex))
  const [scale, setScale] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [loadState, setLoadState] = useState<'loading' | 'loaded' | 'error'>('loading')
  const [menuOpen, setMenuOpen] = useState(false)
  const [reactOpen, setReactOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteLocalFile, setDeleteLocalFile] = useState(true)
  const [deleting, setDeleting] = useState(false)
  const [goneIds, setGoneIds] = useState<Set<string>>(new Set())
  // Importance PAR IMAGE d’album (clé « messageId#index ») : l’étoile ne
  // marque jamais tout l’album d’un coup, seulement l’image active. Repli
  // local persistant si le parent ne fournit pas le gestionnaire.
  const [localImportantItems, setLocalImportantItems] = useState<string[]>(() => {
    if (typeof window === 'undefined') return []
    try {
      const raw = JSON.parse(window.localStorage.getItem('ms-important-gallery-items') ?? '[]')
      return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []
    } catch { return [] }
  })

  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const lastStripIdxRef = useRef(0)
  const touchRef = useRef<{ x: number; y: number } | null>(null)
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null)

  const contextMessage = useMemo(() => {
    const found = (messages ?? []).find((m) => String(m.id) === contextId)
    if (!found || found.supprimePourTousAt || goneIds.has(String(found.id))) return null
    return found
  }, [messages, contextId, goneIds])

  const items = useMemo(() => (contextMessage ? buildMessageItems(contextMessage) : []), [contextMessage])
  const stripItems = useMemo(
    () => buildStripItems(messages ?? []).filter((it) => !goneIds.has(String(it.message.id))),
    [messages, goneIds],
  )

  const safeIndex = items.length ? Math.min(albumIndex, items.length - 1) : 0
  const current: GalleryItem | undefined = items[safeIndex]
  const currentKey = current?.key ?? ''
  const caption = current
    ? (current.message.contenu && current.message.contenu !== current.message.media?.originalName ? current.message.contenu : '')
    : ''

  /* Le message courant a disparu (suppression) : avancer dans la bande ou fermer. */
  useEffect(() => {
    if (contextMessage || !items.length && goneIds.size === 0 && contextId === String(initialMessageId) && !(messages ?? []).length) return undefined
    if (contextMessage) return undefined
    if (!stripItems.length) {
      onClose()
      return undefined
    }
    const target = stripItems[Math.min(lastStripIdxRef.current, stripItems.length - 1)]
    setContextId(String(target.message.id))
    setAlbumIndex(target.albumIndex)
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextMessage, stripItems])

  /* Réinitialisation par item : zoom, panneaux, état de chargement.
     Ajustement pendant le rendu (pattern React « dériver l'état d'une prop »). */
  const [lastKey, setLastKey] = useState('')
  if (currentKey !== lastKey) {
    setLastKey(currentKey)
    setScale(1)
    setPan({ x: 0, y: 0 })
    setLoadState('loading')
    setMenuOpen(false)
    setReactOpen(false)
    setPickerOpen(false)
    setInfoOpen(false)
    setConfirmDelete(false)
    setDeleteLocalFile(true)
  }

  /* Suivi de la position dans la bande + défilement de la vignette courante. */
  useEffect(() => {
    if (!current) return
    const idx = stripItems.findIndex((s) => s.key === current.key)
    if (idx < 0) return
    lastStripIdxRef.current = idx
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-strip-index="${idx}"]`)
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }, [currentKey, stripItems, current])

  /* Focus initial + verrouillage du défilement du fond. */
  useEffect(() => {
    closeBtnRef.current?.focus()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  /* Fermeture des panneaux au clic extérieur (le sélecteur plein écran a
     son propre fond cliquable). */
  useEffect(() => {
    if (!menuOpen && !reactOpen && !confirmDelete) return undefined
    const onDown = (e: PointerEvent) => {
      if (actionsRef.current?.contains(e.target as Node)) return
      setMenuOpen(false); setReactOpen(false); setConfirmDelete(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [menuOpen, reactOpen, confirmDelete])

  const goTo = useCallback((idx: number) => {
    setAlbumIndex(Math.max(0, Math.min(items.length - 1, idx)))
  }, [items.length])

  const goPrev = useCallback(() => { if (safeIndex > 0) goTo(safeIndex - 1) }, [safeIndex, goTo])
  const goNext = useCallback(() => { if (safeIndex < items.length - 1) goTo(safeIndex + 1) }, [safeIndex, items.length, goTo])

  /* Clavier : Échap (par couches), flèches, +/- pour le zoom. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pickerOpen) setPickerOpen(false)
        else if (confirmDelete) setConfirmDelete(false)
        else if (infoOpen) setInfoOpen(false)
        else if (menuOpen) setMenuOpen(false)
        else if (reactOpen) setReactOpen(false)
        else onClose()
        return
      }
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      if (e.key === 'ArrowLeft') goPrev()
      else if (e.key === 'ArrowRight') goNext()
      else if (e.key === '+' || e.key === '=') { if (current?.kind === 'image') setScale((s) => Math.min(3, s + 0.5)) }
      else if (e.key === '-') { if (current?.kind === 'image') setScale((s) => Math.max(1, s - 0.5)) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pickerOpen, confirmDelete, infoOpen, menuOpen, reactOpen, onClose, goPrev, goNext, current?.kind])

  const zoomIn = () => setScale((s) => Math.min(3, s + 0.5))
  const zoomOut = () => setScale((s) => Math.max(1, s - 0.5))
  const toggleZoom = () => {
    if (scale > 1) { setScale(1); setPan({ x: 0, y: 0 }) }
    else setScale(2)
  }

  const jumpToStrip = (item: GalleryItem) => {
    setContextId(String(item.message.id))
    setAlbumIndex(item.albumIndex)
  }

  const handleDelete = async () => {
    if (!current || deleting) return
    setDeleting(true)
    try {
      const isAlbumContext = items.length > 1
      if (isAlbumContext) {
        // Album : on retire l’image ACTIVE du tableau gallery du message
        // (le parent persiste le tableau raccourci), jamais tout l’album.
        await onDelete(current.message, { mode: 'file', index: current.albumIndex, deleteLocalFile })
      } else {
        await onDelete(current.message, { mode: 'message', deleteLocalFile })
      }
      // Nettoyage local des étoiles de l’image supprimée (si repli local).
      setLocalImportantItems((prev) => {
        const next = prev.filter((x) => !x.startsWith(`${current.message.id}#`))
        if (next.length !== prev.length) {
          try { window.localStorage.setItem('ms-important-gallery-items', JSON.stringify(next)) } catch { /* stockage indisponible */ }
        }
        return next
      })
      if (items.length > 1) {
        // Album raccourci : rester sur la même position (ou la dernière).
        setAlbumIndex((idx) => Math.min(idx, Math.max(0, items.length - 2)))
      } else {
        setGoneIds((prev) => new Set(prev).add(String(current.message.id)))
      }
      setConfirmDelete(false)
    } catch {
      notify?.(t('messaging.gallery.deleteError', 'La suppression a échoué.'), 'error')
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  const itemKey = (messageId: string | number, index: number) => `${messageId}#${index}`
  const currentItemImportant = current
    ? (isItemImportant
      ? isItemImportant(current.message.id, current.albumIndex)
      : localImportantItems.includes(itemKey(current.message.id, current.albumIndex)))
    : false
  const toggleCurrentImportant = () => {
    if (!current) return
    // Média simple (pas d’album) : bascule du message entier via le parent.
    if (items.length <= 1) { onToggleImportant(current.message); return }
    if (onToggleImportantItem) { onToggleImportantItem(current.message, current.albumIndex); return }
    const key = itemKey(current.message.id, current.albumIndex)
    setLocalImportantItems((prev) => {
      const next = prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
      try { window.localStorage.setItem('ms-important-gallery-items', JSON.stringify(next)) } catch { /* stockage indisponible */ }
      return next
    })
    notify?.(t('messaging.gallery.itemImportantToggled', 'Importance de l’image mise à jour.'))
  }
  const handleReplyCurrent = () => {
    if (!current) return
    const thumb = current.kind === 'video' ? current.poster : current.kind === 'image' ? current.url : undefined
    onReply(current.message, { index: current.albumIndex, kind: current.kind, thumb })
  }
  const handleDownloadCurrent = async () => {
    if (!current) return
    setMenuOpen(false)
    try {
      const res = await fetch(current.url)
      if (!res.ok) throw new Error('download')
      const blob = await res.blob()
      const obj = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = obj
      a.download = current.name ?? 'media'
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(obj), 4000)
    } catch {
      window.open(current.url, '_blank', 'noopener,noreferrer')
    }
  }
  const deviceLabel = deviceNoun()

  const senderLabel = (m: ChatMessage) => {
    if (String(m.expediteur?.id ?? '') === meId) return t('messaging.you', 'Vous')
    const full = `${m.expediteur?.prenom ?? ''} ${m.expediteur?.nom ?? ''}`.trim()
    return full || t('messaging.unknown', 'Inconnu')
  }

  if (!current) return null

  const msg = current.message
  const isMine = String(msg.expediteur?.id ?? '') === meId
  const isImportant = items.length > 1 ? currentItemImportant : importantIds.includes(msg.id)
  const isPinned = Boolean(msg.pineAt)
  const isImage = current.kind === 'image'
  const zoomDisabled = !isImage

  const pillBtn = (opts: {
    label: string; onClick?: () => void; disabled?: boolean; active?: boolean; testId?: string
  }, icon: React.ReactNode) => (
    <button
      type="button"
      data-testid={opts.testId}
      className={`${styles.iconBtn} ${opts.active ? styles.iconBtnActive : ''}`}
      title={opts.label}
      aria-label={opts.label}
      aria-pressed={opts.active}
      disabled={opts.disabled}
      onClick={opts.onClick}
    >
      {icon}
    </button>
  )

  return (
    <div className={styles.viewer} role="dialog" aria-modal="true" aria-label={current.name ?? ''} data-testid="gallery-viewer">
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <UserAvatar user={msg.expediteur} size={42} />
          <div className={styles.headerTitles}>
            <span className={styles.headerTitle}>{senderLabel(msg)}</span>
            <span className={styles.headerSub}>{fmtDateLabel(msg.createdAt)}</span>
          </div>
        </div>

        <div className={styles.headerActions} ref={actionsRef}>
          {pillBtn(
            { label: t('messaging.gallery.zoomOut', 'Dézoomer'), onClick: zoomOut, disabled: zoomDisabled || scale <= 1, testId: 'gallery-zoom-out' },
            <SearchIcon minus />,
          )}
          {pillBtn(
            { label: t('messaging.gallery.zoomIn', 'Zoomer'), onClick: zoomIn, disabled: zoomDisabled || scale >= 3, testId: 'gallery-zoom-in' },
            <SearchIcon />,
          )}
          {externalContext && onOpenMessage && (
            <span className={styles.menuWrap}>
              {pillBtn(
                {
                  label: t('messaging.gallery.openInConversation', 'Ouvrir dans la conversation'),
                  onClick: () => onOpenMessage(msg, current.albumIndex),
                  testId: 'gallery-message',
                },
                <MessageIcon />,
              )}
            </span>
          )}
          {pillBtn(
            { label: t('messaging.reply', 'Répondre'), onClick: handleReplyCurrent, testId: 'gallery-reply' },
            <ReplyIcon />,
          )}
          {pillBtn(
            {
              label: isImportant ? t('messaging.unimportant', 'Retirer l’importance') : t('messaging.important', 'Marquer comme important'),
              onClick: toggleCurrentImportant, active: isImportant, testId: 'gallery-star',
            },
            <StarIcon active={isImportant} />,
          )}
          {pillBtn(
            {
              label: isPinned ? t('messaging.unpin', 'Désépingler') : t('messaging.pin', 'Épingler'),
              onClick: () => onPinToggle(msg), active: isPinned, testId: 'gallery-pin',
            },
            <PinIcon active={isPinned} />,
          )}

          <span className={styles.menuWrap}>
            {pillBtn(
              { label: t('messaging.react', 'Réagir'), onClick: () => { setReactOpen((v) => !v); setMenuOpen(false); setConfirmDelete(false) }, testId: 'gallery-react' },
              <SmileIcon />,
            )}
            {reactOpen && (
              <div className={styles.reactRow} role="menu" aria-label={t('messaging.react', 'Réagir')} data-testid="gallery-quick-reactions">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => { onReact(msg, emoji); setReactOpen(false) }}
                    aria-label={emoji}
                  >
                    {emoji}
                  </button>
                ))}
                <button
                  type="button"
                  className={styles.reactMore}
                  onClick={() => { setReactOpen(false); setPickerOpen(true) }}
                  aria-label={t('messaging.moreReactions', 'Plus de réactions')}
                  title={t('messaging.moreReactions', 'Plus de réactions')}
                  data-testid="gallery-react-more"
                >
                  +
                </button>
              </div>
            )}
          </span>

          <span className={styles.menuWrap}>
            {pillBtn(
              {
                label: isMine ? t('messaging.deleteForEveryone', 'Supprimer pour tout le monde') : t('messaging.delete', 'Supprimer'),
                onClick: () => { setConfirmDelete((v) => !v); setMenuOpen(false); setReactOpen(false) },
                active: confirmDelete, testId: 'gallery-delete',
              },
              <TrashIcon />,
            )}
            {confirmDelete && (
              <div className={styles.confirmPop} data-testid="gallery-delete-confirm" onClick={() => setConfirmDelete(false)}>
                <div className={styles.confirmCard} role="alertdialog" aria-label={t('messaging.gallery.deleteConfirm', 'Supprimer le message ?')} onClick={(e) => e.stopPropagation()}>
                  <p className={styles.confirmTitle}>{t('messaging.gallery.deleteConfirm', 'Supprimer le message ?')}</p>
                  <label className={styles.confirmCheck}>
                    <input
                      type="checkbox"
                      checked={deleteLocalFile}
                      onChange={(e) => setDeleteLocalFile(e.target.checked)}
                      data-testid="gallery-delete-local"
                    />
                    <span>{t('messaging.gallery.deleteLocalFile', 'Supprimer le fichier de votre {{device}}', { device: deviceLabel })}</span>
                  </label>
                  <div className={styles.confirmRow}>
                    <button type="button" className={styles.confirmCancel} onClick={() => setConfirmDelete(false)}>
                      {t('messaging.cancel', 'Annuler')}
                    </button>
                    <button type="button" className={styles.confirmDelete} disabled={deleting} onClick={() => void handleDelete()} data-testid="gallery-delete-confirm-btn">
                      {isMine ? t('messaging.gallery.deleteForEveryoneAction', 'Supprimer pour tout le monde') : t('messaging.deleteForMe', 'Supprimer pour moi')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </span>

          {pillBtn(
            { label: t('messaging.forward', 'Transférer'), onClick: () => onForward(msg), testId: 'gallery-forward' },
            <ForwardIcon />,
          )}

          <span className={styles.menuWrap}>
            {pillBtn(
              { label: t('messaging.more', 'Plus'), onClick: () => { setMenuOpen((v) => !v); setReactOpen(false); setConfirmDelete(false) }, testId: 'gallery-more' },
              <MoreIcon />,
            )}
            {menuOpen && (
              <div className={styles.menu} role="menu" data-testid="gallery-menu">
                <button type="button" onClick={() => { setInfoOpen(true); setMenuOpen(false) }}>
                  <span className={styles.menuIcon}><InfoIcon /></span><span>{t('messaging.info', 'Infos du message')}</span>
                </button>
                <button type="button" onClick={() => { setMenuOpen(false); if (onGoToMessage) onGoToMessage(msg); else onClose() }}>
                  <span className={styles.menuIcon}><GoToMessageIcon /></span><span>{t('messaging.gallery.goToMessage', 'Aller au message')}</span>
                </button>
                <button type="button" onClick={() => void handleDownloadCurrent()} data-testid="gallery-menu-download">
                  <span className={styles.menuIcon}><DownloadMenuIcon /></span><span>{t('messaging.download', 'Télécharger')}</span>
                </button>
              </div>
            )}
          </span>

          <button
            type="button"
            ref={closeBtnRef}
            className={styles.iconBtn}
            title={t('messaging.close', 'Fermer')}
            aria-label={t('messaging.close', 'Fermer')}
            data-testid="gallery-close"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
      </header>

      {pickerOpen && (
        <div className={styles.pickerBackdrop} data-testid="gallery-picker-backdrop" onClick={() => setPickerOpen(false)}>
          <div className={styles.pickerCenter} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('messaging.react', 'Réagir')}>
            <EmojiPicker
              mode="reaction"
              placement="inline"
              onClose={() => setPickerOpen(false)}
              onPick={(value, kind) => {
                if (kind === 'emoji') onReact(msg, value)
                else if (kind === 'gif' || kind === 'sticker') onReact(msg, value)
                setPickerOpen(false)
              }}
            />
          </div>
        </div>
      )}

      {infoOpen && (
        <div className={styles.infoPanel} data-testid="gallery-info" role="dialog" aria-label={t('messaging.info', 'Infos du message')}>
          <div className={styles.infoHead}>
            <strong>{t('messaging.info', 'Infos du message')}</strong>
            <button type="button" onClick={() => setInfoOpen(false)} aria-label={t('messaging.close', 'Fermer')}><CloseIcon /></button>
          </div>
          <dl className={styles.infoList}>
            <div><dt>{t('messaging.viewer.docMetaName', 'Nom du fichier')}</dt><dd>{current.name ?? '—'}</dd></div>
            <div><dt>{t('messaging.viewer.docMetaSize', 'Taille')}</dt><dd>{fmtSize(current.size) || '—'}</dd></div>
            <div><dt>{t('messaging.date', 'Date')}</dt><dd>{fmtDateLabel(msg.createdAt) || '—'}</dd></div>
            <div><dt>{t('messaging.from', 'De')}</dt><dd>{senderLabel(msg)}</dd></div>
            <div><dt>{t('messaging.type', 'Type')}</dt><dd>{msg.typeMessage}</dd></div>
          </dl>
          <a className={styles.infoDownload} href={current.url} download={current.name ?? ''}>
            {t('messaging.download', 'Télécharger')}
          </a>
        </div>
      )}

      <main
        className={styles.stage}
        onTouchStart={(e) => {
          const first = e.touches[0]
          touchRef.current = first ? { x: first.clientX, y: first.clientY } : null
        }}
        onTouchEnd={(e) => {
          if (scale > 1) { touchRef.current = null; return }
          const start = touchRef.current
          const ended = e.changedTouches[0]
          touchRef.current = null
          if (!start || !ended) return
          const dx = ended.clientX - start.x
          if (dx <= -50) goNext()
          else if (dx >= 50) goPrev()
        }}
      >
        {loadState === 'loading' && current.kind !== 'audio' && (
          <span className={styles.spinner} aria-hidden="true" data-testid="gallery-loading" />
        )}

        {loadState === 'error' ? (
          <div className={styles.broken} data-testid="gallery-error">
            <BrokenIcon />
            <span className={styles.brokenName}>{current.name ?? t('messaging.gallery.loadError', 'Impossible d’afficher ce média.')}</span>
            <a href={current.url} download={current.name ?? ''}>{t('messaging.download', 'Télécharger')}</a>
          </div>
        ) : current.kind === 'image' ? (
          <span className={styles.mediaFrame}>
            <img
              key={current.key}
              className={styles.mediaImg}
              src={current.url}
              alt={current.name ?? ''}
              draggable={false}
              data-testid="gallery-image"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
                cursor: scale > 1 ? 'grab' : 'zoom-in',
                opacity: loadState === 'loaded' ? 1 : 0,
              }}
              onLoad={() => setLoadState('loaded')}
              onError={() => setLoadState('error')}
              onDoubleClick={toggleZoom}
              onPointerDown={(e) => {
                if (scale <= 1) return
                dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
                try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* capture optionnelle */ }
              }}
              onPointerMove={(e) => {
                const drag = dragRef.current
                if (!drag) return
                setPan({ x: drag.px + (e.clientX - drag.x), y: drag.py + (e.clientY - drag.y) })
              }}
              onPointerUp={() => { dragRef.current = null }}
              onPointerCancel={() => { dragRef.current = null }}
            />
            {isImportant && (
              <span className={styles.itemStar} data-testid="gallery-item-star" aria-label={t('messaging.gallery.itemImportant', 'Image importante')}>
                <StarSmallIcon active />
              </span>
            )}
          </span>
        ) : current.kind === 'video' ? (
          <video
            key={current.key}
            className={styles.mediaVideo}
            src={current.url}
            poster={current.poster}
            controls
            playsInline
            preload="metadata"
            data-testid="gallery-video"
            onLoadedData={() => setLoadState('loaded')}
            onError={() => setLoadState('error')}
          />
        ) : (
          <div className={styles.audioTile} data-testid="gallery-audio">
            <span className={styles.audioIcon}><HeadphonesIcon size={44} /></span>
            {current.name && <span className={styles.audioName}>{current.name}</span>}
            <audio
              src={current.url}
              controls
              preload="metadata"
              data-testid="gallery-audio-player"
              onLoadedMetadata={() => setLoadState('loaded')}
              onError={() => setLoadState('error')}
            />
          </div>
        )}

        {items.length > 1 && (
          <>
            <button
              type="button"
              className={`${styles.navBtn} ${styles.navPrev}`}
              title={t('messaging.gallery.previous', 'Précédent')}
              aria-label={t('messaging.gallery.previous', 'Précédent')}
              data-testid="gallery-prev"
              disabled={safeIndex <= 0}
              onClick={goPrev}
            >
              <ChevronIcon dir="left" />
            </button>
            <button
              type="button"
              className={`${styles.navBtn} ${styles.navNext}`}
              title={t('messaging.gallery.next', 'Suivant')}
              aria-label={t('messaging.gallery.next', 'Suivant')}
              data-testid="gallery-next"
              disabled={safeIndex >= items.length - 1}
              onClick={goNext}
            >
              <ChevronIcon dir="right" />
            </button>
          </>
        )}
      </main>

      <div className={styles.metaBar}>
        {caption && <p className={styles.caption}>{caption}</p>}
        {items.length > 1 && (
          <p className={styles.counter} data-testid="gallery-counter">
            {safeIndex + 1} {t('messaging.gallery.of', 'sur')} {items.length}
          </p>
        )}
      </div>

      {stripItems.length > 1 && (
        <div className={styles.strip} ref={stripRef} data-testid="gallery-strip" role="tablist" aria-label={t('messaging.gallery.stripLabel', 'Médias de la conversation')}>
          {stripItems.map((item, i) => {
            const isCurrent = item.key === current.key
            const dur = fmtDuration(item.duration)
            const thumbImportant = isItemImportant
              ? isItemImportant(item.message.id, item.albumIndex)
              : localImportantItems.includes(itemKey(item.message.id, item.albumIndex))
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={item.name ?? ''}
                data-testid={`gallery-thumb-${i}`}
                data-strip-index={i}
                className={`${styles.thumb} ${isCurrent ? styles.thumbActive : ''}`}
                onClick={() => jumpToStrip(item)}
              >
                {item.kind === 'image' && (
                          <img src={item.url} alt="" draggable={false} loading="lazy" onError={(e) => { e.currentTarget.style.opacity = '0' }} />
                )}
                {item.kind === 'video' && (item.poster ? (
                          <img src={item.poster} alt="" draggable={false} loading="lazy" />
                ) : (
                  <video src={item.url} muted playsInline preload="none" aria-hidden="true" />
                ))}
                {item.kind === 'audio' && (
                  <span className={styles.thumbAudio}><HeadphonesIcon size={26} /></span>
                )}
                {item.kind === 'video' && (
                  <span className={styles.thumbPlay}><PlayGlyph size={16} /></span>
                )}
                {dur && <span className={styles.thumbDur}>{dur}</span>}
                {thumbImportant && <span className={styles.thumbStar} data-thumb-star={item.key}><StarSmallIcon active /></span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
