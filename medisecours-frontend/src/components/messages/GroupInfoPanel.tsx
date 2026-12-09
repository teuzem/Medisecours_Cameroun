'use client'

/**
 * Panneau « Infos du groupe » pleine page, fidèle à WhatsApp :
 * en-tête avec icône modifiable, actions d'appel et de partage, description,
 * membres avec badges administrateur, demandes d'adhésion, autorisations,
 * lien d'invitation, invitation par e-mail, paramètres de discussion et
 * actions sensibles. Chaque bouton est branché sur une action réelle.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Ban, BellOff, Check, ChevronDown, CircleMinus, Copy, Download, Flag, Heart, HeartOff,
  History, Images, Link2, ListPlus, LockKeyhole, Mail, Palette, Pencil, Phone, Search, Send,
  Settings2, Share2, ShieldCheck, Star, Tag, Timer, Trash2, UserPlus, Users, Video, X,
} from 'lucide-react'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import { resolveImgPath } from '@/lib/config'
import type { ChatConversation } from '@/hooks/useMessaging'
import UserAvatar from './UserAvatar'
import Toggle from '../ui/Toggle'
import styles from './ContactInfoPanel.module.css'
import gstyles from './GroupInfoPanel.module.css'

type Member = { id: string; displayName: string; photoProfil?: string | null; telephone?: string | null; role: string; memberTag?: string | null; joinedAt: string }
type RequestItem = { userId: string; displayName: string; photoProfil?: string | null; telephone?: string | null; createdAt: string }
type ContactItem = { id: string; prenom?: string | null; nom?: string | null; photoProfil?: string | null; telephone?: string | null }
type Theme = 'default' | 'dark' | 'light'
type Sheet = 'editName' | 'editDesc' | 'addMembers' | 'memberActions' | 'permissions' | 'admins' | 'link'
  | 'emailInvite' | 'ephemeral' | 'theme' | 'mute' | 'lists' | 'encryption' | 'community' | 'history'
  | 'pinSet' | 'pinUnlock' | 'pinRemove' | 'confirmClear' | 'confirmDelete' | 'confirmLeave' | 'report' | 'export' | 'tag' | null

type Props = {
  conversation: ChatConversation
  meId: string
  onClose: () => void
  onCall: (kind: 'AUDIO' | 'VIDEO') => void
  onSearch: () => void
  onOpenMedia: () => void
  loadMedia: () => Promise<{ medias: any[]; documents: any[]; links: any[]; counts: { medias: number; documents: number; links: number } }>
  muted: boolean
  onToggleMute: (next: boolean) => void | Promise<void>
  favorite: boolean
  onToggleFavorite: () => void | Promise<void>
  ephemeralSeconds: number | null
  onSetEphemeral: (seconds: number) => Promise<boolean>
  locked: boolean
  onLockSet: (pin: string, currentPin?: string) => Promise<boolean>
  onLockVerify: (pin: string) => Promise<boolean>
  onLockRemove: (pin: string) => Promise<boolean>
  theme: Theme
  onSetTheme: (theme: Theme) => void
  onExport: (range?: { from?: string; to?: string }) => void
  onClear: () => Promise<boolean>
  onDelete: () => Promise<boolean> | void
  onReport: (reason: string) => Promise<boolean>
  onLeave: () => Promise<boolean> | void
  chatLists: Array<{ id: string; name: string; conversationIds: number[] }>
  onToggleConversationList: (listId: string, included: boolean) => Promise<boolean>
  onCreateList: (name: string) => Promise<boolean>
  onMessageUser: (userId: string) => void
  onDuplicate: () => void
  onSendLink: (text: string) => void
  onChanged: () => void
  communities: ChatConversation[]
  initialSheet?: string | null
  communityGroups?: ChatConversation[]
  onCreateSubgroup?: () => void
  onOpenConversation?: (id: number) => void
}

export default function GroupInfoPanel(props: Props) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const { conversation, meId } = props
  const isCommunity = conversation.type === 'COMMUNAUTE'
  const isBroadcast = conversation.type === 'DIFFUSION'
  const isAdmin = (conversation.myRole ?? null) === 'MODERATEUR'
  const canEditBasic = isAdmin || conversation.membersCanEditSettings !== false
  const canAddMembers = !isBroadcast && (isAdmin || conversation.membersCanAddMembers !== false)

  const [sheet, setSheet] = useState<Sheet>((props.initialSheet as Sheet) ?? null)
  const [tagValue, setTagValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [members, setMembers] = useState<Member[]>([])
  const [requests, setRequests] = useState<RequestItem[]>([])
  const [mediaCount, setMediaCount] = useState(0)
  const [memberQuery, setMemberQuery] = useState('')
  const [memberSearchOpen, setMemberSearchOpen] = useState(false)
  const [selectedMember, setSelectedMember] = useState<Member | null>(null)

  const [titre, setTitre] = useState(conversation.titre ?? '')
  const [description, setDescription] = useState(conversation.groupDescription ?? '')
  const [icon, setIcon] = useState<string | null>(conversation.groupIcon ?? null)
  const [shareToken, setShareToken] = useState<string | null>(null)
  const iconInputRef = useRef<HTMLInputElement>(null)

  const [approval, setApproval] = useState(Boolean(conversation.approvalRequired))
  const [canEditSettings, setCanEditSettings] = useState(conversation.membersCanEditSettings !== false)
  const [canSend, setCanSend] = useState(conversation.membersCanSend !== false)
  const [canAdd, setCanAdd] = useState(conversation.membersCanAddMembers !== false)
  const [linkEnabled, setLinkEnabled] = useState(conversation.linkInviteEnabled !== false)
  const [shareHistory, setShareHistory] = useState(conversation.shareHistoryNewMembers !== false)
  const [communityId, setCommunityId] = useState<number | null>(conversation.communityId ?? null)

  const [pin, setPin] = useState('')
  const [pinConfirm, setPinConfirm] = useState('')
  const [currentPin, setCurrentPin] = useState('')
  const [reportReason, setReportReason] = useState('')
  const [newListName, setNewListName] = useState('')
  const [exportMode, setExportMode] = useState<'all' | 'custom'>('all')
  const [exportFrom, setExportFrom] = useState('')
  const [exportTo, setExportTo] = useState('')
  const [contacts, setContacts] = useState<ContactItem[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [email, setEmail] = useState('')

  const groupName = titre || conversation.titre || t('messaging.group', 'Groupe')
  const kindWord = isCommunity ? t('messaging.community', 'Communauté') : isBroadcast ? t('messaging.broadcastList', 'Liste de diffusion') : t('messaging.group', 'Groupe')
  const infoTitle = isCommunity
    ? t('messaging.groupInfo.communityTitle', 'Infos de la communauté')
    : isBroadcast
      ? t('messaging.groupInfo.broadcastTitle', 'Liste de diffusion')
      : t('messaging.groupInfo.title', 'Infos du groupe')
  const variant = isCommunity ? 'community' : 'group'
  const shareUrl = shareToken || conversation.shareUrl
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}${shareToken ? `/chat?join=${shareToken}` : conversation.shareUrl}`
    : null

  const memberRows: Member[] = members.length > 0 ? members : (conversation.participants ?? []).map((p) => ({
    id: p.id,
    displayName: `${p.prenom ?? ''} ${p.nom ?? ''}`.trim() || t('messaging.unknown', 'Membre'),
    photoProfil: p.photoProfil,
    telephone: p.telephone,
    role: p.role ?? 'MEMBRE',
    memberTag: (p as any).memberTag ?? null,
    joinedAt: '',
  }))
  const visibleMembers = memberQuery.trim()
    ? memberRows.filter((m) => m.displayName.toLowerCase().includes(memberQuery.trim().toLowerCase()))
    : memberRows
  const memberCount = conversation.participants?.length ?? memberRows.length
  const iconSrc = icon ? resolveImgPath(icon) : null

  const load = useCallback(async () => {
    if (!isAdmin) return
    try {
      const [memberData, requestData] = await Promise.all([
        api.get(`/api/messaging/groups/${conversation.id}/members`),
        api.get(`/api/messaging/groups/${conversation.id}/join-requests`),
      ])
      setMembers(memberData.data?.members ?? [])
      setRequests(requestData.data?.requests ?? [])
    } catch { /* repli sur les participants de la conversation */ }
  }, [conversation.id, isAdmin])

  useEffect(() => { void Promise.resolve().then(load) }, [load])

  useEffect(() => {
    let alive = true
    void props.loadMedia().then((r) => {
      if (!alive) return
      const mine = (items: any[]) => items.filter((it) => Number(it.conversationId) === Number(conversation.id))
      setMediaCount(mine(r.medias ?? []).length + mine(r.documents ?? []).length + mine(r.links ?? []).length)
    }).catch(() => { if (alive) setMediaCount(0) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id])

  useEffect(() => {
    if (sheet !== 'addMembers') return
    let alive = true
    void api.get('/api/messaging/contacts').then((r) => {
      if (alive) setContacts((r.data?.items ?? []) as ContactItem[])
    }).catch(() => { if (alive) setContacts([]) })
    return () => { alive = false }
  }, [sheet])

  const closeSheet = () => { setSheet(null); setError(''); setPin(''); setPinConfirm(''); setCurrentPin(''); setReportReason('') }

  const run = async (action: () => Promise<boolean> | boolean | void) => {
    setBusy(true); setError('')
    try {
      const ok = await action()
      if (ok === false) setError(t('messaging.error', 'Une erreur est survenue.'))
      else if (ok === true || ok === undefined) closeSheet()
    } catch (e) {
      setError(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.')))
    } finally { setBusy(false) }
  }

  const patchSettings = useCallback(async (payload: Record<string, unknown>) => {
    const { data } = await api.patch(`/api/messaging/groups/${conversation.id}/settings`, payload)
    const conv = data?.conversation
    if (conv) {
      setTitre(conv.titre ?? '')
      setDescription(conv.groupDescription ?? '')
      setIcon(conv.groupIcon ?? null)
      setApproval(Boolean(conv.approvalRequired))
      setCanEditSettings(conv.membersCanEditSettings !== false)
      setCanSend(conv.membersCanSend !== false)
      setCanAdd(conv.membersCanAddMembers !== false)
      setLinkEnabled(conv.linkInviteEnabled !== false)
      setShareHistory(conv.shareHistoryNewMembers !== false)
      setCommunityId(conv.communityId ?? null)
      if (conv.shareUrl) setShareToken(String(conv.shareUrl).split('join=')[1] ?? null)
    }
    props.onChanged()
    return true
  }, [conversation.id, props])

  const saveBasic = () => void run(async () => {
    if (isBroadcast) {
      await api.patch(`/api/messaging/broadcasts/${conversation.id}`, { titre: titre.trim() })
      props.onChanged()
    } else {
      await patchSettings({ titre: titre.trim(), groupDescription: description })
    }
    toast.success(t('messaging.groupInfo.saved', 'Réglages du groupe enregistrés.'))
    return true
  })

  const onIconFile = async (file: File | undefined) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '')
      void run(async () => {
        await patchSettings({ groupIcon: dataUrl })
        toast.success(t('messaging.groupInfo.saved', 'Réglages du groupe enregistrés.'))
        return true
      })
    }
    reader.readAsDataURL(file)
  }

  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text) } catch {
      const ta = document.createElement('textarea')
      ta.value = text; document.body.appendChild(ta); ta.select()
      document.execCommand('copy'); ta.remove()
    }
    toast.success(t('messaging.groupInfo.linkCopied', 'Lien copié.'))
  }

  const setRole = async (userId: string, role: string) => {
    try { await api.post(`/api/messaging/groups/${conversation.id}/members/${userId}/role`, { role }); await load(); props.onChanged() }
    catch (e) { toast.error(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.'))) }
  }

  const removeMember = async (userId: string) => {
    try { await api.delete(`/api/messaging/groups/${conversation.id}/members/${userId}`); await load(); props.onChanged(); closeSheet() }
    catch (e) { toast.error(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.'))) }
  }

  const decide = async (userId: string, approve: boolean) => {
    try { await api.post(`/api/messaging/groups/${conversation.id}/join-requests/${userId}/decision`, { approve }); await load(); props.onChanged() }
    catch (e) { toast.error(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.'))) }
  }

  const submitPinSet = () => {
    if (!/^\d{4,6}$/.test(pin)) { setError(t('messaging.pinFormat', 'Le code PIN doit comporter 4 à 6 chiffres.')); return }
    if (pin !== pinConfirm) { setError(t('messaging.pinMismatch', 'Les codes PIN ne correspondent pas.')); return }
    if (props.locked && !/^\d{4,6}$/.test(currentPin)) { setError(t('messaging.pinFormat', 'Le code PIN doit comporter 4 à 6 chiffres.')); return }
    void run(() => props.onLockSet(pin, props.locked ? currentPin : undefined))
  }

  const openSheet = (next: Sheet) => { setError(''); setSheet(next) }

  const ephemeralLabel = (seconds: number | null): string => {
    if (!seconds) return t('messaging.no', 'Non')
    if (seconds === 86400) return t('messaging.ephemeral24h', '24 heures')
    if (seconds === 604800) return t('messaging.ephemeral7d', '7 jours')
    return t('messaging.ephemeral90d', '90 jours')
  }

  const creatorMember = memberRows.filter((m) => m.role === 'MODERATEUR')
    .sort((a, b) => (a.joinedAt && b.joinedAt ? a.joinedAt.localeCompare(b.joinedAt) : 0))[0]
  const createdDate = conversation.createdAt
    ? new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(conversation.createdAt))
    : ''
  const createdTime = conversation.createdAt
    ? new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(conversation.createdAt))
    : ''

  const row = (
    iconNode: React.ReactNode, label: string, value?: string, onClick?: () => void, danger = false, dangerBg = false,
  ) => (
    <button type="button" className={`${styles.row} ${dangerBg ? styles.rowDangerBg : ''}`} onClick={onClick} disabled={!onClick}>
      <span className={`${styles.rowIcon} ${danger ? styles.rowIconDanger : ''}`}>{iconNode}</span>
      <span className={styles.rowBody}>
        <span className={`${styles.rowLabel} ${danger ? styles.rowLabelDanger : ''}`}>{label}</span>
        {value !== undefined && <span className={styles.rowValue} style={{ display: 'block' }}>{value}</span>}
      </span>
    </button>
  )

  const memberRow = (member: Member) => {
    const isMe = String(member.id) === String(meId)
    const isModerator = member.role === 'MODERATEUR'
    return (
      <div key={member.id} className={styles.groupRow} style={{ alignItems: 'center' }}>
        <UserAvatar user={member as any} size={48} />
        <span className={styles.groupBody}>
          <span className={styles.groupName}>{isMe ? t('messaging.you', 'Vous') : member.displayName}</span>
          {member.memberTag ? (
            <span className={styles.groupPreview} style={{ color: '#00a884' }}>{member.memberTag}</span>
          ) : (
            <span className={styles.groupPreview}>{member.telephone ?? ''}</span>
          )}
        </span>
        {isModerator && <span className={gstyles.adminBadge}>{t('messaging.groupInfo.adminBadge', 'Admin du groupe')}</span>}
        {isAdmin && !isMe && (
          <button type="button" className={gstyles.memberChevron} aria-label={member.displayName}
            onClick={() => { setSelectedMember(member); openSheet('memberActions') }}>
            <ChevronDown size={18} />
          </button>
        )}
      </div>
    )
  }

  const emailValid = /^\S+@\S+\.\S+$/.test(email.trim())
  const mailBody = encodeURIComponent(`${t('messaging.groupInfo.emailInviteBody', 'Rejoignez le groupe')} « ${groupName} » ${isCommunity ? t('messaging.community', 'Communauté') : t('messaging.group', 'Groupe')} ${t('messaging.groupInfo.emailInviteOn', 'sur MediSecours+')} :\n${shareUrl ?? ''}`)
  const mailSubject = encodeURIComponent(t('messaging.groupInfo.emailInviteSubject', 'Invitation à rejoindre {{name}}', { name: groupName }))

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <button type="button" className={styles.closeBtn} onClick={props.onClose} title={t('messaging.close', 'Fermer')} aria-label={t('messaging.close', 'Fermer')}>
          <X size={22} />
        </button>
        <h2 className={styles.headerTitle}>{infoTitle}</h2>
      </div>

      <div className={styles.scroll}>
        <div className={styles.profileHead}>
          <input ref={iconInputRef} type="file" accept="image/*" hidden onChange={(e) => { void onIconFile(e.target.files?.[0]); e.target.value = '' }} />
          {canEditBasic && !isBroadcast ? (
            <button type="button" className={styles.avatarBtn} onClick={() => iconInputRef.current?.click()} title={t('messaging.groupInfo.changeIcon', 'Changer l’icône du groupe')}>
              <UserAvatar user={{ photoProfil: iconSrc, prenom: titre }} size={132} variant={variant} />
            </button>
          ) : (
            <UserAvatar user={{ photoProfil: iconSrc, prenom: titre }} size={132} variant={variant} />
          )}
          <div className={gstyles.nameRow} style={{ marginTop: 16 }}>
            <h3 className={`${styles.contactName} ${gstyles.groupNameText}`} style={{ margin: 0 }}>{groupName}</h3>
            {((canEditBasic && !isBroadcast) || (isBroadcast && isAdmin)) && (
              <button type="button" className={styles.closeBtn} aria-label={t('messaging.groupInfo.editName', 'Modifier le nom')}
                onClick={() => { setTitre(groupName); openSheet('editName') }}>
                <Pencil size={18} className={gstyles.editPencil} />
              </button>
            )}
          </div>
          <div className={styles.contactPhone}>
            {isBroadcast
              ? `${kindWord} · ${t('messaging.groupInfo.recipientsCount', '{{count}} destinataires', { count: memberCount })}`
              : `${kindWord} · ${t('messaging.groupInfo.membersCount', '{{count}} membres', { count: memberCount })}`}
          </div>
        </div>

        {!isBroadcast && (
          <div className={styles.actions}>
            <button type="button" className={styles.action} onClick={() => props.onCall('AUDIO')}>
              <span className={styles.actionCircle}><Phone size={22} /></span>
              {t('messaging.groupInfo.voiceCall', 'Appel vocal')}
            </button>
            <button type="button" className={styles.action} onClick={() => props.onCall('VIDEO')}>
              <span className={styles.actionCircle}><Video size={22} /></span>
              {t('messaging.groupInfo.videoCall', 'Appel vidéo')}
            </button>
            <button type="button" className={styles.action} onClick={() => openSheet('link')}>
              <span className={styles.actionCircle}><Share2 size={22} /></span>
              {t('messaging.groupInfo.share', 'Partager')}
            </button>
            <button type="button" className={styles.action} onClick={props.onSearch}>
              <span className={styles.actionCircle}><Search size={22} /></span>
              {t('messaging.searchShort', 'Rechercher')}
            </button>
          </div>
        )}

        {!isBroadcast && (
          <button type="button" className={styles.row} disabled={!canEditBasic} onClick={() => { setDescription(description); openSheet('editDesc') }}>
            {description ? <span className={gstyles.descText}>{description}</span> : <span className={gstyles.descEmpty}>{t('messaging.groupInfo.addDescription', 'Ajouter une description du groupe')}</span>}
            {canEditBasic && <span className={gstyles.editPencil}><Pencil size={18} /></span>}
          </button>
        )}

        <div className={styles.sectionLabel} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>{isBroadcast ? t('messaging.groupInfo.recipients', 'Destinataires') : t('messaging.groupInfo.membersCountLabel', '{{count}} membres', { count: memberCount })}</span>
          <button type="button" className={styles.closeBtn} aria-label={t('messaging.groupInfo.searchMember', 'Rechercher un membre')}
            onClick={() => setMemberSearchOpen((v) => !v)}>
            <Search size={20} />
          </button>
        </div>
        {memberSearchOpen && (
          <div className={gstyles.memberSearchRow}>
            <Search size={16} />
            <input value={memberQuery} onChange={(e) => setMemberQuery(e.target.value)} placeholder={t('messaging.groupInfo.searchMember', 'Rechercher un membre')} />
          </div>
        )}
        {canAddMembers && (
          <button type="button" className={styles.row} onClick={() => { setPicked([]); openSheet('addMembers') }}>
            <span className={gstyles.greenAddIcon}><UserPlus size={22} /></span>
            <span className={styles.rowBody}><span className={styles.rowLabel}>{t('messaging.groupInfo.addMember', 'Ajouter un membre')}</span></span>
          </button>
        )}
        {isBroadcast && isAdmin && (
          <button type="button" className={styles.row} onClick={() => { setPicked([]); openSheet('addMembers') }}>
            <span className={gstyles.greenAddIcon}><UserPlus size={22} /></span>
            <span className={styles.rowBody}><span className={styles.rowLabel}>{t('messaging.groupInfo.addRecipients', 'Ajouter des destinataires')}</span></span>
          </button>
        )}
        {!isBroadcast && (
          <button type="button" className={styles.row} onClick={() => openSheet('emailInvite')}>
            <span className={gstyles.greenAddIcon}><Mail size={22} /></span>
            <span className={styles.rowBody}><span className={styles.rowLabel}>{t('messaging.groupInfo.inviteByEmail', 'Inviter à rejoindre le groupe par e-mail')}</span></span>
            <span className={gstyles.newBadge}>{t('messaging.groupInfo.newBadge', 'Nouveau')}</span>
          </button>
        )}
        {!isBroadcast && row(<Tag size={22} />, t('messaging.groupInfo.myTag', 'Votre étiquette de membre'), memberRows.find((m) => String(m.id) === String(meId))?.memberTag ?? undefined, () => { setTagValue(memberRows.find((m) => String(m.id) === String(meId))?.memberTag ?? ''); openSheet('tag') })}
        {visibleMembers.map(memberRow)}
        {visibleMembers.length === 0 && <p className={styles.sheetText}>{t('messaging.groupInfo.noMemberFound', 'Aucun membre trouvé.')}</p>}

        {isAdmin && requests.length > 0 && (
          <>
            <div className={styles.sectionLabel}>{t('messaging.groupInfo.requests', 'Demandes d’adhésion')} ({requests.length})</div>
            {requests.map((request) => (
              <div key={request.userId} className={styles.groupRow}>
                <UserAvatar user={request as any} size={48} />
                <span className={styles.groupBody}><span className={styles.groupName}>{request.displayName}</span></span>
                <button type="button" className={styles.btnPrimary} onClick={() => void decide(request.userId, true)}>{t('messaging.groupInfo.approve', 'Approuver')}</button>
                <button type="button" className={styles.btnDanger} onClick={() => void decide(request.userId, false)}>{t('messaging.groupInfo.reject', 'Refuser')}</button>
              </div>
            ))}
          </>
        )}

        {isAdmin && !isBroadcast && row(<History size={22} />, t('messaging.groupInfo.memberChanges', 'Voir les modifications apportées aux membres'), undefined, () => openSheet('history'))}

        {isCommunity && (
          <>
            <div className={styles.sectionLabel}>{t('messaging.groupInfo.communityGroups', 'Groupes de la communauté')}</div>
            {(props.communityGroups ?? []).map((child) => (
              <button key={child.id} type="button" className={styles.groupRow} onClick={() => props.onOpenConversation?.(child.id)}>
                <UserAvatar user={child as any} size={48} variant="group" />
                <span className={styles.groupBody}>
                  <span className={styles.groupName}>{child.titre || t('messaging.group', 'Groupe')}</span>
                  <span className={styles.groupPreview}>{child.participants?.length ?? 0} {t('messaging.members', 'membres')}</span>
                </span>
              </button>
            ))}
            {(props.communityGroups ?? []).length === 0 && <p className={styles.sheetText}>{t('messaging.groupInfo.noCommunityGroups', 'Aucun groupe rattaché pour le moment.')}</p>}
            {isAdmin && row(<UserPlus size={22} />, t('messaging.groupInfo.createGroupInCommunity', 'Créer un groupe'), t('messaging.groupInfo.createGroupInCommunityDesc', 'Créez un groupe rattaché à cette communauté.'), props.onCreateSubgroup)}
          </>
        )}

        <div className={styles.divider} />
        <div className={styles.sectionLabel}>{t('messaging.groupInfo.mediaSection', 'Médias')}</div>
        <button type="button" className={styles.mediaHead} onClick={props.onOpenMedia}>
          <span className={styles.mediaIcon}><Images size={22} /></span>
          <span className={styles.mediaTitle}>{t('messaging.mediaLinksDocuments', 'Médias, liens et documents')}</span>
          <span className={styles.mediaCount}>{mediaCount}</span>
        </button>
        {row(<Star size={22} />, t('messaging.starredMessages', 'Messages importants'), undefined, props.onSearch)}

        <div className={styles.divider} />
        <div className={styles.sectionLabel}>{t('messaging.settingsTitle', 'Paramètres')}</div>
        {!isBroadcast && isAdmin && row(<Settings2 size={22} />, t('messaging.groupInfo.permissionsTitle', 'Autorisations du groupe'), t('messaging.groupInfo.permissionsDesc', 'Gérer le groupe, les membres et les contrôles d’administration'), () => openSheet('permissions'))}
        {row(<BellOff size={22} />, t('messaging.groupInfo.notifSettings', 'Paramètres de notification'), undefined, () => openSheet('mute'))}
        {row(<Palette size={22} />, t('messaging.chatTheme', 'Thème de la discussion'), undefined, () => openSheet('theme'))}
        {row(<Timer size={22} />, t('messaging.ephemeralMessages', 'Messages éphémères'), ephemeralLabel(props.ephemeralSeconds), () => openSheet('ephemeral'))}
        {row(<LockKeyhole size={22} />, t('messaging.lockedChat', 'Discussion restreinte'), props.locked ? t('messaging.enabled', 'Activée') : t('messaging.disabled', 'Désactivée'), () => openSheet(props.locked ? 'pinUnlock' : 'pinSet'))}
        {row(<ShieldCheck size={22} />, t('messaging.encryption', 'Chiffrement'), t('messaging.encryptionRowHint', 'Vos messages sont protégés pendant leur transmission. Cliquez pour plus d’informations.'), () => openSheet('encryption'))}

        {!isBroadcast && !isCommunity && (
          <>
            <div className={styles.divider} />
            {row(<Users size={22} />, t('messaging.groupInfo.addToCommunity', 'Ajouter le groupe à la communauté'), t('messaging.groupInfo.addToCommunityDesc', 'Rassemblez des membres dans des groupes sur des sujets spécifiques'), isAdmin ? () => openSheet('community') : undefined)}
            {row(<UserPlus size={22} />, t('messaging.groupInfo.createSimilar', 'Créer un groupe similaire'), t('messaging.groupInfo.createSimilarDesc', 'Commencez avec les mêmes membres. Vous pourrez ajouter ou retirer des personnes.'), props.onDuplicate)}
          </>
        )}

        <div className={styles.divider} />
        {row(props.favorite ? <HeartOff size={22} /> : <Heart size={22} />, props.favorite ? t('messaging.removeFavorite', 'Retirer des favoris') : t('messaging.addFavorite', 'Ajouter aux favoris'), undefined, () => void props.onToggleFavorite())}
        {row(<ListPlus size={22} />, t('messaging.changeList', 'Changer la liste'), undefined, () => openSheet('lists'))}
        {row(<Download size={22} />, t('messaging.exportChat', 'Exporter la discussion'), undefined, () => { setExportMode('all'); setExportFrom(''); setExportTo(''); openSheet('export') })}
        <div className={styles.divider} />
        {row(<CircleMinus size={22} />, t('messaging.clearChat', 'Effacer la discussion'), undefined, () => openSheet('confirmClear'), true, true)}
        {!isBroadcast && row(<Ban size={22} />, isCommunity ? t('messaging.groupInfo.leaveCommunity', 'Quitter la communauté') : t('messaging.groupInfo.leaveGroup', 'Quitter le groupe'), undefined, () => openSheet('confirmLeave'), true)}
        {isBroadcast && isAdmin && row(<Trash2 size={22} />, t('messaging.groupInfo.deleteBroadcast', 'Supprimer la liste de diffusion'), undefined, () => openSheet('confirmDelete'), true, true)}
        {row(<Flag size={22} />, isBroadcast ? t('messaging.groupInfo.reportList', 'Signaler la liste') : isCommunity ? t('messaging.groupInfo.reportCommunity', 'Signaler la communauté') : t('messaging.groupInfo.reportGroup', 'Signaler le groupe'), undefined, () => openSheet('report'), true, true)}
        <p className={gstyles.footerNote}>
          {createdDate
            ? creatorMember && String(creatorMember.id) === String(meId)
              ? t('messaging.groupInfo.createdByYou', '{{kind}} créé par vous, le {{date}} à {{time}}', { kind: kindWord, date: createdDate, time: createdTime })
              : t('messaging.groupInfo.createdBy', '{{kind}} créé par {{name}}, le {{date}} à {{time}}', { kind: kindWord, name: creatorMember?.displayName ?? kindWord, date: createdDate, time: createdTime })
            : ''}
        </p>
        <div className={styles.spacer} />
      </div>

      {sheet === 'editName' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.groupInfo.editName', 'Modifier le nom')}</h3>
            <label className={styles.fieldLabel} htmlFor="ms-group-name">{t('messaging.groupInfo.nameLabel', 'Nom du groupe')}</label>
            <input id="ms-group-name" className={styles.field} value={titre} maxLength={120} onChange={(e) => setTitre(e.target.value)} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnPrimary} disabled={busy || !titre.trim()} onClick={saveBasic}>{t('messaging.save', 'Enregistrer')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'editDesc' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.groupInfo.description', 'Description du groupe')}</h3>
            <textarea className={styles.textarea} style={{ margin: '4px 24px 8px', width: 'calc(100% - 48px)' }} value={description} maxLength={600} onChange={(e) => setDescription(e.target.value)} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnPrimary} disabled={busy} onClick={saveBasic}>{t('messaging.save', 'Enregistrer')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'link' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '2px 18px 10px' }}>
              <button type="button" className={styles.closeBtn} onClick={closeSheet} aria-label={t('messaging.back', 'Retour')}><X size={20} /></button>
              <h3 className={styles.sheetTitle} style={{ padding: 0 }}>{t('messaging.groupInfo.inviteLinkTitle', 'Inviter à rejoindre le groupe via un lien')}</h3>
            </div>
            <div className={styles.groupRow} style={{ cursor: 'default' }}>
              <UserAvatar user={{ photoProfil: iconSrc, prenom: titre }} size={48} variant={variant} />
              <span className={styles.groupBody}>
                <span className={styles.groupName}>{groupName}</span>
                <span className={styles.groupPreview} style={{ color: '#00a884' }}>{shareUrl ?? ''}</span>
              </span>
            </div>
            {approval && (
              <p className={styles.sheetText}>
                {t('messaging.groupInfo.linkApprovalNote', 'Pour rejoindre ce groupe, les membres doivent être approuvés par l’admin. Modifier dans les autorisations du groupe.')}
              </p>
            )}
            <button type="button" className={styles.sheetRow} onClick={() => { if (shareUrl) props.onSendLink(shareUrl); closeSheet() }}>
              <Send size={20} /> {t('messaging.groupInfo.sendLinkInChat', 'Envoyer le lien dans la discussion')}
            </button>
            <button type="button" className={styles.sheetRow} onClick={() => openSheet('emailInvite')}>
              <Mail size={20} /> {t('messaging.groupInfo.inviteByEmailShort', 'Inviter par e-mail')}
            </button>
            <button type="button" className={styles.sheetRow} onClick={() => { if (shareUrl) void copyText(shareUrl); closeSheet() }}>
              <Copy size={20} /> {t('messaging.groupInfo.copyLink', 'Copier le lien')}
            </button>
            {isAdmin && (
              <button type="button" className={`${styles.sheetRow} ${styles.sheetRowDanger}`} disabled={busy}
                onClick={() => void run(async () => {
                  const { data } = await api.post(`/api/messaging/groups/${conversation.id}/reset-link`)
                  const conv = data?.conversation
                  if (conv?.shareUrl) setShareToken(String(conv.shareUrl).split('join=')[1] ?? null)
                  props.onChanged()
                  toast.success(t('messaging.groupInfo.linkReset', 'Lien réinitialisé. L’ancien lien ne fonctionne plus.'))
                  return true
                })}>
                <CircleMinus size={20} /> {t('messaging.groupInfo.resetLink', 'Réinitialiser le lien')}
              </button>
            )}
            {error && <p className={styles.errorText}>{error}</p>}
          </div>
        </div>
      )}

      {sheet === 'emailInvite' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '2px 18px 8px' }}>
              <button type="button" className={styles.closeBtn} onClick={closeSheet} aria-label={t('messaging.close', 'Fermer')}><X size={20} /></button>
              <h3 className={styles.sheetTitle} style={{ padding: 0 }}>{t('messaging.groupInfo.inviteByEmailTitle', 'Inviter à rejoindre le groupe par e-mail')}</h3>
            </div>
            <p className={styles.sheetText}>
              {t('messaging.groupInfo.emailInviteDesc', 'Envoyez un lien pour rejoindre le groupe')} <strong>{groupName}</strong>.
            </p>
            <label className={styles.field} style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '4px 24px 8px' }}>
              <Mail size={18} color="#54656f" />
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder={t('messaging.emailAddress', 'Adresse e-mail')}
                style={{ flex: 1, border: 'none', outline: 'none', fontSize: 15, color: '#111b21', minWidth: 0 }} />
            </label>
            <p className={styles.sheetText} style={{ paddingBottom: 4 }}>{t('messaging.inviteHintMultiple', 'Saisissez une ou plusieurs adresses e-mail, séparées par une virgule.')}</p>
            <a className={`${gstyles.mailBtn} ${gstyles.mailBtnPrimary}`} aria-disabled={!emailValid} style={emailValid ? undefined : { pointerEvents: 'none' }}
              href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email.trim())}&su=${mailSubject}&body=${mailBody}`} target="_blank" rel="noreferrer">
              <Send size={17} /> {t('messaging.groupInfo.sendViaGmail', 'Envoyer via Gmail')}
            </a>
            <a className={gstyles.mailBtn} aria-disabled={!emailValid} style={emailValid ? undefined : { pointerEvents: 'none' }}
              href={`mailto:${encodeURIComponent(email.trim())}?subject=${mailSubject}&body=${mailBody}`}>
              <Mail size={17} /> {t('messaging.groupInfo.openMailApp', 'Ouvrir l’application de messagerie')}
            </a>
            <div className={gstyles.orDivider}>{t('messaging.groupInfo.orCopyGroupLink', 'Ou copiez le lien d’invitation au groupe :')}</div>
            <div className={gstyles.linkCard}>
              <UserAvatar user={{ photoProfil: iconSrc, prenom: titre }} size={44} variant={variant} />
              <span className={gstyles.linkCardBody}>
                <span className={gstyles.linkCardTitle}>{groupName}</span>
                <span className={gstyles.linkCardUrl}>{shareUrl ?? ''}</span>
              </span>
              <button type="button" className={gstyles.copyBtn} aria-label={t('messaging.groupInfo.copyLink', 'Copier le lien')}
                onClick={() => { if (shareUrl) void copyText(shareUrl) }}>
                <Copy size={19} />
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'permissions' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '2px 18px 10px' }}>
              <button type="button" className={styles.closeBtn} onClick={closeSheet} aria-label={t('messaging.back', 'Retour')}><X size={20} /></button>
              <h3 className={styles.sheetTitle} style={{ padding: 0 }}>{t('messaging.groupInfo.permissionsTitle', 'Autorisations du groupe')}</h3>
            </div>
            <p className={styles.sheetText}>{t('messaging.groupInfo.membersCan', 'Les membres peuvent :')}</p>
            <div className={gstyles.permRow}>
              <Toggle checked={canEditSettings} label={t('messaging.groupInfo.permEditSettings', 'Modifier les paramètres du groupe')}
                description={t('messaging.groupInfo.permEditSettingsDesc', 'Cela comprend le nom, l’icône, la description, le délai avant disparition des messages éphémères ainsi que la capacité à épingler et à garder ou ne plus garder des messages.')}
                onChange={(value) => { setCanEditSettings(value); void patchSettings({ membersCanEditSettings: value }).catch((e) => { setCanEditSettings(!value); toast.error(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.'))) }) }} />
            </div>
            <div className={gstyles.permRow}>
              <Toggle checked={canSend} label={t('messaging.groupInfo.permSend', 'Envoyer de nouveaux messages')}
                onChange={(value) => { setCanSend(value); void patchSettings({ membersCanSend: value }).catch((e) => { setCanSend(!value); toast.error(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.'))) }) }} />
            </div>
            <div className={gstyles.permRow}>
              <Toggle checked={canAdd} label={t('messaging.groupInfo.permAddMembers', 'Ajouter d’autres membres')}
                onChange={(value) => { setCanAdd(value); void patchSettings({ membersCanAddMembers: value }).catch((e) => { setCanAdd(!value); toast.error(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.'))) }) }} />
            </div>
            <div className={gstyles.permRow}>
              <Toggle checked={linkEnabled} label={t('messaging.groupInfo.permLinkInvite', 'Invitation via un lien')}
                onChange={(value) => { setLinkEnabled(value); void patchSettings({ linkInviteEnabled: value }).catch((e) => { setLinkEnabled(!value); toast.error(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.'))) }) }} />
            </div>
            <div className={gstyles.permRow}>
              <Toggle checked={shareHistory} label={t('messaging.groupInfo.permShareHistory', 'Envoyer l’historique des messages')}
                description={t('messaging.groupInfo.permShareHistoryDesc', 'Les anciens messages peuvent être envoyés aux nouveaux membres.')}
                onChange={(value) => { setShareHistory(value); void patchSettings({ shareHistoryNewMembers: value }).catch((e) => { setShareHistory(!value); toast.error(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.'))) }) }} />
            </div>
            <p className={styles.sheetText} style={{ marginTop: 12 }}>{t('messaging.groupInfo.adminsCan', 'Les admins peuvent :')}</p>
            <div className={gstyles.permRow}>
              <Toggle checked={approval} label={t('messaging.groupInfo.approveNewMembers', 'Approuver les nouveaux membres')}
                description={t('messaging.groupInfo.permApproveDesc', 'Si cette option est activée, les admins doivent approuver toute demande d’adhésion au groupe.')}
                onChange={(value) => { setApproval(value); void patchSettings({ approvalRequired: value }).catch((e) => { setApproval(!value); toast.error(apiErrorMessage(e, t('messaging.error', 'Une erreur est survenue.'))) }) }} />
            </div>
            <p className={styles.sheetText} style={{ marginTop: 12 }}>{t('messaging.groupInfo.adminsSection', 'Admins du groupe')}</p>
            <button type="button" className={styles.sheetRow} onClick={() => openSheet('admins')}>
              <Users size={20} /> {t('messaging.groupInfo.editAdmins', 'Modifier les admins du groupe')}
            </button>
            {error && <p className={styles.errorText}>{error}</p>}
          </div>
        </div>
      )}

      {sheet === 'admins' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.groupInfo.editAdmins', 'Modifier les admins du groupe')}</h3>
            <p className={styles.sheetText}>{t('messaging.groupInfo.editAdminsHint', 'Activez le commutateur pour promouvoir un membre administrateur du groupe.')}</p>
            {memberRows.map((member) => {
              const isMe = String(member.id) === String(meId)
              return (
                <div key={member.id} className={gstyles.permRow} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <UserAvatar user={member as any} size={42} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 15, color: '#111b21' }}>{isMe ? t('messaging.you', 'Vous') : member.displayName}</span>
                  <Toggle checked={member.role === 'MODERATEUR'} label={member.displayName}
                    onChange={(value) => void setRole(member.id, value ? 'MODERATEUR' : 'MEMBRE')} />
                </div>
              )
            })}
            <div className={styles.sheetActions}><button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.close', 'Fermer')}</button></div>
          </div>
        </div>
      )}

      {sheet === 'addMembers' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.groupInfo.addMembersTitle', 'Ajouter des membres')}</h3>
            {contacts.filter((c) => !memberRows.some((m) => String(m.id) === String(c.id))).map((contact) => {
              const active = picked.includes(String(contact.id))
              const label = `${contact.prenom ?? ''} ${contact.nom ?? ''}`.trim() || String(contact.telephone ?? '')
              return (
                <button key={contact.id} type="button" className={styles.sheetRow}
                  onClick={() => setPicked((current) => active ? current.filter((id) => id !== String(contact.id)) : [...current, String(contact.id)])}>
                  <UserAvatar user={contact as any} size={40} />
                  <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
                  <span className={`${styles.checkbox} ${active ? styles.checkboxOn : ''}`}>{active && <Check size={14} />}</span>
                </button>
              )
            })}
            {contacts.length === 0 && <p className={styles.sheetText}>{t('messaging.noContact', 'Aucun contact disponible.')}</p>}
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnPrimary} disabled={busy || picked.length === 0}
                onClick={() => void run(async () => {
                  if (isBroadcast) {
                    await api.post(`/api/messaging/broadcasts/${conversation.id}/recipients`, { addUserIds: picked })
                    props.onChanged()
                    toast.success(t('messaging.groupInfo.recipientsAdded', 'Destinataires ajoutés.'))
                  } else {
                    await api.post(`/api/messaging/groups/${conversation.id}/members`, { userIds: picked })
                    await load(); props.onChanged()
                    toast.success(t('messaging.groupInfo.membersAdded', 'Membres ajoutés.'))
                  }
                  return true
                })}>
                {t('messaging.add', 'Ajouter')}
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'memberActions' && selectedMember && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{selectedMember.displayName}</h3>
            <button type="button" className={styles.sheetRow} onClick={() => { closeSheet(); props.onMessageUser(selectedMember.id) }}>
              <Send size={20} /> {t('messaging.groupInfo.messageMember', 'Envoyer un message')}
            </button>
            {!isBroadcast && (
              <button type="button" className={styles.sheetRow} disabled={busy}
                onClick={() => void run(async () => { await setRole(selectedMember.id, selectedMember.role === 'MODERATEUR' ? 'MEMBRE' : 'MODERATEUR'); return true })}>
                <ShieldCheck size={20} /> {selectedMember.role === 'MODERATEUR' ? t('messaging.groupInfo.demoteAdmin', 'Rétrograder administrateur') : t('messaging.groupInfo.promote', 'Promouvoir administrateur')}
              </button>
            )}
            <button type="button" className={`${styles.sheetRow} ${styles.sheetRowDanger}`} disabled={busy}
              onClick={() => void run(async () => { await removeMember(selectedMember.id); return true })}>
              <Trash2 size={20} /> {isBroadcast ? t('messaging.groupInfo.removeRecipient', 'Retirer de la liste') : t('messaging.groupInfo.removeMember', 'Retirer du groupe')}
            </button>
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}><button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button></div>
          </div>
        </div>
      )}

      {sheet === 'history' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.groupInfo.memberChanges', 'Voir les modifications apportées aux membres')}</h3>
            {[...memberRows].sort((a, b) => (a.joinedAt && b.joinedAt ? b.joinedAt.localeCompare(a.joinedAt) : 0)).map((member) => (
              <div key={member.id} className={styles.sheetRow} style={{ cursor: 'default' }}>
                <UserAvatar user={member as any} size={40} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, color: '#111b21' }}>{member.displayName}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: '#667781' }}>
                    {member.joinedAt
                      ? t('messaging.groupInfo.joinedOn', 'A rejoint le groupe le {{date}}', { date: new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(member.joinedAt)) })
                      : member.role === 'MODERATEUR' ? t('messaging.groupInfo.adminBadge', 'Admin du groupe') : t('messaging.groupInfo.member', 'Membre')}
                  </span>
                </span>
              </div>
            ))}
            <div className={styles.sheetActions}><button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.close', 'Fermer')}</button></div>
          </div>
        </div>
      )}

      {sheet === 'community' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.groupInfo.addToCommunity', 'Ajouter le groupe à la communauté')}</h3>
            <button type="button" className={styles.sheetRow} disabled={busy}
              onClick={() => void run(async () => { await patchSettings({ communityId: null }); return true })}>
              <span className={`${styles.radio} ${communityId === null ? styles.radioOn : ''}`} />
              {t('messaging.groupInfo.noCommunity', 'Aucune communauté')}
            </button>
            {props.communities.map((community) => (
              <button key={community.id} type="button" className={styles.sheetRow} disabled={busy}
                onClick={() => void run(async () => { await patchSettings({ communityId: community.id }); return true })}>
                <span className={`${styles.radio} ${communityId === community.id ? styles.radioOn : ''}`} />
                {community.titre || t('messaging.community', 'Communauté')}
              </button>
            ))}
            {props.communities.length === 0 && <p className={styles.sheetText}>{t('messaging.groupInfo.noCommunityAvailable', 'Aucune communauté administrée par vous.')}</p>}
            <div className={styles.sheetActions}><button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button></div>
          </div>
        </div>
      )}

      {sheet === 'tag' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.groupInfo.myTag', 'Votre étiquette de membre')}</h3>
            <p className={styles.sheetText}>{t('messaging.groupInfo.myTagHint', 'L’étiquette s’affiche sous votre nom pour les membres de ce groupe uniquement.')}</p>
            <label className={styles.fieldLabel} htmlFor="ms-my-tag">{t('messaging.groupInfo.myTag', 'Votre étiquette de membre')}</label>
            <input id="ms-my-tag" className={styles.field} value={tagValue} maxLength={60} onChange={(e) => setTagValue(e.target.value)} placeholder={t('messaging.groupInfo.myTagPlaceholder', 'Ex. : coordinatrice du projet')} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnPrimary} disabled={busy}
                onClick={() => void run(async () => {
                  await api.patch(`/api/messaging/groups/${conversation.id}/my-tag`, { tag: tagValue.trim() })
                  props.onChanged()
                  toast.success(t('messaging.groupInfo.saved', 'Réglages du groupe enregistrés.'))
                  return true
                })}>
                {t('messaging.save', 'Enregistrer')}
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'mute' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.groupInfo.notifSettings', 'Paramètres de notification')}</h3>
            <div className={gstyles.permRow}>
              <Toggle checked={props.muted} label={t('messaging.muteChat', 'Muet')}
                description={t('messaging.groupInfo.muteHint', 'Vous ne recevrez plus de notifications pour cette discussion.')}
                onChange={(value) => void props.onToggleMute(value)} />
            </div>
            <div className={styles.sheetActions}><button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.close', 'Fermer')}</button></div>
          </div>
        </div>
      )}

      {sheet === 'theme' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.chatTheme', 'Thème de la discussion')}</h3>
            {([['default', t('messaging.themeDefault', 'Par défaut')], ['dark', t('messaging.themeDark', 'Sombre')], ['light', t('messaging.themeLight', 'Clair')]] as const).map(([value, label]) => (
              <button key={value} type="button" className={styles.sheetRow} onClick={() => { props.onSetTheme(value); closeSheet() }}>
                <span className={`${styles.radio} ${props.theme === value ? styles.radioOn : ''}`} />
                {label}
              </button>
            ))}
            <div className={styles.sheetActions}><button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button></div>
          </div>
        </div>
      )}

      {sheet === 'ephemeral' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.ephemeralMessages', 'Messages éphémères')}</h3>
            <p className={styles.sheetText}>{t('messaging.ephemeralHint', 'Après activation, les nouveaux messages disparaissent de cette discussion après le délai choisi.')}</p>
            {([[0, t('messaging.no', 'Non')], [86400, t('messaging.ephemeral24h', '24 heures')], [604800, t('messaging.ephemeral7d', '7 jours')], [7776000, t('messaging.ephemeral90d', '90 jours')]] as const).map(([value, label]) => (
              <button key={value} type="button" className={styles.sheetRow} disabled={busy} onClick={() => void run(() => props.onSetEphemeral(value))}>
                <span className={`${styles.radio} ${(props.ephemeralSeconds ?? 0) === value ? styles.radioOn : ''}`} />
                {label}
              </button>
            ))}
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}><button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button></div>
          </div>
        </div>
      )}

      {sheet === 'lists' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.changeList', 'Changer la liste')}</h3>
            <p className={styles.sheetText}>{t('messaging.listsHint', 'Organisez vos discussions dans des listes retrouvées dans les filtres en haut de la liste des discussions.')}</p>
            {props.chatLists.map((list) => {
              const included = list.conversationIds.includes(conversation.id)
              return (
                <button key={list.id} type="button" className={styles.sheetRow} disabled={busy} onClick={() => void run(() => props.onToggleConversationList(list.id, !included))}>
                  <span className={`${styles.checkbox} ${included ? styles.checkboxOn : ''}`}>{included && <Check size={14} />}</span>
                  {list.name}
                </button>
              )
            })}
            <label className={styles.fieldLabel} htmlFor="ms-group-new-list">{t('messaging.newList', 'Nouvelle liste')}</label>
            <input id="ms-group-new-list" className={styles.field} value={newListName} onChange={(e) => setNewListName(e.target.value)} placeholder={t('messaging.listNamePlaceholder', 'Nom de la liste')} maxLength={60} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnPrimary} disabled={busy || !newListName.trim()} onClick={() => void run(async () => { const ok = await props.onCreateList(newListName.trim()); if (ok) setNewListName(''); return ok })}>{t('messaging.create', 'Créer')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'encryption' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.encryption', 'Chiffrement')}</h3>
            <p className={styles.sheetText}>{t('messaging.encryptionText', 'Vos messages sont chiffrés pendant leur transmission entre votre appareil et les serveurs MediSecours+ (connexion sécurisée TLS), et conservés sous forme chiffrée au repos. Contrairement à WhatsApp, MediSecours+ n’est pas un chiffrement de bout en bout entre appareils.')}</p>
            <div className={styles.sheetActions}><button type="button" className={styles.btnPrimary} onClick={closeSheet}>{t('messaging.understood', 'J’ai compris')}</button></div>
          </div>
        </div>
      )}

      {sheet === 'pinSet' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{props.locked ? t('messaging.changeLockPin', 'Changer le code PIN') : t('messaging.lockChatTitle', 'Restreindre cette discussion')}</h3>
            <p className={styles.sheetText}>{t('messaging.lockChatHint', 'La discussion sera masquée de la liste principale et protégée par ce code PIN de 4 à 6 chiffres, sur tous vos appareils.')}</p>
            {props.locked && (
              <>
                <label className={styles.fieldLabel} htmlFor="ms-group-pin-current">{t('messaging.currentPin', 'Code PIN actuel')}</label>
                <input id="ms-group-pin-current" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={currentPin} onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))} />
              </>
            )}
            <label className={styles.fieldLabel} htmlFor="ms-group-pin-new">{t('messaging.newPin', 'Nouveau code PIN')}</label>
            <input id="ms-group-pin-new" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
            <label className={styles.fieldLabel} htmlFor="ms-group-pin-confirm">{t('messaging.confirmPin', 'Confirmer le code PIN')}</label>
            <input id="ms-group-pin-confirm" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pinConfirm} onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnPrimary} disabled={busy} onClick={submitPinSet}>{t('messaging.save', 'Enregistrer')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'pinUnlock' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.lockedChat', 'Discussion restreinte')}</h3>
            <p className={styles.sheetText}>{t('messaging.lockedChatActive', 'Cette discussion est restreinte. Entrez votre code PIN pour la déverrouiller ou afficher les options de verrouillage.')}</p>
            <label className={styles.fieldLabel} htmlFor="ms-group-pin-unlock">{t('messaging.yourPin', 'Votre code PIN')}</label>
            <input id="ms-group-pin-unlock" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnGhost} disabled={busy || !pin} onClick={() => void run(async () => { const ok = await props.onLockVerify(pin); if (ok) setSheet('pinRemove'); return ok })}>{t('messaging.manageLockOptions', 'Gérer le verrouillage')}</button>
              <button type="button" className={styles.btnPrimary} disabled={busy || !pin} onClick={() => void run(() => props.onLockVerify(pin))}>{t('messaging.unlock', 'Déverrouiller')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'pinRemove' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.lockedChat', 'Discussion restreinte')}</h3>
            <p className={styles.sheetText}>{t('messaging.removeLockHint', 'Retirez le verrouillage pour réafficher cette discussion dans la liste principale.')}</p>
            <label className={styles.fieldLabel} htmlFor="ms-group-pin-remove">{t('messaging.yourPin', 'Votre code PIN')}</label>
            <input id="ms-group-pin-remove" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnDanger} disabled={busy || !pin} onClick={() => void run(() => props.onLockRemove(pin))}>{t('messaging.removeLock', 'Retirer le verrouillage')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'export' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.exportChat', 'Exporter la discussion')}</h3>
            <p className={styles.sheetText}>{t('messaging.exportPeriod', 'Période')}</p>
            <button type="button" className={styles.sheetRow} onClick={() => setExportMode('all')}>
              <span className={`${styles.radio} ${exportMode === 'all' ? styles.radioOn : ''}`} />
              {t('messaging.exportAllMessages', 'Tous les messages')}
            </button>
            <button type="button" className={styles.sheetRow} onClick={() => setExportMode('custom')}>
              <span className={`${styles.radio} ${exportMode === 'custom' ? styles.radioOn : ''}`} />
              {t('messaging.exportCustomPeriod', 'Période personnalisée')}
            </button>
            {exportMode === 'custom' && (
              <div className={styles.dateRow}>
                <label htmlFor="ms-group-export-from">{t('messaging.dateFrom', 'Du')}</label>
                <input id="ms-group-export-from" className={styles.dateField} type="date" value={exportFrom} onChange={(e) => setExportFrom(e.target.value)} />
                <label htmlFor="ms-group-export-to">{t('messaging.dateTo', 'Jusqu’au')}</label>
                <input id="ms-group-export-to" className={styles.dateField} type="date" value={exportTo} onChange={(e) => setExportTo(e.target.value)} />
              </div>
            )}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnPrimary}
                disabled={exportMode === 'custom' && (!exportFrom || !exportTo || exportFrom > exportTo)}
                onClick={() => { props.onExport(exportMode === 'custom' ? { from: exportFrom, to: exportTo } : undefined); closeSheet() }}>
                {t('messaging.exportAction', 'Exporter')}
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'confirmClear' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.clearChat', 'Effacer la discussion')}</h3>
            <p className={styles.sheetText}>{t('messaging.clearChatConfirm', 'Tous les messages de cette discussion seront supprimés sur votre compte.')}</p>
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnDanger} disabled={busy} onClick={() => void run(props.onClear)}>{t('messaging.clear', 'Effacer')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'confirmLeave' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{isCommunity ? t('messaging.groupInfo.leaveCommunity', 'Quitter la communauté') : t('messaging.groupInfo.leaveGroup', 'Quitter le groupe')}</h3>
            <p className={styles.sheetText}>{t('messaging.groupInfo.leaveConfirm', 'Vous quitterez ce groupe et ne recevrez plus ses messages. Si vous êtes le seul administrateur, l’administration sera transférée au membre le plus ancien.')}</p>
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnDanger} disabled={busy} onClick={() => void run(props.onLeave)}>{isCommunity ? t('messaging.groupInfo.leaveCommunityAction', 'Quitter') : t('messaging.groupInfo.leaveGroupAction', 'Quitter le groupe')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'confirmDelete' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{isBroadcast ? t('messaging.groupInfo.deleteBroadcast', 'Supprimer la liste de diffusion') : t('messaging.deleteChat', 'Supprimer la discussion')}</h3>
            <p className={styles.sheetText}>{isBroadcast ? t('messaging.groupInfo.deleteBroadcastConfirm', 'La liste de diffusion sera supprimée de votre compte. Les messages déjà envoyés restent dans les discussions de chaque destinataire.') : t('messaging.deleteChatConfirm', 'La discussion sera supprimée de votre liste.')}</p>
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnDanger} disabled={busy} onClick={() => void run(props.onDelete)}>{t('messaging.delete', 'Supprimer')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'report' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{isBroadcast ? t('messaging.groupInfo.reportList', 'Signaler la liste') : isCommunity ? t('messaging.groupInfo.reportCommunity', 'Signaler la communauté') : t('messaging.groupInfo.reportGroup', 'Signaler le groupe')}</h3>
            <p className={styles.sheetText}>{t('messaging.reportHint', 'Ce signalement sera transmis à l’équipe de modération MediSecours+. Le groupe signalé ne sera pas averti.')}</p>
            <label className={styles.fieldLabel} htmlFor="ms-group-report-reason">{t('messaging.reportReason', 'Motif du signalement')}</label>
            <textarea id="ms-group-report-reason" className={styles.textarea} value={reportReason} onChange={(e) => setReportReason(e.target.value)} maxLength={500} placeholder={t('messaging.reportReason', 'Motif du signalement')} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnDanger} disabled={busy || !reportReason.trim()} onClick={() => void run(() => props.onReport(reportReason.trim()))}>{t('messaging.report', 'Signaler')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
