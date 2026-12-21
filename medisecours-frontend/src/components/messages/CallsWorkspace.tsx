'use client'

/**
 * Espace Appels : favoris réordonnables, historique réel et pavé numérique.
 * Les appels passent toujours par le backend puis Jitsi via CallProvider.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { Reorder, useDragControls } from 'framer-motion'
import {
  ArrowLeft, Bell, Check, Link2, Lock, MessageCircle, Pencil,
  Plus, Search, Trash2, UserRound, UsersRound, X,
} from 'lucide-react'
import { WhatsAppMoreDotsIcon, WhatsAppPhoneIcon, WhatsAppPhoneIncomingIcon, WhatsAppPhoneMissedIcon, WhatsAppPhoneOutgoingIcon, WhatsAppPhonePlusIcon, WhatsAppReorderHandleIcon, WhatsAppVideoIcon } from './CallIcons'
import { getCallSoundSettings, setCallSoundSettings, type CallSoundSettings } from './callSounds'
import { useAuth } from '@/hooks/useAuth'
import { destinationForUser } from '@/lib/auth-routing'
import api from '@/api/axios'
import { useToast } from '../ui/Toast'
import UserAvatar from './UserAvatar'
import mobileStyles from './MobileMessaging.module.css'
import NewConversationModal from './NewConversationModal'
import CallLinkModal from './CallLinkModal'
import { useCalls, type CallKind } from './CallProvider'
import styles from './CallsWorkspace.module.css'

type Contact = {
  id: string
  nom?: string | null
  prenom?: string | null
  displayName?: string
  telephone?: string | null
  photoProfil?: string | null
  type?: string
}

type Favorite = {
  id: string
  displayName: string
  telephone: string
  photoProfil: string
  type: string
}

type CallItem = {
  id: number
  conversationId?: number | null
  kind: CallKind
  statut: string
  direction: 'IN' | 'OUT'
  missed: boolean
  duree: number
  createdAt: string
  peer: Contact | null
  roomName?: string | null
}

type View = 'history' | 'favorites' | 'favoritesEdit' | 'dialpad' | 'newCall'
type PickerMode = 'call' | 'favorite' | null

const KEYS = [
  { digit: '1', letters: '' },
  { digit: '2', letters: 'ABC' },
  { digit: '3', letters: 'DEF' },
  { digit: '4', letters: 'GHI' },
  { digit: '5', letters: 'JKL' },
  { digit: '6', letters: 'MNO' },
  { digit: '7', letters: 'PQRS' },
  { digit: '8', letters: 'TUV' },
  { digit: '9', letters: 'WXYZ' },
  { digit: '+', letters: '' },
  { digit: '0', letters: '' },
  { digit: 'back', letters: '' },
]

function labelOf(contact: Contact | Favorite | null): string {
  if (!contact) return ''
  const name = String((contact as Contact).displayName ?? `${(contact as Contact).prenom ?? ''} ${(contact as Contact).nom ?? ''}`).trim()
  return name || String(contact.telephone ?? '')
}

function digits(value?: string | null): string {
  return String(value ?? '').replace(/\D/g, '')
}

function CallIllustration() {
  return (
    <div className={styles.illustration} aria-hidden="true">
      <div className={styles.screen}>
        <div className={styles.greenPanel}><span /><span /><span /></div>
        <div className={styles.creamPanel}><WhatsAppPhoneIcon size={42} color="#00a884" /></div>
      </div>
      <div className={styles.laptopBase} />
    </div>
  )
}

function PhonePlusIcon() {
  return <WhatsAppPhonePlusIcon size={26} />
}

const HIDDEN_CALLS_KEY = 'ms_hidden_call_ids'
function loadHiddenCalls(): number[] {
  try { return JSON.parse(window.localStorage.getItem(HIDDEN_CALLS_KEY) ?? '[]') as number[] } catch { return [] }
}
function saveHiddenCalls(ids: number[]) {
  try { window.localStorage.setItem(HIDDEN_CALLS_KEY, JSON.stringify(ids)) } catch { /* stockage indisponible */ }
}

function formatCallTime(iso: string, locale: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  if (sameDay) return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date)
  const diffDays = Math.floor((new Date(now.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86_400_000)
  if (diffDays >= 1 && diffDays < 7) return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date)
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)
}

function formatDurationLabel(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60); const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

type CallGroup = { key: string; representative: CallItem; items: CallItem[] }

function DotsIcon() {
  return <WhatsAppMoreDotsIcon size={24} color="#111b21" />
}

/** Petit chevron vers le bas, sous l’heure, qui ouvre le menu de l’appel. */
function ChevronDownIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9.5l6 6 6-6" />
    </svg>
  )
}

