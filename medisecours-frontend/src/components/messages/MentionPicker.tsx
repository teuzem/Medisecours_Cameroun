'use client'

/** Sélecteur de mentions : @tous ou un membre de la conversation. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, Users } from 'lucide-react'
import type { ChatConversation } from '@/hooks/useMessaging'
import UserAvatar from './UserAvatar'
import styles from './WhatsAppChat.module.css'

export default function MentionPicker({ conversation, onPick, onClose }: {
  conversation: ChatConversation | null
  onPick: (text: string, id?: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const people = useMemo(() => (conversation?.participants ?? []).filter((p) => {
    const q = query.trim().toLowerCase()
    return !q || `${p.prenom ?? ''} ${p.nom ?? ''}`.toLowerCase().includes(q)
  }), [conversation, query])

  return (
    <div style={{ position: 'absolute', bottom: 48, left: 0, zIndex: 46, width: 300, maxHeight: 340, background: '#fff', borderRadius: 10, boxShadow: '0 8px 30px rgba(0,0,0,.2)', overflow: 'hidden', border: '1px solid #e9edef' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid #e9edef' }}>
        <Search size={15} color="#8696a0" />
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('messaging.mentionSearch', 'Rechercher un membre')}
          style={{ flex: 1, border: 'none', outline: 'none', fontSize: 13 }} />
      </div>
      <div style={{ maxHeight: 280, overflowY: 'auto' }}>
        {!query && (
          <button onClick={() => { onPick('@tous'); onClose() }} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 12px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
            <span style={{ width: 36, height: 36, borderRadius: '50%', background: '#d9fdd3', color: '#00a884', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Users size={18} /></span>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#111b21' }}>@tous</span>
          </button>
        )}
        {people.map((p, i) => (
          <button key={`${p.id}-${i}`} onClick={() => { onPick(`@${p.prenom ?? ''} ${p.nom ?? ''}`.trim(), p.id); onClose() }}
            style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '8px 12px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
            <UserAvatar user={p as any} size={34} />
            <span style={{ fontSize: 13.5, color: '#111b21', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.prenom} {p.nom}</span>
          </button>
        ))}
        {people.length === 0 && <p style={{ padding: 14, textAlign: 'center', color: '#8696a0', fontSize: 12 }}>{t('messaging.noContact', 'Aucun contact disponible.')}</p>}
      </div>
    </div>
  )
}
