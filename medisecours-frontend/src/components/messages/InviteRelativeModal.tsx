'use client'

/** Invite des proches absents de MediSecours+ par e-mail, avec envoi via la messagerie. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Mail, Send, X } from 'lucide-react'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '../ui/Toast'
import styles from './WhatsAppChat.module.css'

export default function InviteRelativeModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const [emails, setEmails] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const list = emails.split(/[,;\n]+/).map((value) => value.trim()).filter(Boolean)
  const valid = list.length > 0 && list.every((value) => /^\S+@\S+\.\S+$/.test(value))

  const subject = encodeURIComponent(t('messaging.inviteSubject', 'Rejoignez MediSecours+'))
  const body = encodeURIComponent(t('messaging.inviteBody', '{{name}} vous invite à rejoindre MediSecours+ pour échanger en toute sécurité.', { name: `${user?.prenom ?? ''} ${user?.nom ?? ''}`.trim() }))
  const href = (service: 'gmail' | 'mailto') => service === 'gmail'
    ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(list.join(','))}&su=${subject}&body=${body}`
    : `mailto:${encodeURIComponent(list.join(','))}?subject=${subject}&body=${body}`

  const sendInvites = async () => {
    if (!valid || busy) return
    setBusy(true)
    try {
      const { data } = await api.post('/api/messaging/invitations', { emails })
      toast.success(t('messaging.inviteSentCount', { count: data.sent ?? 0, defaultValue: '{{count}} invitation(s) envoyée(s).' }))
      setDone(true)
    } catch (error: any) {
      toast.error(error?.response?.data?.detail ?? t('messaging.inviteError', 'Invitation impossible.'))
    } finally { setBusy(false) }
  }

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div onClick={(event) => event.stopPropagation()} style={{ background: '#fff', borderRadius: 16, width: 'min(600px, 100%)', padding: '24px 28px 26px', boxShadow: '0 20px 60px rgba(0,0,0,.28)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <button onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={24} color="#54656f" /></button>
          <h3 style={{ margin: 0, fontSize: 19, fontWeight: 600, color: '#111b21', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {t('messaging.inviteRelativeTitle', 'Invitez un·e proche sur MediSecours+')}
          </h3>
        </div>
        <p style={{ color: '#667781', fontSize: 14, lineHeight: 1.5, margin: '18px 0 16px' }}>
          {t('messaging.inviteRelativeDesc', 'Cette personne recevra un e-mail contenant un lien pour rejoindre MediSecours+.')}
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, border: '2px solid #00a884', borderRadius: 28, padding: '11px 16px' }}>
          <Mail size={19} color="#54656f" />
          <input value={emails} onChange={(event) => { setEmails(event.target.value); setDone(false) }} type="email"
            placeholder={t('messaging.emailAddress', 'Adresse e-mail')}
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: 15, color: '#111b21' }} />
        </div>
        <p style={{ color: '#667781', fontSize: 12.5, margin: '10px 0 20px' }}>
          {t('messaging.inviteHintMultiple', 'Saisissez une ou plusieurs adresses e-mail, séparées par une virgule.')}
        </p>
        <div style={{ display: 'grid', gap: 10 }}>
          <button disabled={!valid || busy} onClick={() => void sendInvites()}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, border: 'none', borderRadius: 26, padding: '13px 18px', background: '#00a884', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', opacity: valid && !busy ? 1 : .5 }}>
            {done ? <Check size={17} /> : <Send size={17} />}
            {busy ? t('messaging.sending', 'Envoi…') : done ? t('messaging.inviteDone', 'Invitations envoyées.') : t('messaging.inviteSend', 'Envoyer les invitations')}
          </button>
          <a href={valid ? href('gmail') : undefined} target="_blank" rel="noreferrer"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, border: '1px solid #e9edef', borderRadius: 26, padding: '12px 18px', color: valid ? '#54656f' : '#b8c4c9', textDecoration: 'none', fontSize: 14, fontWeight: 600, pointerEvents: valid ? 'auto' : 'none' }}>
            <Mail size={17} /> {t('messaging.sendViaGmail', 'Envoyer via Gmail')}
          </a>
          <a href={valid ? href('mailto') : undefined}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, border: '1px solid #e9edef', borderRadius: 26, padding: '12px 18px', color: valid ? '#54656f' : '#b8c4c9', textDecoration: 'none', fontSize: 14, fontWeight: 600, pointerEvents: valid ? 'auto' : 'none' }}>
            <Mail size={17} /> {t('messaging.openMailApp', 'Ouvrir l’application de messagerie')}
          </a>
        </div>
      </div>
    </div>
  )
}