/** Icône « Message » du menu d’appel : bulle avec lignes, fidèle à WhatsApp. */
function MessageMenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 5h15a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H11l-4.5 3.8v-3.8h-2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
      <path d="M7.5 9.2h9M7.5 12.4h6" />
    </svg>
  )
}

/** Icône « Sélectionner des appels » : case carrée cochée. */
function SelectCallsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
      <path d="M7.5 12.2l3 3 6-6.4" />
    </svg>
  )
}

/** Icône « Supprimer » du menu d’appel : corbeille à couvercle. */
function TrashMenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6.5h16" />
      <path d="M9.5 6.5V4.6h5v1.9" />
      <path d="M6 6.5l.9 13.2h10.2L18 6.5" />
      <path d="M10 10.2v6.4M14 10.2v6.4" />
    </svg>
  )
}

/** Ligne de favori en mode édition : glisser par la poignée « = », retirer par ✕. */
function FavoriteEditRow({ favorite, onRemove }: { favorite: Favorite; onRemove: (id: string) => void }) {
  const dragControls = useDragControls()
  return (
    <Reorder.Item value={favorite} dragListener={false} dragControls={dragControls} style={{ listStyle: 'none' }}>
      <div className={styles.row}>
        <span
          className={styles.dragHandle}
          onPointerDown={(e) => dragControls.start(e)}
          title="Réordonner"
          aria-label="Réordonner"
          role="button"
          tabIndex={0}
        >
          <WhatsAppReorderHandleIcon size={20} color="#111b21" />
        </span>
        <UserAvatar user={favorite as any} size={50} className={styles.avatar} />
        <span className={styles.rowName}>{favorite.displayName || favorite.telephone}</span>
        <button className={styles.removeButton} title="Retirer" aria-label="Retirer des favoris" onClick={() => onRemove(favorite.id)}><X size={20} /></button>
      </div>
    </Reorder.Item>
  )
}

type Role = 'patient' | 'medecin' | 'personnel' | 'admin' | 'etablissement'

