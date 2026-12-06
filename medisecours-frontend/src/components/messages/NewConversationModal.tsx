'use client'

/**
 * Nouvelle discussion : liste alphabétique des contacts autorisés par rôle,
 * avec accès à la création de groupe et de communauté.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, CalendarDays, Radio, Search, Users, UsersRound, UserPlus, X } from 'lucide-react'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import UserAvatar from './UserAvatar'
import styles from './WhatsAppChat.module.css'
import mobileStyles from './MobileMessaging.module.css'

type Contact = {
  id: string; nom?: string | null; prenom?: string | null; displayName?: string
  telephone?: string | null; photoProfil?: string | null; type?: string; role?: string | null
  specialite?: string | null; etablissement?: { id: number; nom: string } | null
}

type Props = {
  onClose: () => void
  onDirect: (contact: Contact) => void
  onNewGroup: (contacts: Contact[], community: boolean) => void
  onNewEvent?: () => void
  onNewContact?: () => void
  onNewCommunity?: () => void
  onNewBroadcast?: () => void
  canCreateGroup: boolean
  canCreateCommunity?: boolean
  canBroadcast?: boolean
  frequent?: Contact[]
}

export default function NewConversationModal({ onClose, onDirect, onNewGroup, onNewEvent, onNewContact, onNewCommunity, onNewBroadcast, canCreateGroup, canCreateCommunity, canBroadcast, frequent = [] }: Props) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const username = (user?.prenom ?? user?.email?.split('@')[0] ?? 'vous').toString().toLowerCase().replace(/\s+/g, '')
  const [q, setQ] = useState('')
  const [contacts, setContacts] = useState<Contact[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<string[]>([])
  const [groupMode, setGroupMode] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    api.get('/api/messaging/contacts').then((r) => {
      if (!cancelled) { setContacts(r.data.items ?? []); setLoading(false) }
    }).catch(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = needle
      ? contacts.filter((c) => `${c.displayName ?? ''} ${c.telephone ?? ''}`.toLowerCase().includes(needle))
      : contacts
    return [...list].sort((a, b) => (a.nom ?? '').localeCompare(b.nom ?? '', 'fr') || (a.prenom ?? '').localeCompare(b.prenom ?? '', 'fr'))
  }, [contacts, q])

  const grouped = useMemo(() => {
    const map = new Map<string, Contact[]>()
    for (const c of filtered) {
      const letter = (c.nom ?? '#').charAt(0).toUpperCase()
      if (!map.has(letter)) map.set(letter, [])
      map.get(letter)!.push(c)
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b, 'fr'))
  }, [filtered])

  const toggle = (id: string) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id])

  /** Saute instantanément à la lettre demandée, ou à la première lettre suivante. */
  const jumpToLetter = (letter: string) => {
    const container = scrollRef.current
    if (!container) return
    const available = grouped.map(([value]) => value)
    const exact = available.includes(letter) ? letter : available.find((value) => value >= letter)
    if (!exact) {
      container.scrollTop = container.scrollHeight
      return
    }
    const target = container.querySelector<HTMLElement>(`[data-letter="${exact}"]`)
    if (!target) return
    const top = target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 6
    container.scrollTop = Math.max(0, top)
  }

  return (
    <div className={mobileStyles.sheetBackdrop} onClick={onClose}>
      <div className={mobileStyles.sheetPanel} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 18px', borderBottom: '1px solid #e9edef', flexShrink: 0 }}>
          <button className={styles.iconBtn} onClick={onClose}><ArrowLeft size={22} /></button>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#111b21' }}>
            {groupMode ? t('messaging.selectMembers', 'Ajouter des membres au groupe') : t('messaging.newConversation', 'Nouvelle discussion')}
          </h3>
          {groupMode && <button className={styles.iconBtn} onClick={() => { setGroupMode(false); setSelected([]) }}><X size={20} /></button>}
        </div>

        <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>
        {!groupMode && (
          <div style={{ padding: '12px 16px 8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, border: '2px solid #00a884', borderRadius: 24, padding: '10px 14px' }}>
              <Search size={19} color="#8696a0" />
              <input autoFocus data-contact-search value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('messaging.searchContactPlaceholder', 'Rechercher par nom, numéro ou @nomdeprofil')}
                style={{ flex: 1, border: 'none', outline: 'none', fontSize: 14, color: '#111b21' }} />
            </div>

            <div style={{ marginTop: 14 }}>
              {canCreateGroup && <Action icon={<Users size={20} color="#fff" />} label={t('messaging.newGroup', 'Nouveau groupe')} onClick={() => { setSelected([]); setGroupMode(true) }} />}
              {canCreateGroup && <Action icon={<UserPlus size={20} color="#fff" />} label={t('messaging.newContact', 'Nouveau contact')} onClick={() => { if (onNewContact) { onClose(); onNewContact() } else document.querySelector<HTMLInputElement>('[data-contact-search]')?.focus() }} />}
              {canCreateCommunity && <Action icon={<UsersRound size={20} color="#fff" />} label={t('messaging.newCommunity', 'Nouvelle communauté')} onClick={() => { onClose(); onNewCommunity?.() }} />}
              {canBroadcast && <Action icon={<Radio size={20} color="#fff" />} label={t('messaging.newBroadcast', 'Nouvelle diffusion')} onClick={() => { onClose(); onNewBroadcast?.() }} />}
              {onNewEvent && <Action icon={<CalendarDays size={20} color="#fff" />} label={t('messaging.attachEvent', 'Événement')} onClick={() => { onClose(); onNewEvent() }} />}
            </div>

            {!q && (
              <button onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '8px 12px', border: 'none', background: 'transparent', borderRadius: 8, cursor: 'pointer', textAlign: 'left' }}>
                <UserAvatar user={user as any} size={42} />
                <span style={{ fontSize: 14, color: '#111b21' }}>@{username} ({t('messaging.you', 'Vous')})</span>
              </button>
            )}

            {frequent.length > 0 && !q && (
              <>
                <div className={mobileStyles.sectionTitle}>{t('messaging.frequentContacts', 'Contacts fréquents')}</div>
                {frequent.slice(0, 6).map((c) => (
                  <button key={`freq-${c.id}`} onClick={() => onDirect(c)}
                    style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '8px 12px', border: 'none', background: 'transparent', borderRadius: 8, cursor: 'pointer', textAlign: 'left' }}>
                    <UserAvatar user={c as any} size={40} />
                    <span style={{ fontSize: 14, color: '#111b21' }}>{c.displayName || `${c.prenom ?? ''} ${c.nom ?? ''}`}</span>
                  </button>
                ))}
              </>
            )}
            <div className={mobileStyles.sectionTitle}>{t('messaging.contactsOnApp', 'Contacts sur MediSecours+')}</div>
          </div>
        )}

        <div style={{ padding: '6px 16px 16px' }}>
          {groupMode && <div className={mobileStyles.sectionTitle}>{t('messaging.contactsOnApp', 'Contacts sur MediSecours+')}</div>}
          {loading && <p style={{ color: '#667781', fontSize: 13 }}>{t('common.loading', 'Chargement…')}</p>}
          {!loading && filtered.length === 0 && <p style={{ color: '#667781', fontSize: 13 }}>{t('messaging.noContact', 'Aucun contact disponible.')}</p>}
          {grouped.map(([letter, list]) => (
            <div key={letter}>
              <div data-letter={letter} style={{ color: '#667781', fontSize: 12, fontWeight: 600, padding: '12px 8px 6px' }}>{letter}</div>
              {list.map((c) => (
                <button key={c.id} onClick={() => groupMode ? toggle(c.id) : onDirect(c)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 12px',
                    border: 'none', borderRadius: 8, background: selected.includes(c.id) ? '#eef7f3' : 'transparent',
                    cursor: 'pointer', textAlign: 'left',
                  }}>
                  <UserAvatar user={c as any} size={42} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 500, fontSize: 14, color: '#111b21' }}>{c.displayName || `${c.prenom ?? ''} ${c.nom ?? ''}`}</div>
                    <div style={{ fontSize: 12, color: '#8696a0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.type === 'medecin' ? t('messaging.contactTypeMedecin') : c.type === 'patient' ? t('messaging.contactTypePatient') : (c.role ?? '')}
                      {c.specialite ? ` · ${c.specialite}` : ''}
                    </div>
                  </div>
                  {selected.includes(c.id) && <span style={{ width: 22, height: 22, borderRadius: '50%', background: '#00a884', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>✓</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
        </div>

        <div className={mobileStyles.alphabetIndex}>
          {['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')].map((letter) => (
            <button key={letter}
              onClick={() => jumpToLetter(letter)}
              style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: '1px 2px', fontSize: 10, fontWeight: 700 }}>
              {letter}
            </button>
          ))}
        </div>

        {groupMode && selected.length > 0 && (
          <div style={{ padding: 12, borderTop: '1px solid #e9edef', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexShrink: 0 }}>
            {selected.length < 2
              ? <span style={{ fontSize: 12, color: '#b45309' }}>{t('messaging.groupMinMembers', 'Sélectionnez au moins deux membres.')}</span>
              : <span style={{ fontSize: 12, color: '#667781' }}>{selected.length}</span>}
            <button disabled={selected.length < 2} onClick={() => onNewGroup(contacts.filter((c) => selected.includes(c.id)), false)}
              style={{ border: 'none', background: '#00a884', color: '#fff', borderRadius: 24, padding: '10px 22px', fontWeight: 600, cursor: selected.length < 2 ? 'not-allowed' : 'pointer', opacity: selected.length < 2 ? .5 : 1, whiteSpace: 'nowrap' }}>
              {t('messaging.continue', 'Continuer')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function Action({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '9px 6px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
      <span style={{ width: 42, height: 42, borderRadius: '50%', background: '#00a884', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{icon}</span>
      <span style={{ fontSize: 14.5, color: '#111b21' }}>{label}</span>
    </button>
  )
}
