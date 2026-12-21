'use client'

/** Nouveau lien d'appel Jitsi réel, avec choix vidéo/audio et envoi aux contacts. */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Copy, Search, Send, X } from 'lucide-react'
import { WhatsAppPhoneIcon, WhatsAppVideoIcon } from './CallIcons'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { useMessaging } from '@/hooks/useMessaging'
import { useToast } from '../ui/Toast'
import UserAvatar from './UserAvatar'
import styles from './WhatsAppChat.module.css'

type Contact = {
  id: string
  displayName?: string
  nom?: string | null
  prenom?: string | null
  telephone?: string | null
  photoProfil?: string | null
  type?: string
}
type Kind = 'AUDIO' | 'VIDEO'
type LinkData = { roomName: string; url: string; kind: Kind; organizer: { id: string; displayName: string; photoProfil?: string | null } }

export default function CallLinkModal({ onClose, notify }: { onClose: () => void; notify?: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const { sendMessage } = useMessaging(null)
  const [kind, setKind] = useState<Kind>('VIDEO')
  const [kindOpen, setKindOpen] = useState(false)
  const [approval, setApproval] = useState(false)
  const [link, setLink] = useState<LinkData | null>(null)
  const [step, setStep] = useState<'link' | 'send'>('link')
  const [contacts, setContacts] = useState<Contact[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [contactsError, setContactsError] = useState(false)
  const loaded = useRef(false)

  const generate = useCallback(async (selectedKind: Kind) => {
    try {
      const { data } = await api.post('/api/calls/link', { kind: selectedKind })
      setLink(data)
    } catch {
      toast.error(t('messaging.callLinkModal.error'))
    }
  }, [t, toast])

  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    void Promise.resolve().then(() => generate('VIDEO'))
    void api.get('/api/messaging/contacts').then((r) => setContacts(r.data?.items ?? [])).catch(() => setContactsError(true))
  }, [generate])

  const changeKind = (next: Kind) => {
    setKind(next)
    setKindOpen(false)
    void generate(next)
  }

  const copy = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      notify?.(t('messaging.callsPage.linkCopied'))
    } catch { notify?.(link.url) }
  }

  const send = async () => {
    if (!link || selected.length === 0 || busy) return
    setBusy(true)
    let sent = 0
    try {
      for (const id of selected) {
        const contact = contacts.find((c) => c.id === id)
        if (!contact) continue
        const direct = await api.post('/api/messaging/direct', { userId: id })
        const conversationId = direct.data?.conversation?.id
        if (!conversationId) continue
        const name = contact.displayName || `${contact.prenom ?? ''} ${contact.nom ?? ''}`.trim() || contact.telephone || ''
        await sendMessage(conversationId, `${t('messaging.callLinkMessage', 'Rejoignez l’appel')} : ${link.url}`, {
          typeMessage: 'INTERACTIF',
          payload: {
            kind: 'call',
            url: link.url,
            roomName: link.roomName,
            callKind: kind,
            organizer: link.organizer,
            approvalRequired: approval,
            recipients: [name],
          },
        })
        sent++
      }
      toast.success(t('messaging.callLinkModal.sentTo', { count: sent }))
      setStep('link')
      setSelected([])
    } catch {
      toast.error(t('messaging.error', 'Une erreur est survenue.'))
    } finally { setBusy(false) }
  }

  const filtered = contacts.filter((c) => {
    const needle = search.trim().toLowerCase()
    return !needle || `${c.displayName ?? ''} ${c.prenom ?? ''} ${c.nom ?? ''} ${c.telephone ?? ''}`.toLowerCase().includes(needle)
  })
  const organizer = link?.organizer ?? {
    id: String(user?.id ?? ''),
    displayName: `${user?.prenom ?? ''} ${user?.nom ?? ''}`.trim(),
    photoProfil: user?.photoProfil ?? null,
  }

  return (
    <div className={styles.modalBackdrop}>
      <div style={{ background: '#fff', borderRadius: 16, width: 'min(560px, 100%)', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,.28)' }}>
        {step === 'link' ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '22px 26px 10px' }}>
              <h3 style={{ margin: 0, fontSize: 22, fontWeight: 600, color: '#111b21' }}>{t('messaging.newCallLink', 'Nouveau lien d’appel')}</h3>
              <button onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={22} color="#54656f" /></button>
            </div>

            <div style={{ display: 'flex', gap: 12, padding: '10px 26px 0' }}>
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <button onClick={() => setKindOpen((v) => !v)} style={{ display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 14px', border: '1px solid #d9dee1', borderRadius: 10, background: '#fff', color: '#00a884', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                  {kind === 'VIDEO' ? <WhatsAppVideoIcon size={19} /> : <WhatsAppPhoneIcon size={17} />}
                  {kind === 'VIDEO' ? t('messaging.callsPage.video', 'Vidéo') : t('messaging.callsPage.audio', 'Vocal')}
                  <ChevronDown size={15} />
                </button>
                {kindOpen && (
                  <div style={{ position: 'absolute', top: 48, left: 0, zIndex: 30, minWidth: 160, background: '#fff', border: '1px solid #e9edef', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.14)', padding: 4 }}>
                    {(['VIDEO', 'AUDIO'] as Kind[]).map((value) => (
                      <button key={value} onClick={() => changeKind(value)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '9px 10px', border: 'none', background: 'transparent', borderRadius: 6, cursor: 'pointer', fontSize: 13, color: '#111b21' }}>
                        <span style={{ width: 18 }}>{kind === value && <Check size={15} color="#00a884" />}</span>
                        {value === 'VIDEO' ? <WhatsAppVideoIcon size={19} /> : <WhatsAppPhoneIcon size={17} />}
                        {value === 'VIDEO' ? t('messaging.callsPage.video', 'Vidéo') : t('messaging.callsPage.audio', 'Vocal')}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, border: '1px solid #d9dee1', borderRadius: 10, padding: '0 12px', height: 44 }}>
                <input readOnly value={link?.url ?? ''} style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', fontSize: 13, color: '#111b21' }} />
                <button title={t('messaging.eventRsvp.copyLink')} onClick={() => void copy()} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#54656f' }}><Copy size={18} /></button>
              </div>
            </div>

            <p style={{ padding: '18px 26px 6px', margin: 0, fontSize: 14, color: '#667781', lineHeight: 1.55 }}>
              {t('messaging.callLinkModal.hint')}
            </p>

            <div style={{ padding: '6px 26px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 18 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#111b21' }}>{t('messaging.callLinkModal.approvalTitle')}</div>
                  <div style={{ fontSize: 12.5, color: '#667781', marginTop: 2 }}>{t('messaging.callLinkModal.approvalDesc')}</div>
                </div>
                <button role="switch" aria-checked={approval} onClick={() => setApproval((v) => !v)}
                  style={{ width: 46, height: 26, borderRadius: 13, border: 'none', flexShrink: 0, background: approval ? '#00a884' : '#cfd4d6', position: 'relative', cursor: 'pointer' }}>
                  <span style={{ position: 'absolute', top: 3, left: approval ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff' }} />
                </button>
              </div>
            </div>

            <div style={{ padding: '14px 26px' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#111b21' }}>{t('messaging.eventRsvp.organizer')}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
                <UserAvatar user={organizer as any} size={40} />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#111b21' }}>{organizer.displayName}</div>
                  <div style={{ fontSize: 12, color: '#667781' }}>{t('messaging.callLinkModal.organizerNote')}</div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '18px 26px 24px', borderTop: '1px solid #e9edef' }}>
              <a href={link?.url ?? '#'} target="_blank" rel="noreferrer" style={{ color: '#00a884', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>{t('messaging.rejoinCall', 'Rejoindre l’appel')}</a>
              <button onClick={() => setStep('send')} style={{ display: 'flex', alignItems: 'center', gap: 8, border: 'none', borderRadius: 24, background: '#00a884', color: '#fff', padding: '12px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                <Send size={17} /> {t('messaging.callLinkModal.sendViaApp')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '20px 24px 10px' }}>
              <button onClick={() => setStep('link')} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={22} color="#54656f" /></button>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#111b21' }}>{t('messaging.callLinkModal.sendTo')}</h3>
            </div>
            <div style={{ padding: '10px 24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, border: '2px solid #00a884', borderRadius: 26, padding: '10px 14px' }}>
                <Search size={18} color="#8696a0" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('messaging.searchPlaceholder', 'Rechercher par nom, numéro ou @nomdeprofil')}
                  style={{ flex: 1, border: 'none', outline: 'none', fontSize: 14 }} />
              </div>
              <div style={{ fontSize: 12.5, color: '#667781', fontWeight: 600, padding: '16px 4px 6px' }}>{t('messaging.callLinkModal.recentChats')}</div>
              {contactsError && <p style={{ color: '#b42318', fontSize: 13, padding: '0 4px 8px', margin: 0 }}>{t('messaging.error', 'Une erreur est survenue.')}</p>}
              <div style={{ maxHeight: 400, overflowY: 'auto' }}>
                {filtered.map((contact) => {
                  const active = selected.includes(contact.id)
                  return (
                    <button key={contact.id} onClick={() => setSelected((current) => active ? current.filter((id) => id !== contact.id) : [...current, contact.id])}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '9px 6px', border: 'none', background: active ? '#f0f8f5' : 'transparent', borderRadius: 8, cursor: 'pointer', textAlign: 'left' }}>
                      <span style={{ width: 20, height: 20, borderRadius: 4, border: `2px solid ${active ? '#00a884' : '#b8c4c9'}`, background: active ? '#00a884' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                        {active && <Check size={14} />}
                      </span>
                      <UserAvatar user={contact as any} size={44} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: '#111b21' }}>{contact.displayName || `${contact.prenom ?? ''} ${contact.nom ?? ''}`.trim() || contact.telephone}</span>
                        <span style={{ display: 'block', fontSize: 12, color: '#8696a0' }}>{contact.telephone ?? contact.type ?? ''}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '16px 24px 24px', borderTop: '1px solid #e9edef' }}>
              <button disabled={selected.length === 0 || busy} onClick={() => void send()}
                style={{ border: 'none', borderRadius: 24, background: '#00a884', color: '#fff', padding: '12px 24px', fontSize: 14, fontWeight: 600, cursor: 'pointer', opacity: selected.length && !busy ? 1 : .5 }}>
                {busy ? t('messaging.sending', 'Envoi…') : `${t('messaging.send', 'Envoyer')} (${selected.length})`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
