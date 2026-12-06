'use client'

/** Invitation à un groupe : QR code réel, lien copiable et envoi aux contacts. */

import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { useTranslation } from 'react-i18next'
import { Check, Copy, Link2, Send, X } from 'lucide-react'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { useMessaging } from '@/hooks/useMessaging'
import { useToast } from '../ui/Toast'
import styles from './WhatsAppChat.module.css'

type Contact = { id: string; displayName?: string; nom?: string | null; prenom?: string | null; telephone?: string | null; photoProfil?: string | null }
type Group = { id: number; titre?: string | null; shareUrl?: string | null; groupIcon?: string | null; participants?: Array<{ id: string }> }

export default function QrInviteModal({ group, onClose }: { group: Group; onClose: () => void }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const { sendMessage } = useMessaging(null)
  const [url, setUrl] = useState('')
  const [qr, setQr] = useState('')
  const [contacts, setContacts] = useState<Contact[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [step, setStep] = useState<'qr' | 'send'>('qr')
  const [busy, setBusy] = useState(false)
  const [qrError, setQrError] = useState(false)
  const [contactsError, setContactsError] = useState(false)
  const loaded = useRef(false)

  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    const link = group.shareUrl?.startsWith('http') ? group.shareUrl : `${window.location.origin}${group.shareUrl ?? ''}`
    setUrl(link)
    void QRCode.toDataURL(link, {
      errorCorrectionLevel: 'M', margin: 1, width: 240,
      color: { dark: '#075e54', light: '#FFFFFF' },
    }).then(setQr).catch(() => setQrError(true))
    void api.get('/api/messaging/contacts').then((r) => setContacts(r.data?.items ?? [])).catch(() => setContactsError(true))
  }, [group.shareUrl])

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success(t('messaging.linkCopied', 'Lien copié.')) }
    catch { toast.error(url) }
  }

  const send = async () => {
    if (selected.length === 0 || busy) return
    setBusy(true)
    try {
      for (const id of selected) {
        const direct = await api.post('/api/messaging/direct', { userId: id })
        const conversationId = direct.data?.conversation?.id
        if (!conversationId) continue
        await sendMessage(conversationId, `${t('messaging.groupInfo.invite', 'Rejoignez mon groupe')} : ${url}`, {
          typeMessage: 'INTERACTIF',
          payload: { kind: 'group_invite', url, groupId: group.id, titre: group.titre, organizer: { displayName: `${user?.prenom ?? ''} ${user?.nom ?? ''}`.trim() } },
        })
      }
      toast.success(t('messaging.groupInfo.inviteSent', 'Invitation envoyée.'))
      onClose()
    } catch {
      toast.error(t('messaging.error', 'Une erreur est survenue.'))
    } finally { setBusy(false) }
  }

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div onClick={(event) => event.stopPropagation()} style={{ background: '#fff', borderRadius: 16, width: 'min(480px, 100%)', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,.28)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '18px 22px', borderBottom: '1px solid #e9edef' }}>
          <button onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={22} color="#54656f" /></button>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#111b21' }}>
            {step === 'qr' ? t('messaging.groupInfo.inviteTitle', 'Inviter au groupe') : t('messaging.sendLinkTo', 'Envoyer le lien à')}
          </h3>
        </div>
        {step === 'qr' ? (
          <>
            <div style={{ padding: '22px 24px 8px', textAlign: 'center' }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#111b21' }}>{group.titre}</div>
              {qr && <img src={qr} alt="QR code" style={{ width: 240, height: 240, margin: '16px auto 8px', display: 'block', borderRadius: 8 }} />}
              {!qr && qrError && <p style={{ color: '#b42318', fontSize: 13, margin: '12px 0 0' }}>{t('messaging.error', 'Une erreur est survenue.')}</p>}
              <p style={{ color: '#667781', fontSize: 13, margin: '4px 0 12px' }}>{t('messaging.groupInfo.qrHint', 'Scannez ce code ou partagez le lien pour rejoindre le groupe.')}</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px solid #d9dee1', borderRadius: 10, padding: '10px 12px', textAlign: 'left' }}>
                <Link2 size={17} color="#00a884" />
                <span style={{ flex: 1, fontSize: 12.5, color: '#111b21', wordBreak: 'break-all' }}>{url}</span>
                <button onClick={() => void copy()} title={t('messaging.copyLink', 'Copier le lien')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#00a884' }}><Copy size={17} /></button>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 24px 24px' }}>
              <button onClick={() => setStep('send')} style={{ display: 'flex', alignItems: 'center', gap: 7, border: 'none', borderRadius: 24, padding: '11px 18px', background: '#00a884', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                <Send size={16} /> {t('messaging.sendLinkViaApp', 'Envoyer le lien via MediSecours+')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ padding: '12px 24px' }}>
              {contactsError && <p style={{ color: '#b42318', fontSize: 13 }}>{t('messaging.error', 'Une erreur est survenue.')}</p>}
              {contacts.map((contact) => {
                const active = selected.includes(contact.id)
                return (
                  <button key={contact.id} onClick={() => setSelected((current) => active ? current.filter((id) => id !== contact.id) : [...current, contact.id])}
                    style={{ display: 'flex', alignItems: 'center', gap: 11, width: '100%', padding: '8px 4px', border: 'none', background: active ? '#f0f8f5' : 'transparent', borderRadius: 8, cursor: 'pointer', textAlign: 'left' }}>
                    <span style={{ width: 20, height: 20, borderRadius: 4, border: `2px solid ${active ? '#00a884' : '#b8c4c9'}`, background: active ? '#00a884' : '#fff', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {active && <Check size={14} />}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#111b21' }}>{contact.displayName || `${contact.prenom ?? ''} ${contact.nom ?? ''}`.trim() || contact.telephone}</span>
                  </button>
                )
              })}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '14px 24px 24px', borderTop: '1px solid #e9edef' }}>
              <button disabled={selected.length === 0 || busy} onClick={() => void send()}
                style={{ border: 'none', borderRadius: 24, padding: '11px 22px', background: '#00a884', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: selected.length && !busy ? 1 : .5 }}>
                {t('messaging.send', 'Envoyer')} ({selected.length})
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
