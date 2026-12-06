'use client'

/** Fiche d'un groupe : informations, membres, demandes d'adhésion et permissions. */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Crown, Shield, Trash2, UserPlus, X } from 'lucide-react'
import api from '@/api/axios'
import { useToast } from '../ui/Toast'
import UserAvatar from './UserAvatar'
import Toggle from '../ui/Toggle'
import styles from './WhatsAppChat.module.css'

type Member = { id: string; displayName: string; photoProfil?: string | null; telephone?: string | null; role: string; joinedAt: string }
type RequestItem = { userId: string; displayName: string; photoProfil?: string | null; telephone?: string | null; createdAt: string }
type Group = {
  id: number
  type?: string
  titre?: string | null
  groupIcon?: string | null
  groupDescription?: string | null
  approvalRequired?: boolean
  myRole?: string | null
  pendingCount?: number
  participants?: Array<{ id: string; prenom?: string | null; nom?: string | null; photoProfil?: string | null; role?: string }>
}

export default function GroupInfoModal({ group, onClose, onInvite }: { group: Group; onClose: () => void; onInvite: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [tab, setTab] = useState<'info' | 'members' | 'requests' | 'permissions'>('info')
  const [members, setMembers] = useState<Member[]>([])
  const [requests, setRequests] = useState<RequestItem[]>([])
  const [approval, setApproval] = useState(Boolean(group.approvalRequired))
  const [titre, setTitre] = useState(group.titre ?? '')
  const [description, setDescription] = useState(group.groupDescription ?? '')
  const [icon, setIcon] = useState<string | null>(group.groupIcon ?? null)
  const loaded = useRef(false)
  const isAdmin = group.myRole === 'MODERATEUR'

  const load = useCallback(async () => {
    if (!isAdmin) return
    const [memberData, requestData] = await Promise.all([
      api.get(`/api/messaging/groups/${group.id}/members`),
      api.get(`/api/messaging/groups/${group.id}/join-requests`),
    ])
    setMembers(memberData.data?.members ?? [])
    setRequests(requestData.data?.requests ?? [])
  }, [group.id, isAdmin])

  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    void Promise.resolve().then(load)
  }, [load])

  const saveSettings = async () => {
    try {
      await api.patch(`/api/messaging/groups/${group.id}/settings`, {
        titre, groupDescription: description, groupIcon: icon, approvalRequired: approval,
      })
      toast.success(t('messaging.groupInfo.saved', 'Réglages du groupe enregistrés.'))
    } catch (e: any) { toast.error(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.')) }
  }

  const setRole = async (userId: string, role: string) => {
    try { await api.post(`/api/messaging/groups/${group.id}/members/${userId}/role`, { role }); await load() }
    catch (e: any) { toast.error(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.')) }
  }

  const remove = async (userId: string) => {
    try { await api.delete(`/api/messaging/groups/${group.id}/members/${userId}`); await load() }
    catch (e: any) { toast.error(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.')) }
  }

  const decide = async (userId: string, approve: boolean) => {
    try { await api.post(`/api/messaging/groups/${group.id}/join-requests/${userId}/decision`, { approve }); await load() }
    catch (e: any) { toast.error(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.')) }
  }

  const setEphemeral = async (seconds: number) => {
    try {
      await api.patch(`/api/messaging/conversations/${group.id}/ephemeral`, { seconds })
      toast.success(t('messaging.ephemeralUpdated', 'Messages éphémères mis à jour.'))
    } catch (e: any) { toast.error(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.')) }
  }

  const variant = group.type === 'COMMUNAUTE' ? 'community' : 'group'
  const memberRows = members.length > 0 ? members : (group.participants ?? []).map((p) => ({
    id: p.id,
    displayName: `${p.prenom ?? ''} ${p.nom ?? ''}`.trim(),
    photoProfil: p.photoProfil,
    telephone: null,
    role: p.role ?? 'MEMBRE',
    joinedAt: '',
  }))

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div onClick={(event) => event.stopPropagation()} style={{ background: '#fff', borderRadius: 16, width: 'min(520px, 100%)', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,.28)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '18px 22px', borderBottom: '1px solid #e9edef' }}>
          <button onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={22} color="#54656f" /></button>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#111b21' }}>
            {tab === 'info' ? t('messaging.groupInfo.title', 'Infos du groupe') : tab === 'members' ? t('messaging.groupInfo.members', 'Participants') : tab === 'requests' ? t('messaging.groupInfo.requests', 'Demandes d’adhésion') : t('messaging.groupInfo.permissions', 'Permissions')}
          </h3>
        </div>

        <div style={{ display: 'flex', gap: 6, padding: '10px 18px', borderBottom: '1px solid #e9edef', overflowX: 'auto' }}>
          {(['info', 'members', 'requests', 'permissions'] as const).map((value) => (
            <button key={value} onClick={() => setTab(value)} style={{ border: 'none', borderRadius: 16, padding: '7px 12px', cursor: 'pointer', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', background: tab === value ? '#d9fdd3' : '#f0f2f5', color: '#075e54' }}>
              {value === 'info' ? t('messaging.groupInfo.title', 'Infos') : value === 'members' ? t('messaging.groupInfo.members', 'Participants') : value === 'requests' ? `${t('messaging.groupInfo.requests', 'Demandes')}${group.pendingCount ? ` (${group.pendingCount})` : ''}` : t('messaging.groupInfo.permissions', 'Permissions')}
            </button>
          ))}
        </div>

        <div style={{ padding: '18px 22px 24px' }}>
          {tab === 'info' && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                <UserAvatar user={{ photoProfil: icon, prenom: titre }} size={92} variant={variant} />
                <input value={titre} onChange={(event) => setTitre(event.target.value)} disabled={!isAdmin}
                  style={{ width: '100%', border: 'none', borderBottom: '1px solid #d9dee1', padding: '8px 0', fontSize: 16, fontWeight: 600, color: '#111b21', outline: 'none', textAlign: 'center' }} />
              </div>
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} disabled={!isAdmin}
                placeholder={t('messaging.groupInfo.description', 'Description du groupe')}
                style={{ width: '100%', minHeight: 80, marginTop: 18, border: '1px solid #e9edef', borderRadius: 8, padding: 10, fontSize: 13, resize: 'vertical' }} />
              <button onClick={onInvite} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16, border: 'none', background: '#00a884', color: '#fff', borderRadius: 22, padding: '10px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                <UserPlus size={16} /> {t('messaging.inviteGroup', 'Inviter au groupe')}
              </button>
              {isAdmin && <button onClick={() => void saveSettings()} style={{ display: 'block', marginTop: 14, border: 'none', background: 'transparent', color: '#00a884', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{t('messaging.save', 'Enregistrer')}</button>}
            </>
          )}

          {tab === 'members' && (
            <div>
              {memberRows.map((member) => (
                <div key={member.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderBottom: '1px solid #f0f2f5' }}>
                  <UserAvatar user={member as any} size={42} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: '#111b21' }}>{member.displayName}</span>
                    <span style={{ display: 'block', fontSize: 11.5, color: '#667781' }}>{member.role === 'MODERATEUR' ? t('messaging.groupInfo.admin', 'Administrateur') : t('messaging.groupInfo.member', 'Membre')}</span>
                  </span>
                  {isAdmin && member.role !== 'MODERATEUR' && (
                    <>
                      <button title={t('messaging.groupInfo.promote', 'Promouvoir administrateur')} onClick={() => void setRole(member.id, 'MODERATEUR')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#00a884' }}><Crown size={17} /></button>
                      <button title={t('messaging.groupInfo.removeMember', 'Retirer du groupe')} onClick={() => void remove(member.id)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#e11d48' }}><Trash2 size={17} /></button>
                    </>
                  )}
                  {member.role === 'MODERATEUR' && <Shield size={16} color="#00a884" />}
                </div>
              ))}
            </div>
          )}

          {tab === 'requests' && (
            <div>
              {requests.length === 0 && <p style={{ color: '#667781', fontSize: 13 }}>{t('messaging.groupInfo.noRequests', 'Aucune demande en attente.')}</p>}
              {requests.map((request) => (
                <div key={request.userId} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderBottom: '1px solid #f0f2f5' }}>
                  <UserAvatar user={request as any} size={42} />
                  <span style={{ flex: 1, fontSize: 14, color: '#111b21' }}>{request.displayName}</span>
                  <button onClick={() => void decide(request.userId, true)} title={t('messaging.groupInfo.approve', 'Approuver')} style={{ border: 'none', background: '#d9fdd3', color: '#075e54', borderRadius: 16, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}><Check size={14} /></button>
                  <button onClick={() => void decide(request.userId, false)} title={t('messaging.groupInfo.reject', 'Refuser')} style={{ border: 'none', background: '#f0f2f5', color: '#54656f', borderRadius: 16, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}><X size={14} /></button>
                </div>
              ))}
            </div>
          )}

          {tab === 'permissions' && (
            <>
              <Toggle
                checked={approval}
                onChange={(value) => { setApproval(value); if (isAdmin) void api.patch(`/api/messaging/groups/${group.id}/settings`, { approvalRequired: value }).catch((e: any) => toast.error(e?.response?.data?.detail ?? t('messaging.error', 'Une erreur est survenue.'))) }}
                label={t('messaging.groupInfo.approveNewMembers', 'Approuver les nouveaux membres')}
                description={t('messaging.groupInfo.approveNewMembersDesc', 'Les personnes ayant le lien devront être approuvées avant de rejoindre le groupe.')}
              />
              {isAdmin && (
                <div style={{ marginTop: 22 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#111b21', marginBottom: 4 }}>{t('messaging.ephemeralMessages', 'Messages éphémères')}</div>
                  <p style={{ fontSize: 12.5, color: '#667781', margin: '0 0 8px' }}>{t('messaging.ephemeralHint', 'Après activation, les nouveaux messages disparaissent de cette discussion après le délai choisi. Les messages déjà affichés avant l’activation sont masqués.')}</p>
                  <select
                    defaultValue={String((group as any).ephemeralSeconds ?? 0)}
                    onChange={(e) => void setEphemeral(Number(e.target.value))}
                    style={{ width: '100%', border: '1px solid #d9dee1', borderRadius: 8, padding: '9px 10px', fontSize: 14, color: '#111b21', background: '#fff' }}
                    aria-label={t('messaging.ephemeralMessages', 'Messages éphémères')}
                  >
                    <option value="0">{t('messaging.no', 'Non')}</option>
                    <option value="86400">{t('messaging.ephemeral24h', '24 heures')}</option>
                    <option value="604800">{t('messaging.ephemeral7d', '7 jours')}</option>
                    <option value="7776000">{t('messaging.ephemeral90d', '90 jours')}</option>
                  </select>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
