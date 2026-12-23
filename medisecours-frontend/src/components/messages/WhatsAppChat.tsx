'use client'

/**
 * Messagerie de santé : interface fidéle à  WhatsApp, branchée sur l'API réelle.
 * Les conversations sont déterminées côté serveur depuis le contexte de soin.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowDown, ArrowLeft, BadgeCheck, BarChart3, Bell, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight,
  Ban, CalendarDays, Camera, Clock, Contact, Copy, Download, Eye, FileText, Flag, Headphones, Image as ImageIcon, Info, Link2, Loader2, Mail, Tag,
  Lock, LockKeyhole, MapPin, MessageCircle, Mic, MoreVertical, Pause, Phone, PhoneOff, Pin, Play, Plus, Repeat, RotateCcw, Search,
  Send, Smile, Star, Stethoscope, Timer, Trash2, UserPlus, UserRound, Users, UsersRound, Video, X,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { destinationForUser } from '@/lib/auth-routing'
import { useMessaging, type ChatConversation, type ChatMessage } from '@/hooks/useMessaging'
import { useNotification } from '@/contexts/NotificationContext'
import api from '@/api/axios'
import { resolveImgPath } from '@/lib/config'
import DocumentViewer from './DocumentViewer'
import UserAvatar from './UserAvatar'
import AttachmentMenu from './AttachmentMenu'
import ContactPickerModal, { type SharedContact } from './ContactPickerModal'
import LocationPickerModal, { type SharedLocation } from './LocationPickerModal'
import PollCreateModal from './PollCreateModal'
import EmojiPicker from './EmojiPicker'
import VoicePlayer from './VoicePlayer'
import ViewOnceMedia, { ViewOnceOverlay } from './ViewOnceMedia'
import ViewOnceIcon from './ViewOnceIcon'
import DocumentCard from './DocumentCard'
import NewConversationModal from './NewConversationModal'
import CreateGroupModal from './CreateGroupModal'
import LocationMap, { googleMapsUrl } from './LocationMap'
import ChatHeaderMenu from './ChatHeaderMenu'
import EventCreateModal from './EventCreateModal'
import EventMessageCard from './EventMessageCard'
import FormatToolbar from './FormatToolbar'
import FormattedText from './FormattedText'
import VideoPlayer from './VideoPlayer'
import WhatsAppChatIcon from './WhatsAppChatIcon'
import { WhatsAppPhoneIcon, WhatsAppPhoneMissedIcon, WhatsAppVideoIcon } from './CallIcons'

/** Icône « Transférer » WhatsApp : une flèche courbée, deux têtes collées à sa pointe. */
function WhatsAppForwardIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 19.8v-2.6A6.4 6.4 0 0 1 10.9 10.8h4.9" />
      <path d="M12.6 6.6 16.3 10.8l-3.7 4.2" />
      <path d="M13.4 8.9l2.2 2.1-2.2 2.2" />
    </svg>
  )
}
/** Icône emoji du composeur : visage WhatsApp, trait noir fin, bouche ouverte. */
function ComposerEmojiIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.6" stroke="#111b21" strokeWidth="1.8" />
      <path d="M8.4 13.8c.8 1.5 2.1 2.3 3.6 2.3s2.8-.8 3.6-2.3" stroke="#111b21" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="8.8" cy="9.4" r="1.1" fill="#111b21" />
      <circle cx="15.2" cy="9.4" r="1.1" fill="#111b21" />
    </svg>
  )
}

/** Micro du composeur : capsule arrondie sur pied, trait noir fin. */
function ComposerMicIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#111b21" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.8 11.5a6.2 6.2 0 0 0 12.4 0M12 17.7V21" />
    </svg>
  )
}

/** Icône « Envoyer le document » : vraie page carrée au coin plié en diagonale, lignes de texte. */
function DocShortcutIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 3.5h6.5l5.5 5.5V20a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V4.8a1.3 1.3 0 0 1 2-1.3z" />
      <path d="M12.5 3.5V9H18" />
      <path d="M8.3 13h7.4M8.3 16.6h7.4" />
    </svg>
  )
}

/** Icône « Ajouter le contact » : personne avec un plus en haut à droite. */
function AddContactIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10" cy="8" r="3.4" />
      <path d="M4.2 20c1-3.4 3.2-5.2 5.8-5.2s4.8 1.8 5.8 5.2" />
      <path d="M17.4 4.8v5.4M14.7 7.5h5.4" />
    </svg>
  )
}

/** Icône « Inviter un proche » : enveloppe fermée. */
function InviteIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12.5" rx="2" />
      <path d="M4 7.8l8 5.4 8-5.4" />
    </svg>
  )
}

/** Icône « Nouvel appel » : caméra vidéo avec un plus bien visible dans le cadre. */
function NewCallIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.8" y="6.2" width="11.7" height="11.6" rx="2" />
      <path d="M14.5 10.9l6-3.2v8.6l-6-3.2" />
      <path d="M8.65 9.8v4.4M6.45 12h4.4" />
    </svg>
  )
}
import InviteRelativeModal from './InviteRelativeModal'
import DocumentSendModal from './DocumentSendModal'
import MediaSendComposer, { captureVideoMeta, type MediaSendItem, type VideoMeta } from './MediaSendComposer'
import GroupInfoPanel from './GroupInfoPanel'
import QrInviteModal from './QrInviteModal'
import MediaLibraryModal from './MediaLibraryModal'

import GalleryViewer from './GalleryViewer'
import ForwardModal from './ForwardModal'
import ExpandableText from './ExpandableText'
import MentionPicker from './MentionPicker'
import MentionText from './MentionText'
import PinDurationModal from './PinDurationModal'
import NewContactModal from './NewContactModal'
import CallsWorkspace from './CallsWorkspace'
import CallLinkModal from './CallLinkModal'
import { useCalls } from './CallProvider'
import ContactInfoPanel from './ContactInfoPanel'
import { downloadMessage, messageItems } from './downloadMessage'
import ScheduleSendModal from './ScheduleSendModal'
import styles from './WhatsAppChat.module.css'
import mobileStyles from './MobileMessaging.module.css'

type Role = 'patient' | 'medecin' | 'personnel' | 'admin' | 'etablissement'
type Filter = 'toutes' | 'nonlues' | 'favoris' | 'groupes' | `list:${string}`
const QUICK_REACTIONS = ['\u{1F44D}', '\u2764\uFE0F', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F64F}']
const PAGE_SIZE = 30

function peerOf(conv: ChatConversation, meId: string) {
  // Le pair est le participant qui n’est pas moi. Si mon id n’est pas encore
  // connu (session en cours de chargement), on ne doit JAMAIS retomber sur
  // le premier participant : ce serait moi-même dans les conversations où
  // je suis listé en premier, d’où un en-tête à mon propre nom.
  if (!meId) return conv.participants?.find((p) => p.id) ?? null
  return conv.participants?.find((p) => String(p.id) !== String(meId)) ?? null
}
function fmtTime(iso?: string) {
  if (!iso) return ''
  try { return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) } catch { return '' }
}
function fmtDay(iso?: string) {
  if (!iso) return ''
  try { return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso)) } catch { return '' }
}
function mediaUrl(m: ChatMessage) {
  if (Boolean((m.payload as Record<string, any> | null | undefined)?.viewOnce)) return ''
  return m.media?.contentUrl ?? m.media?.['@id'] ?? ''
}

/** Élément d’un album (`payload.gallery`) : image, vidéo (affiche/durée) ou audio. */
type AlbumItem = {
  url?: string
  name?: string
  size?: number
  mimeType?: string
  edit?: { rotation?: number; enhance?: boolean; pixelate?: boolean } | null
  poster?: string
  duration?: number
  width?: number
  height?: number
}

function albumItemKind(im: AlbumItem): 'image' | 'video' | 'audio' {
  const mime = String(im.mimeType ?? '').toLowerCase()
  if (mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('image/')) return 'image'
  const ref = `${im.name ?? ''} ${im.url ?? ''}`.toLowerCase()
  if (/\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)(\?|#|$)/.test(ref)) return 'audio'
  if (/\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/.test(ref)) return 'video'
  if (im.poster || im.duration) return 'video'
  return 'image'
}

function fmtAlbumDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return ''
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const min = Math.floor((total % 3600) / 60)
  const sec = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(min)}:${pad(sec)}` : `${min}:${pad(sec)}`
}

/** Rendu des retouches photo d’une vignette d’album (même filtre que l’éditeur). */
function albumEditStyle(edit: AlbumItem['edit']): CSSProperties {
  const filter = [
    edit?.enhance ? 'brightness(1.15) contrast(1.12) saturate(1.1)' : '',
    edit?.pixelate ? 'blur(3px)' : '',
  ].filter(Boolean).join(' ') || 'none'
  return { transform: `rotate(${edit?.rotation ?? 0}deg)`, filter }
}

const SENDER_COLORS = ['#e11d48', '#1976d2', '#00897b', '#8e24aa', '#ef6c00', '#5d4037']
function senderColor(value: string) {
  const sum = value.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
  return SENDER_COLORS[sum % SENDER_COLORS.length]
}
function displayPhone(raw?: string | null): string {
  const value = String(raw ?? '').trim()
  if (/^\+237\d{8}$/.test(value)) return `+237 ${value.slice(4)}`
  return value
}

function presenceTime(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(date)
  const today = new Date()
  const start = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  const days = Math.round((start(today) - start(date)) / 86_400_000)
  return days <= 0 ? time : days === 1 ? `hier ${time}` : `${new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit' }).format(date)} ${time}`
}

