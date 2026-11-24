'use client'

/**
 * Interface de messagerie de santé inspirée de WhatsApp, branchée sur l'API
 * réelle. Tous les types de contenus sont pris en charge : texte, image,
 * vidéo, document, audio, message vocal, position, contact, sondage et sticker.
 * Les participants sont déterminés côté serveur à partir du contexte de soin.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, BadgeCheck, CheckCheck, ChevronLeft, ChevronRight, Clock,
  Copy, FileText, Forward, Image as ImageIcon, Info, MoreVertical, Phone,
  Pin, Search, Send, Smile, Star, Trash2, Video, X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { useMessaging, type ChatConversation, type ChatMessage } from '@/hooks/useMessaging'
import { useNotification } from '@/contexts/NotificationContext'
import UserAvatar from './UserAvatar'
import AttachmentMenu from './AttachmentMenu'
import ContactPickerModal, { type SharedContact } from './ContactPickerModal'
import LocationPickerModal, { type SharedLocation } from './LocationPickerModal'
import PollCreateModal from './PollCreateModal'
import EmojiPicker from './EmojiPicker'
import VoicePlayer from './VoicePlayer'
import styles from './WhatsAppChat.module.css'

type Role = 'patient' | 'medecin' | 'personnel' | 'admin' | 'etablissement'
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']
const SEARCH_PAGE_SIZE = 30

function peerOf(conv: ChatConversation, meId: string) {
  return conv.participants?.find((p) => String(p.id) !== String(meId)) ?? conv.participants?.[0]
}
function fmtTime(iso?: string) {
  if (!iso) return ''
  try { return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) } catch { return '' }
}
function fmtDay(iso?: string) {
  if (!iso) return ''
  try { return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso)) } catch { return '' }
}
function fmtSize(bytes?: number) {
  if (!bytes) return ''
  return bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} Mo` : `${Math.round(bytes / 1024)} Ko`
}
function duration(seconds?: number | null) {
  if (!seconds) return '0:00'
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
function mediaUrl(m: ChatMessage) {
  return m.media?.contentUrl ?? m.media?.['@id'] ?? ''
}

export default function WhatsAppChat({ role, notify }: { role: Role; notify?: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { subscribeToMessages } = useNotification()
  const meId = String(user?.id ?? '')

  const [activeId, setActiveId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [chatSearchOpen, setChatSearchOpen] = useState(false)
  const [chatSearch, setChatSearch] = useState('')
  const [searchResults, setSearchResults] = useState<ChatMessage[]>([])
  const [searchIndex, setSearchIndex] = useState(0)
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [menuId, setMenuId] = useState<number | null>(null)
  const [reactionFor, setReactionFor] = useState<number | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [editId, setEditId] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const [typingUsers, setTypingUsers] = useState<Record<number, number>>({})
  const [showContact, setShowContact] = useState(false)
  const [showLocation, setShowLocation] = useState(false)
  const [showPoll, setShowPoll] = useState(false)
  const [page, setPage] = useState(1)
  const [mobileShowChat, setMobileShowChat] = useState(false)
  const [pollResults, setPollResults] = useState<Record<number, any>>({})

  const scrollRef = useRef<HTMLDivElement>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const {
    conversations, messages, sendMessage, markAsRead, react, edit, remove,
    sendTyping, uploadMedia, search: apiSearch, votePoll, resultsPoll, forward, refresh,
  } = useMessaging(activeId)

  const active = conversations.find((c) => c.id === activeId) ?? null

  useEffect(() => subscribeToMessages((payload: any) => {
    if (payload?.event === 'typing' || payload?._type === 'typing') {
      const cid = Number(payload.conversationId)
      if (cid && payload.isTyping) {
        setTypingUsers((p) => ({ ...p, [cid]: Date.now() }))
        if (typingTimer.current) clearTimeout(typingTimer.current)
        typingTimer.current = setTimeout(() => setTypingUsers({}), 25000)
      } else setTypingUsers((p) => { const n = { ...p }; delete n[cid]; return n })
    }
    if (activeId && Number(payload?.conversationId) === activeId) {
      if (payload?._type === 'poll.updated' || payload?.event === 'message.reaction') {
        void resultsPoll(payload.messageId).then((r) => setPollResults((prev) => ({ ...prev, [payload.messageId]: r }))).catch(() => {})
      }
      refresh()
    }
  }), [activeId, refresh, resultsPoll, subscribeToMessages])

  useEffect(() => {
    if (activeId && messages.length) {
      const other = [...messages].reverse().find((m) => String(m.expediteur?.id) !== meId)
      void markAsRead(activeId, other?.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId])

  useEffect(() => { const el = scrollRef.current; if (el) el.scrollTop = el.scrollHeight }, [messages.length, activeId])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (page !== 1) setPage(1)
  }, [activeId]) // eslint-disable-line react-hooks/exhaustive-deps

  const doSend = async () => {
    if (!activeId || !draft.trim()) return
    const text = draft.trim()
    const parent = replyTo?.id
    setDraft(''); setReplyTo(null); void sendTyping(activeId, false)
    try { await sendMessage(activeId, text, parent ? { messageParent: parent } : {}) }
    catch { notify?.(t('messaging.sendError', 'Message non envoyé.'), 'error') }
  }

  const onInput = (v: string) => {
    setDraft(v)
    if (activeId) void sendTyping(activeId, v.length > 0)
  }

  const onFile = async (file: File, kind: 'document' | 'media' | 'camera' | 'audio') => {
    if (!activeId) return
    try {
      const up = await uploadMedia(file)
      const mime = file.type
      let type: ChatMessage['typeMessage'] = 'FICHIER'
      if (mime.startsWith('image/')) type = 'IMAGE'
      else if (mime.startsWith('video/')) type = 'VIDEO'
      else if (mime.startsWith('audio/')) type = kind === 'audio' ? 'VOIX' : 'VOIX'
      await sendMessage(activeId, file.name, { typeMessage: type, media: up['@id'] })
    } catch { notify?.(t('messaging.attachError', 'Pièce jointe refusée.'), 'error') }
  }

  const runChatSearch = async (q: string) => {
    if (!activeId || q.trim().length < 2) { setSearchResults([]); return }
    try {
      const items = await apiSearch(q.trim(), activeId)
      setSearchResults(items); setSearchIndex(0)
      if (items[0]) scrollToMessage(items[0].id)
    } catch { setSearchResults([]) }
  }

  const scrollToMessage = (id: number) => {
    const el = document.getElementById(`msg-${id}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const visible = conversations.filter((c) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    const p = peerOf(c, meId)
    return `${p?.prenom ?? ''} ${p?.nom ?? ''} ${c.contexteLabel ?? ''}`.toLowerCase().includes(q)
  })

  const grouped = useMemo(() => {
    const start = Math.max(0, messages.length - page * SEARCH_PAGE_SIZE)
    return messages.slice(start)
  }, [messages, page])

  const MessageBubble = ({ m }: { m: ChatMessage }) => {
    const mine = String(m.expediteur?.id) === meId
    const deleted = m.supprimePourTousAt != null
    const poll = pollResults[m.id]
    return (
      <div id={`msg-${m.id}`} className={`${styles.bubbleRow} ${mine ? styles.out : styles.in}`}>
        <div className={`${styles.bubble} ${m.typeMessage === 'SYSTEME' ? styles.system : ''} ${deleted ? styles.deleted : ''}`}
          onDoubleClick={() => setReplyTo(m)}>
          {m.messageParent && (
            <div style={{ borderLeft: '3px solid #06cf9c', paddingLeft: 6, marginBottom: 4, fontSize: 11, color: '#54656f' }}>
              <strong>{m.messageParent.expediteur || ''}</strong>
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.messageParent.contenu}</div>
            </div>
          )}

          {m.typeMessage === 'IMAGE' && m.media && <img src={mediaUrl(m)} alt="" className={styles.mediaImg} onLoad={() => { const el = scrollRef.current; if (el) el.scrollTop = el.scrollHeight }} />}
          {m.typeMessage === 'VIDEO' && m.media && <video src={mediaUrl(m)} controls playsInline style={{ maxWidth: '100%', borderRadius: 6 }} />}
          {m.typeMessage === 'VOIX' && m.media && <VoicePlayer src={mediaUrl(m)} duration={m.dureeVoix} bars={(m.payload?.wave as number[]) ?? undefined} />}
          {m.typeMessage === 'FICHIER' && m.media && (
            <a href={mediaUrl(m)} target="_blank" rel="noreferrer" style={{ display: 'flex', gap: 8, alignItems: 'center', textDecoration: 'none' }}>
              <FileText size={20} color="#54656f" />
              <span><strong>{m.media.originalName}</strong><br /><small style={{ color: '#667781' }}>{fmtSize(m.media.size)}</small></span>
            </a>
          )}
          {m.typeMessage === 'LOCALISATION' && m.payload && (
            <a href={String(m.payload.mapsUrl ?? `https://www.google.com/maps/search/?api=1&query=${m.payload.latitude},${m.payload.longitude}`)} target="_blank" rel="noreferrer" style={{ display: 'block', textDecoration: 'none' }}>
              <div style={{ background: '#eef7f3', borderRadius: 8, padding: 10, marginBottom: 4 }}>
                <strong style={{ color: '#123b2f' }}>📍 {String(m.payload.label ?? 'Position')}</strong>
                <div style={{ fontSize: 11, color: '#3c6b5a', marginTop: 3 }}>Ouvrir dans Google Maps</div>
              </div>
            </a>
          )}
          {m.typeMessage === 'CONTACT' && m.payload && (
            <div style={{ background: '#fff', borderRadius: 8, padding: 10, marginBottom: 4, minWidth: 190 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <UserAvatar user={{ prenom: String(m.payload.prenom ?? ''), nom: String(m.payload.nom ?? '') }} size={36} />
                <div><strong style={{ fontSize: 13 }}>{String(m.payload.prenom ?? '')} {String(m.payload.nom ?? '')}</strong><div style={{ fontSize: 11, color: '#667781' }}>{String(m.payload.telephone ?? '')}</div></div>
              </div>
            </div>
          )}
          {m.typeMessage === 'STICKER' && m.media && <img src={mediaUrl(m)} alt="sticker" style={{ width: 110, height: 110, objectFit: 'contain' }} />}
          {m.typeMessage === 'SONDAGE' && m.payload && (
            <div style={{ minWidth: 230 }}>
              <strong style={{ fontSize: 13 }}>{String(m.payload.question ?? '')}</strong>
              {(poll?.options ?? (m.payload.options as any[]) ?? []).map((o: any, i: number) => {
                const pct = o.percentage ?? 0
                return (
                  <button key={i} onClick={async () => { try { const r = await votePoll(m.id, i); setPollResults((p) => ({ ...p, [m.id]: r })) } catch (e: any) { notify?.(e?.response?.data?.detail ?? t('messaging.error'), 'error') } }}
                    style={{ display: 'block', width: '100%', marginTop: 5, padding: '6px 8px', border: '1px solid #d9fdd3', borderRadius: 6, background: o.votes ? '#eef7f3' : '#fff', cursor: 'pointer', position: 'relative', textAlign: 'left', fontSize: 12 }}>
                    <span style={{ position: 'relative', zIndex: 1 }}>{o.label}</span>
                    {pct > 0 && <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, background: '#d9fdd3', zIndex: 0, borderRadius: 6 }} />}
                    {pct > 0 && <strong style={{ position: 'absolute', right: 8, zIndex: 1 }}>{pct}%</strong>}
                  </button>
                )
              })}
              <small style={{ color: '#667781' }}>{poll?.totalVotes ?? 0} {t('messaging.votes', 'votes')}</small>
            </div>
          )}

          {!deleted && !['IMAGE','VIDEO','VOIX','STICKER','FICHIER','LOCALISATION','CONTACT','SONDAGE'].includes(m.typeMessage) && (
            <div className={styles.bubbleText}>{m.contenu}</div>
          )}
          {deleted && <div className={styles.bubbleText}>🚫 {t('messaging.deletedMessage', 'Message supprimé')}</div>}

          <div className={styles.bubbleMeta}>
            {m.estModifie && <span style={{ fontSize: 9 }}>{t('messaging.edited', 'modifié')}</span>}
            <span>{fmtTime(m.createdAt)}</span>
            {mine && !deleted && (m._sending ? <Clock size={13} className={styles.tick} /> : <CheckCheck size={14} className={m.statut === 'LU' ? styles.tickSeen : styles.tick} />)}
          </div>

          <div style={{ position: 'absolute', top: -4, right: -4, display: 'flex', gap: 2 }}>
            <button onClick={() => setReactionFor(reactionFor === m.id ? null : m.id)} style={{ border: 'none', background: '#fff', borderRadius: '50%', width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 3px rgba(0,0,0,.12)' }}><Smile size={12} /></button>
            <button onClick={() => setMenuId(menuId === m.id ? null : m.id)} style={{ border: 'none', background: '#fff', borderRadius: '50%', width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 3px rgba(0,0,0,.12)' }}><MoreVertical size={12} /></button>
          </div>

          {reactionFor === m.id && (
            <div style={{ position: 'absolute', bottom: '100%', right: 0, zIndex: 6, background: '#fff', borderRadius: 20, padding: '4px 6px', boxShadow: '0 4px 16px rgba(0,0,0,.15)', display: 'flex', gap: 2 }}>
              {QUICK_REACTIONS.map((e) => <button key={e} onClick={() => { void react(m.id, e); setReactionFor(null) }} style={{ border: 'none', background: 'transparent', fontSize: 18, cursor: 'pointer' }}>{e}</button>)}
            </div>
          )}

          {menuId === m.id && (
            <div style={{ position: 'absolute', top: 24, right: 0, zIndex: 7, background: '#fff', borderRadius: 10, boxShadow: '0 6px 20px rgba(0,0,0,.15)', padding: 4, minWidth: 210 }}>
              <MenuItem icon={<Info size={15} />} label={t('messaging.info', 'Infos du message')} onClick={() => setMenuId(null)} />
              <MenuItem icon={<ArrowLeft size={15} />} label={t('messaging.reply', 'Répondre')} onClick={() => { setReplyTo(m); setMenuId(null) }} />
              <MenuItem icon={<Copy size={15} />} label={t('messaging.copy', 'Copier')} onClick={() => { void navigator.clipboard?.writeText(m.contenu ?? ''); setMenuId(null) }} />
              <MenuItem icon={<Smile size={15} />} label={t('messaging.react', 'Réagir')} onClick={() => { setReactionFor(m.id); setMenuId(null) }} />
              <MenuItem icon={<Forward size={15} />} label={t('messaging.forward', 'Transférer')} onClick={() => {
                const target = conversations.find((c) => c.id !== activeId)
                if (target) void forward(m.id, target.id).then(() => { notify?.(t('messaging.forwarded', 'Message transféré.')); setMenuId(null) })
                setMenuId(null)
              }} />
              <MenuItem icon={<Pin size={15} />} label={t('messaging.pin', 'Épingler')} onClick={() => setMenuId(null)} />
              <MenuItem icon={<Star size={15} />} label={t('messaging.important', 'Marquer comme important')} onClick={() => setMenuId(null)} />
              {mine && m.typeMessage === 'TEXTE' && <MenuItem icon={<FileText size={15} />} label={t('messaging.edit', 'Modifier')} onClick={() => { setEditId(m.id); setEditText(m.contenu ?? ''); setMenuId(null) }} />}
              <MenuItem icon={<Trash2 size={15} />} label={t('messaging.deleteForMe', 'Supprimer pour moi')} onClick={() => { void remove(m.id, 'pour_moi'); setMenuId(null) }} />
              {mine && !deleted && (
                <MenuItem icon={<Trash2 size={15} color="#b42318" />} label={t('messaging.deleteForEveryone', 'Supprimer pour tout le monde')} onClick={async () => {
                  try { await remove(m.id, 'pour_tous'); notify?.(t('messaging.deletedForEveryone', 'Message supprimé pour tout le monde.')) }
                  catch (e: any) { notify?.(e?.response?.data?.detail ?? t('messaging.error'), 'error') }
                  setMenuId(null)
                }} />
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={styles.shell}>
      <aside className={`${styles.listPane} ${mobileShowChat ? styles.mobileHidden : ''}`}>
        <div className={styles.listHeader}>
          <div className={styles.listTitleRow}>
            <h2 className={styles.listTitle}>{t('messaging.title', 'Messages')}</h2>
            <input type="file" hidden ref={undefined} />
          </div>
          <div className={styles.searchRow}>
            <Search size={16} color="#8696a0" />
            <input className={styles.searchInput} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('messaging.searchPlaceholder', 'Rechercher une conversation')} />
          </div>
        </div>
        <div className={styles.listScroll}>
          {visible.length === 0 && <p style={{ padding: 20, fontSize: 13, color: '#667781' }}>{t('messaging.noConversation', 'Aucune conversation pour le moment.')}</p>}
          {visible.map((c) => {
            const peer = peerOf(c, meId)
            return (
              <button key={c.id} className={`${styles.convItem} ${activeId === c.id ? styles.convItemActive : ''}`} onClick={() => { setActiveId(c.id); setReplyTo(null); setMobileShowChat(true); void resultsPoll(0).catch(() => {}) }}>
                <UserAvatar user={peer as any} size={46} className={styles.avatar} />
                <div className={styles.convBody}>
                  <div className={styles.convTop}>
                    <span className={styles.convName}>{peer ? `${peer.prenom ?? ''} ${peer.nom ?? ''}`.trim() : t('messaging.unknown', 'Correspondant')}</span>
                    <span className={styles.convTime}>{fmtTime(c.dernierMessage?.createdAt ?? c.updatedAt)}</span>
                  </div>
                  <div className={styles.convBottom}>
                    <span className={styles.convPreview}>{c.dernierMessage?.typeMessage === 'VOIX' ? '🎙 ' : ''}{c.dernierMessage?.contenu || t('messaging.noMessage', 'Aucun message')}</span>
                  </div>
                  {c.contexteLabel && <span className={styles.contextChip}>{c.contexteLabel}</span>}
                </div>
              </button>
            )
          })}
        </div>
      </aside>

      <section className={`${styles.chatPane} ${!mobileShowChat ? styles.mobileHiddenChat : ''}`}>
        {!active ? (
          <div className={styles.emptyChat}>
            <div className={styles.emptyIcon}><BadgeCheck size={34} /></div>
            <h3 style={{ margin: 0, color: '#0f2c52' }}>{t('messaging.selectConversation', 'Sélectionnez une conversation')}</h3>
            <p style={{ margin: 0, maxWidth: 360 }}>{t('messaging.intro', 'Vos échanges sont liés à vos soins et à votre établissement. Aucune discussion entre patients n’est possible.')}</p>
          </div>
        ) : (
          <>
            <div className={styles.chatHeader}>
              <button className={styles.iconBtn} onClick={() => setMobileShowChat(false)}><ArrowLeft size={20} /></button>
              <UserAvatar user={peerOf(active, meId) as any} size={40} className={styles.avatar} />
              <div className={styles.chatHeaderInfo}>
                <div className={styles.chatName}>{(() => { const p = peerOf(active, meId); return p ? `${p.prenom ?? ''} ${p.nom ?? ''}`.trim() : '' })()}<BadgeCheck size={15} className={styles.tickSeen} /></div>
                <div className={styles.chatContext}>{active.contexteLabel || active.titre || ''}</div>
              </div>
              <button className={styles.iconBtn} title={t('messaging.call', 'Appel audio')}><Phone size={19} /></button>
              <button className={styles.iconBtn} title={t('messaging.videoCall', 'Appel vidéo')}><Video size={19} /></button>
              <button className={styles.iconBtn} title={t('messaging.searchInChat', 'Rechercher')} onClick={() => setChatSearchOpen((v) => !v)}><Search size={19} /></button>
              <button className={styles.iconBtn}><MoreVertical size={19} /></button>
            </div>

            {chatSearchOpen && (
              <div style={{ position: 'relative', zIndex: 3, background: '#fff', padding: '8px 12px', display: 'flex', gap: 8, alignItems: 'center', borderBottom: '1px solid #e9edef' }}>
                <Search size={16} color="#8696a0" />
                <input autoFocus value={chatSearch} onChange={(e) => { setChatSearch(e.target.value); void runChatSearch(e.target.value) }} placeholder={t('messaging.searchInChatPlaceholder', 'Rechercher dans la conversation')} style={{ flex: 1, border: 'none', outline: 'none', fontSize: 13 }} />
                <button onClick={() => { const prev = searchResults[searchIndex - 1]; if (prev) { setSearchIndex(searchIndex - 1); scrollToMessage(prev.id) } }} disabled={searchIndex <= 0}><ChevronLeft size={16} /></button>
                <span style={{ fontSize: 11, color: '#667781' }}>{searchResults.length ? `${searchIndex + 1}/${searchResults.length}` : '0/0'}</span>
                <button onClick={() => { const next = searchResults[searchIndex + 1]; if (next) { setSearchIndex(searchIndex + 1); scrollToMessage(next.id) } }} disabled={searchIndex >= searchResults.length - 1}><ChevronRight size={16} /></button>
                <button onClick={() => { setChatSearchOpen(false); setChatSearch(''); setSearchResults([]) }}><X size={16} /></button>
              </div>
            )}

            <div className={styles.wallpaper} aria-hidden="true" />
            <div className={styles.messagesScroll} ref={scrollRef}>
              {messages.length > page * SEARCH_PAGE_SIZE && (
                <div style={{ textAlign: 'center', marginBottom: 8 }}>
                  <button onClick={() => setPage((p) => p + 1)} style={{ border: 'none', background: '#fff', borderRadius: 12, padding: '5px 12px', fontSize: 12, color: '#075e54', cursor: 'pointer' }}>{t('messaging.loadOlder', 'Charger les anciens messages')}</button>
                </div>
              )}
              {replyTo && (
                <div className={styles.replyBar}>
                  <div style={{ flex: 1, minWidth: 0 }}><strong style={{ fontSize: 12 }}>{replyTo.expediteur?.prenom || t('messaging.you', 'Vous')}</strong><div className={styles.replyText}>{replyTo.contenu}</div></div>
                  <button className={styles.iconBtn} onClick={() => setReplyTo(null)}><X size={16} /></button>
                </div>
              )}
              {grouped.map((m, i) => {
                const prev = grouped[i - 1]
                const newDay = !prev || fmtDay(prev.createdAt) !== fmtDay(m.createdAt)
                return <div key={m.uuid || m.id}>{newDay && <div className={styles.dateDivider}><span className={styles.dateChip}>{fmtDay(m.createdAt)}</span></div>}<MessageBubble m={m} /></div>
              })}
              {typingUsers[active.id] && <div className={styles.typing}><span className={styles.typingDot}/><span className={styles.typingDot}/><span className={styles.typingDot}/></div>}
            </div>

            <div className={styles.composer}>
              <AttachmentMenu
                role={role}
                onFile={(f, k) => void onFile(f, k)}
                onContact={() => setShowContact(true)}
                onLocation={() => setShowLocation(true)}
                onPoll={() => setShowPoll(true)}
                onSticker={() => setEmojiOpen((v) => !v)}
              />
              <div className={styles.composerBox} style={{ position: 'relative' }}>
                <button className={styles.iconBtn} onClick={() => setEmojiOpen((v) => !v)}><Smile size={20} /></button>
                {emojiOpen && <EmojiPicker mode="emoji" onPick={(e) => setDraft((d) => d + e)} onClose={() => setEmojiOpen(false)} />}
                <textarea className={styles.textInput} rows={1} value={draft} onChange={(e) => onInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void doSend() } }}
                  placeholder={t('messaging.typeHere', 'Écrivez un message')} />
              </div>
              <button className={styles.sendBtn} disabled={!draft.trim()} onClick={() => void doSend()}><Send size={18} /></button>
            </div>
          </>
        )}
      </section>

      {showContact && <ContactPickerModal onClose={() => setShowContact(false)} onPick={(c: SharedContact) => {
        if (!activeId) return
        void sendMessage(activeId, `${c.prenom ?? ''} ${c.nom ?? ''}`.trim(), { typeMessage: 'CONTACT', payload: { ...c } })
        setShowContact(false)
      }} />}
      {showLocation && <LocationPickerModal onClose={() => setShowLocation(false)} onPick={(loc: SharedLocation) => {
        if (!activeId) return
        void sendMessage(activeId, `📍 ${loc.label}`, { typeMessage: 'LOCALISATION', payload: { ...loc } })
        setShowLocation(false)
      }} />}
      {showPoll && <PollCreateModal onClose={() => setShowPoll(false)} onCreate={(question, options) => {
        if (!activeId) return
        void sendMessage(activeId, question, { typeMessage: 'SONDAGE', payload: { question, options } })
        setShowPoll(false)
      }} />}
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

function MenuItem({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '7px 9px', border: 'none', background: 'transparent', borderRadius: 6, cursor: 'pointer', fontSize: 12.5, color: '#111b21', textAlign: 'left' }} onMouseEnter={(e) => { e.currentTarget.style.background = '#f5f6f6' }} onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}>{icon}{label}</button>
}
