'use client'

/** Envoi d'un document à une ou plusieurs discussions après sélection sur l'appareil. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, FileText, Search, Send, X } from 'lucide-react'
import { useMessaging, type ChatConversation } from '@/hooks/useMessaging'
import UserAvatar from './UserAvatar'
import styles from './WhatsAppChat.module.css'

export default function DocumentSendModal({ fileName, onClose, onSend }: {
  fileName: string
  onClose: () => void
  onSend: (conversationIds: number[]) => Promise<void>
}) {
  const { t } = useTranslation()
  const { conversations } = useMessaging(null)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<number[]>([])
  const [busy, setBusy] = useState(false)

  const filtered = (conversations as ChatConversation[]).filter((c) => {
    const needle = search.trim().toLowerCase()
    if (!needle) return true
    return `${c.titre ?? ''} ${(c.participants ?? []).map((p) => `${p.prenom ?? ''} ${p.nom ?? ''}`).join(' ')}`.toLowerCase().includes(needle)
  })

  const submit = async () => {
    if (selected.length === 0 || busy) return
    setBusy(true)
    try { await onSend(selected); onClose() }
    finally { setBusy(false) }
  }

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div onClick={(event) => event.stopPropagation()} style={{ background: '#fff', borderRadius: 16, width: 'min(560px, 100%)', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,.28)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '20px 24px 12px' }}>
          <button onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={22} color="#54656f" /></button>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#111b21', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {t('messaging.selectConversations', 'Sélectionnez les discussions')}
          </h3>
        </div>
        <div style={{ padding: '0 24px 12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, border: '2px solid #00a884', borderRadius: 26, padding: '9px 14px' }}>
            <Search size={18} color="#8696a0" />
            <input value={search} onChange={(event) => setSearch(event.target.value)}
              placeholder={t('messaging.searchPlaceholder', 'Rechercher par nom, numéro ou @nomdeprofil')}
              style={{ flex: 1, border: 'none', outline: 'none', fontSize: 14 }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, padding: '8px 10px', background: '#f7f8fa', borderRadius: 8 }}>
            <FileText size={17} color="#00a884" />
            <span style={{ flex: 1, fontSize: 13, color: '#111b21', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fileName}</span>
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 24px 8px' }}>
          <div style={{ fontSize: 12.5, color: '#667781', fontWeight: 600, padding: '8px 4px' }}>{t('messaging.recentChats', 'Discussions récentes')}</div>
          {filtered.map((c) => {
            const peer = (c.participants ?? []).find((p) => p.id !== 'me') ?? c.participants?.[0]
            const isGroup = ['GROUPE', 'COMMUNAUTE', 'EQUIPE_SOINS'].includes(c.type ?? '') || (c.participants?.length ?? 0) > 2
            const active = selected.includes(c.id)
            return (
              <button key={c.id} onClick={() => setSelected((current) => active ? current.filter((id) => id !== c.id) : [...current, c.id])}
                style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '9px 4px', border: 'none', background: active ? '#f0f8f5' : 'transparent', borderRadius: 8, cursor: 'pointer', textAlign: 'left' }}>
                <span style={{ width: 20, height: 20, borderRadius: 4, border: `2px solid ${active ? '#00a884' : '#b8c4c9'}`, background: active ? '#00a884' : '#fff', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {active && <Check size={14} />}
                </span>
                <UserAvatar user={isGroup ? (c as any) : (peer as any)} size={44} variant={isGroup ? (c.type === 'COMMUNAUTE' ? 'community' : 'group') : 'user'} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: '#111b21', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {isGroup ? (c.titre || t('messaging.group', 'Groupe')) : `${peer?.prenom ?? ''} ${peer?.nom ?? ''}`.trim()}
                  </span>
                  <span style={{ display: 'block', fontSize: 12, color: '#8696a0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {(c.dernierMessage?.contenu ?? '') || ''}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '14px 24px 20px', borderTop: '1px solid #e9edef' }}>
          <button disabled={selected.length === 0 || busy} onClick={() => void submit()}
            style={{ display: 'flex', alignItems: 'center', gap: 8, border: 'none', borderRadius: 24, background: '#00a884', color: '#fff', padding: '11px 22px', fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: selected.length && !busy ? 1 : .5 }}>
            <Send size={16} /> {t('messaging.send', 'Envoyer')} ({selected.length})
          </button>
        </div>
      </div>
    </div>
  )
}
