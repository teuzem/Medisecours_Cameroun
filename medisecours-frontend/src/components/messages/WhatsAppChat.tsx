'use client'

/**
 * Interface de messagerie de santé inspirée de WhatsApp, branchée sur l'API
 * réelle. Convient à tous les rôles : les conversations sont déterminées côté
 * serveur à partir du contexte de soin, jamais choisies librement par l'UI.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft, BadgeCheck, CheckCheck, Clock, FileText, Image as ImageIcon,
  Mic, MoreVertical, Paperclip, Phone, Search, Send, Smile, Square,
  Video, X,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useMessaging, type ChatConversation, type ChatMessage } from '@/hooks/useMessaging'
import { useNotification } from '@/contexts/NotificationContext'
import UserAvatar from './UserAvatar'
import styles from './WhatsAppChat.module.css'

type Role = 'patient' | 'medecin' | 'personnel' | 'admin' | 'etablissement'

function initials(user?: { prenom?: string | null; nom?: string | null }): string {
  return `${(user?.prenom ?? '').charAt(0)}${(user?.nom ?? '').charAt(0)}`.toUpperCase() || '?'
}

function peerOf(conv: ChatConversation, meId: string) {
  return conv.participants?.find((p) => String(p.id) !== String(meId)) ?? conv.participants?.[0]
}

function formatTime(iso?: string): string {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  } catch {
    return ''
  }
}

function formatDay(iso?: string): string {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso))
  } catch {
    return ''
  }
}

function duration(seconds?: number | null): string {
  if (!seconds) return '0:00'
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export default function WhatsAppChat({ role, notify }: { role: Role; notify?: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { subscribeToMessages } = useNotification()
  const meId = String(user?.id ?? '')
  const [activeId, setActiveId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [editId, setEditId] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const [menuId, setMenuId] = useState<number | null>(null)
  const [typingUsers, setTypingUsers] = useState<Record<number, number>>({})
  const [mobileShowChat, setMobileShowChat] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const {
    conversations, messages, sendMessage, markAsRead, react, edit, remove,
    sendTyping, uploadMedia, refresh,
  } = useMessaging(activeId)

  const active = conversations.find((c) => c.id === activeId) ?? null

  // Événements temps réel : typing, accusés, réactions, appels.
  useEffect(() => {
    return subscribeToMessages((payload: any) => {
      if (payload?._type === 'typing' || payload?.event === 'typing') {
        const cid = Number(payload.conversationId)
        if (cid && payload.isTyping) {
          setTypingUsers((prev) => ({ ...prev, [cid]: Date.now() }))
          if (typingTimer.current) clearTimeout(typingTimer.current)
          typingTimer.current = setTimeout(() => setTypingUsers({}), 25000)
        } else {
          setTypingUsers((prev) => { const next = { ...prev }; delete next[cid]; return next })
        }
      }
      if (activeId && payload?.conversationId && Number(payload.conversationId) === activeId) {
        refresh()
      }
    })
  }, [activeId, refresh, subscribeToMessages])

  // Marque comme lu à l'ouverture d'une conversation.
  useEffect(() => {
    if (activeId && messages.length) {
      const lastMine = [...messages].reverse().find((m) => String(m.expediteur?.id) !== meId)
      void markAsRead(activeId, lastMine?.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId])

  // Auto-scroll quand de nouveaux messages arrivent.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, activeId])

  const openConversation = (id: number) => {
    setActiveId(id)
    setReplyTo(null)
    setMobileShowChat(true)
  }

  const doSend = async () => {
    if (!activeId || draft.trim() === '') return
    const text = draft.trim()
    const parentId = replyTo?.id
    setDraft('')
    setReplyTo(null)
    void sendTyping(activeId, false)
    try {
      await sendMessage(activeId, text, parentId ? { messageParent: parentId } : {})
    } catch {
      notify?.(t('messaging.sendError', 'Message non envoyé.'), 'error')
    }
  }

  const onInput = (value: string) => {
    setDraft(value)
    if (activeId) void sendTyping(activeId, value.length > 0)
  }

  const onAttach = async (file: File | undefined) => {
    if (!activeId || !file) return
    try {
      const uploaded = await uploadMedia(file)
      const isAudio = file.type.startsWith('audio/')
      const isImage = file.type.startsWith('image/')
      const isVideo = file.type.startsWith('video/')
      const typeMessage = isAudio ? 'VOIX' : isImage ? 'IMAGE' : isVideo ? 'VIDEO' : 'FICHIER'
      await sendMessage(activeId, isAudio ? t('messaging.voiceMessage', 'Message vocal') : file.name, {
        typeMessage, media: uploaded['@id'],
      })
    } catch {
      notify?.(t('messaging.attachError', 'Pièce jointe refusée.'), 'error')
    }
  }

  const visibleConversations = conversations.filter((c) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    const peer = peerOf(c, meId)
    return `${peer?.prenom ?? ''} ${peer?.nom ?? ''} ${c.contexteLabel ?? ''}`.toLowerCase().includes(q)
  })

  return (
    <div className={styles.shell}>
      {/* Liste des conversations */}
      <aside className={`${styles.listPane} ${mobileShowChat ? styles.mobileHidden : ''}`}>
        <div className={styles.listHeader}>
          <div className={styles.listTitleRow}>
            <h2 className={styles.listTitle}>{t('messaging.title', 'Messages')}</h2>
            <button className={styles.iconBtn} onClick={() => refresh()} title={t('messaging.refresh', 'Actualiser')}>
              <Search size={18} />
            </button>
          </div>
          <div className={styles.searchRow}>
            <Search size={16} color="#8696a0" />
            <input
              className={styles.searchInput}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('messaging.searchPlaceholder', 'Rechercher une conversation')}
            />
          </div>
        </div>
        <div className={styles.listScroll}>
          {visibleConversations.length === 0 && (
            <p style={{ padding: 20, fontSize: 13, color: '#667781' }}>
              {t('messaging.noConversation', 'Aucune conversation pour le moment.')}
            </p>
          )}
          {visibleConversations.map((conv) => {
            const peer = peerOf(conv, meId)
            const last = conv.dernierMessage
            return (
              <button
                key={conv.id}
                className={`${styles.convItem} ${activeId === conv.id ? styles.convItemActive : ''}`}
                onClick={() => openConversation(conv.id)}
              >
                <UserAvatar user={peer as any} size={46} className={styles.avatar} />
                <div className={styles.convBody}>
                  <div className={styles.convTop}>
                    <span className={styles.convName}>
                      {peer ? `${peer.prenom ?? ''} ${peer.nom ?? ''}`.trim() : t('messaging.unknown', 'Correspondant')}
                    </span>
                    <span className={styles.convTime}>{formatTime(last?.createdAt ?? conv.updatedAt)}</span>
                  </div>
                  <div className={styles.convBottom}>
                    <span className={styles.convPreview}>
                      {last?.typeMessage === 'VOIX' ? '🎙 ' : ''}{last?.contenu || t('messaging.noMessage', 'Aucun message')}
                    </span>
                  </div>
                  {conv.contexteLabel && <span className={styles.contextChip}>{conv.contexteLabel}</span>}
                </div>
              </button>
            )
          })}
        </div>
      </aside>

      {/* Panneau de discussion */}
      <section className={`${styles.chatPane} ${!mobileShowChat ? styles.mobileHiddenChat : ''}`}>
        {!active ? (
          <div className={styles.emptyChat}>
            <div className={styles.emptyIcon}><BadgeCheck size={34} /></div>
            <h3 style={{ margin: 0, color: '#0f2c52' }}>{t('messaging.selectConversation', 'Sélectionnez une conversation')}</h3>
            <p style={{ margin: 0, maxWidth: 360 }}>
              {t('messaging.intro', 'Vos échanges sont liés à vos soins et à votre établissement. Aucune discussion entre patients n’est possible.')}
            </p>
          </div>
        ) : (
          <>
            <div className={styles.chatHeader}>
              <button className={styles.iconBtn} onClick={() => setMobileShowChat(false)}>
                <ArrowLeft size={20} />
              </button>
              <UserAvatar user={peerOf(active, meId) as any} size={40} className={styles.avatar} />
              <div className={styles.chatHeaderInfo}>
                <div className={styles.chatName}>
                  {(() => { const p = peerOf(active, meId); return p ? `${p.prenom ?? ''} ${p.nom ?? ''}`.trim() : '' })()}
                  <BadgeCheck size={15} className={styles.tickSeen} />
                </div>
                <div className={styles.chatContext}>{active.contexteLabel || active.titre || ''}</div>
              </div>
              <button className={styles.iconBtn} title={t('messaging.call', 'Appel audio')}><Phone size={19} /></button>
              <button className={styles.iconBtn} title={t('messaging.videoCall', 'Appel vidéo')}><Video size={19} /></button>
              <button className={styles.iconBtn}><MoreVertical size={19} /></button>
            </div>

            <div className={styles.wallpaper} aria-hidden="true" />
            <div className={styles.messagesScroll} ref={scrollRef}>
              {replyTo && (
                <div className={styles.replyBar}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{ fontSize: 12 }}>
                      {replyTo.expediteur?.prenom || t('messaging.you', 'Vous')}
                    </strong>
                    <div className={styles.replyText}>{replyTo.contenu}</div>
                  </div>
                  <button className={styles.iconBtn} onClick={() => setReplyTo(null)}><X size={16} /></button>
                </div>
              )}
              {messages.map((m, index) => {
                const mine = String(m.expediteur?.id) === meId
                const prev = messages[index - 1]
                const newDay = !prev || formatDay(prev.createdAt) !== formatDay(m.createdAt)
                const isDeleted = m.supprimePourTousAt != null
                return (
                  <div key={m.uuid || m.id}>
                    {newDay && (
                      <div className={styles.dateDivider}>
                        <span className={styles.dateChip}>{formatDay(m.createdAt)}</span>
                      </div>
                    )}
                    <div className={`${styles.bubbleRow} ${mine ? styles.out : styles.in}`}>
                      <div
                        className={`${styles.bubble} ${m.typeMessage === 'SYSTEME' ? styles.system : ''} ${isDeleted ? styles.deleted : ''}`}
                        onDoubleClick={() => { setReplyTo(m) }}
                      >
                        {m.messageParent && (
                          <div style={{ borderLeft: '3px solid #06cf9c', paddingLeft: 6, marginBottom: 4, fontSize: 11, color: '#54656f' }}>
                            <strong>{m.messageParent.expediteur || ''}</strong>
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.messageParent.contenu}</div>
                          </div>
                        )}
                        {m.media?.contentUrl && m.typeMessage === 'IMAGE' && (
                          <img src={m.media.contentUrl} alt="" className={styles.mediaImg} />
                        )}
                        {m.media?.contentUrl && m.typeMessage === 'VOIX' && (
                          <div className={styles.voicePlayer}>
                            <Mic size={16} />
                            <audio controls src={m.media.contentUrl} />
                            <span style={{ fontSize: 11 }}>{duration(m.dureeVoix)}</span>
                          </div>
                        )}
                        {m.media?.contentUrl && m.typeMessage === 'FICHIER' && (
                          <a href={m.media.contentUrl} target="_blank" rel="noreferrer" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <FileText size={16} /> {m.media.originalName}
                          </a>
                        )}
                        {m.typeMessage !== 'IMAGE' && m.typeMessage !== 'VOIX' && !isDeleted && (
                          <div className={styles.bubbleText}>{m.contenu}</div>
                        )}
                        <div className={styles.bubbleMeta}>
                          {m.estModifie && <span style={{ fontSize: 9 }}>{t('messaging.edited', 'modifié')}</span>}
                          <span>{formatTime(m.createdAt)}</span>
                          {mine && (m._sending
                            ? <Clock size={13} className={styles.tick} />
                            : <CheckCheck size={14} className={m.statut === 'LU' ? styles.tickSeen : styles.tick} />)}
                        </div>
                        {!isDeleted && (
                          <button
                            className={styles.iconBtn}
                            style={{ position: 'absolute', top: -10, right: -6, width: 24, height: 24 }}
                            onClick={() => setMenuId(menuId === m.id ? null : m.id)}
                          >
                            <MoreVertical size={13} />
                          </button>
                        )}
                        {menuId === m.id && (
                          <div style={{ position: 'absolute', top: 18, right: 0, background: '#fff', borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,.15)', zIndex: 5, padding: 4, minWidth: 150 }}>
                            <button className={styles.btnGhost} style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'transparent' }} onClick={() => { setReplyTo(m); setMenuId(null) }}>
                              {t('messaging.reply', 'Répondre')}
                            </button>
                            {mine && m.typeMessage === 'TEXTE' && (
                              <button className={styles.btnGhost} style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'transparent' }} onClick={() => { setEditId(m.id); setEditText(m.contenu ?? ''); setMenuId(null) }}>
                                {t('messaging.edit', 'Modifier')}
                              </button>
                            )}
                            <button className={styles.btnGhost} style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'transparent' }} onClick={() => { void react(m.id, '👍'); setMenuId(null) }}>
                              👍 {t('messaging.react', 'Réagir')}
                            </button>
                            <button className={styles.btnGhost} style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'transparent' }} onClick={() => { void remove(m.id, 'pour_moi'); setMenuId(null) }}>
                              {t('messaging.deleteForMe', 'Supprimer pour moi')}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
              {typingUsers[active.id] && (
                <div className={styles.typing}><span className={styles.typingDot} /><span className={styles.typingDot} /><span className={styles.typingDot} /></div>
              )}
            </div>

            <div className={styles.composer}>
              <label className={styles.iconBtn} title={t('messaging.attach', 'Joindre')}>
                <Paperclip size={20} />
                <input type="file" hidden onChange={(e) => void onAttach(e.target.files?.[0])} />
              </label>
              <div className={styles.composerBox}>
                <button className={styles.iconBtn}><Smile size={20} /></button>
                <textarea
                  className={styles.textInput}
                  rows={1}
                  value={draft}
                  onChange={(e) => onInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void doSend() } }}
                  placeholder={t('messaging.typeHere', 'Écrivez un message')}
                />
              </div>
              <button className={styles.sendBtn} disabled={!draft.trim()} onClick={() => void doSend()}>
                <Send size={18} />
              </button>
            </div>
          </>
        )}
      </section>

      {(editId !== null || menuId !== null) && null}

      {editId !== null && (
        <div className={styles.modalBackdrop} onClick={() => setEditId(null)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.modalTitle}>{t('messaging.edit', 'Modifier le message')}</h3>
            <textarea className={styles.modalTextarea} value={editText} onChange={(e) => setEditText(e.target.value)} />
            <div className={styles.modalRow}>
              <button className={styles.btnGhost} onClick={() => setEditId(null)}>{t('common.cancel', 'Annuler')}</button>
              <button className={styles.btnPrimary} onClick={async () => {
                if (editText.trim()) await edit(editId, editText.trim())
                setEditId(null)
              }}>{t('common.save', 'Enregistrer')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
