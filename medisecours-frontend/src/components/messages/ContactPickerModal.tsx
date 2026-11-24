'use client'

/** Sélection d'un contact professionnel ou patient à partager dans le chat. */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import UserAvatar from './UserAvatar'

export type SharedContact = { id: string; nom?: string; prenom?: string; telephone?: string; type?: string }

export default function ContactPickerModal({ onPick, onClose }: { onPick: (c: SharedContact) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const [q, setQ] = useState('')
  const [items, setItems] = useState<SharedContact[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (q.trim().length < 2) { setItems([]); return }
    let cancelled = false
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const [medecins, patients] = await Promise.all([
          api.get('/api/medecins-publics', { params: { q: q.trim(), limit: 20 } }).catch(() => ({ data: {} })),
          api.get('/api/patients', { params: { q: q.trim(), itemsPerPage: 20 } }).catch(() => ({ data: {} })),
        ])
        const arr = (d: any) => Array.isArray(d) ? d : (d?.['hydra:member'] ?? d?.member ?? [])
        const list = [
          ...arr(medecins.data).map((m: any) => ({ ...m, type: 'medecin' })),
          ...arr(patients.data).map((p: any) => ({ ...p, type: 'patient' })),
        ]
        if (!cancelled) setItems(list.slice(0, 20))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 250)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [q])

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(11,20,26,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, padding: 18, width: 'min(460px,100%)', boxShadow: '0 20px 60px rgba(0,0,0,.25)' }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#0f2c52' }}>{t('messaging.selectContact', 'Choisir un contact')}</h3>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('messaging.searchContact', 'Rechercher une personne')}
          style={{ width: '100%', padding: '9px 11px', border: '1px solid #e9edef', borderRadius: 8, fontSize: 14, outline: 'none' }} />
        <div style={{ marginTop: 10, maxHeight: 320, overflowY: 'auto' }}>
          {loading && <p style={{ color: '#667781', fontSize: 13 }}>{t('common.loading', 'Chargement…')}</p>}
          {items.map((c) => (
            <button key={c.id} onClick={() => onPick(c)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '8px 6px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
              <UserAvatar user={c as any} size={38} />
              <div>
                <div style={{ fontWeight: 600, fontSize: 13, color: '#111b21' }}>{c.prenom} {c.nom}</div>
                <div style={{ fontSize: 11, color: '#667781' }}>{c.type === 'medecin' ? t('messaging.contactTypeMedecin') : t('messaging.contactTypePatient')} {c.telephone ?? ''}</div>
              </div>
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <button onClick={onClose} style={{ border: '1px solid #e9edef', background: '#fff', borderRadius: 8, padding: '7px 14px', cursor: 'pointer' }}>{t('common.cancel', 'Annuler')}</button>
        </div>
      </div>
    </div>
  )
}
