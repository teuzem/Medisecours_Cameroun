'use client'

/** Transfert d'un message vers une ou plusieurs conversations autorisées. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Search, Send, X } from 'lucide-react'
import type { ChatConversation } from '@/hooks/useMessaging'
import UserAvatar from './UserAvatar'
import styles from './WhatsAppChat.module.css'

export default function ForwardModal({ conversations, excludeId, onClose, onForward }: {
  conversations: ChatConversation[]
  excludeId?: number | null
  onClose: () => void
  onForward: (conversationIds: number[]) => Promise<void>
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<number[]>([])
  const [sending, setSending] = useState(false)

  const list = useMemo(() => conversations.filter((c) => c.id !== excludeId).filter((c) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    const names = (c.participants ?? []).map((p) => `${p.prenom ?? ''} ${p.nom ?? ''}`).join(' ')
    return `${c.titre ?? ''} ${c.contexteLabel ?? ''} ${names}`.toLowerCase().includes(q)
  }), [conversations, excludeId, query])

  const toggle = (id: number) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id])

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440, padding: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', borderBottom: '1px solid #e9edef' }}>
          <button className={styles.iconBtn} onClick={onClose}><X size={20} /></button>
          <h3 className={styles.modalTitle} style={{ margin: 0, flex: 1 }}>{t('messaging.forward', 'Transférer')}</h3>
          {selected.length > 0 && <button onClick={() => setSelected([])} style={{ border: 'none', background: 'transparent', color: '#00a884', fontWeight: 600, cursor: 'pointer' }}>{t('messaging.cancel', 'Annuler')}</button>}
        </div>
        <div style={{ padding: '10px 16px' }}>
          <div className={styles.searchRow} style={{ marginTop: 0 }}>
            <Search size={16} color="#8696a0" />
            <input className={styles.searchInput} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('messaging.forwardSearch', 'Rechercher un contact')} />
          </div>
          <div style={{ maxHeight: 320, overflowY: 'auto', marginTop: 8 }}>
            {list.map((c) => {
              const p = c.participants?.[0]
              const name = c.titre || (p ? `${p.prenom ?? ''} ${p.nom ?? ''}`.trim() : t('messaging.unknown', 'Correspondant'))
              const isOn = selected.includes(c.id)
              return (
                <button key={c.id} onClick={() => toggle(c.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '9px 6px', border: 'none', background: isOn ? '#f0f2f5' : 'transparent', borderRadius: 8, cursor: 'pointer', textAlign: 'left' }}>
                  <UserAvatar user={p as any} size={42} className={styles.avatar} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: 14, color: '#111b21', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</strong>
                    <small style={{ color: '#667781', fontSize: 11.5 }}>{c.contexteLabel || c.type || ''}</small>
                  </span>
                  <span style={{ width: 20, height: 20, borderRadius: 4, border: `2px solid ${isOn ? '#00a884' : '#b8c4c9'}`, background: isOn ? '#00a884' : 'transparent', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{isOn && <Check size={13} />}</span>
                </button>
              )
            })}
            {list.length === 0 && <p style={{ textAlign: 'center', color: '#667781', padding: 20 }}>{t('messaging.noContact', 'Aucun contact disponible.')}</p>}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 16px', borderTop: '1px solid #e9edef' }}>
          <button disabled={!selected.length || sending} onClick={async () => { setSending(true); try { await onForward(selected); onClose() } finally { setSending(false) } }} className={styles.btnPrimary} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Send size={16} /> {t('messaging.send', 'Envoyer')}{selected.length ? ` (${selected.length})` : ''}
          </button>
        </div>
      </div>
    </div>
  )
}
