'use client'

/**
 * Création d'un groupe ou d'une communauté : étape 1 membres, étape 2 à propos
 * (icône, sujet, messages éphémères, autorisations), étape 3 confirmation.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Camera, Check, ChevronRight, Clock, Image as ImageIcon, Shield } from 'lucide-react'
import api from '@/api/axios'
import { apiErrorMessage } from '@/lib/apiError'
import UserAvatar from './UserAvatar'
import styles from './WhatsAppChat.module.css'

type Contact = { id: string; nom?: string | null; prenom?: string | null; displayName?: string; type?: string; photoProfil?: string | null }

export default function CreateGroupModal({ initial, community, communityId, onClose, onCreated }: {
  initial: Contact[]; community: boolean; communityId?: number | null; onClose: () => void; onCreated: (c: any) => void
}) {
  const { t } = useTranslation()
  const [step, setStep] = useState<1 | 2>(initial.length ? 2 : 1)
  const [selected, setSelected] = useState<Contact[]>(initial)
  const [subject, setSubject] = useState('')
  const [ephemeral, setEphemeral] = useState(false)
  const [permissions, setPermissions] = useState<'all' | 'admins'>('all')
  const [approvalRequired, setApprovalRequired] = useState(false)
  const [description, setDescription] = useState('')
  const [icon, setIcon] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!subject.trim()) { setError(t('messaging.groupNameRequired', 'Le nom du groupe est obligatoire.')); return }
    if (selected.length < 2) { setError(t('messaging.groupMinMembers', 'Sélectionnez au moins deux membres.')); return }
    setBusy(true); setError('')
    try {
      const r = await api.post('/api/messaging/groups', {
        titre: subject.trim(),
        type: community ? 'COMMUNAUTE' : 'GROUPE',
        userIds: selected.map((s) => s.id),
        icon,
        description: description.trim(),
        approvalRequired,
        communityId: community ? null : (communityId ?? null),
        membersCanSend: permissions === 'all',
      })
      const created = r.data.conversation
      if (ephemeral && created?.id) {
        try { await api.patch(`/api/messaging/conversations/${created.id}/ephemeral`, { seconds: 604800 }) } catch { /* best effort */ }
      }
      onCreated(created)
    } catch (e: any) {
      setError(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.')))
    } finally { setBusy(false) }
  }

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 12, width: 'min(460px,100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 18px', borderBottom: '1px solid #e9edef' }}>
          <button className={styles.iconBtn} onClick={() => step === 2 && initial.length === 0 ? setStep(1) : onClose()}><ArrowLeft size={22} /></button>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#111b21' }}>
            {step === 1 ? t('messaging.selectMembers', 'Ajouter des membres au groupe') : t('messaging.newGroup', 'Nouveau groupe')}
          </h3>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 18 }}>
          {step === 1 ? (
            <>
              <p style={{ color: '#667781', fontSize: 13 }}>{t('messaging.selectMembersHint', 'Sélectionnez les membres depuis la liste précédente.')}</p>
              {selected.length < 2 && <p style={{ color: '#b45309', fontSize: 12, marginTop: 8 }}>{t('messaging.groupMinMembers', 'Sélectionnez au moins deux membres.')}</p>}
              {error && <p style={{ color: '#b42318', fontSize: 12, marginTop: 12 }}>{error}</p>}
            </>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 22 }}>
                <label style={{ width: 120, height: 120, borderRadius: '50%', background: '#8a8a8a', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff', fontSize: 12, textAlign: 'center', overflow: 'hidden' }}>
                  {icon ? <img src={icon} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <><ImageIcon size={28} /><span>{t('messaging.addGroupIcon', 'Ajouter une icône au groupe')}</span></>}
                  <input type="file" hidden accept="image/*" onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) void resizeIcon(f).then(setIcon).catch(() => setError(t('messaging.error', 'Une erreur est survenue.')))
                  }} />
                </label>
              </div>

              <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t('messaging.groupSubject', 'Sujet du groupe (facultatif)')}
                style={{ width: '100%', border: 'none', borderBottom: '1px solid #8696a0', padding: '9px 2px', fontSize: 15, color: '#111b21', outline: 'none', background: 'transparent' }} />

              <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t('messaging.groupInfo.description', 'Description du groupe')}
                style={{ width: '100%', minHeight: 64, marginTop: 14, border: '1px solid #e9edef', borderRadius: 8, padding: 10, fontSize: 13, resize: 'vertical' }} />

              <div style={{ marginTop: 24 }}>
                <Row icon={<Clock size={20} />} label={t('messaging.ephemeralMessages', 'Messages éphémères')} value={ephemeral ? t('messaging.yes', 'Oui') : t('messaging.no', 'Non')} onClick={() => setEphemeral((v) => !v)} />
                <Row icon={<Shield size={20} />} label={t('messaging.groupPermissions', 'Autorisations du groupe')} value={permissions === 'all' ? t('messaging.everyone', 'Tous') : t('messaging.adminsOnly', 'Admins seulement')} onClick={() => setPermissions((p) => p === 'all' ? 'admins' : 'all')} />
                <Row icon={<Shield size={20} />} label={t('messaging.groupInfo.approveNewMembers', 'Approuver les nouveaux membres')} value={approvalRequired ? t('messaging.yes', 'Oui') : t('messaging.no', 'Non')} onClick={() => setApprovalRequired((v) => !v)} />
              </div>

              <div style={{ marginTop: 18 }}>
                <div style={{ fontSize: 13, color: '#667781', marginBottom: 8 }}>{t('messaging.members', 'Membres')} ({selected.length})</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {selected.map((m) => <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#f0f2f5', borderRadius: 18, padding: '4px 10px 4px 4px', fontSize: 12 }}><UserAvatar user={m as any} size={26} />{m.displayName || `${m.prenom ?? ''} ${m.nom ?? ''}`}</div>)}
                </div>
              </div>
              {error && <p style={{ color: '#b42318', fontSize: 12, marginTop: 12 }}>{error}</p>}
            </>
          )}
        </div>

        <div style={{ padding: 14, display: 'flex', justifyContent: 'center', borderTop: '1px solid #e9edef' }}>
          <button onClick={() => {
            if (step === 1) {
              if (selected.length < 2) { setError(t('messaging.groupMinMembers', 'Sélectionnez au moins deux membres.')); return }
              setStep(2)
              return
            }
            void submit()
          }} disabled={busy || (step === 1 && selected.length === 0)}
            style={{ width: 52, height: 52, borderRadius: '50%', border: 'none', background: '#00a884', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: busy ? .6 : 1 }}>
            <Check size={26} />
          </button>
        </div>
      </div>
    </div>
  )
}

/** Réduit l'icône du groupe (max 512 px, JPEG) avant envoi : une data URL
 *  d'origine peut dépasser les limites du serveur et faire échouer la création. */
async function resizeIcon(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas indisponible')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  if (dataUrl.length > 900_000) throw new Error('Image trop lourde')
  return dataUrl
}

function Row({ icon, label, value, onClick }: { icon: React.ReactNode; label: string; value: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '12px 4px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
      {icon}
      <div style={{ flex: 1 }}><div style={{ fontSize: 14, color: '#111b21' }}>{label}</div><div style={{ fontSize: 12, color: '#8696a0' }}>{value}</div></div>
      <ChevronRight size={18} color="#8696a0" />
    </button>
  )
}