export default function WhatsAppChat({ role, notify }: { role: Role; notify?: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const router = useRouter()
  const { user } = useAuth()
  const { subscribeToMessages, setActiveConversationId, onlineUsers } = useNotification()
  const { startCall } = useCalls()
  const meId = String(user?.id ?? '')

  const [activeId, setActiveId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('toutes')
  const [chatSearchOpen, setChatSearchOpen] = useState(false)
  const [chatSearch, setChatSearch] = useState('')
  const [results, setResults] = useState<ChatMessage[]>([])
  const [resultIdx, setResultIdx] = useState(0)
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  // Réponse ciblée sur UNE image active d’album (depuis la visionneuse) :
  // la barre affiche la vignette de cette image, comme WhatsApp.
  const [replyTarget, setReplyTarget] = useState<{ index: number; kind: 'image' | 'video' | 'audio'; thumb?: string } | null>(null)
  const [menuId, setMenuId] = useState<number | null>(null)
  const [reactionFor, setReactionFor] = useState<number | null>(null)
  const [picker, setPicker] = useState<{ mode: 'emoji' | 'reaction' | 'sticker'; messageId?: number } | null>(null)
  const [editId, setEditId] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const [typing, setTyping] = useState<Record<number, number>>({})
  const [showContact, setShowContact] = useState(false)
  const [showLocation, setShowLocation] = useState(false)
  const [showPoll, setShowPoll] = useState(false)
  const [page, setPage] = useState(1)
  const [mobileChat, setMobileChat] = useState(false)
  const [pollResults, setPollResults] = useState<Record<number, any>>({})
  const [voterLists, setVoterLists] = useState<Record<number, any>>({})
  const [pollVotersFor, setPollVotersFor] = useState<number | null>(null)
  const [showJump, setShowJump] = useState(false)
  const [shareLinkFor, setShareLinkFor] = useState<number | null>(null)
  const [groupInfoOpen, setGroupInfoOpen] = useState(false)
  const [groupPanelSheet, setGroupPanelSheet] = useState<string | null>(null)
  const [infoPanelSheet, setInfoPanelSheet] = useState<string | null>(null)
  const [inviteGroupFor, setInviteGroupFor] = useState<any>(null)
  const [inviteRelativeOpen, setInviteRelativeOpen] = useState(false)
  const [documentToSend, setDocumentToSend] = useState<File | null>(null)
  const [joinToken, setJoinToken] = useState<string | null>(null)
  const [mutedIds, setMutedIds] = useState<number[]>(() => {
    if (typeof window === 'undefined') return []
    try { return JSON.parse(localStorage.getItem('ms-muted-chats') ?? '[]') } catch { return [] }
  })
  const [showEvent, setShowEvent] = useState(false)
  const [callLinkOpen, setCallLinkOpen] = useState(false)
  const [mediaOpen, setMediaOpen] = useState(false)
  const [mediaForConversationId, setMediaForConversationId] = useState<number | null>(null)
  const [blockedIds, setBlockedIds] = useState<string[]>([])
  const [chatLists, setChatLists] = useState<Array<{ id: string; name: string; conversationIds: number[] }>>([])
  const [onlyImportant, setOnlyImportant] = useState(false)
  const [showLocked, setShowLocked] = useState(false)
  const [unlockedIds, setUnlockedIds] = useState<number[]>(() => {
    if (typeof window === 'undefined') return []
    try { return JSON.parse(sessionStorage.getItem('ms-unlocked-chats') ?? '[]') as number[] } catch { return [] }
  })
  const [lockPromptId, setLockPromptId] = useState<number | null>(null)
  const [lockPinInput, setLockPinInput] = useState('')
  const [lockPickerOpen, setLockPickerOpen] = useState(false)
  const [reportConversationOpen, setReportConversationOpen] = useState(false)

  const [mediaComposerFiles, setMediaComposerFiles] = useState<File[] | null>(null)
  const [documentComposerFiles, setDocumentComposerFiles] = useState<File[] | null>(null)
  const [stickerComposerFiles, setStickerComposerFiles] = useState<File[] | null>(null)
  const [scheduleTextOpen, setScheduleTextOpen] = useState(false)
  // Vue unique : la visionneuse sécurisée vit à la RACINE (hors liste des
  // messages), pour ne jamais être remontée par les rafraîchissements.
  const [viewOnceOpen, setViewOnceOpen] = useState<{ message: ChatMessage; nonce: number } | null>(null)
  const [forwardFor, setForwardFor] = useState<ChatMessage | null>(null)
  const [mentionOpen, setMentionOpen] = useState(false)
  const [expandedBubbles, setExpandedBubbles] = useState<number[]>([])
  const [textLimits, setTextLimits] = useState<Record<number, number>>({})
  const [notifUnread, setNotifUnread] = useState(0)
  const [showCalls, setShowCalls] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedMsgs, setSelectedMsgs] = useState<number[]>([])
  const [reportFor, setReportFor] = useState<number | null>(null)
  const [reportReason, setReportReason] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [convSelectMode, setConvSelectMode] = useState(false)
  const [selectedConvs, setSelectedConvs] = useState<number[]>([])
  const [archivedConvs, setArchivedConvs] = useState<number[]>(() => {
    if (typeof window === 'undefined') return []
    try { return JSON.parse(localStorage.getItem('ms-archived-conversations') ?? '[]') } catch { return [] }
  })
  const [showArchived, setShowArchived] = useState(false)
  const [newContactOpen, setNewContactOpen] = useState(false)
  const [communityOpen, setCommunityOpen] = useState(false)
  const [communityTitle, setCommunityTitle] = useState('')
  const [communityAll, setCommunityAll] = useState(false)
  const [broadcastOpen, setBroadcastOpen] = useState(false)
  const [broadcastTitle, setBroadcastTitle] = useState('')
  const [broadcastContacts, setBroadcastContacts] = useState<any[]>([])
  const [broadcastPicked, setBroadcastPicked] = useState<string[]>([])
  const [broadcastQuery, setBroadcastQuery] = useState('')

  useEffect(() => {
    if (!broadcastOpen) return
    let alive = true
    void Promise.resolve().then(() => {
      if (!alive) return
      setBroadcastPicked([])
      setBroadcastQuery('')
      void api.get('/api/messaging/contacts').then((r) => {
        if (alive) setBroadcastContacts(Array.isArray(r.data?.items) ? r.data.items : [])
      }).catch(() => { if (alive) setBroadcastContacts([]) })
    })
    return () => { alive = false }
  }, [broadcastOpen])
  const [frequent, setFrequent] = useState<any[]>([])
  const [previewDoc, setPreviewDoc] = useState<{ url: string; name: string; mimeType?: string; size?: number; message: ChatMessage | null } | null>(null)
  const [mediaLightbox, setMediaLightbox] = useState<string | null>(null)
  const [galleryOpen, setGalleryOpen] = useState<{ messageId: number | string; index: number; nonce: number } | null>(null)
  const mentionIdsRef = useRef<string[]>([])
  const mentionAllRef = useRef(false)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const docInputRef = useRef<HTMLInputElement>(null)
  const stickerInputRef = useRef<HTMLInputElement>(null)
  const [mediaCounts, setMediaCounts] = useState({ medias: 0, documents: 0, links: 0 })
  const [infoOpen, setInfoOpen] = useState(false)
  const [infoMessage, setInfoMessage] = useState<ChatMessage | null>(null)
  const [pinFor, setPinFor] = useState<number | null>(null)
  const [floating, setFloating] = useState<{ id: number; emoji: string } | null>(null)
  const [importantIds, setImportantIds] = useState<number[]>(() => {
    if (typeof window === 'undefined') return []
    try { return JSON.parse(localStorage.getItem('ms-important-messages') ?? '[]') } catch { return [] }
  })
  // Importance PAR IMAGE d’un album (clé « messageId#index ») : les étoiles
  // de la conversation par image, jamais tout l’album d’un coup.
  const [importantItems, setImportantItems] = useState<string[]>(() => {
    if (typeof window === 'undefined') return []
    try {
      const raw = JSON.parse(localStorage.getItem('ms-important-gallery-items') ?? '[]')
      return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []
    } catch { return [] }
  })
  const [chatTheme, setChatTheme] = useState<'default' | 'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'default'
    return (localStorage.getItem('ms-chat-theme') as 'default' | 'dark' | 'light') ?? 'default'
  })
  const muted = activeId !== null && mutedIds.includes(activeId)
  const [filterCounts, setFilterCounts] = useState<Record<string, number>>({ toutes: 0, nonlues: 0, favoris: 0, groupes: 0 })
  const [showNewConversation, setShowNewConversation] = useState(false)
  const [groupDraft, setGroupDraft] = useState<{ contacts: any[]; community: boolean; communityId?: number | null } | null>(null)
  const [canCreateGroup, setCanCreateGroup] = useState(role !== 'patient')
  const [recording, setRecording] = useState(false)
  const [recordPaused, setRecordPaused] = useState(false)
  const [recordPreviewPlaying, setRecordPreviewPlaying] = useState(false)
  const [recordViewOnce, setRecordViewOnce] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [recordPreviewProgress, setRecordPreviewProgress] = useState(0)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recorderMimeRef = useRef<string>('audio/webm')
  const recorderStreamRef = useRef<MediaStream | null>(null)
  const recordPreviewRef = useRef<HTMLAudioElement | null>(null)
  const recordPreviewUrlRef = useRef<string | null>(null)
  const liveWaveRef = useRef<number[]>([])
  const chunksRef = useRef<Blob[]>([])
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const {
    conversations, messages, sendMessage, markAsRead, react, edit, remove,
    sendTyping, uploadMedia, replaceDocument, removeGalleryItem, sendGallery, search: apiSearch, votePoll, resultsPoll, mediaLibrary, createContact, frequentContacts, createCommunity, createBroadcast, votersPoll, joinGroup, leaveGroup, forward, pinMessage, unpinMessage, refresh,
  } = useMessaging(activeId)

  /** Ouverture de la visionneuse galerie demandée par une bulle album. */
  useEffect(() => {
    const onOpenGallery = (e: Event) => {
      const detail = (e as CustomEvent<{ messageId?: number | string; index?: number }>).detail ?? {}
      if (detail.messageId == null) return
      const target = messages.find((m) => String(m.id) === String(detail.messageId))
      if (!target) return
      setGalleryOpen({ messageId: target.id, index: typeof detail.index === 'number' ? detail.index : 0, nonce: Date.now() })
    }
    window.addEventListener('medisecours:open-gallery', onOpenGallery)
    return () => window.removeEventListener('medisecours:open-gallery', onOpenGallery)
  }, [messages])

  const active = conversations.find((c) => c.id === activeId) ?? null
  const isGroupLike = (conversation: any) => Boolean(['GROUPE', 'COMMUNAUTE', 'EQUIPE_SOINS'].includes(conversation?.type ?? '') || (conversation?.participants?.length ?? 0) > 2)
  const activeIsGroup = active ? isGroupLike(active) : false
  // Une liste de diffusion se comporte comme un groupe "titré" pour
  // l'affichage et la gestion (elle ne doit jamais apparaître sous le nom
  // du premier destinataire, comme sur WhatsApp).
  const activeIsTitled = activeIsGroup || active?.type === 'DIFFUSION'
  // Canal d'annonces (communauté ou groupe « membres ne peuvent pas écrire ») :
  // un membre non administrateur ne peut pas envoyer - WhatsApp remplace le
  // composer par un avis au lieu de laisser taper puis échouer côté serveur.
  const activeReadOnly = Boolean(
    active
    && ['GROUPE', 'COMMUNAUTE'].includes(active.type ?? '')
    && active.membersCanSend === false
    && active.myRole !== 'MODERATEUR',
  )
  const dashboardHref = user ? destinationForUser(user) : '/patient'
  const roles: string[] = user?.roles ?? []
  const canCreateCommunity = roles.includes('ROLE_ETABLISSEMENT') || roles.includes('ROLE_ADMIN') || roles.includes('ROLE_SUPER_ADMIN')
  const canBroadcast = role === 'medecin' || role === 'personnel' || canCreateCommunity
  const notificationsHref = role === 'medecin' ? '/medecin/notifications'
    : role === 'personnel' ? '/personnel/notifications'
      : role === 'admin' ? '/admin/notifications' : '/patient/notifications'
  const teleconsultationHref = role === 'medecin' ? '/medecin/teleconsultation'
    : role === 'patient' ? '/patient/teleconsultation'
      : role === 'admin' ? '/admin/teleconsultation'
        : role === 'etablissement' ? '/espace-etablissement/tarifs' : '/personnel/hospitalisations'
  const profileHref = role === 'medecin' ? '/medecin/profil'
    : role === 'personnel' ? '/personnel/profil'
      : role === 'admin' && user?.roles?.some((r: string) => r.includes('ETABLISSEMENT')) ? '/espace-etablissement/profil'
        : role === 'admin' ? '/admin/profil' : '/profil'
  const discussionsHref = role === 'medecin' ? '/medecin/parametres/discussions'
    : role === 'personnel' ? '/personnel/parametres/discussions'
      : role === 'admin' && user?.roles?.some((r: string) => r.includes('ETABLISSEMENT')) ? '/espace-etablissement/parametres/discussions'
        : role === 'admin' ? '/admin/parametres/discussions' : '/patient/parametres/discussions'
  const unreadTotal = conversations.reduce((sum, c) => sum + Number(c.nonLues ?? 0), 0)

  const fmtListTime = useCallback((iso?: string) => {
    if (!iso) return ''
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ''
    const day = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())
    const elapsed = Math.round((day(new Date()) - day(date)) / 86_400_000)
    if (elapsed === 0) return fmtTime(iso)
    if (elapsed === 1) return t('messaging.yesterday', 'Hier')
    return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)
  }, [t])

  const [presenceOverride, setPresenceOverride] = useState<Record<string, boolean>>({})
  const isOnline = useCallback((person: any) => {
    const id = person?.id ? String(person.id) : ''
    if (id && presenceOverride[id] !== undefined) return presenceOverride[id]
    return Boolean(person?.estEnLigne) || Boolean(id && onlineUsers.has(id))
  }, [onlineUsers, presenceOverride])

  const presenceLabel = useCallback((person: any) => {
    if (isOnline(person)) return t('messaging.online', 'En ligne')
    const time = presenceTime(person?.dernierePresence)
    return time ? t('messaging.lastSeen', { time }) : t('messaging.offline', 'Hors ligne')
  }, [isOnline, t])

  const updateSelection = (element: HTMLTextAreaElement) => {
    const start = element.selectionStart
    const end = element.selectionEnd
    setSelection(start != null && end != null && start !== end ? { start, end } : null)
  }

  const insertMention = (text: string, id?: string) => {
    if (text === '@tous') mentionAllRef.current = true
    else if (id) mentionIdsRef.current = Array.from(new Set([...mentionIdsRef.current, id]))
    const el = textRef.current
    const start = el?.selectionStart ?? draft.length
    const end = el?.selectionEnd ?? draft.length
    const prefix = draft.slice(0, start)
    const insert = start > 0 && !/\s$/.test(prefix) ? ` ${text}` : text
    setDraft(`${prefix}${insert} ${draft.slice(end)}`)
    requestAnimationFrame(() => {
      el?.focus()
      const pos = prefix.length + insert.length + 1
      el?.setSelectionRange(pos, pos)
    })
  }

  const openContactChat = async (contact: any) => {
    if (!contact?.id) return null
    try {
      const r = await api.post('/api/messaging/direct', { userId: contact.id })
      const conversation = r.data?.conversation
      if (!conversation?.id) throw new Error('Conversation indisponible')
      setShowArchived(false)
      setActiveId(conversation.id)
      setMobileChat(true)
      await refresh()
      return conversation
    } catch (e: any) {
      notify?.(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.'), 'error')
      return null
    }
  }

  /** Ouvre le panneau profil complet du membre (celui des discussions directes). */
  const openMemberProfile = async (member: any) => {
    const conversation = await openContactChat(member)
    if (conversation) {
      setGroupInfoOpen(false)
      setInfoOpen(true)
    }
  }

  const mentionNames = useMemo(() => {
    const names = (active?.participants ?? []).map((p) => `@${p.prenom ?? ''} ${p.nom ?? ''}`.trim())
    return [...names, '@tous']
  }, [active])

  const loadFilters = useCallback(() => {
    void api.get('/api/messaging/counters')
      .then((r) => setFilterCounts(r.data?.filters ?? r.data ?? {}))
      .catch(() => { void api.get('/api/messaging/filters').then((r) => setFilterCounts(r.data)).catch(() => {}) })
  }, [])

  /** Marque un message comme important (préférence locale). */
  const toggleImportant = useCallback((id: number) => {
    setImportantIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      try { localStorage.setItem('ms-important-messages', JSON.stringify(next)) } catch { /* stockage indisponible */ }
      return next
    })
    notify?.(t('messaging.importantToggled', 'Importance du message mise à  jour.'))
  }, [notify, t])

  /** Bascule l’importance d’UNE image d’album (clé « messageId#index »). */
  const toggleImportantItem = useCallback((messageId: number | string, index: number) => {
    const key = `${messageId}#${index}`
    setImportantItems((prev) => {
      const next = prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
      try { localStorage.setItem('ms-important-gallery-items', JSON.stringify(next)) } catch { /* stockage indisponible */ }
      return next
    })
    notify?.(t('messaging.gallery.itemImportantToggled', 'Importance de l’image mise à jour.'))
  }, [notify, t])

  const toggleSelected = (id: number) => setSelectedMsgs((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id])

  const markAllRead = async () => {
    try {
      await api.patch('/api/messages/mark-all-read')
      await refresh()
      notify?.(t('messaging.allReadDone', 'Tous les messages sont marqués comme lus.'))
    } catch { notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error') }
    setMobileMenuOpen(false)
  }

  const toggleConvSelected = (id: number) => setSelectedConvs((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id])

  const persistArchived = (next: number[]) => {
    setArchivedConvs(next)
    try { localStorage.setItem('ms-archived-conversations', JSON.stringify(next)) } catch { /* stockage indisponible */ }
  }

  const isArchived = useCallback((c: ChatConversation) => Boolean(c.archiveAt) || archivedConvs.includes(c.id), [archivedConvs])
  const archivedCount = useMemo(() => conversations.filter(isArchived).length, [conversations, isArchived])

  const setConversationArchived = async (id: number, archive: boolean) => {
    try {
      await api.patch(`/api/messaging/conversations/${id}/archive`, { archive })
      const next = archive
        ? Array.from(new Set([...archivedConvs, id]))
        : archivedConvs.filter((x) => x !== id)
      persistArchived(next)
      await refresh()
      loadFilters()
      notify?.(t(archive ? 'messaging.archiveDone' : 'messaging.unarchiveDone', archive ? 'Discussion archivée.' : 'Discussion restaurée.'))
    } catch (e: any) {
      notify?.(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.'), 'error')
    }
  }

  const markSelectedRead = async () => {
    try {
      // Corps JSON vide explicite : un PATCH sans corps est rejeté en 400.
      await Promise.all(selectedConvs.map((id) => api.patch(`/api/conversations/${id}/read`, {})))
      await refresh()
      notify?.(t('messaging.allReadDone', 'Tous les messages sont marqués comme lus.'))
    } catch { notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error') }
    setSelectedConvs([]); setConvSelectMode(false)
  }

  const deleteSelected = async () => {
    try {
      await Promise.all(selectedMsgs.map((id) => remove(id, 'pour_moi')))
      notify?.(t('messaging.selectedDeleted', 'Messages supprimés.'))
    } catch { notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error') }
    setSelectedMsgs([]); setSelectMode(false)
  }

  const fireReaction = useCallback((id: number, emoji: string) => {
    void react(id, emoji).catch(() => notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error'))
    setFloating({ id, emoji })
    setTimeout(() => setFloating((f) => (f?.id === id ? null : f)), 1400)
  }, [notify, react, t])

  const apiFeedback = useCallback((error: any) => {
    notify?.(error?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.'), 'error')
  }, [notify, t])

  const persistSettings = useCallback(async (data: Record<string, unknown>): Promise<boolean> => {
    try {
      const r = await api.patch('/api/me/messaging-settings', data)
      if (Array.isArray(r.data?.blockedUserIds)) setBlockedIds(r.data.blockedUserIds)
      if (Array.isArray(r.data?.chatLists)) setChatLists(r.data.chatLists)
      return true
    } catch (e: any) { apiFeedback(e); return false }
  }, [apiFeedback])

  const unlockConversation = useCallback((id: number) => {
    setUnlockedIds((prev) => {
      const next = prev.includes(id) ? prev : [...prev, id]
      try { sessionStorage.setItem('ms-unlocked-chats', JSON.stringify(next)) } catch { /* session indisponible */ }
      return next
    })
  }, [])

  /** Bascule le mode silencieux : serveur (tous appareils) + état local. */
  const toggleMute = useCallback(async (nextMuted?: boolean) => {
    if (activeId === null) return
    const target = nextMuted ?? !mutedIds.includes(activeId)
    setMutedIds((prev) => {
      const next = target ? Array.from(new Set([...prev, activeId])) : prev.filter((id) => id !== activeId)
      try { localStorage.setItem('ms-muted-chats', JSON.stringify(next)) } catch { /* stockage indisponible */ }
      return next
    })
    try {
      await api.patch(`/api/messaging/conversations/${activeId}/mute`, { muted: target })
      notify?.(t('messaging.muteToggled', 'Mode silencieux mis à  jour.'))
      void refresh()
    } catch (e: any) {
      setMutedIds((prev) => (target ? prev.filter((id) => id !== activeId) : Array.from(new Set([...prev, activeId]))))
      apiFeedback(e)
    }
  }, [activeId, mutedIds, notify, t, refresh, apiFeedback])

  /** Définit directement le théme de la discussion (persisté serveur + local). */
  const setTheme = useCallback((next: 'default' | 'dark' | 'light') => {
    setChatTheme(next)
    try { localStorage.setItem('ms-chat-theme', next) } catch { /* stockage indisponible */ }
    void api.patch('/api/me/messaging-settings', { chatTheme: next })
      .then(() => notify?.(t('messaging.themeChanged', 'Théme de la discussion mis à  jour.')))
      .catch(() => notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error'))
  }, [notify, t])

  /** Alterne le théme de la discussion (menu d'en-tête). */
  const cycleTheme = useCallback(() => {
    const order: Array<'default' | 'dark' | 'light'> = ['default', 'dark', 'light']
    setTheme(order[(order.indexOf(chatTheme) + 1) % order.length])
  }, [chatTheme, setTheme])

  const toggleFavoriteCurrent = useCallback(async () => {
    if (activeId === null) return
    try {
      await api.patch(`/api/messaging/conversations/${activeId}/favorite`)
      loadFilters()
      void refresh()
    } catch (e: any) { apiFeedback(e) }
  }, [activeId, refresh, loadFilters, apiFeedback])

  const toggleImportantMany = useCallback((ids: number[]) => {
    setImportantIds((prev) => {
      let next = [...prev]
      for (const id of ids) next = next.includes(id) ? next.filter((x) => x !== id) : [...next, id]
      try { localStorage.setItem('ms-important-messages', JSON.stringify(next)) } catch { /* stockage indisponible */ }
      return next
    })
    notify?.(t('messaging.importantToggled', 'Importance du message mise à  jour.'))
  }, [notify, t])

  const toggleBlockCurrent = useCallback(async (): Promise<boolean> => {
    const peer = active ? peerOf(active, meId) : null
    if (!peer?.id) return false
    const peerId = String(peer.id)
    const blocked = blockedIds.includes(peerId)
    const ok = await persistSettings({ blockedUserIds: blocked ? blockedIds.filter((x) => x !== peerId) : [...blockedIds, peerId] })
    if (ok) {
      notify?.(t(blocked ? 'messaging.unblockDone' : 'messaging.blockDone', blocked ? 'Contact débloqué.' : 'Contact bloqué.'))
      if (!blocked) setInfoOpen(false)
    }
    return ok
  }, [active, meId, blockedIds, persistSettings, notify, t])

  const toggleListMembership = useCallback(async (listId: string, included: boolean): Promise<boolean> => {
    if (activeId === null) return false
    const next = chatLists.map((l) => l.id === listId
      ? { ...l, conversationIds: included ? Array.from(new Set([...l.conversationIds, activeId])) : l.conversationIds.filter((id) => id !== activeId) }
      : l)
    const ok = await persistSettings({ chatLists: next })
    if (ok) notify?.(t('messaging.listUpdated', 'Liste mise à  jour.'))
    return ok
  }, [activeId, chatLists, persistSettings, notify, t])

  const createChatList = useCallback(async (name: string): Promise<boolean> => {
    const list = { id: `list-${Date.now()}`, name, conversationIds: activeId !== null ? [activeId] : [] }
    const ok = await persistSettings({ chatLists: [...chatLists, list] })
    if (ok) notify?.(t('messaging.listCreated', 'Liste créée.'))
    return ok
  }, [activeId, chatLists, persistSettings, notify, t])

  const setEphemeralCurrent = useCallback(async (seconds: number): Promise<boolean> => {
    if (activeId === null) return false
    try {
      await api.patch(`/api/messaging/conversations/${activeId}/ephemeral`, { seconds })
      notify?.(t('messaging.ephemeralUpdated', 'Messages éphéméres mis à  jour.'))
      void refresh()
      return true
    } catch (e: any) { apiFeedback(e); return false }
  }, [activeId, refresh, notify, t, apiFeedback])

  const lockSetCurrent = useCallback(async (pin: string, currentPin?: string): Promise<boolean> => {
    if (activeId === null) return false
    try {
      await api.post(`/api/messaging/conversations/${activeId}/lock`, { pin, currentPin })
      notify?.(t('messaging.lockEnabled', 'Discussion restreinte activée.'))
      void refresh()
      return true
    } catch (e: any) { apiFeedback(e); return false }
  }, [activeId, refresh, notify, t, apiFeedback])

  const lockVerifyFor = useCallback(async (conversationId: number, pin: string): Promise<boolean> => {
    try {
      await api.post(`/api/messaging/conversations/${conversationId}/lock/verify`, { pin })
      unlockConversation(conversationId)
      return true
    } catch { return false }
  }, [unlockConversation])

  const lockRemoveCurrent = useCallback(async (pin: string): Promise<boolean> => {
    if (activeId === null) return false
    try {
      await api.post(`/api/messaging/conversations/${activeId}/lock/remove`, { pin })
      setUnlockedIds((prev) => prev.filter((id) => id !== activeId))
      try { sessionStorage.setItem('ms-unlocked-chats', JSON.stringify(unlockedIds.filter((id) => id !== activeId))) } catch { /* ignore */ }
      notify?.(t('messaging.lockDisabled', 'Discussion restreinte désactivée.'))
      void refresh()
      return true
    } catch (e: any) { apiFeedback(e); return false }
  }, [activeId, unlockedIds, refresh, notify, t, apiFeedback])

  const clearCurrentConversation = useCallback(async (): Promise<boolean> => {
    if (activeId === null) return false
    try {
      await api.post(`/api/messaging/conversations/${activeId}/clear`)
      notify?.(t('messaging.chatCleared', 'Discussion effacée.'))
      void refresh()
      return true
    } catch (e: any) { apiFeedback(e); return false }
  }, [activeId, refresh, notify, t, apiFeedback])

  const deleteConversationForMe = useCallback(async (id: number): Promise<boolean> => {
    try {
      await api.post(`/api/messaging/conversations/${id}/delete-for-me`)
      void refresh()
      if (id === activeId) { setInfoOpen(false); setActiveId(null); setMobileChat(false) }
      notify?.(t('messaging.chatDeleted', 'Discussion supprimée.'))
      return true
    } catch (e: any) { apiFeedback(e); return false }
  }, [activeId, refresh, notify, t, apiFeedback])

  const reportCurrentConversation = useCallback(async (reason: string): Promise<boolean> => {
    if (activeId === null) return false
    try {
      await api.post(`/api/messaging/conversations/${activeId}/report`, { reason })
      notify?.(t('messaging.reportDone', 'Signalement transmis à  l’équipe de modération.'))
      return true
    } catch (e: any) { apiFeedback(e); return false }
  }, [activeId, notify, t, apiFeedback])

  /** Exporte la conversation au format texte, pour tout ou partie de la période. */
  const exportChat = useCallback((range?: { from?: string; to?: string }) => {
    if (!active) return
    const fromTs = range?.from ? new Date(`${range.from}T00:00:00`).getTime() : Number.NaN
    const toTs = range?.to ? new Date(`${range.to}T23:59:59`).getTime() : Number.NaN
    const visible = messages.filter((m) => {
      const ts = new Date(m.createdAt).getTime()
      if (!Number.isNaN(fromTs) && ts < fromTs) return false
      if (!Number.isNaN(toTs) && ts > toTs) return false
      return true
    })
    const lines = visible.map((m) => {
      const who = String(m.expediteur?.id) === meId ? t('messaging.you', 'Vous') : `${m.expediteur?.prenom ?? ''} ${m.expediteur?.nom ?? ''}`.trim()
      return `[${fmtTime(m.createdAt)}] ${who} : ${m.contenu || m.typeMessage}`
    })
    const blob = new Blob([`${active.titre ?? t('messaging.group', 'Discussion')}\n\n${lines.join('\n')}`], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `medisecours-${active.id}.txt`
    a.click()
    URL.revokeObjectURL(url)
    notify?.(t('messaging.exportDone', 'Discussion exportée.'))
  }, [active, messages, meId, notify, t])

  useEffect(() => { loadFilters() }, [loadFilters, conversations.length])

  useEffect(() => {
    const send = (online: boolean) => {
      void fetch('/api/me/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/ld+json' },
        body: JSON.stringify({ online }),
        keepalive: true,
      }).catch(() => {})
    }
    send(true)
    const timer = setInterval(() => send(true), 60_000)
    const leave = () => send(false)
    window.addEventListener('beforeunload', leave)
    return () => { clearInterval(timer); window.removeEventListener('beforeunload', leave) }
  }, [])

  useEffect(() => {
    void mediaLibrary().then((r) => setMediaCounts(r.counts)).catch(() => {})
  }, [mediaLibrary])

  useEffect(() => {
    void api.get('/api/notifications/unread-count').then((r) => setNotifUnread(Number(r.data.unreadCount ?? 0))).catch(() => {})
  }, [])

  useEffect(() => {
    void frequentContacts().then(setFrequent).catch(() => setFrequent([]))
  }, [frequentContacts])
  useEffect(() => {
    void api.get('/api/messaging/contacts').then((r) => setCanCreateGroup(!!r.data.canCreateGroup)).catch(() => {})
  }, [])

  useEffect(() => {
    let active = true
    void api.get('/api/me/messaging-settings').then((r) => {
      if (!active) return
      const theme = r.data?.chatTheme
      if (['default', 'dark', 'light'].includes(theme)) setChatTheme(theme)
      if (Array.isArray(r.data?.blockedUserIds)) setBlockedIds(r.data.blockedUserIds.map(String))
      if (Array.isArray(r.data?.chatLists)) setChatLists(r.data.chatLists)
    }).catch(() => {})
    return () => { active = false }
  }, [])

  // Le mode silencieux serveur fait foi dés que les conversations sont chargées.
  useEffect(() => {
    if (conversations.length === 0) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMutedIds(conversations.filter((c) => (c as any).estMuet).map((c) => c.id))
  }, [conversations])

  useEffect(() => subscribeToMessages((p: any) => {
    if (p?._type === 'user_online' && p?.userId) {
      setPresenceOverride((s) => ({ ...s, [String(p.userId)]: true }))
      return
    }
    if (p?._type === 'user_offline' && p?.userId) {
      setPresenceOverride((s) => ({ ...s, [String(p.userId)]: false }))
      return
    }
    if (p?.event === 'typing' || p?._type === 'typing') {
      const cid = Number(p.conversationId)
      if (cid && p.isTyping) {
        setTyping((s) => ({ ...s, [cid]: Date.now() }))
        if (typingTimer.current) clearTimeout(typingTimer.current)
        typingTimer.current = setTimeout(() => setTyping({}), 25000)
      } else setTyping((s) => { const n = { ...s }; delete n[cid]; return n })
    }
    if (p?.event !== 'typing' && p?._type !== 'typing' && Number(p?.conversationId) > 0) {
      // Le backend peut avoir sorti une conversation des archivées.
      void refresh()
    }
    if (activeId && Number(p?.conversationId) === activeId) {
      if (p?.messageId && (p?._type === 'poll.updated' || p?.event === 'message.reaction' || p?._type === 'message.reaction')) {
        void resultsPoll(p.messageId).then((r) => setPollResults((v) => ({ ...v, [p.messageId]: r }))).catch(() => {})
        // Liste des votants ouverte : la rafraîchir aussi en temps réel.
        void votersPoll(p.messageId).then((r) => setVoterLists((v) => (v[p.messageId] ? { ...v, [p.messageId]: r } : v))).catch(() => {})
      }
      refresh()
    }
  }), [activeId, refresh, resultsPoll, votersPoll, subscribeToMessages])

  // Dernier message reçu : identifie l’arrivée d’un nouveau message.
  const lastMsgId = messages.length ? messages[messages.length - 1]?.id : null
  const lastMarkedReadRef = useRef<number | null>(null)
  useEffect(() => {
    // La conversation ouverte ne doit plus incrémenter le badge global.
    setActiveConversationId(activeId === null ? null : String(activeId))
    if (activeId && messages.length) {
      const other = [...messages].reverse().find((m) => String(m.expediteur?.id) !== meId)
      if (!other) return
      // Comme WhatsApp : le message arrivé dans une discussion OUVERTE est
      // marqué lu (double coche bleue chez l’expéditeur), pas seulement ceux
      // présents à l’ouverture. Le garde évite toute boucle de rafraîchissement.
      if (lastMarkedReadRef.current === other.id) return
      if (document.visibilityState !== 'visible') return
      lastMarkedReadRef.current = other.id
      void markAsRead(activeId, other.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, lastMsgId])

  useEffect(() => { const el = scrollRef.current; if (el) el.scrollTop = el.scrollHeight }, [messages.length, activeId])

  // Détection du scroll pour afficher le bouton Â« aller au dernier message Â».
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight > 180)
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [active])

  // Rejoint un groupe depuis un lien partagé ?join=...
  useEffect(() => {
    if (typeof window === 'undefined') return
    const token = new URLSearchParams(window.location.search).get('join')
    if (!token) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setJoinToken(token)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const cid = Number(new URLSearchParams(window.location.search).get('conversation'))
    if (!cid) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveId(cid)
    setMobileChat(true)
  }, [])

  useEffect(() => {
    if (!joinToken) return
    void joinGroup(joinToken).then((result: any) => {
      const conv = result?.conversation
      if (conv?.id) setActiveId(conv.id)
      notify?.(result?.status === 'PENDING'
        ? t('messaging.groupJoinPending', 'Demande envoyée aux administrateurs.')
        : t('messaging.groupJoined', 'Vous avez rejoint le groupe.'))
      window.history.replaceState({}, '', window.location.pathname)
    }).catch(() => notify?.(t('messaging.invalidJoinLink', 'Ce lien de groupe est invalide.'), 'error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinToken])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (page !== 1) setPage(1)
  }, [activeId]) // eslint-disable-line react-hooks/exhaustive-deps

  const doSend = async (scheduledFor: Date | null = null, recurrence?: { freq: 'DAILY' | 'WEEKLY' | 'MONTHLY'; until?: string }) => {
    if (!activeId || !draft.trim()) return
    const text = draft.trim(); const parent = replyTo?.id
    const mentions = mentionIdsRef.current
    const mentionAll = mentionAllRef.current
    const options: { messageParent?: number; payload?: Record<string, unknown>; planifiePour?: Date | null } = {}
    if (parent) options.messageParent = parent
    const replyPayload: Record<string, unknown> = {}
    if (mentions.length || mentionAll) { replyPayload.mentions = mentions; replyPayload.mentionAll = mentionAll }
    if (replyTarget) replyPayload.replyTarget = replyTarget
    // Diffusion récurrente : la série est identifiée dès la première
    // occurrence ; le serveur reprogramme la suivante après chaque envoi.
    if (recurrence && scheduledFor) {
      replyPayload.recurrence = {
        freq: recurrence.freq,
        seriesId: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        done: 0,
        ...(recurrence.until ? { until: recurrence.until } : {}),
      }
    }
    if (Object.keys(replyPayload).length) options.payload = replyPayload
    if (scheduledFor) options.planifiePour = scheduledFor
    setDraft(''); setSelection(null); setReplyTo(null); setReplyTarget(null); void sendTyping(activeId, false)
    mentionIdsRef.current = []; mentionAllRef.current = false
    try {
      await sendMessage(activeId, text, options)
      if (scheduledFor) notify?.(t('messaging.schedule.scheduled', 'Message planifié.'))
    } catch { notify?.(t('messaging.sendError', 'Message non envoyé.'), 'error') }
  }
  const onInput = (v: string) => { setDraft(v); if (activeId) void sendTyping(activeId, v.length > 0) }

  const applyFormat = (next: string, selectionStart: number, selectionEnd: number) => {
    onInput(next)
    setSelection(null)
    requestAnimationFrame(() => {
      const element = textRef.current
      element?.focus()
      element?.setSelectionRange(selectionStart, selectionEnd)
      if (selectionEnd > selectionStart) setSelection({ start: selectionStart, end: selectionEnd })
    })
  }

  const recordSecondsRef = useRef(0)
  const discardRecordingRef = useRef(false)
  const recordViewOnceRef = useRef(false)
  const analyserRef = useRef<{ context: AudioContext; analyser: AnalyserNode; timer: ReturnType<typeof setInterval> } | null>(null)
  const [liveWave, setLiveWave] = useState<number[]>([])

  const stopRecordTimer = () => {
    if (recordTimer.current) { clearInterval(recordTimer.current); recordTimer.current = null }
  }

  const stopRecordPreview = () => {
    const audio = recordPreviewRef.current
    if (audio) { try { audio.pause(); audio.currentTime = 0 } catch { /* lecture déjà  arrêtée */ } }
    setRecordPreviewPlaying(false)
    setRecordPreviewProgress(0)
  }

  const discardCurrentRecording = () => {
    stopRecordPreview()
    if (recordPreviewUrlRef.current) { URL.revokeObjectURL(recordPreviewUrlRef.current); recordPreviewUrlRef.current = null }
    chunksRef.current = []
    liveWaveRef.current = []
    setLiveWave([])
    recordSecondsRef.current = 0
    setRecordSeconds(0)
    setRecordPaused(false)
    setRecordViewOnce(false)
    recordViewOnceRef.current = false
  }

  const resetRecordingState = () => {
    stopRecordTimer()
    stopRecordPreview()
    if (recordPreviewUrlRef.current) { URL.revokeObjectURL(recordPreviewUrlRef.current); recordPreviewUrlRef.current = null }
    setRecording(false)
    setRecordPaused(false)
    setRecordSeconds(0)
    recordSecondsRef.current = 0
    setLiveWave([])
    liveWaveRef.current = []
    chunksRef.current = []
    setRecordViewOnce(false)
    recordViewOnceRef.current = false
    recorderRef.current = null
    recorderStreamRef.current = null
  }

  const stopRecording = (send = true) => {
    discardRecordingRef.current = !send
    stopRecordTimer()
    stopRecordPreview()
    const rec = recorderRef.current
    if (rec && rec.state !== 'inactive') rec.stop()
    else resetRecordingState()
  }

  const toggleRecordPause = () => {
    const rec = recorderRef.current
    if (!rec || rec.state === 'inactive') return
    if (rec.state === 'recording') {
      rec.pause()
      stopRecordTimer()
      setRecordPaused(true)
    } else if (rec.state === 'paused') {
      stopRecordPreview()
      rec.resume()
      setRecordPaused(false)
      recordTimer.current = setInterval(() => {
        recordSecondsRef.current += 1
        setRecordSeconds(recordSecondsRef.current)
        if (recordSecondsRef.current >= 600) stopRecording(true)
      }, 1000)
    }
  }

  const toggleRecordPreview = async () => {
    const rec = recorderRef.current
    if (!rec) return
    if (recordPreviewPlaying) {
      stopRecordPreview()
      return
    }
    if (rec.state === 'recording') {
      rec.pause()
      stopRecordTimer()
      setRecordPaused(true)
    }
    if (!chunksRef.current.length) return
    const blob = new Blob(chunksRef.current, { type: recorderMimeRef.current })
    if (!blob.size) return
    if (recordPreviewUrlRef.current) URL.revokeObjectURL(recordPreviewUrlRef.current)
    recordPreviewUrlRef.current = URL.createObjectURL(blob)
    let audio = recordPreviewRef.current
    if (!audio) {
      audio = new Audio()
      audio.preload = 'auto'
      audio.onended = () => { setRecordPreviewPlaying(false); setRecordPreviewProgress(0) }
      audio.ontimeupdate = () => {
        if (audio?.duration) setRecordPreviewProgress(audio.currentTime / audio.duration)
      }
      recordPreviewRef.current = audio
    }
    audio.src = recordPreviewUrlRef.current
    audio.currentTime = 0
    try {
      await audio.play()
      setRecordPreviewPlaying(true)
    } catch {
      setRecordPreviewPlaying(false)
    }
  }

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      notify?.(t('messaging.voiceNotSupported', 'Enregistrement vocal non pris en charge.'), 'error'); return
    }
    // Reprise aprés pause/écoute : on relance le même enregistrement.
    const existing = recorderRef.current
    if (existing && existing.state === 'recording') {
      return
    }
    if (existing && existing.state === 'paused') {
      stopRecordPreview()
      existing.resume()
      setRecordPaused(false)
      setRecording(true)
      recordTimer.current = setInterval(() => {
        recordSecondsRef.current += 1
        setRecordSeconds(recordSecondsRef.current)
        if (recordSecondsRef.current >= 600) stopRecording(true)
      }, 1000)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      recorderStreamRef.current = stream
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg']
      const mimeType = candidates.find((c) => MediaRecorder.isTypeSupported(c))
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      recorderMimeRef.current = rec.mimeType || mimeType || 'audio/webm'
      chunksRef.current = []
      discardRecordingRef.current = false
      recordSecondsRef.current = 0
      setLiveWave([])
      liveWaveRef.current = []
      setRecordPaused(false)
      setRecordPreviewPlaying(false)
      setRecordPreviewProgress(0)
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data) }
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop())
        if (analyserRef.current) { clearInterval(analyserRef.current.timer); void analyserRef.current.context.close().catch(() => {}); analyserRef.current = null }
        const discard = discardRecordingRef.current
        const seconds = recordSecondsRef.current
        const wave = liveWaveRef.current
        const viewOnce = recordViewOnceRef.current
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || recorderMimeRef.current || 'audio/webm' })
        resetRecordingState()
        if (discard || !blob.size || !activeId) return
        try {
          const up = await uploadMedia(blob as File)
          await sendMessage(activeId, t('messaging.voiceMessage', 'Message vocal'), {
            typeMessage: 'VOIX',
            media: up['@id'],
            dureeVoix: seconds,
            payload: {
              ...(wave.length ? { wave } : {}),
              ...(viewOnce ? { viewOnce: true } : {}),
            },
          })
        } catch { notify?.(t('messaging.attachError', 'Piéce jointe refusée.'), 'error') }
      }
      recorderRef.current = rec
      rec.start(250)
      setRecording(true); setRecordSeconds(0)
      recordTimer.current = setInterval(() => {
        recordSecondsRef.current += 1
        setRecordSeconds(recordSecondsRef.current)
        if (recordSecondsRef.current >= 600) stopRecording(true)
      }, 1000)
      // Forme d'onde en direct, comme l'enregistreur WhatsApp.
      try {
        const AudioContextClass = window.AudioContext ?? (window as any).webkitAudioContext
        if (AudioContextClass) {
          const context = new AudioContextClass()
          const source = context.createMediaStreamSource(stream)
          const analyser = context.createAnalyser()
          analyser.fftSize = 256
          source.connect(analyser)
          const buffer = new Uint8Array(analyser.frequencyBinCount)
          const timer = setInterval(() => {
            const current = recorderRef.current
            if (!current || current.state !== 'recording') return
            analyser.getByteTimeDomainData(buffer)
            let sum = 0
            for (let i = 0; i < buffer.length; i++) { const v = (buffer[i] - 128) / 128; sum += v * v }
            const rms = Math.sqrt(sum / buffer.length)
            const level = Math.min(1, Math.max(0.12, rms * 4))
            liveWaveRef.current = [...liveWaveRef.current.slice(-47), level]
            setLiveWave(liveWaveRef.current)
          }, 120)
          analyserRef.current = { context, analyser, timer }
        }
      } catch { /* l'analyse est optionnelle */ }
    } catch { notify?.(t('messaging.micDenied', 'Microphone refusé.'), 'error') }
  }

  const onFile = async (file: File, targetId?: number, viewOnce = false, caption?: string, scheduledFor: Date | null = null, asSticker = false, videoMeta?: { poster?: string; duration?: number; width?: number; height?: number }): Promise<boolean> => {
    const destinationId = targetId ?? activeId
    if (!destinationId) return false
    try {
      const up = await uploadMedia(file)
      const mime = file.type
      const type: ChatMessage['typeMessage'] = asSticker ? 'STICKER'
        : mime.startsWith('image/') ? 'IMAGE'
        : mime.startsWith('video/') ? 'VIDEO' : mime.startsWith('audio/') ? 'VOIX' : 'FICHIER'
      const canViewOnce = viewOnce && ['IMAGE', 'VIDEO', 'VOIX'].includes(type)
      await sendMessage(destinationId, asSticker ? '' : (caption?.trim() ? caption.trim() : file.name), {
        typeMessage: type,
        media: up['@id'],
        dureeVoix: type === 'VOIX' && videoMeta?.duration ? Math.round(videoMeta.duration) : undefined,
        payload: {
          mimeType: file.type, size: file.size, pages: up.pages ?? null,
          ...(canViewOnce ? { viewOnce: true } : {}), ...(asSticker ? { sticker: true } : {}),
          ...(videoMeta?.poster ? { poster: videoMeta.poster } : {}),
          ...(videoMeta?.duration ? { duration: videoMeta.duration } : {}),
          ...(videoMeta?.width ? { width: videoMeta.width } : {}),
          ...(videoMeta?.height ? { height: videoMeta.height } : {}),
        },
        planifiePour: scheduledFor,
      })
      return true
    } catch (err) {
      // Message réel du serveur (taille, quota, type…) plutôt qu’un générique :
      // l’utilisateur sait exactement pourquoi sa vidéo a été refusée.
      const resp = (err as { response?: { status?: number; data?: { detail?: string; error?: string; message?: string } } })?.response
      const data = resp?.data
      const detail = data?.detail || data?.error || data?.message
        || (resp?.status === 413 ? t('messaging.attachTooLarge', 'Fichier trop volumineux pour le serveur.') : '')
        || t('messaging.attachError', 'Pièce jointe refusée.')
      notify?.(detail, 'error')
      return false
    }
  }

  /** Sticker créé dans l’éditeur : envoi comme sticker, puis téléversement opportuniste vers Giphy. */
  const sendCreatedSticker = async (file: File) => {
    const ok = await onFile(file, undefined, false, undefined, null, true)
    if (ok) {
      void (async () => {
        try {
          const fd = new FormData()
          fd.append('file', file)
          fd.append('tags', 'medisecours, sticker')
          await fetch('/api/gifs', { method: 'POST', body: fd })
        } catch { /* la bibliothèque Giphy est un bonus, jamais bloquant */ }
      })()
      notify?.(t('messaging.sent', 'Message envoyé.'))
    }
  }

  const sendComposerItems = async (items: MediaSendItem[], caption: string, options: { viewOnce: boolean; scheduledFor: Date | null }): Promise<boolean> => {
    if (!activeId || items.length === 0) return false
    const isDocumentMode = items.every((item) => item.kind === 'document')
    // Miniature/durée garanties au moment de l’envoi, même si l’aperçu
    // n’a pas encore fini sa capture (WebM à durée infinie, envoi rapide…).
    const metaFor = async (item: MediaSendItem): Promise<VideoMeta> => {
      const meta: VideoMeta = { poster: item.poster, duration: item.duration, width: item.width, height: item.height }
      if (item.kind === 'video' && (!meta.poster || !meta.duration || !meta.width || !meta.height)) {
        const cap = await captureVideoMeta(item.file).catch((): VideoMeta => ({}))
        meta.poster = meta.poster ?? cap.poster
        meta.duration = meta.duration ?? cap.duration
        meta.width = meta.width ?? cap.width
        meta.height = meta.height ?? cap.height
      }
      return meta
    }
    // Album WhatsApp : images/vidéos/audios mélangés (>1) partent en UN seul
    // message galerie ; affiche, durée et dimensions sont enrichies au passage
    // pour que chaque vignette affiche ses badges (HD, durée) dès l’envoi.
    const isAlbumMode = !isDocumentMode && !options.viewOnce && items.length > 1
      && items.every((item) => item.kind === 'image' || item.kind === 'video' || item.kind === 'audio')
    if (isAlbumMode) {
      const enriched = await Promise.all(items.map(async (item) => {
        if (item.kind === 'video') {
          const meta = await metaFor(item)
          return { ...item, poster: meta.poster, duration: meta.duration, width: meta.width, height: meta.height }
        }
        if (item.kind === 'image' && (!item.width || !item.height)) {
          try {
            const bmp = await createImageBitmap(item.file)
            const dims = { width: bmp.width, height: bmp.height }
            bmp.close()
            return { ...item, ...dims }
          } catch { return item }
        }
        if (item.kind === 'audio' && !item.duration) {
          const objectUrl = URL.createObjectURL(item.file)
          try {
            const duration = await new Promise<number>((resolve, reject) => {
              const audio = new Audio()
              audio.preload = 'metadata'
              audio.onloadedmetadata = () => resolve(audio.duration)
              audio.onerror = () => reject(new Error('audio'))
              audio.src = objectUrl
            })
            return Number.isFinite(duration) && duration > 0 ? { ...item, duration } : item
          } catch { return item } finally { URL.revokeObjectURL(objectUrl) }
        }
        return item
      }))
      await sendGallery(activeId, enriched, caption, false, options.scheduledFor)
      return true
    }
    if (items.length === 1) {
      const it = items[0]
      return onFile(it.file, undefined, options.viewOnce, caption || undefined, options.scheduledFor, false, await metaFor(it))
    }
    for (const item of items) {
      const ok = await onFile(item.file, undefined, false, caption || undefined, options.scheduledFor, false, await metaFor(item))
      if (!ok) return false
    }
    return true
  }

  const autoResize = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return
    el.style.height = 'auto'
    const next = Math.min(el.scrollHeight, 120)
    el.style.height = `${next}px`
    el.style.overflowY = el.scrollHeight > 120 ? 'auto' : 'hidden'
  }, [])

  useEffect(() => { autoResize(textRef.current) }, [draft, autoResize])

  const scrollTo = useCallback((id: number) => {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  const runSearch = useCallback(async (q: string) => {
    if (!activeId || q.trim().length < 2) { setResults([]); setResultIdx(0); return }
    try {
      const items = await apiSearch(q.trim(), activeId)
      setResults(items); setResultIdx(0)
      if (items[0]) scrollTo(items[0].id)
    } catch { setResults([]) }
  }, [activeId, apiSearch, scrollTo])

  useEffect(() => {
    if (!chatSearchOpen) return
    const q = chatSearch.trim()
    if (q.length < 2) {
      const clear = setTimeout(() => { setResults([]); setResultIdx(0) }, 0)
      return () => clearTimeout(clear)
    }
    const timer = setTimeout(() => { void runSearch(q) }, 250)
    return () => clearTimeout(timer)
  }, [chatSearch, chatSearchOpen, runSearch])

  const lockedConversations = useMemo(
    () => conversations.filter((c) => (c as any).estVerrouillee && !(c as any).hiddenAt),
    [conversations],
  )
  const visible = conversations.filter((c) => {
    if ((c as any).hiddenAt) return false
    const lockedHidden = Boolean((c as any).estVerrouillee) && !unlockedIds.includes(c.id)
    if (showLocked) {
      if (!(c as any).estVerrouillee) return false
    } else if (lockedHidden) return false
    if (isArchived(c) !== showArchived) return false
    const q = search.trim().toLowerCase()
    if (q) {
      const p = peerOf(c, meId)
      if (!`${p?.prenom ?? ''} ${p?.nom ?? ''} ${c.contexteLabel ?? ''}`.toLowerCase().includes(q)) return false
    }
    if (filter === 'nonlues') return Number(c.nonLues ?? 0) > 0
    if (filter === 'favoris') return (c as any).estEpingle === true
    if (filter === 'groupes') return ['GROUPE', 'COMMUNAUTE', 'EQUIPE_SOINS'].includes(c.type ?? '') || (c.participants?.length ?? 0) > 2
    if (filter.startsWith('list:')) {
      const list = chatLists.find((l) => l.id === filter.slice(5))
      return Boolean(list?.conversationIds.includes(c.id))
    }
    return true
  })

  const grouped = useMemo(() => {
    const source = onlyImportant ? messages.filter((m) => importantIds.includes(m.id)) : messages
    return source.slice(Math.max(0, source.length - page * PAGE_SIZE))
  }, [messages, page, onlyImportant, importantIds])

  const activePeer = active ? peerOf(active, meId) : null
  const peerBlocked = Boolean(active && !activeIsGroup && activePeer?.id && blockedIds.includes(String(activePeer.id)))
  const activeLockedGate = Boolean(active?.estVerrouillee && activeId !== null && !unlockedIds.includes(activeId))
  const importantCount = useMemo(
    () => messages.filter((m) => importantIds.includes(m.id)).length,
    [messages, importantIds],
  )
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setOnlyImportant(false); setShowLocked(false) }, [activeId])

  const commonGroups = useMemo(() => {
    if (!active || activeIsGroup || !activePeer?.id) return []
    const peerId = String(activePeer.id)
    return conversations.filter((c) => c.id !== active.id
      && (['GROUPE', 'COMMUNAUTE', 'EQUIPE_SOINS'].includes(c.type ?? '') || (c.participants?.length ?? 0) > 2)
      && (c.participants ?? []).some((p) => String(p.id) === peerId))
  }, [active, activeIsGroup, activePeer, conversations])

  const pinnedMessages = useMemo(() => messages
    .filter((m) => Boolean(m.pineAt))
    .sort((a, b) => new Date(b.pineAt ?? 0).getTime() - new Date(a.pineAt ?? 0).getTime()), [messages])

  const systemText = (m: ChatMessage): string => {
    const p = (m.payload ?? {}) as Record<string, any>
    const names: string[] = Array.isArray(p.names) ? p.names : []
    switch (String(p.kind ?? '')) {
      case 'members_joined': {
        const joined = names.join(', ')
        if (String(p.adderId ?? '') === meId) {
          return names.length > 1
            ? t('messaging.system.joinedThanksPlural', '{{names}} ont rejoint le groupe grâce à  votre invitation.', { names: joined })
            : t('messaging.system.joinedThanksOne', '{{names}} ont rejoint le groupe grâce à  votre invitation.', { names: joined })
        }
        return m.contenu ?? ''
      }
      case 'member_joined':
        return t('messaging.system.memberJoinedLink', '{{name}} a rejoint le groupe grâce au lien.', { name: String(p.userName ?? '') })
      case 'member_removed':
        return String(p.byId ?? '') === meId
          ? t('messaging.system.youRemovedMember', 'Vous avez retiré {{name}} du groupe.', { name: String(p.userName ?? '') })
          : t('messaging.system.memberRemovedBy', '{{by}} a retiré {{name}} du groupe.', { by: String(p.byName ?? ''), name: String(p.userName ?? '') })
      case 'member_left':
        return String(p.userId ?? '') === meId
          ? t('messaging.system.youLeftGroup', 'Vous avez quitté le groupe.')
          : t('messaging.system.memberLeft', '{{name}} a quitté le groupe.', { name: String(p.userName ?? '') })
      case 'admin_promoted':
        return String(p.userId ?? '') === meId
          ? t('messaging.system.youPromotedAdmin', 'Vous êtes maintenant admin du groupe.')
          : t('messaging.system.memberPromoted', '{{name}} est maintenant admin du groupe.', { name: String(p.userName ?? '') })
      case 'admin_demoted':
        return String(p.userId ?? '') === meId
          ? t('messaging.system.youDemotedAdmin', 'Vous n’êtes plus admin du groupe.')
          : t('messaging.system.memberDemoted', '{{name}} n’est plus admin du groupe.', { name: String(p.userName ?? '') })
      case 'group_renamed':
        return String(p.byId ?? '') === meId
          ? t('messaging.system.youRenamedGroup', 'Vous avez changé le nom du groupe pour Â« {{name}} Â».', { name: String(p.newName ?? '') })
          : t('messaging.system.groupRenamed', '{{by}} a changé le nom du groupe pour Â« {{name}} Â».', { by: String(p.byName ?? ''), name: String(p.newName ?? '') })
      case 'group_description_changed':
        return String(p.byId ?? '') === meId
          ? t('messaging.system.youChangedDescription', 'Vous avez modifié la description du groupe.')
          : t('messaging.system.descriptionChanged', '{{by}} a modifié la description du groupe.', { by: String(p.byName ?? '') })
      case 'group_icon_changed':
        return String(p.byId ?? '') === meId
          ? t('messaging.system.youChangedIcon', 'Vous avez changé l’icône du groupe.')
          : t('messaging.system.iconChanged', '{{by}} a changé l’icône du groupe.', { by: String(p.byName ?? '') })
      case 'phone_changed':
        return String(p.userId ?? '') === meId
          ? t('messaging.system.youChangedNumber', 'Vous avez changé de numéro de téléphone.')
          : t('messaging.system.phoneChanged', '{{phone}} a changé de numéro de téléphone.', { phone: String(p.phone ?? '') })
      case 'ephemeral_changed': {
        if (!p.seconds) return t('messaging.system.ephemeralOff', 'Les messages éphéméres ont été désactivés.')
        const duration = p.seconds === 86400 ? t('messaging.ephemeral24h', '24 heures') : p.seconds === 604800 ? t('messaging.ephemeral7d', '7 jours') : t('messaging.ephemeral90d', '90 jours')
        const actor = `${m.expediteur?.prenom ?? ''} ${m.expediteur?.nom ?? ''}`.trim()
        return String(m.expediteur?.id ?? '') === meId
          ? t('messaging.system.youSetEphemeral', 'Vous avez réglé les messages éphéméres sur {{duration}}.', { duration })
          : t('messaging.system.ephemeralSet', '{{name}} a réglé les messages éphéméres sur {{duration}}.', { name: actor, duration })
      }
      default:
        return m.contenu ?? ''
    }
  }

  const MessageBubble = ({ m, showAvatar }: { m: ChatMessage; showAvatar?: boolean }) => {
    const mine = String(m.expediteur?.id) === meId || m.expediteur?.id === 'me'
    const deleted = m.supprimePourTousAt != null
    const poll = pollResults[m.id]
    const reactions = (m.reactionSummary ?? m.payload?.reactions) as Array<{ emoji: string; count: number }> | undefined
    const isPinned = Boolean(m.pineAt)
    const highlighted = results.some((r) => r.id === m.id)
    // Album multi-médias : un seul message `payload.gallery` (sans `media`
    // individuel) traité comme une bulle média pour les actions de gauche,
    // le chevron interne et le menu (télécharger/transférer/supprimer).
    const galleryItems: AlbumItem[] = Array.isArray(m.payload?.gallery) ? (m.payload.gallery as AlbumItem[]) : []
    const isAlbum = !deleted && !m.payload?.viewOnce && galleryItems.length > 0
    const albumShown = galleryItems.slice(0, galleryItems.length === 3 ? 3 : 4)
    const albumExtra = galleryItems.length - albumShown.length
    const isMediaBubble = !m.payload?.viewOnce && !deleted && ((Boolean(m.media) && ['IMAGE', 'VIDEO', 'VOIX'].includes(m.typeMessage)) || isAlbum)
    /** Clic sur une vignette d’album : la visionneuse galerie (agent visionneuse) écoute cet événement. */
    const openAlbumTile = (index: number) => {
      window.dispatchEvent(new CustomEvent('medisecours:open-gallery', { detail: { messageId: m.id, index } }))
    }
    /** Ligne horodatage/ticks, réutilisée sous la légende d’album ou en bas de bulle. */
    const renderMeta = (extraClass = '', albumIndex?: number) => (
      <div className={`${styles.bubbleMeta} ${extraClass}`}>
        {typeof albumIndex === 'number' && importantItems.includes(`${m.id}#${albumIndex}`) && (
          <span className={styles.itemStarMeta} data-item-star={albumIndex} title={t('messaging.gallery.itemImportant', 'Image importante')} aria-label={t('messaging.gallery.itemImportant', 'Image importante')}>
            <Star size={12} fill="#f5c518" color="#e3a008" />
          </span>
        )}
        {m.estModifie && <span style={{ fontSize: 9 }}>{t('messaging.edited', 'modifié')}</span>}
        {Boolean(m.payload?.viewOnce) && <span aria-hidden="true" title={t('messaging.viewOnce.singleView', 'Vue unique')} style={{ display: 'inline-flex', alignItems: 'center' }}><ViewOnceIcon size={14} /></span>}
        {m.statut === 'PLANIFIE' && m.planifiePour && <span title={t('messaging.schedule.plannedFor', 'Envoi prévu le {{date}}', { date: new Date(m.planifiePour).toLocaleString('fr-FR') })} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><Clock size={12} /> {new Date(m.planifiePour).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>}
        {m.statut === 'PLANIFIE' && (m.payload?.recurrence as { freq?: string } | undefined)?.freq && (
          <span title={t('messaging.schedule.repeat', 'Répéter')} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }} data-testid="recurrence-chip">
            <Repeat size={12} /> {(() => { const f = String((m.payload?.recurrence as { freq?: string })?.freq); return f === 'DAILY' ? t('messaging.schedule.daily', 'Tous les jours') : f === 'WEEKLY' ? t('messaging.schedule.weekly', 'Chaque semaine') : t('messaging.schedule.monthly', 'Chaque mois') })()}
          </span>
        )}
        <span>{fmtTime(m.createdAt)}</span>
        {mine && !deleted && m.statut !== 'PLANIFIE' && (m._sending ? <Clock size={13} className={styles.tick} /> : m.statut === 'ENVOYE' ? <Check size={14} className={styles.tick} /> : m.statut === 'LIVRE' ? <CheckCheck size={14} className={styles.tick} /> : <CheckCheck size={14} className={styles.tickSeen} />)}
      </div>
    )
    const senderParticipant = active?.participants?.find((p) => String(p.id) === String(m.expediteur?.id ?? ''))
    const senderName = `${senderParticipant?.prenom ?? m.expediteur?.prenom ?? ''} ${senderParticipant?.nom ?? m.expediteur?.nom ?? ''}`.trim()
    const senderPhone = displayPhone(senderParticipant?.telephone ?? m.expediteur?.telephone)
    const parent = m.messageParent
    const parentIsMe = Boolean(parent?.expediteurId && String(parent.expediteurId) === meId)
    const parentName = parentIsMe ? t('messaging.you', 'Vous') : String(parent?.expediteur ?? '')
    const parentColor = parentIsMe ? '#00a884' : senderColor(String(parent?.expediteurId ?? parentName))
    const parentLabel = activeIsGroup && !parentIsMe && parentName ? `~ ${parentName}` : parentName
    const scrollToParent = () => {
      if (!parent?.id) return
      document.getElementById(`msg-${parent.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }

    useEffect(() => {
      if (m.typeMessage !== 'SONDAGE') return
      if (!pollResults[m.id]) void resultsPoll(m.id).then((r) => setPollResults((v) => ({ ...v, [m.id]: r }))).catch(() => {})
      if (!voterLists[m.id]) void votersPoll(m.id).then((r) => setVoterLists((v) => ({ ...v, [m.id]: r }))).catch(() => {})
    }, [m.id, m.typeMessage])

    if (m.typeMessage === 'SYSTEME') {
      const p = (m.payload ?? {}) as Record<string, any>
      if (p.kind === 'group_created') {
        const isMine = String(p.creatorId ?? '') === meId
        const memberTotal = Number(p.memberCount ?? active?.participants?.length ?? 0)
        const createdLabel = fmtDay(m.createdAt)
        return (
          <div id={`msg-${m.id}`} className={styles.groupCardWrap}>
            <div className={styles.groupCard}>
              {active?.groupIcon ? (
                <img src={resolveImgPath(active.groupIcon) ?? active.groupIcon} alt="" className={styles.groupCardAvatarImg} />
              ) : (
                <span className={styles.groupCardAvatar}><Camera size={52} strokeWidth={1.5} /></span>
              )}
              <h3 className={styles.groupCardTitle}>
                {isMine ? t('messaging.system.youCreatedGroup', 'Vous avez créé ce groupe') : t('messaging.system.userCreatedGroup', '{{name}} a créé ce groupe', { name: String(p.creatorName ?? '') })}
              </h3>
              <p className={styles.groupCardSub}>
                {t('messaging.system.groupCreatedSub', '{{members}} membres Â· {{contacts}} contacts Â· Créé le {{date}}', { members: memberTotal, contacts: Math.max(0, memberTotal - 1), date: createdLabel })}
              </p>
              {active?.groupDescription ? (
                <p className={styles.groupCardDesc}>{active.groupDescription}</p>
              ) : isMine || active?.myRole === 'MODERATEUR' ? (
                <button type="button" className={styles.groupCardDescLink} onClick={() => { setGroupPanelSheet('editDesc'); setGroupInfoOpen(true) }}>
                  {t('messaging.system.addDescription', 'Ajouter une description…')}
                </button>
              ) : null}
              <button type="button" className={styles.groupCardBtn} onClick={() => { setGroupPanelSheet('addMembers'); setGroupInfoOpen(true) }}>
                <UserPlus size={18} /> {t('messaging.system.addMembers', 'Ajouter des membres')}
              </button>
              <button type="button" className={styles.groupCardBtn} onClick={() => { setGroupPanelSheet('emailInvite'); setGroupInfoOpen(true) }}>
                <Mail size={18} /> {t('messaging.system.inviteByEmail', 'Inviter par e-mail')}
              </button>
              <button type="button" className={styles.groupCardBtn} onClick={() => { setGroupPanelSheet('tag'); setGroupInfoOpen(true) }}>
                <Tag size={18} /> {t('messaging.system.addMyTag', 'Ajouter votre étiquette de membre')}
              </button>
            </div>
          </div>
        )
      }
      return (
        <div id={`msg-${m.id}`} className={`${styles.bubbleRow} ${styles.systemRow}`}>
          <div className={`${styles.bubble} ${styles.system}`}>{systemText(m)}</div>
        </div>
      )
    }

    return (
      <div id={`msg-${m.id}`} className={`${styles.bubbleRow} ${mine ? styles.out : styles.in}`}>
        {activeIsGroup && !mine && (
          <span className={styles.bubbleAvatar}>
            {showAvatar && (
              <button type="button" className={styles.bubbleAvatarBtn}
                title={t('messaging.message', 'Message')}
                onClick={() => void openContactChat(senderParticipant ?? m.expediteur)}>
                <UserAvatar user={(senderParticipant ?? m.expediteur) as any} size={28} />
              </button>
            )}
          </span>
        )}
        <div className={`${styles.bubble} ${mine ? styles.out : styles.in} ${deleted ? styles.deleted : ''} ${highlighted ? styles.accent : ''} ${isPinned ? styles.pinned : ''} ${importantIds.includes(m.id) ? styles.important : ''} ${isAlbum ? styles.bubbleGallery : ''} ${m.typeMessage === 'SONDAGE' ? styles.bubblePoll : ''} ${((m.typeMessage === 'IMAGE' && m.media && !m.payload?.gallery) || (m.typeMessage === 'VIDEO' && m.media)) && !m.payload?.viewOnce ? styles.bubbleMedia : ''}`}
          onDoubleClick={() => setReplyTo(m)}>

          {(reactionFor === m.id || (isMediaBubble && menuId === m.id)) && (
            <div className={styles.quickReactions} style={{ right: mine ? 0 : 'auto', left: mine ? 'auto' : 0, top: menuId === m.id && reactionFor !== m.id ? '-14px' : undefined }}>
              {QUICK_REACTIONS.map((e) => <button key={e} onClick={() => { fireReaction(m.id, e); setReactionFor(null); setMenuId(null) }}>{e}</button>)}
              <button title={t('messaging.moreReactions', 'Plus')} onClick={() => { setPicker({ mode: 'reaction', messageId: m.id }); setReactionFor(null); setMenuId(null) }}><Plus size={16} /></button>
            </div>
          )}

          {menuId === m.id && (
            <div className={styles.contextMenu} style={{ right: mine ? 0 : 'auto', left: mine ? 'auto' : 0 }}>
              <MenuItem icon={<Info size={17} />} label={t('messaging.info', 'Infos du message')} highlight={isMediaBubble} onClick={() => { setInfoMessage(m); setMenuId(null) }} />
              <MenuItem icon={<ArrowLeft size={17} />} label={t('messaging.reply', 'Répondre')} onClick={() => { setReplyTo(m); setMenuId(null) }} />
              {!isMediaBubble && <MenuItem icon={<Copy size={17} />} label={t('messaging.copy', 'Copier')} onClick={() => { void navigator.clipboard?.writeText(m.contenu ?? ''); setMenuId(null) }} />}
              <MenuItem icon={<Smile size={17} />} label={t('messaging.react', 'Réagir')} onClick={() => { setReactionFor(m.id); setMenuId(null) }} />
              {isMediaBubble ? (
                <>
                  {!m.payload?.viewOnce && messageItems(m).length > 0 && (
                    <MenuItem icon={<Download size={17} />} label={messageItems(m).length > 1 ? t('messaging.downloadAll', 'Tout télécharger') : t('messaging.download', 'Télécharger')} onClick={() => {
                      void downloadMessage(m).catch(() => notify?.(t('messaging.downloadError', 'Téléchargement impossible.'), 'error'))
                      setMenuId(null)
                    }} />
                  )}
                  {!m.payload?.viewOnce && <MenuItem icon={<WhatsAppForwardIcon size={15} />} label={t('messaging.forward', 'Transférer')} onClick={() => { setForwardFor(m); setMenuId(null) }} />}
                </>
              ) : (
                <>
                  {!m.payload?.viewOnce && <MenuItem icon={<WhatsAppForwardIcon size={15} />} label={t('messaging.forward', 'Transférer')} onClick={() => { setForwardFor(m); setMenuId(null) }} />}
                  {!m.payload?.viewOnce && messageItems(m).length > 0 && (
                    <MenuItem icon={<Download size={17} />} label={messageItems(m).length > 1 ? t('messaging.downloadAll', 'Tout télécharger') : t('messaging.download', 'Télécharger')} onClick={() => {
                      void downloadMessage(m).catch(() => notify?.(t('messaging.downloadError', 'Téléchargement impossible.'), 'error'))
                      setMenuId(null)
                    }} />
                  )}
                </>
              )}
              <MenuItem icon={<Pin size={17} />} label={isPinned ? t('messaging.unpin', 'Désépingler') : t('messaging.pin', 'Épingler')} onClick={() => {
                if (isPinned) void unpinMessage(m.id).catch(() => notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error'))
                else setPinFor(m.id)
                setMenuId(null)
              }} />
              {!isMediaBubble && <div className={styles.menuSep} />}
              <MenuItem icon={<Star size={17} />} label={importantIds.includes(m.id) ? t('messaging.unimportant', 'Retirer l’importance') : t('messaging.important', 'Marquer comme important')} onClick={() => { toggleImportant(m.id); setMenuId(null) }} />
              {!isMediaBubble && <MenuItem icon={<Star size={17} />} label={t('messaging.markAllImportant', 'Tout marquer comme important')} onClick={() => {
                setImportantIds(messages.map((x) => x.id))
                try { localStorage.setItem('ms-important-messages', JSON.stringify(messages.map((x) => x.id))) } catch { /* stockage indisponible */ }
                notify?.(t('messaging.allMarkedImportant', 'Tous les messages sont marqués comme importants.'))
                setMenuId(null)
              }} />}
              {!isMediaBubble && <MenuItem icon={<Flag size={17} />} label={t('messaging.report', 'Signaler')} onClick={() => { setReportFor(m.id); setMenuId(null) }} />}
              <div className={styles.menuSep} />
              {!isMediaBubble && mine && m.statut === 'PLANIFIE' && <MenuItem icon={<Clock size={17} color="#b42318" />} label={t('messaging.schedule.cancelScheduled', 'Annuler l’envoi planifié')} onClick={async () => {
                try { await api.post(`/api/messages/${m.id}/schedule/cancel`); notify?.(t('messaging.schedule.cancelled', 'Envoi planifié annulé.')); void refresh() }
                catch (e: any) { notify?.(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.'), 'error') }
                setMenuId(null)
              }} />}
              {!isMediaBubble && mine && m.statut === 'PLANIFIE' && Boolean((m.payload?.recurrence as { seriesId?: string } | undefined)?.seriesId) && <MenuItem icon={<Repeat size={17} color="#b42318" />} label={t('messaging.schedule.cancelSeries', 'Annuler la série')} onClick={async () => {
                try { const r = await api.post(`/api/messages/${m.id}/schedule/cancel?series=1`); notify?.(t('messaging.schedule.seriesCancelled', 'Série de diffusions annulée ({{count}}).', { count: r.data?.cancelled ?? 0 })); void refresh() }
                catch (e: any) { notify?.(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.'), 'error') }
                setMenuId(null)
              }} />}
              {isMediaBubble ? (
                <MenuItem icon={<Trash2 size={17} />} label={t('messaging.delete', 'Supprimer')} onClick={async () => {
                  if (mine && !deleted) {
                    try { await remove(m.id, 'pour_tous'); notify?.(t('messaging.deletedForEveryone', 'Message supprimé pour tout le monde.')) }
                    catch (e: any) { notify?.(e?.response?.data?.detail ?? t('messaging.error'), 'error') }
                  } else {
                    void remove(m.id, 'pour_moi')
                  }
                  setMenuId(null)
                }} />
              ) : (
                <>
                  <MenuItem icon={<Trash2 size={17} />} label={t('messaging.deleteForMe', 'Supprimer pour moi')} onClick={() => { void remove(m.id, 'pour_moi'); setMenuId(null) }} />
                  {mine && !deleted && <MenuItem icon={<Trash2 size={17} color="#b42318" />} label={t('messaging.deleteForEveryone', 'Supprimer pour tout le monde')} onClick={async () => {
                    try { await remove(m.id, 'pour_tous'); notify?.(t('messaging.deletedForEveryone', 'Message supprimé pour tout le monde.')) }
                    catch (e: any) { notify?.(e?.response?.data?.detail ?? t('messaging.error'), 'error') }
                    setMenuId(null)
                  }} />}
                </>
              )}
            </div>
          )}

          {activeIsGroup && !mine && showAvatar && (
            <span className={styles.senderNameRow}>
              <button type="button" className={styles.senderNameBtn} style={{ color: senderColor(String(m.expediteur?.id ?? senderName)) }}
                onClick={() => void openMemberProfile(senderParticipant ?? m.expediteur)}>
                ~ {senderName || t('messaging.unknown', 'Inconnu')}
              </button>
              {senderPhone && <span className={styles.senderPhone}>{senderPhone}</span>}
            </span>
          )}
          {m.messageParent && (
            <div className={styles.quoteBox} style={{ borderLeftColor: parentColor }} onClick={scrollToParent} title={t('messaging.jumpToOriginal', 'Aller au message original')}>
              <span className={styles.quoteHead}>
                <strong className={styles.quoteAuthor} style={{ color: parentColor }}>{parentLabel}</strong>
                {activeIsGroup && !parentIsMe && parent?.telephone && <span className={styles.quotePhone}>{displayPhone(parent.telephone)}</span>}
              </span>
              <span className={styles.quoteBody}>
                {m.messageParent.replyTarget?.thumb && (
                  <img src={m.messageParent.replyTarget.thumb} alt="" className={styles.quoteThumb} draggable={false} />
                )}
                <span className={styles.quoteText}>{m.messageParent.replyTarget ? (m.messageParent.replyTarget.kind === 'video' ? t('messaging.replyVideo', 'Vidéo') : m.messageParent.replyTarget.kind === 'audio' ? t('messaging.replyVoice', 'Message vocal') : t('messaging.replyPhoto', 'Photo')) : m.messageParent.contenu}</span>
              </span>
            </div>
          )}

          {isAlbum && (
            <div className={styles.albumWrap} data-album-count={galleryItems.length}>
              <div className={`${styles.albumGrid} ${galleryItems.length === 2 ? styles.albumCount2 : galleryItems.length === 3 ? styles.albumCount3 : galleryItems.length === 4 ? styles.albumCount4 : galleryItems.length >= 5 ? styles.albumCount5 : styles.albumCount1}`}>
                {albumShown.map((im, i) => {
                  const kind = albumItemKind(im)
                  const isMore = albumExtra > 0 && i === albumShown.length - 1
                  const dur = fmtAlbumDuration(im.duration)
                  const isHd = kind === 'video'
                    ? (im.width ?? 0) >= 720 && (im.height ?? 0) >= 720
                    : kind === 'image' && Math.max(im.width ?? 0, im.height ?? 0) >= 1920
                  return (
                    <button
                      key={i}
                      type="button"
                      className={styles.albumTile}
                      data-album-index={i}
                      data-album-kind={kind}
                      title={im.name ?? undefined}
                      aria-label={im.name ?? ''}
                      onClick={(e) => { e.stopPropagation(); openAlbumTile(i) }}
                    >
                      {kind === 'audio' ? (
                        <span className={styles.albumAudioTile}><Headphones size={26} strokeWidth={2.2} /></span>
                      ) : kind === 'video' ? (
                        im.poster
                          ? <img src={im.poster} alt="" draggable={false} />
                          : <video src={String(im.url ?? '')} muted playsInline preload="metadata" />
                      ) : (
                        <img src={String(im.url ?? '')} alt="" draggable={false} style={albumEditStyle(im.edit)} />
                      )}
                      {(isHd || dur) && (
                        <span className={styles.albumDurBadge}>
                          {isHd && <span className={styles.albumHdBadge}>HD</span>}
                          {dur && <span>{dur}</span>}
                        </span>
                      )}
                      {isMore && <span className={styles.albumMore} data-album-more={`+${albumExtra}`}>+{albumExtra}</span>}
                    </button>
                  )
                })}
              </div>
              <div className={styles.albumCaptionRow}>
                {m.contenu && <div className={`${styles.bubbleText} ${styles.albumCaption}`}><MentionText text={m.contenu} mentions={[]} query={chatSearchOpen ? chatSearch : ''} format /></div>}
                {renderMeta(styles.albumMeta, galleryItems.findIndex((_, idx) => importantItems.includes(`${m.id}#${idx}`)) >= 0 ? galleryItems.findIndex((_, idx) => importantItems.includes(`${m.id}#${idx}`)) : undefined)}
              </div>
            </div>
          )}
          {['IMAGE', 'VIDEO', 'VOIX'].includes(m.typeMessage) && Boolean(m.payload?.viewOnce) && (
            <ViewOnceMedia
              message={m}
              mine={mine}
              onOpen={(msg) => setViewOnceOpen({ message: msg, nonce: Date.now() })}
            />
          )}
          {!(m.payload?.viewOnce) && !isAlbum && m.typeMessage === 'IMAGE' && m.media && <img src={mediaUrl(m)} alt="" className={styles.mediaImg} onClick={() => setGalleryOpen({ messageId: m.id, index: 0, nonce: Date.now() })} />}
          {!(m.payload?.viewOnce) && !isAlbum && m.typeMessage === 'VIDEO' && m.media && (
            <VideoPlayer
              src={mediaUrl(m)}
              fit="cover"
              poster={typeof m.payload?.poster === 'string' ? m.payload.poster : undefined}
              durationHint={typeof m.payload?.duration === 'number' ? m.payload.duration : undefined}
              hdHint={((m.payload?.width as number | undefined) ?? 0) >= 720 && ((m.payload?.height as number | undefined) ?? 0) >= 720}
              ratioHint={typeof m.payload?.width === 'number' && typeof m.payload?.height === 'number' ? `${m.payload.width} / ${m.payload.height}` : undefined}
            />
          )}
          {!(m.payload?.viewOnce) && (m.typeMessage === 'IMAGE' || m.typeMessage === 'VIDEO') && m.media && m.contenu && m.contenu !== m.media.originalName && (
            <div className={styles.bubbleText} style={{ marginTop: 2 }}><MentionText text={m.contenu} mentions={[]} query={chatSearchOpen ? chatSearch : ''} format /></div>
          )}
          {!(m.payload?.viewOnce) && m.typeMessage === 'VOIX' && m.media && <VoicePlayer src={mediaUrl(m)} duration={m.dureeVoix} bars={(m.payload?.wave as number[]) ?? undefined} />}
          {m.typeMessage === 'FICHIER' && m.media && (
            <DocumentCard message={m} onOpen={() => setPreviewDoc({
              url: mediaUrl(m), name: m.media?.originalName ?? m.contenu ?? t('messaging.document', 'Document'),
              mimeType: m.media?.mimeType ?? undefined, size: m.media?.size ?? undefined, message: m,
            })} />
          )}
          {m.typeMessage === 'LOCALISATION' && m.payload && (() => {
            const lat = Number(m.payload.latitude)
            const lng = Number(m.payload.longitude)
            return (
              <div className={styles.locationCard} style={{ padding: 0, overflow: 'hidden' }}>
                <LocationMap latitude={lat} longitude={lng} label={String(m.payload.label ?? 'Position partagée')} height={170} />
                <div style={{ padding: '9px 11px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13, color: '#111b21' }}><MapPin size={15} color="#00a884" /> {String(m.payload.label ?? 'Position')}</div>
                  <a href={googleMapsUrl(lat, lng)} target="_blank" rel="noreferrer" style={{ display: 'inline-block', fontSize: 11.5, color: '#00a884', fontWeight: 600, marginTop: 3 }}>
                    {t('messaging.openInMaps', 'Ouvrir dans Google Maps')}
                  </a>
                </div>
              </div>
            )
          })()}
          {m.typeMessage === 'CONTACT' && m.payload && (
            <div className={styles.contactCard} style={{ minWidth: 250 }}>
              <div className={styles.contactCardHead} style={{ paddingBottom: 12 }}>
                <UserAvatar user={{ prenom: String(m.payload.prenom ?? ''), nom: String(m.payload.nom ?? ''), photoProfil: m.payload.photoProfil }} size={56} />
                <div style={{ fontWeight: 700, fontSize: 15, color: '#111b21' }}>{String(m.payload.prenom ?? '')} {String(m.payload.nom ?? '')}</div>
              </div>
              <div className={styles.contactCardActions}>
                <button onClick={() => void openContactChat(m.payload)}>{t('messaging.message', 'Message')}</button>
                <button title={t('messaging.forward', 'Transférer')} onClick={() => { setForwardFor(m); setMenuId(null) }}><WhatsAppForwardIcon size={18} /></button>
              </div>
            </div>
          )}
          {m.typeMessage === 'SONDAGE' && m.payload && (() => {
            const multiple = !!m.payload.multiple
            const mine: number[] = poll?.myOptions ?? (poll?.myOption !== null && poll?.myOption !== undefined ? [poll.myOption] : [])
            const byIndex = new Map<number, any[]>()
            for (const o of (voterLists[m.id]?.options ?? [])) byIndex.set(o.index, o.voters ?? [])
            return (
              <div style={{ width: '100%' }}>
                <strong style={{ fontSize: 15, color: '#111b21', display: 'block', marginBottom: 4 }}>
                  <MentionText text={String(m.payload.question ?? '')} mentions={[]} query={chatSearchOpen ? chatSearch : ''} />
                </strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#667781', fontSize: 12, marginBottom: 12 }}>
                  <Eye size={14} /> {multiple ? t('messaging.selectSeveral', 'Sélectionnez une ou plusieurs options') : t('messaging.selectOne', 'Sélectionnez une option')}
                </div>
                {(poll?.options ?? (m.payload.options as any[]) ?? []).map((o: any, i: number) => {
                  const pct = o.percentage ?? 0
                  const voters = byIndex.get(i) ?? []
                  const voted = mine.includes(i)
                  return (
                    <div key={i} style={{ marginBottom: 12 }}>
                      <button className={styles.pollOption} onClick={async () => {
                        try {
                          // Le serveur bascule l’option : en mode multiple, re-cliquer la retire.
                          const r = await votePoll(m.id, i)
                          setPollResults((v) => ({ ...v, [m.id]: r }))
                          if (pollVotersFor === m.id) {
                            const vl = await votersPoll(m.id)
                            setVoterLists((v) => ({ ...v, [m.id]: vl }))
                          }
                        } catch (e: any) { notify?.(e?.response?.data?.detail ?? t('messaging.error'), 'error') }
                      }} style={{ border: 'none', background: 'transparent', padding: 0, display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
                        <span style={{ width: 18, height: 18, borderRadius: '50%', border: `2px solid ${voted ? '#00a884' : '#8696a0'}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {voted && <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#00a884' }} />}
                        </span>
                        <span style={{ flex: 1, textAlign: 'left', fontSize: 13.5, color: '#111b21' }}>{o.label}</span>
                        <span style={{ display: 'flex', alignItems: 'center' }}>
                          {voters.slice(0, 3).map((v: any, k: number) => v.photoProfil
                            ? <img key={k} src={resolveImgPath(v.photoProfil)} alt={v.nom} title={v.nom} style={{ width: 22, height: 22, borderRadius: '50%', objectFit: 'cover', border: '2px solid #fff', marginLeft: -6 }} />
                            : <span key={k} title={v.nom} style={{ width: 22, height: 22, borderRadius: '50%', background: '#d9fdd3', color: '#00a884', fontSize: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginLeft: -6 }}>{v.nom?.[0] ?? '?'}</span>)}
                          {voters.length > 0 && <strong style={{ marginLeft: 6, fontSize: 13, color: '#111b21' }}>{voters.length}</strong>}
                        </span>
                      </button>
                      <div style={{ height: 6, borderRadius: 3, background: '#e9edef', overflow: 'hidden', margin: '5px 0 0 28px' }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: '#00a884', borderRadius: 3, transition: 'width .25s' }} />
                      </div>
                    </div>
                  )
                })}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 2 }}>
                  <small style={{ color: '#667781' }}>{fmtTime(m.createdAt)}</small>
                </div>
                <button onClick={async () => {
                  setPollVotersFor(pollVotersFor === m.id ? null : m.id)
                  try { const r = await votersPoll(m.id); setVoterLists((v) => ({ ...v, [m.id]: r })) }
                  catch { /* silencieux */ }
                }} style={{ display: 'block', width: '100%', border: 'none', borderTop: '1px solid #e9edef', background: 'transparent', color: '#00a884', fontWeight: 600, fontSize: 13, cursor: 'pointer', padding: '8px 0 2px', marginTop: 6 }}>
                  {t('messaging.viewVotes', 'Voir les votes')}
                </button>
                {pollVotersFor === m.id && (voterLists[m.id]?.options ?? []).map((o: any) => (
                  <div key={o.index} style={{ marginTop: 6, padding: '6px 8px', background: '#f7f8fa', borderRadius: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#111b21' }}>{o.label} ({o.voters.length})</div>
                    <div style={{ fontSize: 11.5, color: '#54656f', marginTop: 2 }}>
                      {o.voters.length ? o.voters.map((v: any) => v.nom).join(', ') : t('messaging.noVotes', 'Aucun vote')}
                    </div>
                  </div>
                ))}
              </div>
            )
          })()}
          {m.typeMessage === 'INTERACTIF' && m.payload?.kind === 'event' && <EventMessageCard payload={m.payload as Record<string, any>} notify={notify} />}
          {m.typeMessage === 'APPEL' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 180 }}>
              {String(m.payload?.statut ?? '') === 'MANQUE'
                ? <WhatsAppPhoneMissedIcon size={17} />
                : m.payload?.kind === 'VIDEO' ? <WhatsAppVideoIcon size={18} color="#00a884" /> : <WhatsAppPhoneIcon size={17} color="#00a884" />}
              <span>
                <strong style={{ fontSize: 13 }}>{m.contenu}</strong>
                {Number(m.payload?.duree ?? 0) > 0 && <small style={{ display: 'block', color: '#667781' }}>{Math.floor(Number(m.payload.duree) / 60)}:{String(Number(m.payload.duree) % 60).padStart(2, '0')}</small>}
              </span>
              {m.payload?.roomName && (
                <a href={`/visio?room=${encodeURIComponent(String(m.payload.roomName))}&conv=${activeId ?? ''}`} target="_blank" rel="noreferrer"
                  style={{ color: '#00a884', fontSize: 12, fontWeight: 600, textDecoration: 'none' }}>{t('messaging.rejoinCall', 'Rejoindre')}</a>
              )}
            </div>
          )}
          {m.typeMessage === 'INTERACTIF' && m.payload?.kind === 'call' && (
            <div style={{ minWidth: 220 }}>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, color: '#111b21' }}>
                {m.payload?.callKind === 'AUDIO' ? <WhatsAppPhoneIcon size={16} color="#00a884" /> : <WhatsAppVideoIcon size={17} color="#00a884" />}
                {t('messaging.callLinkMessage', 'Rejoignez l’appel')}
              </strong>
              {m.payload?.organizer && <span style={{ display: 'block', fontSize: 11.5, color: '#667781', marginTop: 2 }}>{t('messaging.eventOrganizer', 'Organisé par')} {String((m.payload.organizer as any).displayName ?? '')}</span>}
              <a href={String(m.payload?.url ?? '#')} target="_blank" rel="noreferrer" style={{ display: 'block', color: '#00a884', fontSize: 11.5, wordBreak: 'break-all', marginTop: 4 }}>{String(m.payload?.url ?? '')}</a>
              {m.payload?.approvalRequired && <span style={{ display: 'block', fontSize: 11, color: '#b45309', marginTop: 4 }}>{t('messaging.approvalTitle', 'Approbation requise pour participer')}</span>}
            </div>
          )}
          {(m.payload?.gifUrl || m.payload?.stickerUrl) && (
            <img src={String(m.payload.gifUrl ?? m.payload.stickerUrl)} alt={String(m.contenu ?? 'sticker')} style={{ width: 180, height: 180, objectFit: 'cover', borderRadius: 6 }} />
          )}
          {m.typeMessage === 'STICKER' && m.media && <img src={mediaUrl(m)} alt="sticker" style={{ width: 112, height: 112, objectFit: 'contain' }} />}

          {!deleted && !['IMAGE','VIDEO','VOIX','STICKER','FICHIER','LOCALISATION','CONTACT','SONDAGE','INTERACTIF','APPEL'].includes(m.typeMessage) && (m.contenu ?? '') !== '' && (
            <div style={{ position: 'relative' }}>
              {(m.contenu ?? '').length > 420 && (
                <button className={styles.expandChevron}
                  title={expandedBubbles.includes(m.id) ? t('messaging.showLess', 'Réduire') : t('messaging.seeMore', 'Voir plus')}
                  onClick={() => setExpandedBubbles((s) => s.includes(m.id) ? s.filter((x) => x !== m.id) : [...s, m.id])}>
                  <ChevronDown size={16} style={{ transform: expandedBubbles.includes(m.id) ? 'rotate(180deg)' : undefined }} />
                </button>
              )}
              <ExpandableText text={m.contenu ?? ''} mentions={mentionNames}
                detectMentions={!!m.payload?.mentions || !!m.payload?.mentionAll}
                query={chatSearchOpen ? chatSearch : ''}
                expanded={expandedBubbles.includes(m.id)} limit={textLimits[m.id]}
                onMore={(next) => setTextLimits((s) => ({ ...s, [m.id]: next }))}
                format
                className={styles.bubbleText} />
            </div>
          )}
          {deleted && <div style={{ display: 'flex', alignItems: 'center', gap: 6 }} className={styles.bubbleText}><Trash2 size={13} /> {t('messaging.deletedMessage', 'Message supprimé')}</div>}

          {/* Album : horodatage déjà rendu sur la ligne de la légende ci-dessus. */}
          {!isAlbum && renderMeta()}

          {selectMode && (
            <button onClick={() => toggleSelected(m.id)} style={{ position: 'absolute', top: 6, right: mine ? -26 : -26, zIndex: 8, width: 20, height: 20, borderRadius: 4, border: `2px solid ${selectedMsgs.includes(m.id) ? '#00a884' : '#8696a0'}`, background: selectedMsgs.includes(m.id) ? '#00a884' : '#fff', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              {selectedMsgs.includes(m.id) && <Check size={13} />}
            </button>
          )}
          {floating?.id === m.id && <span className={styles.floatingReaction}>{floating.emoji}</span>}
          {reactions && reactions.length > 0 && (
            <div className={styles.reactionsSummary}>{reactions.map((r, i) => <span key={i} className={styles.reactionBadge}>{r.emoji} {r.count}</span>)}</div>
          )}

          {isMediaBubble && (
            <div className={`${styles.mediaLeftActions} ${mine ? styles.mediaLeftOut : styles.mediaLeftIn}`}>
              <button
                type="button"
                className={styles.mediaReactBtn}
                title={t('messaging.react', 'Réagir')}
                aria-label={t('messaging.react', 'Réagir')}
                data-open={reactionFor === m.id ? 'true' : undefined}
                onClick={() => setReactionFor(reactionFor === m.id ? null : m.id)}
              ><Smile size={15} strokeWidth={1.8} /></button>
              <button
                type="button"
                className={styles.mediaForwardBtn}
                title={t('messaging.forward', 'Transférer')}
                aria-label={t('messaging.forward', 'Transférer')}
                onClick={() => setForwardFor(m)}
              ><WhatsAppForwardIcon size={15} /></button>
            </div>
          )}

          <div className={`${styles.messageActions} ${mine ? styles.messageActionsOut : styles.messageActionsIn} ${isMediaBubble ? styles.messageActionsMedia : ''}`}
            data-open={reactionFor === m.id || menuId === m.id ? 'true' : undefined}>
            {!isMediaBubble && (
              <button title={t('messaging.react', 'Réagir')}
                onClick={() => setReactionFor(reactionFor === m.id ? null : m.id)}><Smile size={14} /></button>
            )}
            <button title={t('messaging.more', 'Plus')} onClick={() => setMenuId(menuId === m.id ? null : m.id)}>{isMediaBubble ? <ChevronDown size={15} /> : <MoreVertical size={14} />}</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.shell}>
      <aside className={`${styles.railPane} ${mobileChat ? styles.mobileHidden : ''}`}>
        <div className={styles.railTop}>
          <button className={`${styles.railBtn} ${styles.railBtnActive} ${styles.railBrand}`} title={t('messaging.chats', 'Discussions')} onClick={() => { setShowCalls(false); setActiveId(null) }}>
            <WhatsAppChatIcon size={24} className={styles.railBrandIcon} />
            {(unreadTotal > 0 || filterCounts.nonlues > 0) && <span className={styles.railBadge}>{unreadTotal || filterCounts.nonlues}</span>}
          </button>
          <button className={styles.railBtn} title={t('messaging.calls', 'Appels')} onClick={() => setShowCalls(true)}>
            <Phone size={21} />
            {filterCounts.appelsManques > 0 && <span className={styles.railBadge}>{filterCounts.appelsManques}</span>}
          </button>
          <Link href={notificationsHref} className={styles.railBtn} title={t('messaging.notifications', 'Notifications')}>
            <Bell size={21} />
            {notifUnread > 0 && <span className={styles.railBadge}>{notifUnread}</span>}
          </Link>
          <button className={styles.railBtn} title={t('messaging.groups', 'Groupes')} onClick={() => setFilter('groupes')}>
            <UsersRound size={21} />
            {filterCounts.groupes > 0 && <span className={styles.railBadge}>{filterCounts.groupes}</span>}
          </button>
        </div>
        <div className={styles.railBottom}>
          <button className={styles.railBtn} title={t('messaging.mediaLibrary', 'Médias')} onClick={() => { setMediaForConversationId(null); setMediaOpen(true) }}>
            <ImageIcon size={21} />
            {(mediaCounts.medias + mediaCounts.documents + mediaCounts.links) > 0 && (
              <span className={styles.railBadge}>{mediaCounts.medias + mediaCounts.documents + mediaCounts.links}</span>
            )}
          </button>
          <Link href={profileHref} className={styles.railBtn} title={t('messaging.profile', 'Mon profil')}>
            <UserAvatar user={user} size={40} className={styles.railAvatar} />
            <span className={styles.railDot} />
          </Link>
        </div>
      </aside>

      {showCalls ? (
        <CallsWorkspace role={role} onClose={() => setShowCalls(false)} notify={notify}
          onOpenConversation={(id) => { setActiveId(id); setShowCalls(false); setMobileChat(true) }} />
      ) : (
        <>
      <aside className={`${styles.listPane} ${mobileChat ? styles.mobileHidden : ''}`}>
        {showArchived ? (
          <div className={styles.archivedView}>
            <div className={styles.archivedHeader}>
              <button className={styles.iconBtn} title="Retour" onClick={() => setShowArchived(false)}><ArrowLeft size={22} /></button>
              <h2 className={styles.archivedTitle}>{t('messaging.archived', 'Archivées')}</h2>
            </div>
            <p className={styles.archivedIntro}>
              {t('messaging.archivedIntro', 'Ces discussions restent archivées lorsque vous recevez de nouveaux messages. Pour modifier cette option, accédez à ')}{' '}
              <Link href={discussionsHref} className="font-semibold text-[#075e54] underline underline-offset-2">{t('messaging.archivedIntroSettings', 'Paramétres > Discussions')}</Link>{' '}
              {t('messaging.archivedIntroEnd', 'sur votre téléphone.')}
            </p>
            <div className={styles.archivedDivider} />
            <div className={`${styles.listScroll} ${styles.archivedScroll}`}>
              {visible.length === 0 && <p className={styles.archivedEmpty}>{t('messaging.noArchived', 'Aucune discussion archivée.')}</p>}
              {visible.map((c) => {
                const p = peerOf(c, meId)
                const last = c.dernierMessage as any
                const mine = last?.expediteurId != null && String(last.expediteurId) === meId
                return (
                  <button key={c.id} className={styles.convItem} onClick={() => {
                    setShowArchived(false)
                    setActiveId(c.id)
                    setReplyTo(null)
                    setReplyTarget(null)
                    setMobileChat(true)
                  }}>
                    <UserAvatar user={c as any} size={56} className={styles.avatar} variant={['GROUPE', 'COMMUNAUTE', 'EQUIPE_SOINS'].includes(c.type ?? '') || (c.participants?.length ?? 0) > 2 ? (c.type === 'COMMUNAUTE' ? 'community' : 'group') : 'user'} />
                    <div className={styles.convBody}>
                      <div className={styles.convTop}>
                        <span className={styles.convName}>{(isGroupLike(c) || c.type === 'DIFFUSION') ? (c.titre || t('messaging.group', 'Groupe')) : (p ? `${p.prenom ?? ''} ${p.nom ?? ''}`.trim() : t('messaging.unknown', 'Correspondant'))}</span>
                        <span className={styles.convTime}>{fmtListTime(last?.createdAt ?? c.updatedAt)}</span>
                      </div>
                      <div className={styles.convBottom}>
                        <span className={styles.convPreview}>
                          {mine && last?.statut === 'ENVOYE' && <Check size={14} color="#8696a0" />}
                          {mine && last?.statut === 'LIVRE' && <CheckCheck size={14} color="#8696a0" />}
                          {mine && last?.statut === 'LU' && <CheckCheck size={14} color="#53bdeb" />}
                          {last?.contenu || t('messaging.noMessage', 'Aucun message')}
                        </span>
                        {Number(c.nonLues ?? 0) > 0 && <span className={styles.unreadBadge}>{c.nonLues}</span>}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          <>
        <div className={styles.listHeader}>
          <div className={mobileStyles.mobileListHeader}>
            {convSelectMode ? (
              <button className={mobileStyles.menuButton} style={{ background: '#00a884', color: '#fff', borderColor: '#00a884' }} onClick={() => { setConvSelectMode(false); setSelectedConvs([]) }}><Check size={22} /></button>
            ) : (
              <button className={mobileStyles.menuButton} title={t('messaging.more', 'Plus')} onClick={() => setMobileMenuOpen(true)}><MoreVertical size={22} /></button>
            )}
            <h1 className={mobileStyles.mobileTitle}>{t('messaging.discussions', 'Discussions')}</h1>
            <button className={mobileStyles.menuButton} title={t('messaging.notifications', 'Notifications')} onClick={() => router.push(notificationsHref)}>
              <Bell size={20} />
              {notifUnread > 0 && <span className={styles.railBadge}>{notifUnread}</span>}
            </button>
            <button className={styles.addBtn} title={t('messaging.newChat', 'Nouvelle discussion')} onClick={() => setShowNewConversation(true)}><Plus size={22} /></button>
          </div>
          <div className={styles.listTitleRow}>
            <Link href="/" className={styles.listTitle}>MediSecours+</Link>
            <button className={styles.addBtn} title={t('messaging.newChat', 'Nouvelle discussion')} onClick={() => setShowNewConversation(true)}><Plus size={20} /></button>
          </div>
          <div className={styles.searchRow}>
            <Search size={17} color="#8696a0" />
            <input className={styles.searchInput} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('messaging.searchPlaceholder', 'Rechercher ou démarrer une discussion')} />
          </div>
          <div className={styles.filterRow}>
            {([['toutes', t('messaging.filterAll', 'Toutes')], ['nonlues', t('messaging.filterUnread', 'Non lues')], ['favoris', t('messaging.filterFavorites', 'Favoris')], ['groupes', t('messaging.filterGroups', 'Groupes')]] as const).map(([k, label]) => (
              <button key={k} className={`${styles.filterChip} ${filter === k ? styles.filterChipActive : ''}`} onClick={() => setFilter(k)}>
                {label}{(filterCounts[k] ?? 0) > 0 ? ` ${filterCounts[k]}` : ''}
              </button>
            ))}
            {chatLists.map((list) => (
              <button key={list.id} className={`${styles.filterChip} ${filter === `list:${list.id}` ? styles.filterChipActive : ''}`} onClick={() => setFilter(`list:${list.id}`)}>
                {list.name}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.listScroll}>
          {!convSelectMode && (
            <button onClick={() => { setConvSelectMode(false); setSelectedConvs([]); setShowArchived(true) }} style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', color: '#111b21' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/></svg>
              <span style={{ flex: 1, fontSize: 14 }}>{t('messaging.archived', 'Archivées')}</span>
              <span style={{ fontSize: 12, color: '#667781' }}>{archivedCount}</span>
            </button>
          )}
          {!convSelectMode && lockedConversations.length > 0 && (
            <button onClick={() => { if (lockedConversations.some((c) => !unlockedIds.includes(c.id))) setLockPickerOpen(true); else setShowLocked((v) => !v) }} style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', color: '#111b21' }}>
              <LockKeyhole size={20} color="#54656f" />
              <span style={{ flex: 1, fontSize: 14 }}>{t('messaging.lockedChats', 'Discussions restreintes')}</span>
              <span style={{ fontSize: 12, color: '#667781' }}>{lockedConversations.length}</span>
            </button>
          )}
          {visible.length === 0 && <p style={{ padding: 20, fontSize: 13, color: '#667781' }}>{t('messaging.noConversation', 'Aucune conversation pour le moment.')}</p>}
          {visible.map((c) => {
            const p = peerOf(c, meId)
            return (
              <div key={c.id} style={{ position: 'relative' }}>
                {convSelectMode && (
                  <button onClick={() => toggleConvSelected(c.id)} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', zIndex: 2, padding: 0, border: 'none', background: 'transparent' }}>
                    <span className={`${mobileStyles.radio} ${selectedConvs.includes(c.id) ? mobileStyles.radioOn : ''}`}>{selectedConvs.includes(c.id) && <Check size={13} />}</span>
                  </button>
                )}
                <button className={`${styles.convItem} ${activeId === c.id ? styles.convItemActive : ''}`} style={convSelectMode ? { paddingLeft: 46 } : undefined} onClick={() => {
                  if (convSelectMode) toggleConvSelected(c.id)
                  else { setActiveId(c.id); setReplyTo(null); setReplyTarget(null); setMobileChat(true) }
                }}>
                <span style={{ position: 'relative', flexShrink: 0 }}>
                  <UserAvatar user={c as any} size={49} className={styles.avatar} variant={['GROUPE', 'COMMUNAUTE', 'EQUIPE_SOINS'].includes(c.type ?? '') || (c.participants?.length ?? 0) > 2 ? (c.type === 'COMMUNAUTE' ? 'community' : 'group') : 'user'} />
                  {!(['GROUPE', 'COMMUNAUTE', 'EQUIPE_SOINS'].includes(c.type ?? '') || (c.participants?.length ?? 0) > 2) && isOnline(p) && <span className={styles.presenceDot} />}
                </span>
                <div className={styles.convBody}>
                  <div className={styles.convTop}>
                    <span className={styles.convName}>{(isGroupLike(c) || c.type === 'DIFFUSION') ? (c.titre || t('messaging.group', 'Groupe')) : (p ? `${p.prenom ?? ''} ${p.nom ?? ''}`.trim() : t('messaging.unknown', 'Correspondant'))}</span>
                    <span className={styles.convTime}>{fmtTime(c.dernierMessage?.createdAt ?? c.updatedAt)}</span>
                  </div>
                  <div className={styles.convBottom}>
                    <span className={styles.convPreview} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>{c.dernierMessage?.typeMessage === 'VOIX' && <Mic size={12} />}{c.dernierMessage?.contenu || t('messaging.noMessage', 'Aucun message')}</span>
                    {Number(c.nonLues ?? 0) > 0 && (
                      <span className={styles.unreadBadge}>{c.nonLues ?? 0}</span>
                    )}
                  </div>
                  {c.contexteLabel && <span className={styles.contextChip}>{c.contexteLabel}</span>}
                </div>
                </button>
              </div>
            )
          })}
        </div>

        {convSelectMode && (
          <div className={mobileStyles.selectionBar}>
            <button className={mobileStyles.selectionAction} onClick={() => { selectedConvs.forEach((id) => { void setConversationArchived(id, true) }); setSelectedConvs([]); setConvSelectMode(false); setShowArchived(false) }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/></svg>
              {t('messaging.archive', 'Archiver')}
            </button>
            <button className={mobileStyles.selectionAction} disabled={!selectedConvs.length} onClick={() => void markSelectedRead()}>
              <CheckCheck size={22} /> {t('messaging.markRead', 'Marquer comme lu')}
            </button>
            <button className={`${mobileStyles.selectionAction} ${mobileStyles.selectionActionDanger}`} disabled={!selectedConvs.length} onClick={async () => {
              const ids = [...selectedConvs]
              setSelectedConvs([]); setConvSelectMode(false); setShowArchived(false)
              for (const id of ids) await deleteConversationForMe(id)
              if (activeId !== null && ids.includes(activeId)) { setActiveId(null); setMobileChat(false) }
            }}>
              <Trash2 size={22} /> {t('messaging.delete', 'Supprimer')}
            </button>
          </div>
        )}

        <nav className={mobileStyles.bottomNav}>
          <Link href={dashboardHref} className={mobileStyles.navItem}>
            <UserRound size={23} /> <span>{t('messaging.dashboard', 'Dashboard')}</span>
          </Link>
          <button className={mobileStyles.navItem} onClick={() => setShowCalls(true)}>
            <Phone size={23} /> <span>{t('messaging.calls', 'Appels')}</span>
          </button>
          <button className={mobileStyles.navItem} onClick={() => { setFilter('groupes'); setShowArchived(false) }}>
            <UsersRound size={23} /> <span>{t('messaging.communities', 'Communautés')}</span>
          </button>
          <button className={`${mobileStyles.navItem} ${mobileStyles.navActive}`} onClick={() => { setShowCalls(false); setFilter('toutes'); setMobileChat(false) }}>
            <span style={{ position: 'relative' }}><MessageCircle size={23} />{unreadTotal > 0 && <span className={styles.railBadge}>{unreadTotal}</span>}</span>
            <span>{t('messaging.discussions', 'Discussions')}</span>
          </button>
          <Link href={profileHref} className={mobileStyles.navItem}>
            <UserAvatar user={user as any} size={24} /> <span>{t('messaging.profile', 'Vous')}</span>
          </Link>
        </nav>

          </>
        )}
      </aside>

      <section className={`${styles.chatPane} ${chatTheme === 'dark' ? styles.themeDark : ''} ${chatTheme === 'light' ? styles.themeLight : ''} ${!mobileChat ? styles.mobileHiddenChat : ''}`}
        style={{ background: chatTheme === 'dark' ? '#1f2c34' : chatTheme === 'light' ? '#f7f8fa' : undefined }}>
        {activeLockedGate && active && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 46, background: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
            <span style={{ width: 72, height: 72, borderRadius: '50%', background: '#f0f2f5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><LockKeyhole size={32} color="#54656f" /></span>
            <strong style={{ fontSize: 18, color: '#111b21' }}>{t('messaging.lockedChat', 'Discussion restreinte')}</strong>
            <p style={{ margin: 0, fontSize: 14, color: '#667781', maxWidth: 360 }}>{t('messaging.lockedChatGateHint', 'Cette discussion est protégée par un code PIN. Entrez-le pour afficher ses messages.')}</p>
            <button type="button" className={styles.btnPrimary} onClick={() => { setLockPinInput(''); setLockPromptId(active.id) }}>{t('messaging.unlock', 'Déverrouiller')}</button>
          </div>
        )}
        {!active ? (
          <div className={styles.emptyChat}>
            <div className={styles.emptyCard}>
              <div className={styles.emptyIllustration} aria-hidden="true">
                <svg viewBox="0 0 220 150" width="100%" fill="none">
                  <path d="M16 124h82q12 9 24 0h82l8 14a6 6 0 0 1-6 8H14a6 6 0 0 1-6-8z" fill="#dcf3e4" stroke="#111b21" strokeWidth="2" strokeLinejoin="round" />
                  <rect x="18" y="20" width="86" height="104" rx="8" fill="#dcf3e4" stroke="#111b21" strokeWidth="2" />
                  <rect x="48" y="12" width="150" height="112" rx="10" fill="#fdf6ec" />
                  <path d="M48 22a10 10 0 0 1 10-10h52v112H58a10 10 0 0 1-10-10z" fill="#00a884" />
                  <rect x="48" y="12" width="150" height="112" rx="10" stroke="#111b21" strokeWidth="2" />
                  <path d="M57 23l6 6M63 23l-6 6" stroke="#111b21" strokeWidth="2" strokeLinecap="round" />
                  <path d="M60 52h36M60 68h36" stroke="#111b21" strokeWidth="2.4" strokeLinecap="round" />
                  <g transform="translate(126 54) scale(1.9)">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" fill="#00a884" stroke="#111b21" strokeWidth="0.9" strokeLinejoin="round" />
                  </g>
                </svg>
              </div>
              <h3 className={styles.emptyCardTitle}>{t('messaging.callsPage.emptyTitle', 'Les appels vocaux et vidéo sont désormais disponibles')}</h3>
              <p className={styles.emptyCardText}>{t('messaging.emptyPaneDescription', 'Vous pouvez désormais passer et rejoindre des appels sur MediSecours+.')}</p>
              <button className={styles.emptyCta} onClick={() => setShowCalls(true)}>{t('messaging.openCalls', 'Accéder à Appels')}</button>
            </div>
            <div className={styles.emptyActions}>
              <button className={styles.emptyAction} onClick={() => docInputRef.current?.click()}>
                <span className={styles.emptyActionCircle}><DocShortcutIcon /></span>
                <span>{t('messaging.sendDocument', 'Envoyer le document')}</span>
              </button>
              <button className={styles.emptyAction} onClick={() => setNewContactOpen(true)}>
                <span className={styles.emptyActionCircle}><AddContactIcon /></span>
                <span>{t('messaging.newContact', 'Ajouter le contact')}</span>
              </button>
              <button className={styles.emptyAction} onClick={() => setInviteRelativeOpen(true)}>
                <span className={styles.emptyActionCircle}><InviteIcon /></span>
                <span>{t('messaging.inviteRelative', 'Inviter un proche')}</span>
              </button>
              <button className={`${styles.emptyAction} ${styles.emptyActionHideTablet}`} onClick={() => setShowCalls(true)}>
                <span className={styles.emptyActionCircle}><NewCallIcon /></span>
                <span>{t('messaging.callsPage.newCall', 'Nouvel appel')}</span>
              </button>
              <Link href={teleconsultationHref} className={`${styles.emptyAction} ${styles.emptyActionHideTablet}`}>
                <span className={styles.emptyActionCircle}><Stethoscope size={24} strokeWidth={1.7} /></span>
                <span>{t('teleconsultation.nav.patient', 'Téléconsultation')}</span>
              </Link>
            </div>
          </div>
        ) : infoOpen && !activeIsGroup && activePeer ? (
          <ContactInfoPanel
            conversation={active}
            peer={activePeer}
            presenceLabel={presenceLabel(activePeer)}
            initialSheet={infoPanelSheet}
            onClose={() => { setInfoOpen(false); setInfoPanelSheet(null) }}
            onCall={(kind) => { setInfoOpen(false); void startCall(active.id, kind) }}
            onSearch={() => { setInfoOpen(false); setChatSearchOpen(true) }}
            onOpenMedia={() => { setMediaForConversationId(active.id); setMediaOpen(true) }}
            loadMedia={mediaLibrary}
            muted={muted}
            onToggleMute={(next) => void toggleMute(next)}
            favorite={active.estEpingle ?? false}
            onToggleFavorite={() => void toggleFavoriteCurrent()}
            importantCount={importantCount}
            onOpenImportant={() => { setInfoOpen(false); setOnlyImportant(true) }}
            ephemeralSeconds={active.ephemeralSeconds ?? null}
            onSetEphemeral={(seconds) => setEphemeralCurrent(seconds)}
            locked={Boolean((active as any).estVerrouillee)}
            onLockSet={(pin, currentPin) => lockSetCurrent(pin, currentPin)}
            onLockVerify={(pin) => lockVerifyFor(active.id, pin)}
            onLockRemove={(pin) => lockRemoveCurrent(pin)}
            theme={chatTheme}
            onSetTheme={setTheme}
            commonGroups={commonGroups}
            onOpenConversation={(id) => { setInfoOpen(false); setActiveId(id); setMobileChat(true) }}
            blocked={peerBlocked}
            onToggleBlock={toggleBlockCurrent}
            onExport={exportChat}
            onClear={clearCurrentConversation}
            onDelete={() => deleteConversationForMe(active.id)}
            onReport={(reason) => reportCurrentConversation(reason)}
            chatLists={chatLists}
            onToggleConversationList={toggleListMembership}
            onCreateList={createChatList}
          />
        ) : groupInfoOpen && active ? (
          <GroupInfoPanel
            key={active.id}
            conversation={active}
            meId={meId}
            initialSheet={groupPanelSheet}
            onClose={() => { setGroupInfoOpen(false); setGroupPanelSheet(null) }}
            onCall={(kind) => { setGroupInfoOpen(false); void startCall(active.id, kind) }}
            onSearch={() => { setGroupInfoOpen(false); setChatSearchOpen(true) }}
            onOpenMedia={() => { setMediaForConversationId(active.id); setMediaOpen(true) }}
            loadMedia={mediaLibrary}
            muted={muted}
            onToggleMute={(next) => void toggleMute(next)}
            favorite={active.estEpingle ?? false}
            onToggleFavorite={() => void toggleFavoriteCurrent()}
            ephemeralSeconds={active.ephemeralSeconds ?? null}
            onSetEphemeral={(seconds) => setEphemeralCurrent(seconds)}
            locked={Boolean((active as any).estVerrouillee)}
            onLockSet={(pin, currentPin) => lockSetCurrent(pin, currentPin)}
            onLockVerify={(pin) => lockVerifyFor(active.id, pin)}
            onLockRemove={(pin) => lockRemoveCurrent(pin)}
            theme={chatTheme}
            onSetTheme={setTheme}
            onExport={exportChat}
            onClear={clearCurrentConversation}
            onDelete={() => deleteConversationForMe(active.id)}
            onReport={(reason) => reportCurrentConversation(reason)}
            onLeave={async () => { const ok = await leaveGroup(active.id); if (ok) { setGroupInfoOpen(false); setActiveId(null); notify?.(t('messaging.groupInfo.left', 'Vous avez quitté le groupe.')) } return ok }}
            chatLists={chatLists}
            onToggleConversationList={toggleListMembership}
            onCreateList={createChatList}
            onMessageUser={(userId) => { setGroupInfoOpen(false); void openContactChat({ id: userId }) }}
            onDuplicate={() => { setGroupInfoOpen(false); setGroupDraft({ contacts: (active.participants ?? []).filter((p) => String(p.id) !== meId), community: false, communityId: (active as any).communityId ?? (active.type === 'COMMUNAUTE' ? active.id : null) }) }}
            onSendLink={(text) => { void sendMessage(active.id, text) }}
            onChanged={() => { void loadFilters(); refresh() }}
            communities={conversations.filter((c) => c.type === 'COMMUNAUTE')}
            communityGroups={conversations.filter((c) => (c as any).communityId === active.id)}
            onCreateSubgroup={() => { setGroupInfoOpen(false); setGroupDraft({ contacts: [], community: false, communityId: active.id }) }}
            onOpenConversation={(id) => { setGroupInfoOpen(false); setActiveId(id); setMobileChat(true) }}
          />
        ) : (
          <>
            <div className={styles.chatHeader}>
              <button className={styles.iconBtn} onClick={() => setMobileChat(false)}><ArrowLeft size={21} /></button>
              <button onClick={() => activeIsTitled ? setGroupInfoOpen(true) : setInfoOpen(true)} style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}>
                <UserAvatar user={activeIsTitled ? (active as any) : (peerOf(active, meId) as any)} size={42} className={styles.avatar} variant={activeIsTitled ? (active?.type === 'COMMUNAUTE' ? 'community' : 'group') : 'user'} />
              </button>
              <div className={styles.chatHeaderInfo} onClick={() => activeIsTitled ? setGroupInfoOpen(true) : setInfoOpen(true)} style={{ cursor: 'pointer' }}>
                <div className={styles.chatName}>{activeIsTitled ? (active.titre || t('messaging.group', 'Groupe')) : (() => { const p = peerOf(active, meId); return p ? `${p.prenom ?? ''} ${p.nom ?? ''}`.trim() : '' })()}<BadgeCheck size={16} className={styles.tickSeen} /></div>
                <div className={styles.chatContext}>{activeIsGroup
                  ? (() => {
                    const names = (active.participants ?? [])
                      .filter((p) => String(p.id) !== meId)
                      .map((p) => `${p.prenom ?? ''} ${p.nom ?? ''}`.trim())
                      .filter(Boolean)
                    const shown = names.slice(0, 6).join(', ')
                    return names.length > 6 ? `${shown}…` : (shown || `${active.participants?.length ?? 0} ${t('messaging.members', 'Participants').toLowerCase()}`)
                  })()
                  : presenceLabel(peerOf(active, meId))}</div>
              </div>
              {active.type === 'COMMUNAUTE'
                ? <button className={styles.iconBtn} disabled title={t('messaging.callsPage.communityNoCalls', 'Les communautés ne prennent pas d’appels')} style={{ opacity: .4 }}><WhatsAppVideoIcon size={23} /></button>
                : <>
                    {!peerBlocked && <button className={styles.iconBtn} title={t('messaging.videoCall', 'Appel vidéo')} onClick={() => active && void startCall(active.id, 'VIDEO')}><WhatsAppVideoIcon size={23} /></button>}
                    {!peerBlocked && <button className={styles.iconBtn} title={t('messaging.call', 'Appel audio')} onClick={() => active && void startCall(active.id, 'AUDIO')}><WhatsAppPhoneIcon size={21} /></button>}
                  </>}
              <button className={styles.iconBtn} title={t('messaging.searchInChat', 'Rechercher')} onClick={() => setChatSearchOpen((v) => !v)}><Search size={20} /></button>
              <ChatHeaderMenu
                isGroup={active.type === 'GROUPE' || active.type === 'COMMUNAUTE'}
                muted={muted}
                favorite={active.estEpingle ?? false}
                archived={isArchived(active)}
                onToggleArchive={() => { void setConversationArchived(active.id, !isArchived(active)) }}
                onToggleMute={() => void toggleMute()}
                onToggleFavorite={() => void toggleFavoriteCurrent()}
                onSelectMessages={() => { setSelectMode((v) => !v); setSelectedMsgs([]) }}
                onSearch={() => setChatSearchOpen(true)}
                onInfo={() => { if (activeIsGroup) setGroupInfoOpen(true); else setInfoOpen(true) }}
                onTheme={() => activeIsGroup ? cycleTheme() : setInfoOpen(true)}
                onEphemeral={() => activeIsGroup ? setGroupInfoOpen(true) : setInfoOpen(true)}
                onExport={exportChat}
                onCloseChat={() => setActiveId(null)}
                onCallLink={() => setCallLinkOpen(true)}
                onNewGroupCall={() => setCallLinkOpen(true)}
                onReport={() => setReportConversationOpen(true)}
                onBlock={activeIsGroup ? undefined : () => setInfoOpen(true)}
                onAddToList={() => setInfoOpen(true)}
                onEvent={() => setShowEvent(true)}
              />
            </div>

            {chatSearchOpen && (
              <div style={{ position: 'relative', zIndex: 4, background: '#fff', padding: '8px 14px', display: 'flex', gap: 8, alignItems: 'center', borderBottom: '1px solid #e9edef' }}>
                <Search size={16} color="#8696a0" />
                <input autoFocus value={chatSearch} onChange={(e) => setChatSearch(e.target.value)} placeholder={t('messaging.searchInChatPlaceholder', 'Rechercher dans la conversation')} style={{ flex: 1, border: 'none', outline: 'none', fontSize: 13 }} />
                <button className={styles.iconBtn} onClick={() => { const p = results[resultIdx - 1]; if (p) { setResultIdx(resultIdx - 1); scrollTo(p.id) } }} disabled={resultIdx <= 0}><ChevronLeft size={17} /></button>
                <span style={{ fontSize: 11, color: '#667781' }}>{results.length ? `${resultIdx + 1}/${results.length}` : '0/0'}</span>
                <button className={styles.iconBtn} onClick={() => { const n = results[resultIdx + 1]; if (n) { setResultIdx(resultIdx + 1); scrollTo(n.id) } }} disabled={resultIdx >= results.length - 1}><ChevronRight size={17} /></button>
                <button className={styles.iconBtn} onClick={() => { setChatSearchOpen(false); setChatSearch(''); setResults([]) }}><X size={17} /></button>
              </div>
            )}

            {selectMode && (
              <div className={styles.pinnedBar} style={{ justifyContent: 'space-between' }}>
                <button onClick={() => setSelectMode(false)} style={{ border: 'none', background: 'transparent', color: '#00a884', fontWeight: 600, cursor: 'pointer' }}>{t('messaging.cancel', 'Annuler')}</button>
                <button onClick={() => setSelectedMsgs(messages.map((m) => m.id))} style={{ border: 'none', background: 'transparent', color: '#54656f', cursor: 'pointer' }}>{t('messaging.selectAll', 'Tout sélectionner')}</button>
                <span style={{ color: '#111b21', fontWeight: 600 }}>{selectedMsgs.length}</span>
                <button disabled={!selectedMsgs.length} onClick={() => void deleteSelected()} style={{ border: 'none', background: 'transparent', color: '#e11d48', cursor: 'pointer' }}>{t('messaging.delete', 'Supprimer')}</button>
              </div>
            )}

            {pinnedMessages.length > 0 && (
              <div className={styles.pinnedBar}>
                <Pin size={18} color="#54656f" />
                <button onClick={() => scrollTo(pinnedMessages[0].id)} style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', color: '#111b21', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {pinnedMessages[0].contenu || pinnedMessages[0].media?.originalName || t('messaging.pinnedMessage', 'Message épinglé')}
                </button>
                <button className={styles.iconBtn} title={t('messaging.unpin', 'Désépingler')}
                  onClick={() => void unpinMessage(pinnedMessages[0].id).catch(() => notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error'))}>
                  <ChevronDown size={18} />
                </button>
              </div>
            )}

            {onlyImportant && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px', background: '#fff8e1', borderBottom: '1px solid #e9edef', fontSize: 13, color: '#111b21' }}>
                <Star size={15} color="#b45309" />
                <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('messaging.starredMessages', 'Messages importants')}{importantCount > 0 ? ` (${importantCount})` : ''}</span>
                <button type="button" className={styles.iconBtn} onClick={() => setOnlyImportant(false)} title={t('messaging.close', 'Fermer')}><X size={16} /></button>
              </div>
            )}

            {mediaComposerFiles || documentComposerFiles || stickerComposerFiles ? (
              <div className={styles.mediaComposerPane}>
                {mediaComposerFiles && (
                  <MediaSendComposer
                    files={mediaComposerFiles}
                    kind="media"
                    onClose={() => setMediaComposerFiles(null)}
                    onSend={async (items, caption, options) => {
                      try {
                        const ok = await sendComposerItems(items, caption, options)
                        if (!ok) throw new Error('send_failed')
                        setMediaComposerFiles(null)
                        notify?.(options.scheduledFor ? t('messaging.schedule.scheduled', 'Message planifié.') : t('messaging.sent', 'Message envoyé.'))
                      } catch {
                        notify?.(t('messaging.sendError', 'Message non envoyé.'), 'error')
                      }
                    }}
                  />
                )}
                {stickerComposerFiles && (
                  <MediaSendComposer
                    files={stickerComposerFiles}
                    kind="media"
                    stickerMode
                    onClose={() => setStickerComposerFiles(null)}
                    onSend={async (items) => {
                      const first = items[0]
                      if (first) await sendCreatedSticker(first.file)
                      setStickerComposerFiles(null)
                    }}
                  />
                )}
                {documentComposerFiles && (
                  <MediaSendComposer
                    files={documentComposerFiles}
                    kind="document"
                    onClose={() => setDocumentComposerFiles(null)}
                    onSend={async (items, caption, options) => {
                      try {
                        const ok = await sendComposerItems(items, caption, options)
                        if (!ok) throw new Error('send_failed')
                        setDocumentComposerFiles(null)
                        notify?.(options.scheduledFor ? t('messaging.schedule.scheduled', 'Message planifié.') : t('messaging.documentSent', 'Document envoyé.'))
                      } catch {
                        notify?.(t('messaging.attachError', 'Piéce jointe refusée.'), 'error')
                      }
                    }}
                  />
                )}
              </div>
            ) : (<>
            <div className={styles.wallpaper} aria-hidden="true" />
            <div className={styles.messagesScroll} ref={scrollRef}>
              {messages.length > page * PAGE_SIZE && (
                <div style={{ textAlign: 'center', marginBottom: 8 }}>
                  <button onClick={() => setPage((v) => v + 1)} style={{ border: 'none', background: '#fff', borderRadius: 12, padding: '5px 12px', fontSize: 12, color: '#075e54', cursor: 'pointer' }}>{t('messaging.loadOlder', 'Charger les anciens messages')}</button>
                </div>
              )}
              {replyTo && (
                <div className={styles.replyBar} data-testid="reply-bar">
                  <div className={styles.replyMain}>
                    <strong className={styles.replyAuthor}>{replyTo.expediteur?.prenom || t('messaging.you', 'Vous')}</strong>
                    <div className={styles.replyText}>
                      {(() => {
                        const isAlbumTarget = Boolean(replyTarget)
                        const isMediaReply = isAlbumTarget || Array.isArray((replyTo.payload as Record<string, unknown> | null)?.gallery) || ['IMAGE', 'VIDEO', 'VOIX', 'FICHIER'].includes(replyTo.typeMessage)
                        const kind = replyTarget?.kind ?? (replyTo.typeMessage === 'VIDEO' ? 'video' : replyTo.typeMessage === 'VOIX' ? 'audio' : replyTo.typeMessage === 'FICHIER' ? 'doc' : 'image')
                        const label = kind === 'video' ? t('messaging.replyVideo', 'Vidéo') : kind === 'audio' ? t('messaging.replyVoice', 'Message vocal') : kind === 'doc' ? t('messaging.replyDocument', 'Document') : t('messaging.replyPhoto', 'Photo')
                        if (!isMediaReply) return replyTo.contenu
                        return (
                          <>
                            <span className={styles.replyTextIcon} aria-hidden="true"><ImageIcon size={15} /></span>
                            <span>{label}</span>
                          </>
                        )
                      })()}
                    </div>
                  </div>
                  {Boolean(replyTarget) && replyTarget?.thumb && <img src={replyTarget.thumb} alt="" className={styles.replyThumb} draggable={false} />}
                  <button className={`${styles.iconBtn} ${styles.replyClose}`} onClick={() => { setReplyTo(null); setReplyTarget(null) }} aria-label="Fermer"><X size={18} /></button>
                </div>
              )}
              {active && !['SOS', 'SUPPORT_ADMIN'].includes(String(active.type ?? '')) && (
                <div className={styles.encryptionNotice}>
                  <Lock size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    {t('messaging.encryptionNotice', 'Les messages et les appels sont chiffrés de bout en bout. Seules les personnes prenant part à  cette discussion peuvent les lire, les écouter ou les partager. ')}{' '}
                    <button type="button" className={styles.encryptionNoticeBtn} onClick={() => { if (activeIsGroup) { setGroupPanelSheet('encryption'); setGroupInfoOpen(true) } else { setInfoPanelSheet('encryption'); setInfoOpen(true) } }}>
                      {t('messaging.learnMoreEncryption', 'En savoir plus')}
                    </button>
                  </span>
                </div>
              )}
              {grouped.map((m, i) => {
                const prev = grouped[i - 1]
                const newDay = !prev || fmtDay(prev.createdAt) !== fmtDay(m.createdAt)
                const showAvatar = !prev || String(prev.expediteur?.id ?? '') !== String(m.expediteur?.id ?? '') || prev.typeMessage === 'SYSTEME' || newDay
                return <div key={m.uuid || m.id}>{newDay && <div className={styles.dateDivider}><span className={styles.dateChip}>{fmtDay(m.createdAt)}</span></div>}<MessageBubble m={m} showAvatar={showAvatar} /></div>
              })}
              {typing[active.id] && <div className={styles.typing}><span className={styles.typingDot} /><span className={styles.typingDot} /><span className={styles.typingDot} /></div>}
            </div>

            {showJump && (
              <button onClick={() => { const el = scrollRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); setShowJump(false) }}
                style={{ position: 'absolute', right: 22, bottom: 86, zIndex: 5, width: 42, height: 42, borderRadius: '50%', border: 'none', background: '#fff', color: '#54656f', boxShadow: '0 3px 12px rgba(0,0,0,.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                title={t('messaging.jumpToLatest', 'Aller au dernier message')}>
                <ArrowDown size={20} />
              </button>
            )}

            {!peerBlocked && active.ephemeralSeconds ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '6px 14px', background: '#e7f6ec', color: '#075e54', fontSize: 12.5 }}>
                <Timer size={14} />
                <span style={{ whiteSpace: 'nowrap' }}>{t('messaging.ephemeralActiveBanner', 'Les messages éphéméres sont activés dans cette discussion.')}</span>
              </div>
            ) : null}

            {peerBlocked ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, padding: '12px 16px', background: '#fff', borderTop: '1px solid #e9edef' }}>
                <Ban size={17} color="#d92d20" />
                <span style={{ fontSize: 13.5, color: '#111b21', whiteSpace: 'nowrap' }}>{t('messaging.youBlockedContact', 'Vous avez bloqué ce contact.')}</span>
                <button type="button" onClick={() => void toggleBlockCurrent()} style={{ border: 'none', background: 'transparent', color: '#00a884', fontWeight: 700, fontSize: 13.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>{t('messaging.unblockAction', 'Débloquer')}</button>
              </div>
            ) : activeReadOnly ? (
            <div className={styles.readOnlyBar} data-testid="channel-readonly">
              <Lock size={15} />
              <span>{t('messaging.onlyAdminsCanSend', 'Seuls les administrateurs peuvent envoyer des messages.')}</span>
            </div>
            ) : (
            <div className={styles.composer} onClick={() => setMenuId(null)}>
              <div className={styles.composerBox} style={{ position: 'relative' }}>
                <AttachmentMenu role={role} onFile={(f, kind) => { if (kind === 'document') setDocumentComposerFiles([f]); else if (kind === 'media' || kind === 'camera' || kind === 'audio') setMediaComposerFiles([f]); else void onFile(f) }} onSingleMedia={(f) => setMediaComposerFiles([f])} onPhotos={setMediaComposerFiles}
                  onContact={() => setShowContact(true)} onLocation={() => setShowLocation(true)}
                  onPoll={() => setShowPoll(true)} onEvent={() => setShowEvent(true)}
                  onSticker={() => stickerInputRef.current?.click()} />
                <button className={`${styles.iconBtn} ${styles.composerCtrl} ${styles.mentionBtn}`} title={t('messaging.mention', 'Mentionner')} onClick={() => setMentionOpen((v) => !v)} aria-label={t('messaging.mention', 'Mentionner')}>@</button>
                <button className={`${styles.iconBtn} ${styles.composerCtrl}`} onClick={() => setPicker({ mode: 'emoji' })} aria-label={t('messaging.emoji', 'Emoji')}><ComposerEmojiIcon /></button>
                {mentionOpen && <MentionPicker conversation={active} onPick={insertMention} onClose={() => setMentionOpen(false)} />}
                {picker && picker.mode !== 'reaction' && (
                  <EmojiPicker mode={picker.mode}
                    onPick={(value, kind) => {
                      if (kind === 'gif' || kind === 'sticker') {
                        if (activeId) {
                          const payload = kind === 'gif' ? { gifUrl: value } : { stickerUrl: value }
                          void sendMessage(activeId, kind === 'gif' ? t('messaging.gifMessage', 'GIF') : t('messaging.stickerMessage', 'Sticker'), { typeMessage: 'STICKER', payload })
                        }
                      } else setDraft((d) => d + value)
                    }}
                    onClose={() => setPicker(null)} />
                )}
                {recording ? (
                  <div className={styles.recording}>
                    <button type="button" className={styles.recDelete} onClick={() => { discardCurrentRecording(); stopRecording(false) }} title={t('messaging.deleteRecording', 'Supprimer l’enregistrement')} aria-label={t('messaging.deleteRecording', 'Supprimer l’enregistrement')}><Trash2 size={20} /></button>
                    {(recordPaused || recordPreviewPlaying) && (
                      <button type="button" className={styles.recPlay} onClick={() => void toggleRecordPreview()} title={recordPreviewPlaying ? t('messaging.pauseRecording', 'Mettre en pause') : t('messaging.playRecording', 'Écouter l’enregistrement')} aria-label={recordPreviewPlaying ? t('messaging.pauseRecording', 'Mettre en pause') : t('messaging.playRecording', 'Écouter l’enregistrement')}>
                        {recordPreviewPlaying ? <Pause size={18} /> : <Play size={18} />}
                      </button>
                    )}
                    {!recordPaused && !recordPreviewPlaying ? <span className={styles.recDot} /> : null}
                    <span className={`${styles.recTime} ${recordPaused ? styles.recPaused : ''}`}>{Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, '0')}</span>
                    <div className={styles.recWave} aria-hidden="true">
                      {Array.from({ length: 40 }, (_, i) => {
                        const v = liveWave[liveWave.length - 40 + i] ?? 0.12
                        const played = recordPreviewPlaying || recordPaused ? i / 40 <= recordPreviewProgress : false
                        return <span key={i} className={`${styles.recBar} ${played ? styles.recBarPlayed : ''}`} style={{ height: `${Math.max(4, v * 26)}px` }} />
                      })}
                    </div>
                    <button type="button" className={styles.recPauseBtn} onClick={toggleRecordPause} title={recordPaused ? t('messaging.resumeRecording', 'Reprendre l’enregistrement') : t('messaging.pauseRecording', 'Mettre en pause')} aria-label={recordPaused ? t('messaging.resumeRecording', 'Reprendre l’enregistrement') : t('messaging.pauseRecording', 'Mettre en pause')}>
                      {recordPaused ? <Play size={19} /> : <Pause size={19} />}
                    </button>
                    <button type="button" className={`${styles.viewOnceButton} ${recordViewOnce ? styles.viewOnceButtonActive : ''}`} onClick={() => { const next = !recordViewOnce; setRecordViewOnce(next); recordViewOnceRef.current = next }} title={t('messaging.viewOnce.singleView', 'Vue unique')} aria-label={t('messaging.viewOnce.singleView', 'Vue unique')} aria-pressed={recordViewOnce}>
                      <ViewOnceIcon size={26} />
                    </button>
                    {(recordPaused || recordPreviewPlaying) && <button type="button" className={styles.recPlay} onClick={() => void startRecording()} title={t('messaging.resumeRecording', 'Reprendre l’enregistrement')} aria-label={t('messaging.resumeRecording', 'Reprendre l’enregistrement')}><Mic size={20} color="#ea4335" /></button>}
                  </div>
                ) : (<>
                <span className={styles.inputEditWrap}>
                  <span className={styles.composerPreview} aria-hidden="true"><FormattedText text={draft} /></span>
                  <textarea ref={textRef} className={`${styles.textInput} ${styles.textInputTransparent}`} rows={1} value={draft}
                  onChange={(e) => { onInput(e.target.value); updateSelection(e.currentTarget) }}
                  onSelect={(e) => updateSelection(e.currentTarget)}
                  onMouseUp={(e) => updateSelection(e.currentTarget)}
                  onKeyUp={(e) => updateSelection(e.currentTarget)}
                  onBlur={() => setSelection(null)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void doSend() } }}
                  placeholder={t('messaging.typeHere', 'Écrivez un message')} />
                </span>
                {selection && !picker && !mentionOpen && (
                  <FormatToolbar
                    draft={draft}
                    start={selection.start}
                    end={selection.end}
                    onApply={applyFormat}
                  />
                )}
                {!draft.trim() && <button className={`${styles.iconBtn} ${styles.micBtn}`} onClick={() => void startRecording()} aria-label={t('messaging.voiceMessage', 'Message vocal')} title={t('messaging.voiceMessage', 'Message vocal')}><ComposerMicIcon /></button>}
                </>)}
              </div>
              {draft.trim() && !recording && (
                <button type="button" className={styles.scheduleSendBtn} onClick={() => setScheduleTextOpen(true)} title={t('messaging.schedule.title', 'Planifier un message')} aria-label={t('messaging.schedule.title', 'Planifier un message')}>
                  <Clock size={20} />
                </button>
              )}
              {(draft.trim() || recording) && <button className={styles.sendBtn} onClick={() => { if (recording) stopRecording(true); else void doSend() }}>
                <Send size={18} />
              </button>}
            </div>
            )}

            {picker?.mode === 'reaction' && (
              <div
                onClick={() => setPicker(null)}
                style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(11,20,26,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
              >
                <div onClick={(e) => e.stopPropagation()} style={{ width: 640, maxWidth: '100%' }}>
                  <EmojiPicker placement="inline" mode="reaction" onPick={(value) => { if (picker.messageId) fireReaction(picker.messageId, value) }} onClose={() => setPicker(null)} />
                </div>
              </div>
            )}
            </>
            )}

          </>
        )}
      </section>
        </>
      )}

      {showContact && <ContactPickerModal onClose={() => setShowContact(false)} onPick={(c: SharedContact) => {
        if (activeId) void sendMessage(activeId, `${c.prenom ?? ''} ${c.nom ?? ''}`.trim(), { typeMessage: 'CONTACT', payload: { ...c } })
        setShowContact(false)
      }} />}
      {showLocation && <LocationPickerModal onClose={() => setShowLocation(false)} onPick={(loc: SharedLocation) => {
        if (activeId) void sendMessage(activeId, loc.label, { typeMessage: 'LOCALISATION', payload: { ...loc } })
        setShowLocation(false)
      }} />}
      {showPoll && <PollCreateModal onClose={() => setShowPoll(false)} onCreate={(question, options, multiple) => {
        if (activeId) void sendMessage(activeId, question, { typeMessage: 'SONDAGE', payload: { question, options, multiple } })
        setShowPoll(false)
      }} />}
      {shareLinkFor !== null && (() => {
        const conv = conversations.find((c) => c.id === shareLinkFor)
        const url = conv ? `${typeof window !== 'undefined' ? window.location.origin : ''}${(conv as any).shareUrl ?? ''}` : ''
        return (
          <div className={styles.modalBackdrop} onClick={() => setShareLinkFor(null)}>
            <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400 }}>
              <h3 className={styles.modalTitle}>{t('messaging.inviteGroup', 'Invitation à  une discussion de groupe')}</h3>
              <div style={{ background: '#f7f8fa', borderRadius: 8, padding: 12, margin: '10px 0' }}>
                <strong style={{ fontSize: 14, color: '#111b21' }}>{conv?.titre ?? t('messaging.group', 'Groupe')}</strong>
                <div style={{ fontSize: 12, color: '#54656f', marginTop: 4, wordBreak: 'break-all' }}>{url}</div>
              </div>
              <a href={url} target="_blank" rel="noreferrer" style={{ display: 'block', color: '#00a884', fontSize: 13, wordBreak: 'break-all' }}>{url}</a>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                <span style={{ color: '#00a884', fontWeight: 600, fontSize: 13 }}>@all</span>
                <button onClick={async () => {
                  await navigator.clipboard?.writeText(url)
                  notify?.(t('messaging.linkCopied', 'Lien copié.'))
                  setShareLinkFor(null)
                }} style={{ border: 'none', background: '#00a884', color: '#fff', borderRadius: 8, padding: '8px 14px', cursor: 'pointer', fontWeight: 600 }}>
                  {t('messaging.copyLink', 'Copier le lien')}
                </button>
              </div>
            </div>
          </div>
        )
      })()}
      {newContactOpen && (
        <NewContactModal onClose={() => setNewContactOpen(false)} onCreated={(contact) => {
          if (contact?.id && !String(contact.id).startsWith('invite-')) {
            void api.get('/api/messaging/conversations').then((r) => {
              const found = (r.data.items ?? []).find((c: any) =>
                (c.participants ?? []).some((p: any) => String(p.id) === String(contact.id)))
              if (found) { setActiveId(found.id); setMobileChat(true) }
            }).catch(() => {})
          }
          notify?.(contact?.invited
            ? t('messaging.inviteSent', 'Invitation envoyée par e-mail.')
            : t('messaging.contactAdded', 'Contact ajouté.'))
        }} />
      )}
      {communityOpen && (
        <div className={mobileStyles.sheetBackdrop} onClick={() => setCommunityOpen(false)}>
          <div className={mobileStyles.sheetPanel} style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '18px 20px', borderBottom: '1px solid #e9edef' }}>
              <h3 className={styles.modalTitle} style={{ margin: 0, fontSize: 19 }}>{t('messaging.newCommunity', 'Nouvelle communauté')}</h3>
              <p style={{ fontSize: 12.5, color: '#667781', margin: '6px 0 0' }}>
                {canCreateCommunity ? t('messaging.communityHint', 'Tous les patients, médecins et personnels de votre établissement.') : ''}
              </p>
            </div>
            <div style={{ padding: '18px 20px' }}>
              <input className={styles.modalTextarea} style={{ minHeight: 44 }} value={communityTitle} onChange={(e) => setCommunityTitle(e.target.value)} placeholder={t('messaging.groupSubject', 'Nom de la communauté')} />
              {roles.some((r) => r.includes('ADMIN')) && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, fontSize: 14 }}>
                  <input type="checkbox" checked={communityAll} onChange={(e) => setCommunityAll(e.target.checked)} />
                  {t('messaging.includeWholeBase', 'Inclure toute la plateforme')}
                </label>
              )}
            </div>
            <div className={styles.modalRow} style={{ justifyContent: 'space-between', padding: '14px 20px' }}>
              <button className={styles.btnGhost} onClick={() => setCommunityOpen(false)}>{t('messaging.cancel', 'Annuler')}</button>
              <button className={styles.btnPrimary} onClick={async () => {
                try {
                  const conv = await createCommunity(communityTitle.trim() || t('messaging.newCommunity', 'Nouvelle communauté'), communityAll)
                  setActiveId(conv.id); setMobileChat(true); setCommunityOpen(false); setCommunityTitle('')
                  notify?.(t('messaging.groupCreated', 'Groupe créé.'))
                } catch { notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error') }
              }}>{t('messaging.create', 'Créer')}</button>
            </div>
          </div>
        </div>
      )}
      {broadcastOpen && (
        <div className={mobileStyles.sheetBackdrop} onClick={() => setBroadcastOpen(false)}>
          <div className={mobileStyles.sheetPanel} style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '18px 20px', borderBottom: '1px solid #e9edef' }}>
              <h3 className={styles.modalTitle} style={{ margin: 0, fontSize: 19 }}>{t('messaging.newBroadcast', 'Nouvelle diffusion')}</h3>
              <p style={{ fontSize: 12.5, color: '#667781', margin: '6px 0 0' }}>{t('messaging.broadcastHint', 'Sélectionnez les destinataires. Sans sélection, toute votre audience autorisée reçoit la diffusion dans sa discussion directe avec vous.')}</p>
            </div>
            <div style={{ padding: '18px 20px' }}>
              <input className={styles.modalTextarea} style={{ minHeight: 44 }} value={broadcastTitle} onChange={(e) => setBroadcastTitle(e.target.value)} placeholder={t('messaging.groupSubject', 'Objet du message')} />
              <input className={styles.modalTextarea} style={{ minHeight: 44, marginTop: 10 }} value={broadcastQuery} onChange={(e) => setBroadcastQuery(e.target.value)} placeholder={t('messaging.search', 'Rechercher un destinataire')} />
              <div style={{ maxHeight: 260, overflowY: 'auto', marginTop: 10 }}>
                {broadcastContacts
                  .filter((c) => !broadcastQuery.trim() || `${c.prenom ?? ''} ${c.nom ?? ''} ${c.telephone ?? ''}`.toLowerCase().includes(broadcastQuery.trim().toLowerCase()))
                  .map((contact) => {
                    const picked = broadcastPicked.includes(String(contact.id))
                    const label = `${contact.prenom ?? ''} ${contact.nom ?? ''}`.trim() || String(contact.telephone ?? '')
                    return (
                      <button key={contact.id} type="button" onClick={() => setBroadcastPicked((current) => picked ? current.filter((id) => id !== String(contact.id)) : [...current, String(contact.id)])}
                        style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '9px 10px', border: 'none', borderRadius: 8, background: picked ? '#eef7f3' : 'transparent', cursor: 'pointer', textAlign: 'left' }}>
                        <UserAvatar user={contact} size={40} />
                        <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: '#111b21', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
                        <span style={{ width: 22, height: 22, borderRadius: 6, border: picked ? '1px solid #00a884' : '1px solid #b8c4c9', background: picked ? '#00a884' : '#fff', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{picked && <Check size={14} />}</span>
                      </button>
                    )
                  })}
                {broadcastContacts.length === 0 && <p style={{ fontSize: 13, color: '#667781' }}>{t('messaging.broadcastNoContacts', 'Chargement des contacts…')}</p>}
              </div>
              <p style={{ fontSize: 12.5, color: '#667781', margin: '10px 0 0' }}>
                {broadcastPicked.length > 0
                  ? t('messaging.broadcastPickedCount', '{{count}} destinataire(s) sélectionné(s)', { count: broadcastPicked.length })
                  : t('messaging.broadcastAllAudience', 'Aucune sélection : toute l’audience autorisée.')}
              </p>
            </div>
            <div className={styles.modalRow} style={{ justifyContent: 'space-between', padding: '14px 20px' }}>
              <button className={styles.btnGhost} onClick={() => setBroadcastOpen(false)}>{t('messaging.cancel', 'Annuler')}</button>
              <button className={styles.btnPrimary} onClick={async () => {
                try {
                  const conv = await createBroadcast(broadcastTitle.trim() || t('messaging.newBroadcast', 'Nouvelle diffusion'), broadcastPicked.length ? broadcastPicked : undefined)
                  setActiveId(conv.id); setMobileChat(true); setBroadcastOpen(false); setBroadcastTitle(''); setBroadcastPicked([])
                  notify?.(t('messaging.groupCreated', 'Groupe créé.'))
                } catch { notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error') }
              }}>{t('messaging.create', 'Créer')}</button>
            </div>
          </div>
        </div>
      )}
      {mobileMenuOpen && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 48 }} onClick={() => setMobileMenuOpen(false)} />
          <div className={mobileStyles.menu}>
            <button className={mobileStyles.menuItem} onClick={() => { setMobileMenuOpen(false); setConvSelectMode(true); setSelectedConvs([]); setShowArchived(false) }}>
              <Check size={20} /> {t('messaging.selectConversations', 'Sélectionner des discussions')}
            </button>
            <button className={mobileStyles.menuItem} onClick={() => void markAllRead()}>
              <CheckCheck size={20} /> {t('messaging.markAllRead', 'Tout lire')}
            </button>
          </div>
        </>
      )}
      {(reportFor !== null || reportConversationOpen) && (
        <div className={styles.modalBackdrop} onClick={() => { setReportFor(null); setReportConversationOpen(false) }}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400 }}>
            <h3 className={styles.modalTitle}>{t('messaging.report', 'Signaler')}</h3>
            <textarea className={styles.modalTextarea} value={reportReason} onChange={(e) => setReportReason(e.target.value)} placeholder={t('messaging.reportReason', 'Précisez le motif du signalement')} />
            <div className={styles.modalRow}>
              <button className={styles.btnGhost} onClick={() => { setReportFor(null); setReportConversationOpen(false) }}>{t('messaging.cancel', 'Annuler')}</button>
              <button className={styles.btnPrimary} disabled={!reportReason.trim()} onClick={async () => {
                try {
                  if (reportConversationOpen && activeId !== null) {
                    await api.post(`/api/messaging/conversations/${activeId}/report`, { reason: reportReason.trim() })
                  } else if (reportFor !== null) {
                    await api.post(`/api/messages/${reportFor}/report`, { reason: reportReason.trim() })
                  }
                  notify?.(t('messaging.reportDone', 'Signalement transmis à  l’équipe de modération.'))
                } catch (e: any) { apiFeedback(e) }
                setReportFor(null); setReportConversationOpen(false); setReportReason('')
              }}>{t('messaging.send', 'Envoyer')}</button>
            </div>
          </div>
        </div>
      )}
      {lockPickerOpen && (
        <div className={styles.modalBackdrop} onClick={() => setLockPickerOpen(false)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400 }}>
            <h3 className={styles.modalTitle}>{t('messaging.lockedChats', 'Discussions restreintes')}</h3>
            {lockedConversations.map((c) => {
              const p = peerOf(c, meId)
              const label = (isGroupLike(c) || c.type === 'DIFFUSION') ? (c.titre || t('messaging.group', 'Groupe')) : (p ? `${p.prenom ?? ''} ${p.nom ?? ''}`.trim() : t('messaging.unknown', 'Correspondant'))
              const unlocked = unlockedIds.includes(c.id)
              return (
                <button key={c.id} type="button" onClick={() => { if (unlocked) { setLockPickerOpen(false); setShowLocked(true); setActiveId(c.id); setMobileChat(true) } else { setLockPickerOpen(false); setLockPinInput(''); setLockPromptId(c.id) } }}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 4px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
                  <UserAvatar user={c as any} size={42} variant={isGroupLike(c) ? 'group' : 'user'} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14.5, color: '#111b21', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
                    <span style={{ display: 'block', fontSize: 12, color: '#667781' }}>{unlocked ? t('messaging.unlocked', 'Déverrouillée pour cette session') : t('messaging.lockedProtected', 'Protégée par un code PIN')}</span>
                  </span>
                  <LockKeyhole size={18} color="#54656f" />
                </button>
              )
            })}
            <div className={styles.modalRow}>
              <button className={styles.btnGhost} onClick={() => setLockPickerOpen(false)}>{t('messaging.close', 'Fermer')}</button>
            </div>
          </div>
        </div>
      )}
      {lockPromptId !== null && (
        <div className={styles.modalBackdrop} onClick={() => setLockPromptId(null)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 360 }}>
            <h3 className={styles.modalTitle}>{t('messaging.lockedChat', 'Discussion restreinte')}</h3>
            <p style={{ fontSize: 13, color: '#54656f', margin: '0 0 10px' }}>{t('messaging.enterPinToUnlock', 'Entrez votre code PIN pour ouvrir cette discussion.')}</p>
            <input
              autoFocus
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={lockPinInput}
              onChange={(e) => setLockPinInput(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => { if (e.key === 'Enter' && lockPinInput.length >= 4) void (async () => { if (await lockVerifyFor(lockPromptId, lockPinInput)) { const id = lockPromptId; setLockPromptId(null); setShowLocked(true); setActiveId(id); setMobileChat(true) } else notify?.(t('messaging.incorrectPin', 'Code PIN incorrect.'), 'error') })() }}
              placeholder={t('messaging.yourPin', 'Votre code PIN')}
              style={{ width: '100%', border: '1px solid #d9dee1', borderRadius: 8, padding: '10px 12px', fontSize: 16, outline: 'none', textAlign: 'center', letterSpacing: 4 }}
            />
            <div className={styles.modalRow}>
              <button className={styles.btnGhost} onClick={() => setLockPromptId(null)}>{t('messaging.cancel', 'Annuler')}</button>
              <button className={styles.btnPrimary} disabled={lockPinInput.length < 4} onClick={async () => {
                if (await lockVerifyFor(lockPromptId, lockPinInput)) {
                  const id = lockPromptId
                  setLockPromptId(null); setShowLocked(true); setActiveId(id); setMobileChat(true)
                } else notify?.(t('messaging.incorrectPin', 'Code PIN incorrect.'), 'error')
              }}>{t('messaging.unlock', 'Déverrouiller')}</button>
            </div>
          </div>
        </div>
      )}
      {pinFor !== null && (
        <PinDurationModal onClose={() => setPinFor(null)} onPin={(duree) => {
          void pinMessage(pinFor, duree).catch(() => notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error'))
          setPinFor(null)
        }} />
      )}
      <DocumentViewer
        doc={previewDoc}
        senderLabel={previewDoc?.message && String(previewDoc.message.expediteur?.id ?? '') === meId
          ? t('messaging.you', 'Vous')
          : (() => {
              const fullName = `${previewDoc?.message?.expediteur?.prenom ?? ''} ${previewDoc?.message?.expediteur?.nom ?? ''}`.trim()
              const phone = displayPhone(previewDoc?.message?.expediteur?.telephone)
              return phone && fullName ? `${phone} ~${fullName}` : fullName || t('messaging.document', 'Document')
            })()}
        senderPhoto={previewDoc?.message?.expediteur?.photoProfil ?? null}
        dateLabel={previewDoc?.message ? `${fmtDay(previewDoc.message.createdAt)} à  ${fmtTime(previewDoc.message.createdAt)}` : ''}
        documents={grouped.filter((m) => ['FICHIER', 'IMAGE', 'VIDEO'].includes(m.typeMessage) && Boolean(m.media))}
        onClose={() => setPreviewDoc(null)}
        onNavigate={(msg) => setPreviewDoc({ url: mediaUrl(msg), name: msg.media?.originalName ?? msg.contenu ?? t('messaging.document', 'Document'), mimeType: msg.media?.mimeType ?? undefined, size: msg.media?.size ?? undefined, message: msg })}
        onForward={(msg) => setForwardFor(msg)}
        onReact={(msg, emoji) => fireReaction(msg.id, emoji)}
        onPinToggle={(msg) => { if (msg.pineAt) void unpinMessage(msg.id).catch(() => notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error')); else setPinFor(msg.id) }}
        pinned={Boolean(previewDoc?.message?.pineAt)}
        important={previewDoc?.message ? importantIds.includes(previewDoc.message.id) : false}
        onToggleImportant={(msg) => toggleImportant(msg.id)}
        onSaveDocument={async (msg, file) => { await replaceDocument(msg.id, file) }}
        notify={notify}
      />
      {viewOnceOpen && (
        <ViewOnceOverlay
          key={`${viewOnceOpen.message.id}-${viewOnceOpen.nonce}`}
          message={viewOnceOpen.message}
          notify={notify}
          onClose={() => { setViewOnceOpen(null); void refresh() }}
          viewerLabel={[user?.prenom, user?.nom].filter(Boolean).join(' ') || undefined}
          viewerContact={user?.email ?? user?.telephone ?? undefined}
        />
      )}
      {galleryOpen && (
        <GalleryViewer
          key={`${galleryOpen.messageId}-${galleryOpen.nonce}`}
          messages={messages}
          initialMessageId={galleryOpen.messageId}
          initialIndex={galleryOpen.index}
          meId={meId}
          importantIds={importantIds}
          onClose={() => setGalleryOpen(null)}
          onReply={(msg, target) => { setReplyTo(msg); setReplyTarget(target ?? null); setGalleryOpen(null) }}
          onGoToMessage={(msg) => { setGalleryOpen(null); requestAnimationFrame(() => scrollTo(msg.id)) }}
          onForward={(msg) => { setGalleryOpen(null); setForwardFor(msg) }}
          onReact={(msg, emoji) => fireReaction(msg.id, emoji)}
          onToggleImportantItem={(msg, index) => toggleImportantItem(msg.id, index)}
          isItemImportant={(messageId, index) => importantItems.includes(`${messageId}#${index}`)}
          onToggleImportant={(msg) => toggleImportant(msg.id)}
          onPinToggle={(msg) => {
            if (msg.pineAt) void unpinMessage(msg.id).catch(() => notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error'))
            else { setGalleryOpen(null); setPinFor(msg.id) }
          }}
          onDelete={async (msg, opts) => {
            if (opts?.mode === 'file' && typeof opts.index === 'number') {
              // Album : retire UNE image du tableau, réindexe ses étoiles.
              await removeGalleryItem(msg.id, opts.index)
              setImportantItems((prev) => {
                const next = prev.flatMap((key) => {
                  const [mid, idxStr] = key.split('#')
                  if (String(mid) !== String(msg.id)) return [key]
                  const idx = Number(idxStr)
                  if (idx === opts.index) return []
                  return idx > opts.index ? [`${mid}#${idx - 1}`] : [key]
                })
                try { localStorage.setItem('ms-important-gallery-items', JSON.stringify(next)) } catch { /* stockage indisponible */ }
                return next
              })
              notify?.(t('messaging.gallery.itemRemoved', 'Image supprimée de l’album.'))
              return
            }
            if (String(msg.expediteur?.id ?? '') === meId) {
              await remove(msg.id, 'pour_tous')
              notify?.(t('messaging.deletedForEveryone', 'Message supprimé pour tout le monde.'))
            } else {
              await remove(msg.id, 'pour_moi')
            }
          }}
          notify={notify}
        />
      )}
      {forwardFor && (
        <ForwardModal conversations={conversations} excludeId={activeId} onClose={() => setForwardFor(null)}
          onForward={async (ids) => {
            try {
              await Promise.all(ids.map((id) => forward(forwardFor.id, id)))
              notify?.(t('messaging.forwarded', 'Message transféré.'))
            } catch {
              notify?.(t('messaging.sendError', 'Message non envoyé.'), 'error')
            }
          }} />
      )}

      {mediaOpen && (
        <MediaLibraryModal
          onClose={() => { setMediaOpen(false); setMediaForConversationId(null) }}
          load={mediaLibrary}
          meId={meId}
          conversationId={mediaForConversationId}
          onToggleImportant={toggleImportantMany}
          onChanged={() => void refresh()}
          onOpenInConversation={({ messageId, index, conversationId }) => {
            setMediaOpen(false)
            setMediaForConversationId(null)
            setActiveId(conversationId)
            setMobileChat(true)
            setReplyTo(null)
            setReplyTarget(null)
            // L’icône « message » renvoie à l’emplacement exact du message :
            // on ouvre la galerie sur CE message, dans SA conversation.
            setGalleryOpen({ messageId, index, nonce: Date.now() })
          }}
        />
      )}
      <input ref={docInputRef} type="file" hidden multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.md,.csv,.rtf,.zip"
        onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) setDocumentComposerFiles(files); event.target.value = '' }} />
      <input ref={stickerInputRef} type="file" hidden accept="image/*"
        onChange={(event) => { const f = event.target.files?.[0]; if (f) setStickerComposerFiles([f]); event.target.value = '' }} />
      {mediaLightbox && (
        <div className={styles.mediaLightbox} onClick={() => setMediaLightbox(null)} role="dialog" aria-modal="true" aria-label={t('messaging.mediaPreview', 'Aperçu du média')}>
          <img src={mediaLightbox} alt="" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
      {documentToSend && (
        <DocumentSendModal
          fileName={documentToSend.name}
          onClose={() => setDocumentToSend(null)}
          onSend={async (ids) => {
            let sent = 0
            for (const id of ids) { if (await onFile(documentToSend, id)) sent++ }
            if (sent === ids.length) notify?.(t('messaging.documentSent', 'Document envoyé.'))
            else if (sent > 0) notify?.(t('messaging.documentPartiallySent', 'Document envoyé à  certaines discussions seulement.'), 'error')
            else notify?.(t('messaging.attachError', 'Piéce jointe refusée.'), 'error')
          }}
        />
      )}
      {scheduleTextOpen && (
        <ScheduleSendModal
          onClose={() => setScheduleTextOpen(false)}
          allowRecurrence={active?.type === 'DIFFUSION'}
          onConfirm={async (date, recurrence) => { setScheduleTextOpen(false); await doSend(date, recurrence) }}
        />
      )}
      {inviteRelativeOpen && <InviteRelativeModal onClose={() => setInviteRelativeOpen(false)} />}
      {callLinkOpen && <CallLinkModal onClose={() => setCallLinkOpen(false)} notify={notify} />}
      {showEvent && (
        <EventCreateModal conversationId={activeId} onClose={() => setShowEvent(false)} onCreate={(event) => {
          if (activeId) {
            const lines = [event.titre]
            if (event.description) lines.push(event.description)
            if (event.dateDebut) lines.push(`${t('messaging.eventStart', 'Début')} : ${new Date(event.dateDebut).toLocaleString('fr-FR')}`)
            if (event.lieu?.name) lines.push(`${t('messaging.eventPlace', 'Lieu')} : ${event.lieu.name} — ${googleMapsUrl(event.lieu.latitude, event.lieu.longitude, event.lieu.placeId)}`)
            void sendMessage(activeId, lines.join('\n'), {
              typeMessage: 'INTERACTIF',
              payload: {
                kind: 'event',
                id: event.id,
                eventId: event.id,
                token: event.shareToken,
                shareUrl: event.shareUrl,
                rsvp: event.rsvp,
                titre: event.titre,
                description: event.description,
                dateDebut: event.dateDebut,
                dateFin: event.dateFin,
                lieu: event.lieu,
                lienAppel: event.lienAppel,
                lienAppelUrl: event.lienAppelUrl,
                organisateur: event.organisateur,
              },
            })
          }
          setShowEvent(false)
        }} />
      )}
      {infoMessage && (() => {
        const m = infoMessage
        return (
          <div className={styles.modalBackdrop} onClick={() => setInfoMessage(null)}>
            <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 380 }}>
              <h3 className={styles.modalTitle}>{t('messaging.info', 'Infos du message')}</h3>
              <div style={{ fontSize: 13, color: '#54656f', lineHeight: 1.8 }}>
                <div>{t('messaging.from', 'De')} : <strong style={{ color: '#111b21' }}>{String(m.expediteur?.prenom ?? '')} {String(m.expediteur?.nom ?? '')}</strong></div>
                <div>{t('messaging.date', 'Date')} : <strong style={{ color: '#111b21' }}>{m.createdAt ? new Date(m.createdAt).toLocaleString('fr-FR') : '—'}</strong></div>
                <div>{t('messaging.type', 'Type')} : <strong style={{ color: '#111b21' }}>{m.typeMessage}</strong></div>
              </div>
              <div className={styles.modalRow}>
                <button className={styles.btnGhost} onClick={() => setInfoMessage(null)}>{t('messaging.close', 'Fermer')}</button>
              </div>
            </div>
          </div>
        )
      })()}
      {showNewConversation && (
        <NewConversationModal
          canCreateGroup={canCreateGroup}
          onClose={() => setShowNewConversation(false)}
          onDirect={(contact) => {
            setShowNewConversation(false)
            void openContactChat(contact)
          }}
          onNewEvent={() => setShowEvent(true)}
          onNewContact={() => setNewContactOpen(true)}
          onNewCommunity={() => setCommunityOpen(true)}
          onNewBroadcast={() => setBroadcastOpen(true)}
          canCreateCommunity={canCreateCommunity}
          canBroadcast={canBroadcast}
          frequent={frequent}
          onNewGroup={(contacts, community) => {
            setShowNewConversation(false)
            setGroupDraft({ contacts, community })
          }}
        />
      )}
      {inviteGroupFor && <QrInviteModal group={inviteGroupFor} onClose={() => setInviteGroupFor(null)} />}
      {groupDraft && (
        <CreateGroupModal
          initial={groupDraft.contacts}
          community={groupDraft.community}
          communityId={groupDraft.communityId ?? null}
          onClose={() => setGroupDraft(null)}
          onCreated={(conv) => {
            setGroupDraft(null)
            setActiveId(conv.id)
            loadFilters()
            setInviteGroupFor(conv)
            notify?.(t('messaging.groupCreated', 'Groupe créé.'))
          }}
        />
      )}
      {editId !== null && (
        <div className={styles.modalBackdrop} onClick={() => setEditId(null)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.modalTitle}>{t('messaging.edit', 'Modifier le message')}</h3>
            <textarea className={styles.modalTextarea} value={editText} onChange={(e) => setEditText(e.target.value)} />
            <div className={styles.modalRow}>
              <button className={styles.btnGhost} onClick={() => setEditId(null)}>{t('common.cancel', 'Annuler')}</button>
              <button className={styles.btnPrimary} onClick={async () => { if (editText.trim()) await edit(editId, editText.trim()); setEditId(null) }}>{t('common.save', 'Enregistrer')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MenuItem({ icon, label, onClick, highlight }: { icon: React.ReactNode; label: string; onClick: () => void; highlight?: boolean }) {
  return <button className={`${styles.menuItem} ${highlight ? styles.menuItemHighlight : ''}`} onClick={onClick}>{icon}{label}</button>
}
