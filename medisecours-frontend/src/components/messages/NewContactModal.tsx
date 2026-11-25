'use client'

/** Création d'un contact : recherche dans la base, sinon invitation par mail. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, AtSign, Mail, Phone, User } from 'lucide-react'
import api from '@/api/axios'
import styles from './WhatsAppChat.module.css'
import mobileStyles from './MobileMessaging.module.css'

const COUNTRIES = [
  { code: 'CM', dial: '+237', label: 'CM +237' },
  { code: 'FR', dial: '+33', label: 'FR +33' },
  { code: 'CD', dial: '+243', label: 'CD +243' },
  { code: 'CI', dial: '+225', label: 'CI +225' },
  { code: 'SN', dial: '+221', label: 'SN +221' },
]

export default function NewContactModal({ onClose, onCreated }: {
  onClose: () => void
  onCreated: (contact: any) => void
}) {
  const { t } = useTranslation()
  const [prenom, setPrenom] = useState('')
  const [nom, setNom] = useState('')
  const [username, setUsername] = useState('')
  const [pays, setPays] = useState('CM')
  const [telephone, setTelephone] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const valid = prenom.trim().length >= 2 && nom.trim().length >= 2 && (
    email.trim().includes('@') || telephone.replace(/\D/g, '').length >= 8
  )

  const submit = async () => {
    if (!valid) return
    setBusy(true); setError('')
    try {
      const response = await api.post('/api/messaging/contacts', {
        prenom: prenom.trim(), nom: nom.trim(), username: username.trim().replace(/^@/, ''),
        pays, telephone: telephone.trim(), email: email.trim(),
      })
      onCreated({
        ...(response.data.contact ?? {}),
        invited: response.data.invited ?? false,
        delivered: response.data.delivered ?? null,
        existing: response.data.existing ?? false,
      })
      onClose()
    } catch (e: any) {
      setError(e?.response?.data?.detail ?? e?.response?.data?.error ?? t('messaging.contactCreateError', 'Impossible de créer ce contact.'))
    } finally { setBusy(false) }
  }

  return (
    <div className={mobileStyles.sheetBackdrop} onClick={onClose}>
      <div className={mobileStyles.sheetPanel} style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 20px', borderBottom: '1px solid #e9edef' }}>
          <button className={styles.iconBtn} onClick={onClose}><ArrowLeft size={22} /></button>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{t('messaging.newContact', 'Nouveau contact')}</h3>
        </div>
        <div style={{ padding: '18px 24px', overflowY: 'auto', minHeight: 0 }}>
          <Field icon={<User size={20} />} label={t('messaging.firstName', 'Prénom')} value={prenom} onChange={setPrenom} />
          <Field label={t('messaging.lastName', 'Nom')} value={nom} onChange={setNom} indented />
          <Field icon={<AtSign size={20} />} label={t('messaging.profileName', 'Nom de profil')} value={username} onChange={setUsername} />
          <div style={{ display: 'flex', gap: 14, marginTop: 22 }}>
            <label style={{ flex: '0 0 130px' }}>
              <span style={{ fontSize: 12, color: '#667781' }}>{t('messaging.country', 'Pays')}</span>
              <select value={pays} onChange={(e) => setPays(e.target.value)} style={{ width: '100%', border: 'none', borderBottom: '1px solid #9aa5ab', padding: '8px 0', fontSize: 15, outline: 'none', background: 'transparent' }}>
                {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
            </label>
            <label style={{ flex: 1 }}>
              <span style={{ fontSize: 12, color: '#667781' }}>{t('messaging.phone', 'Téléphone')}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid #9aa5ab' }}>
                <Phone size={17} color="#54656f" />
                <input value={telephone} onChange={(e) => setTelephone(e.target.value)} inputMode="tel" placeholder="6XX XXX XXX" style={{ flex: 1, border: 'none', outline: 'none', padding: '8px 0', fontSize: 15 }} />
              </div>
            </label>
          </div>
          <div style={{ marginTop: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '2px solid #00a884', paddingBottom: 4 }}>
              <Mail size={18} color="#54656f" />
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder={t('messaging.email', 'Adresse e-mail')} style={{ flex: 1, border: 'none', outline: 'none', padding: '8px 0', fontSize: 15 }} />
            </div>
            <p style={{ fontSize: 11.5, color: '#8696a0', marginTop: 8 }}>{t('messaging.inviteHint', 'S’il n’est pas encore inscrit, une invitation personnalisée lui sera envoyée par e-mail.')}</p>
          </div>
          {error && <p style={{ color: '#e11d48', fontSize: 13, marginTop: 12 }}>{error}</p>}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '14px 20px', borderTop: '1px solid #e9edef' }}>
          <button className={styles.btnGhost} onClick={onClose}>{t('messaging.cancel', 'Annuler')}</button>
          <button className={styles.btnPrimary} disabled={!valid || busy} onClick={() => void submit()}>{busy ? t('messaging.sending', 'Envoi…') : t('messaging.addContact', 'Ajouter')}</button>
        </div>
      </div>
    </div>
  )
}

function Field({ icon, label, value, onChange, indented }: { icon?: React.ReactNode; label: string; value: string; onChange: (v: string) => void; indented?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid #9aa5ab', padding: '6px 0', marginLeft: indented ? 32 : 0 }}>
      {icon && <span style={{ color: '#54656f', display: 'flex' }}>{icon}</span>}
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={label}
        style={{ flex: 1, border: 'none', outline: 'none', fontSize: 16, padding: '8px 0', color: '#111b21' }} />
    </div>
  )
}