export default function CallsWorkspace({ role, onClose, notify, onOpenConversation }: {
  role: Role
  onClose: () => void
  notify?: (message: string, kind?: 'success' | 'error') => void
  /** Ouvre la conversation d’un appel depuis le menu « Message ». */
  onOpenConversation?: (conversationId: number) => void
}) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const { startCall, callUser, activeCall } = useCalls()
  const [view, setView] = useState<View>('history')
  const [query, setQuery] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [pickerMode, setPickerMode] = useState<PickerMode>(null)
  const [callLinkOpen, setCallLinkOpen] = useState(false)
  const [favorites, setFavorites] = useState<Favorite[]>([])
  const [draftFavorites, setDraftFavorites] = useState<Favorite[]>([])
  const [calls, setCalls] = useState<CallItem[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [dialValue, setDialValue] = useState('')
  const [loading, setLoading] = useState(true)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedCallIds, setSelectedCallIds] = useState<number[]>([])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [soundSettings, setSoundSettings] = useState<CallSoundSettings>({ ringtone: true, vibration: true })
  const [hiddenIds, setHiddenIds] = useState<number[]>([])

  const newCallScrollRef = useRef<HTMLDivElement>(null)
  const loadedRef = useRef(false)
  const dashboardHref = user ? destinationForUser(user) : `/${role}`
  const profileHref = role === 'medecin' ? '/medecin/profil'
    : role === 'personnel' ? '/personnel/profil'
      : role === 'admin' ? '/admin/profil' : '/profil'
  const notificationsHref = role === 'medecin' ? '/medecin/notifications'
    : role === 'personnel' ? '/personnel/notifications'
      : role === 'admin' ? '/admin/notifications' : '/patient/notifications'

  const load = useCallback(async () => {
    try {
      const [settings, history, directory] = await Promise.all([
        api.get('/api/me/messaging-settings'),
        api.get('/api/calls', { params: { itemsPerPage: 100 } }),
        api.get('/api/messaging/contacts'),
      ])
      const favs = Array.isArray(settings.data?.callFavorites) ? settings.data.callFavorites : []
      setFavorites(favs)
      setDraftFavorites(favs)
      const hidden = loadHiddenCalls()
      setHiddenIds(hidden)
      setCalls((history.data?.items ?? []).filter((c: CallItem) => !hidden.includes(c.id)))
      setContacts(directory.data?.items ?? [])
    } catch {
      notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [notify, t])

  useEffect(() => {
    if (loadedRef.current) return
    loadedRef.current = true
    setSoundSettings(getCallSoundSettings())
    void Promise.resolve().then(load)
  }, [load])

  // Recharger l'historique quand un appel lancé depuis cet écran se termine.
  const prevActiveRef = useRef<unknown>(null)
  useEffect(() => {
    if (prevActiveRef.current && !activeCall) void load()
    prevActiveRef.current = activeCall
  }, [activeCall, load])

  const deleteCalls = useCallback((ids: number[]) => {
    setCalls((current) => current.filter((c) => !ids.includes(c.id)))
    setHiddenIds((current) => {
      const next = Array.from(new Set([...current, ...ids]))
      saveHiddenCalls(next)
      return next
    })
    setMenuFor(null)
  }, [])

  const clearHistory = useCallback(() => {
    setCalls((current) => {
      const ids = current.map((c) => c.id)
      setHiddenIds((prev) => { const next = Array.from(new Set([...prev, ...ids])); saveHiddenCalls(next); return next })
      return []
    })
    setMenuOpen(false)
    toast.success(t('messaging.callsPage.historyCleared'))
  }, [t, toast])

  const saveFavorites = useCallback(async (next: Favorite[]) => {
    setFavorites(next)
    setDraftFavorites(next)
    try {
      await api.patch('/api/me/messaging-settings', { callFavorites: next })
      toast.success(t('messaging.callsPage.favoritesSaved'))
    } catch {
      toast.error(t('messaging.settings.saveError'))
    }
  }, [t, toast])

  const addFavorite = useCallback(async (contact: Contact) => {
    if (favorites.some((f) => f.id === contact.id)) {
      setPickerMode(null)
      return
    }
    await saveFavorites([...favorites, {
      id: contact.id,
      displayName: labelOf(contact),
      telephone: String(contact.telephone ?? ''),
      photoProfil: String(contact.photoProfil ?? ''),
      type: String(contact.type ?? ''),
    }])
    toast.success(t('messaging.callsPage.favoriteAdded'))
    setPickerMode(null)
  }, [favorites, saveFavorites, t, toast])

  const callContact = useCallback(async (contact: Contact | Favorite, kind: CallKind) => {
    await callUser(String(contact.id), kind)
  }, [callUser])

  const callRecent = useCallback(async (item: CallItem, kind: CallKind) => {
    if (!item.conversationId || !item.peer) {
      await callContact(item.peer as Favorite, kind)
      return
    }
    await startCall(Number(item.conversationId), kind)
  }, [callContact, startCall])

  /** « Message » : ouvre la discussion de l’appel (la crée si besoin). */
  const openMessage = useCallback((item: CallItem) => {
    if (item.conversationId && onOpenConversation) { onOpenConversation(Number(item.conversationId)); return }
    if (!item.peer?.id) return
    void api.post('/api/messaging/direct', { userId: item.peer.id })
      .then((r) => {
        const id = r.data?.conversation?.id
        if (id && onOpenConversation) onOpenConversation(Number(id))
      })
      .catch(() => notify?.(t('messaging.error', 'Une erreur est survenue.'), 'error'))
  }, [onOpenConversation, notify, t])

  const filteredFavorites = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return favorites.filter((f) => !needle || `${f.displayName} ${f.telephone}`.toLowerCase().includes(needle))
  }, [favorites, query])

  const filteredCalls = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return calls.filter((c) => !needle || `${labelOf(c.peer)} ${c.peer?.telephone ?? ''}`.toLowerCase().includes(needle))
  }, [calls, query])

  const groupedCalls = useMemo<CallGroup[]>(() => {
    const map = new Map<string, CallGroup>()
    const order: CallGroup[] = []
    for (const item of filteredCalls) {
      const day = item.createdAt ? item.createdAt.slice(0, 10) : 'unknown'
      const key = `${item.peer?.id ?? labelOf(item.peer)}|${day}`
      const existing = map.get(key)
      if (existing) existing.items.push(item)
      else { const g: CallGroup = { key, representative: item, items: [item] }; map.set(key, g); order.push(g) }
    }
    return order
  }, [filteredCalls])

  const groupedContacts = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const list = contacts.filter((c) => !needle || `${labelOf(c)} ${c.telephone ?? ''}`.toLowerCase().includes(needle))
    const map = new Map<string, Contact[]>()
    for (const contact of list) {
      const letter = (contact.nom ?? labelOf(contact) ?? '#').charAt(0).toUpperCase()
      if (!map.has(letter)) map.set(letter, [])
      map.get(letter)!.push(contact)
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b, 'fr'))
  }, [contacts, query])

  const jumpToLetter = (letter: string) => {
    const container = newCallScrollRef.current
    if (!container) return
    const available = groupedContacts.map(([value]) => value)
    const exact = available.includes(letter) ? letter : available.find((value) => value >= letter)
    if (!exact) { container.scrollTop = container.scrollHeight; return }
    const target = container.querySelector<HTMLElement>(`[data-call-letter="${exact}"]`)
    if (!target) return
    container.scrollTop = Math.max(0, target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 6)
  }

  const dialMatches = useMemo(() => {
    const typed = dialValue.trim().toLowerCase()
    const typedDigits = digits(dialValue)
    if (!typed) return []
    return contacts.filter((c) =>
      (typedDigits.length >= 2 && digits(c.telephone).includes(typedDigits))
      || labelOf(c).toLowerCase().includes(typed),
    ).slice(0, 8)
  }, [contacts, dialValue])

  const listHeader = (title: string, actions?: React.ReactNode, onBack?: () => void) => (
    <div className={styles.backRow}>
      {onBack && <button className={styles.iconButton} onClick={onBack} title={t('messaging.callsPage.back')}><ArrowLeft size={22} /></button>}
      <h2 className={styles.backTitle}>{title}</h2>
      {actions}
    </div>
  )

  return (
    <div className={styles.workspace} style={{ gridColumn: '2 / -1' }}>
      <aside className={styles.listPane}>
        {view === 'history' && (
          <>
            {/* L’en-tête « Appels » reste TOUJOURS visible ; seule la ligne
                de recherche est remplacée par la barre de sélection. */}
            <div className={styles.header}>
              <h1 className={styles.headerTitle}>{t('messaging.callsPage.title')}</h1>
              <div style={{ position: 'relative' }}>
                <button className={styles.iconButton} onClick={() => setMenuOpen((v) => !v)} title={t('messaging.callsPage.more')} aria-label={t('messaging.callsPage.more')} aria-expanded={menuOpen}><WhatsAppMoreDotsIcon size={22} color="#111b21" /></button>
                {menuOpen && (
                  <div className={styles.headerMenu} role="menu" data-testid="calls-header-menu">
                    <button className={styles.headerMenuItem} role="menuitem" onClick={() => { setMenuOpen(false); setSelectedCallIds([]); setSelectMode(true) }}>
                      <SelectCallsIcon /> {t('messaging.callsPage.selectCalls', 'Sélectionner des appels')}
                    </button>
                    <button className={styles.headerMenuItem} role="menuitem" onClick={() => { setMenuOpen(false); clearHistory() }}>
                      <TrashMenuIcon /> {t('messaging.callsPage.clearHistory', 'Effacer le journal d’appels')}
                    </button>
                  </div>
                )}
              </div>
              <button className={styles.greenButton} title={t('messaging.callsPage.newCall')} onClick={() => { setQuery(''); setView('newCall') }}><PhonePlusIcon /></button>
            </div>
            {selectMode ? (
              <div className={styles.selectionBar} data-testid="calls-selection-bar">
                <button className={styles.iconButton} onClick={() => { setSelectMode(false); setSelectedCallIds([]) }} aria-label={t('messaging.cancel', 'Annuler')} title={t('messaging.cancel', 'Annuler')}><X size={22} /></button>
                <span className={styles.selectionCount} data-testid="calls-selection-count">
                  {/* Comme la capture WhatsApp : « 0 sélectionnés », « 1 sélectionné », « 3 sélectionnés ». */}
                  {selectedCallIds.length} {selectedCallIds.length === 1 ? t('messaging.callsPage.selected', 'sélectionné') : t('messaging.callsPage.selectedPlural', 'sélectionnés')}
                </span>
                {selectedCallIds.length > 0 && (
                  <button className={`${styles.iconButton} ${styles.selectionTrash}`} onClick={() => { deleteCalls(selectedCallIds); setSelectedCallIds([]); setSelectMode(false) }} aria-label={t('messaging.delete', 'Supprimer')} title={t('messaging.delete', 'Supprimer')} data-testid="calls-selection-delete">
                    <TrashMenuIcon />
                  </button>
                )}
              </div>
            ) : (
              <div className={styles.searchRow}>
                <Search size={18} color="#8696a0" />
                <input className={styles.searchInput} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('messaging.callsPage.searchPlaceholder')} />
              </div>
            )}
            <div className={styles.scroll}>
              {!selectMode && (<>
              <div className={styles.sectionRow}>
                <h3 className={styles.sectionTitle}>{t('messaging.callsPage.favorites')}</h3>
                {favorites.length > 0 && (
                  <button className={styles.seeAll} onClick={() => { setDraftFavorites(favorites); setView('favorites') }}>{t('messaging.callsPage.seeAll')}</button>
                )}
              </div>
              {loading && <p className={styles.emptyList}>{t('messaging.settings.loading')}</p>}
              {!loading && filteredFavorites.length === 0 && <p className={styles.emptyList}>{t('messaging.callsPage.noFavorites')}</p>}
              {filteredFavorites.slice(0, 3).map((favorite) => (
                <div className={styles.row} key={favorite.id}>
                  <UserAvatar user={favorite as any} size={50} className={styles.avatar} />
                  <span className={styles.rowName}>{favorite.displayName || favorite.telephone}</span>
                  {favorite.type !== 'COMMUNAUTE' && (
                    <span className={styles.callActions}>
                      <button className={styles.callIcon} title={t('messaging.videoCall')} onClick={() => void callContact(favorite, 'VIDEO')}><WhatsAppVideoIcon size={22} /></button>
                      <button className={styles.callIcon} title={t('messaging.call')} onClick={() => void callContact(favorite, 'AUDIO')}><WhatsAppPhoneIcon size={20} /></button>
                    </span>
                  )}
                </div>
              ))}
              </>)}
              <div className={styles.sectionRow}>
                <h3 className={styles.sectionTitle}>{t('messaging.callsPage.recents')}</h3>
              </div>
              {!loading && filteredCalls.length === 0 && <p className={styles.emptyList}>{t('messaging.callsPage.noRecents')}</p>}
              {/* En sélection, WhatsApp liste CHAQUE appel individuellement
                  (plus de regroupement) : chaque case coche un seul appel. */}
              {selectMode ? filteredCalls.map((item) => {
                const checked = selectedCallIds.includes(item.id)
                const toggleOne = () => setSelectedCallIds((cur) => cur.includes(item.id) ? cur.filter((x) => x !== item.id) : [...cur, item.id])
                return (
                  <div className={styles.rowWrap} key={`sel-${item.id}`}>
                    <div className={`${styles.row} ${checked ? styles.rowOpen : ''}`} role="checkbox" aria-checked={checked} tabIndex={0}
                      onClick={toggleOne}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleOne() } }}>
                      <button type="button" className={`${styles.callCheck} ${checked ? styles.callCheckOn : ''}`} aria-pressed={checked} aria-label={t('messaging.select', 'Sélectionner')}
                        onClick={(e) => { e.stopPropagation(); toggleOne() }}>
                        {checked && <Check size={16} strokeWidth={3} />}
                      </button>
                      <UserAvatar user={item.peer as any} size={50} className={styles.avatar} />
                      <div className={styles.rowBody}>
                        <div className={styles.rowName}>{labelOf(item.peer)}</div>
                        <div className={styles.rowMeta}>
                          {item.missed ? <WhatsAppPhoneMissedIcon size={19} /> : item.direction === 'IN' ? <WhatsAppPhoneIncomingIcon size={19} color="#54656f" /> : <WhatsAppPhoneOutgoingIcon size={19} color="#54656f" />}
                          <span className={item.missed ? styles.missed : undefined}>{item.missed ? t('messaging.callsPage.missed') : item.direction === 'IN' ? t('messaging.callsPage.incoming') : t('messaging.callsPage.outgoing')}</span>
                        </div>
                      </div>
                      <span className={styles.rowTimeCol}><span className={styles.rowTime}>{formatCallTime(item.createdAt, document.documentElement.lang || 'fr-FR')}</span></span>
                    </div>
                  </div>
                )
              }) : groupedCalls.map((group) => {
                const item = group.representative
                const open = menuFor === group.key
                return (
                  <div className={styles.rowWrap} key={group.key}>
                    <div className={`${styles.row} ${open ? styles.rowOpen : ''}`} role="button" tabIndex={0}
                      onClick={() => {
                        if (selectMode) {
                          const ids = group.items.map((i) => i.id)
                          setSelectedCallIds((cur) => ids.every((id) => cur.includes(id)) ? cur.filter((id) => !ids.includes(id)) : Array.from(new Set([...cur, ...ids])))
                          return
                        }
                        setMenuFor(open ? null : group.key)
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!selectMode) setMenuFor(open ? null : group.key) } }}
                      aria-expanded={selectMode ? undefined : open}
                      onContextMenu={(e) => { e.preventDefault(); deleteCalls(group.items.map((i) => i.id)) }}>
                      {selectMode && (
                        <button
                          type="button"
                          className={`${styles.callCheck} ${group.items.every((i) => selectedCallIds.includes(i.id)) ? styles.callCheckOn : ''}`}
                          aria-pressed={group.items.every((i) => selectedCallIds.includes(i.id))}
                          aria-label={t('messaging.select', 'Sélectionner')}
                          onClick={(e) => {
                            e.stopPropagation()
                            const ids = group.items.map((i) => i.id)
                            setSelectedCallIds((cur) => ids.every((id) => cur.includes(id)) ? cur.filter((id) => !ids.includes(id)) : Array.from(new Set([...cur, ...ids])))
                          }}
                        >
                          {group.items.every((i) => selectedCallIds.includes(i.id)) && <Check size={16} strokeWidth={3} />}
                        </button>
                      )}
                      <UserAvatar user={item.peer as any} size={50} className={styles.avatar} />
                      <div className={styles.rowBody}>
                        <div className={styles.rowName}>{labelOf(item.peer)}{group.items.length > 1 ? ` (${group.items.length})` : ''}</div>
                        <div className={styles.rowMeta}>
                          {item.missed ? <WhatsAppPhoneMissedIcon size={19} /> : item.direction === 'IN' ? <WhatsAppPhoneIncomingIcon size={19} color="#54656f" /> : <WhatsAppPhoneOutgoingIcon size={19} color="#54656f" />}
                          <span className={item.missed ? styles.missed : undefined}>
                            {item.missed ? t('messaging.callsPage.missed') : item.direction === 'IN' ? t('messaging.callsPage.incoming') : t('messaging.callsPage.outgoing')}
                          </span>
                        </div>
                      </div>
                      <span className={styles.rowTimeCol}>
                        <span className={styles.rowTime}>{formatCallTime(item.createdAt, document.documentElement.lang || 'fr-FR')}</span>
                        {!selectMode && <button
                          type="button"
                          className={styles.chevronBtn}
                          aria-label={t('messaging.callsPage.callOptions', 'Options de l’appel')}
                          title={t('messaging.callsPage.callOptions', 'Options de l’appel')}
                          aria-expanded={open}
                          onClick={(e) => { e.stopPropagation(); setMenuFor(open ? null : group.key) }}
                        >
                          <ChevronDownIcon />
                        </button>}
                      </span>
                    </div>
                    {open && (
                      <div className={styles.callMenu} role="menu" data-testid="call-row-menu">
                        <button type="button" className={styles.callMenuItem} role="menuitem" onClick={() => { setMenuFor(null); openMessage(item) }}>
                          <MessageMenuIcon /> {t('messaging.message', 'Message')}
                        </button>
                        <button type="button" className={styles.callMenuItem} role="menuitem" onClick={() => { setMenuFor(null); void callRecent(item, 'VIDEO') }}>
                          <WhatsAppVideoIcon size={20} /> {t('messaging.callsPage.videoCall', 'Appel vidéo')}
                        </button>
                        <button type="button" className={styles.callMenuItem} role="menuitem" onClick={() => { setMenuFor(null); void callRecent(item, 'AUDIO') }}>
                          <WhatsAppPhoneIcon size={19} /> {t('messaging.callsPage.voiceCall', 'Appel vocal')}
                        </button>
                        <div className={styles.callMenuSep} />
                        <button type="button" className={styles.callMenuItem} role="menuitem" onClick={() => deleteCalls(group.items.map((i) => i.id))}>
                          <TrashMenuIcon /> {t('messaging.delete', 'Supprimer')}
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}

        {view === 'favorites' && (
          <>
            {listHeader(t('messaging.callsPage.allFavorites'), (
              <>
                {/* Ordre fidèle à WhatsApp : crayon puis plus, collés à droite. */}
                <button className={styles.iconButton} title={t('messaging.callsPage.editFavorites')} onClick={() => { setDraftFavorites(favorites); setView('favoritesEdit') }}><Pencil size={20} /></button>
                <button className={styles.iconButton} title={t('messaging.callsPage.addFavorite')} onClick={() => setPickerMode('favorite')}><Plus size={22} /></button>
              </>
            ), () => setView('history'))}
            <div className={styles.scroll}>
              {favorites.length === 0 && <p className={styles.emptyList}>{t('messaging.callsPage.noFavorites')}</p>}
              {favorites.map((favorite) => (
                <div className={styles.row} key={favorite.id}>
                  <UserAvatar user={favorite as any} size={50} className={styles.avatar} />
                  <span className={styles.rowName}>{favorite.displayName || favorite.telephone}</span>
                  {favorite.type !== 'COMMUNAUTE' && (
                    <span className={styles.callActions}>
                      <button className={styles.callIcon} title={t('messaging.videoCall')} onClick={() => void callContact(favorite, 'VIDEO')}><WhatsAppVideoIcon size={22} /></button>
                      <button className={styles.callIcon} title={t('messaging.call')} onClick={() => void callContact(favorite, 'AUDIO')}><WhatsAppPhoneIcon size={20} /></button>
                    </span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {view === 'favoritesEdit' && (
          <>
            {listHeader(t('messaging.callsPage.editFavorites'), (
              <button className={styles.iconButton} title={t('messaging.callsPage.saveFavorites')} onClick={() => { void saveFavorites(draftFavorites); setView('favorites') }}><Check size={23} /></button>
            ), () => setView('favorites'))}
            <div className={styles.scroll}>
              {draftFavorites.length === 0 && <p className={styles.emptyList}>{t('messaging.callsPage.noFavorites')}</p>}
              <Reorder.Group axis="y" values={draftFavorites} onReorder={setDraftFavorites} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {draftFavorites.map((favorite) => (
                  <FavoriteEditRow
                    key={favorite.id}
                    favorite={favorite}
                    onRemove={(id) => setDraftFavorites((current) => current.filter((f) => f.id !== id))}
                  />
                ))}
              </Reorder.Group>
            </div>
          </>
        )}

        {view === 'newCall' && (
          <>
            {listHeader(t('messaging.callsPage.newCall'), undefined, () => setView('history'))}
            <div className={styles.newCallSearch}>
              <Search size={18} color="#8696a0" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('messaging.callsPage.searchPlaceholder')} autoFocus />
            </div>
            <div className={styles.newCallActions}>
              <button onClick={() => setCallLinkOpen(true)}>
                <span className={styles.newCallCircleAccent}><Link2 size={22} /></span>
                <span>{t('messaging.callsPage.newLink')}</span>
              </button>
              <button onClick={() => { setDialValue(''); setView('dialpad') }}>
                <span className={styles.newCallCircleAccent}><DotsIcon /></span>
                <span>{t('messaging.callsPage.callNumber')}</span>
              </button>
            </div>
            <div ref={newCallScrollRef} className={styles.newCallScroll}>
              {groupedContacts.map(([letter, list]) => (
                <div key={letter}>
                  <div data-call-letter={letter} className={styles.newCallLetter}>{letter}</div>
                  {list.map((contact) => (
                    <div className={styles.newCallRow} key={contact.id}>
                      <UserAvatar user={contact as any} size={48} />
                      <span className={styles.newCallName}>{labelOf(contact)}</span>
                      <button className={styles.callIcon} title={t('messaging.videoCall')} onClick={() => void callContact(contact, 'VIDEO')}><WhatsAppVideoIcon size={22} /></button>
                      <button className={styles.callIcon} title={t('messaging.call')} onClick={() => void callContact(contact, 'AUDIO')}><WhatsAppPhoneIcon size={20} /></button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div className={styles.newCallIndex}>
              {['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')].map((letter) => (
                <button key={letter} onClick={() => jumpToLetter(letter)}>{letter}</button>
              ))}
            </div>
          </>
        )}

        {view === 'dialpad' && (
          <>
            {listHeader(t('messaging.callsPage.dialpadTitle'), undefined, () => setView('history'))}
            <div className={styles.dialPane}>
              <input
                className={styles.dialInput}
                value={dialValue}
                onChange={(e) => setDialValue(e.target.value)}
                placeholder={t('messaging.callsPage.dialpadPlaceholder')}
                inputMode="tel"
              />
              <p className={styles.dialHint}>{t('messaging.callsPage.dialpadHint')}</p>
              {dialMatches.map((contact) => (
                <button className={styles.match} key={contact.id} onClick={() => void callContact(contact, 'AUDIO')}>
                  <UserAvatar user={contact as any} size={36} className={styles.avatar} />
                  <span style={{ flex: 1, fontSize: 14 }}>{labelOf(contact)}</span>
                  <WhatsAppPhoneIcon size={18} color="#00a884" />
                </button>
              ))}
              {dialValue.length >= 8 && dialMatches.length === 0 && <p className={styles.notice}>{t('messaging.callsPage.unknownNumber')}</p>}
              <div className={styles.keypad}>
                {KEYS.map((key) => (
                  <button
                    key={key.digit}
                    className={styles.key}
                    onClick={() => setDialValue((current) => key.digit === 'back' ? current.slice(0, -1) : current + key.digit)}
                  >
                    <span className={styles.keyNumber}>{key.digit === 'back' ? <X size={24} /> : key.digit}</span>
                    <span className={styles.keyLetters}>{key.letters}</span>
                  </button>
                ))}
              </div>
              {dialMatches.length > 0 && (
                <div className={styles.dialCall}>
                  <button className={styles.greenButton} title={t('messaging.callsPage.callNumber')} onClick={() => void callContact(dialMatches[0], 'AUDIO')}><WhatsAppPhoneIcon size={22} /></button>
                </div>
              )}
              {/* Réglages de sonnerie/vibration déplacés ici : le menu ⋮ de
                  l’historique reste fidèle aux deux commandes WhatsApp. */}
              <button className={styles.match} onClick={() => { setSoundSettings(getCallSoundSettings()); setSettingsOpen(true) }}>
                <Bell size={17} /> {t('messaging.callsPage.callSettings')}
              </button>
            </div>
          </>
        )}

        <nav className={mobileStyles.bottomNav}>
          <Link href={dashboardHref} className={mobileStyles.navItem}>
            <UserRound size={23} /> <span>{t('messaging.dashboard', 'Dashboard')}</span>
          </Link>
          <Link href={notificationsHref} className={mobileStyles.navItem}>
            <Bell size={23} /> <span>{t('messaging.notifications', 'Notifications')}</span>
          </Link>
          <button className={mobileStyles.navItem} onClick={onClose}>
            <UsersRound size={23} /> <span>{t('messaging.communities', 'Communautés')}</span>
          </button>
          <button className={`${mobileStyles.navItem} ${mobileStyles.navActive}`} onClick={onClose}>
            <MessageCircle size={23} /> <span>{t('messaging.discussions', 'Discussions')}</span>
          </button>
          <Link href={profileHref} className={mobileStyles.navItem}>
            <UserAvatar user={user as any} size={24} /> <span>{t('messaging.profile', 'Vous')}</span>
          </Link>
        </nav>
      </aside>

      <section className={styles.rightPane}>
        <div className={styles.emptyCard}>
          <CallIllustration />
          <h2 className={styles.emptyTitle}>{t('messaging.callsPage.emptyTitle')}</h2>
          <p className={styles.emptyDescription}>{t('messaging.callsPage.emptyDescription')}</p>
          <div className={styles.emptyActions}>
            <button className={styles.action} onClick={() => { setQuery(''); setView('newCall') }}>
              <span className={`${styles.actionCircle} ${styles.actionCircleAccent}`}><PhonePlusIcon /></span>
              <span>{t('messaging.callsPage.startCall')}</span>
            </button>
            <button className={styles.action} onClick={() => setCallLinkOpen(true)}>
              <span className={styles.actionCircle}><Link2 size={24} /></span>
              <span>{t('messaging.callsPage.newLink')}</span>
            </button>
            <button className={styles.action} onClick={() => { setDialValue(''); setView('dialpad') }}>
              <span className={styles.actionCircle}><DotsIcon /></span>
              <span>{t('messaging.callsPage.callNumber')}</span>
            </button>
          </div>
        </div>
        <div className={styles.privacy}><Lock size={15} /> {t('messaging.callsPage.encrypted')}</div>
      </section>

      {settingsOpen && (
        <div className={styles.sheetBackdrop} onClick={() => setSettingsOpen(false)}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHead}>
              <h3 style={{ margin: 0, fontSize: 18, flex: 1 }}>{t('messaging.callsPage.callSettings')}</h3>
              <button className={styles.iconButton} onClick={() => setSettingsOpen(false)}><X size={20} /></button>
            </div>
            <div className={styles.settingRow}>
              <span>{t('messaging.callsPage.ringtone')}</span>
              <button role="switch" aria-checked={soundSettings.ringtone} className={styles.switch}
                data-on={soundSettings.ringtone ? 'true' : 'false'}
                onClick={() => setSoundSettings(setCallSoundSettings({ ringtone: !soundSettings.ringtone }))}><span /></button>
            </div>
            <div className={styles.settingRow}>
              <span>{t('messaging.callsPage.vibration')}</span>
              <button role="switch" aria-checked={soundSettings.vibration} className={styles.switch}
                data-on={soundSettings.vibration ? 'true' : 'false'}
                onClick={() => setSoundSettings(setCallSoundSettings({ vibration: !soundSettings.vibration }))}><span /></button>
            </div>
          </div>
        </div>
      )}

      {pickerMode && (
        <NewConversationModal
          canCreateGroup={false}
          onClose={() => setPickerMode(null)}
          onDirect={(contact) => {
            setPickerMode(null)
            if (pickerMode === 'favorite') void addFavorite(contact)
            else void callContact(contact, 'AUDIO')
          }}
          onNewGroup={() => {}}
          onNewContact={() => {}}
        />
      )}
      {callLinkOpen && <CallLinkModal onClose={() => setCallLinkOpen(false)} notify={notify} />}
    </div>
  )
}
