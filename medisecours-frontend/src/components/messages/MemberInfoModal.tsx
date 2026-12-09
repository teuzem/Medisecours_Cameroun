'use client'

/** Infos d'un membre du groupe : message privé, appels, profil public et groupes en commun. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, MessageCircle, Phone, Video, X } from 'lucide-react'
import Link from 'next/link'
import { resolveImgPath } from '@/lib/config'
import type { ChatConversation } from '@/hooks/useMessaging'
import { useCalls } from './CallProvider'
import UserAvatar from './UserAvatar'
import styles from './MemberInfoModal.module.css'

type Member = ChatConversation['participants'][number]

type Props = {
  member: Member
  presenceLabel: string
  commonGroups: ChatConversation[]
  onClose: () => void
  onMessage: (member: Member) => void
  onOpenConversation: (id: number) => void
}

function formatPhone(raw?: string | null): string {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  return value
}

export default function MemberInfoModal({ member, presenceLabel, commonGroups, onClose, onMessage, onOpenConversation }: Props) {
  const { t } = useTranslation()
  const { callUser } = useCalls()
  const [busy, setBusy] = useState(false)
  const name = `${member.prenom ?? ''} ${member.nom ?? ''}`.trim() || t('messaging.unknown', 'Inconnu')
  const phone = formatPhone(member.telephone)
  const meta = [member.specialite, member.etablissementNom].filter(Boolean).join(' · ')
  const photoSrc = member.photoProfil ? resolveImgPath(member.photoProfil) : null
  const publicHref = member.type === 'medecin' ? `/medecins/${member.id}` : member.type === 'personnel' ? `/personnel/${member.id}` : null

  const call = async (kind: 'AUDIO' | 'VIDEO') => {
    setBusy(true)
    try { await callUser(String(member.id), kind) } finally { setBusy(false); onClose() }
  }

  return (
    <div className={styles.backdrop} onClick={onClose} role="dialog" aria-modal="true" aria-label={name}>
      <div className={styles.card} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={t('messaging.close', 'Fermer')}><X size={22} /></button>
          <h2 className={styles.title}>{t('messaging.contactInfo', 'Infos du contact')}</h2>
        </div>
        <div className={styles.scroll}>
          <div className={styles.profileHead}>
            {photoSrc ? <img src={photoSrc} alt={name} className={styles.photo} /> : <UserAvatar user={member as any} size={132} />}
            <h3 className={styles.name}>{name}</h3>
            {member.memberTag && <div className={styles.tag}>{member.memberTag}</div>}
            {phone && <a className={styles.phone} href={`tel:${phone.replace(/\s/g, '')}`}>{phone}</a>}
            <div className={styles.meta}>{meta || presenceLabel}</div>
            {meta && <div className={styles.meta}>{presenceLabel}</div>}
          </div>

          <div className={styles.actions}>
            <button type="button" className={styles.action} onClick={() => onMessage(member)}>
              <span className={styles.actionCircle}><MessageCircle size={22} /></span>
              {t('messaging.message', 'Message')}
            </button>
            <button type="button" className={styles.action} disabled={busy} onClick={() => void call('AUDIO')}>
              <span className={styles.actionCircle}><Phone size={22} /></span>
              {t('messaging.voiceCallShort', 'Voix')}
            </button>
            <button type="button" className={styles.action} disabled={busy} onClick={() => void call('VIDEO')}>
              <span className={styles.actionCircle}><Video size={22} /></span>
              {t('messaging.videoCallShort', 'Vidéo')}
            </button>
          </div>

          {publicHref && (
            <Link href={publicHref} className={styles.row}>
              <ExternalLink size={20} />
              <span>{t('messaging.viewPublicProfile', 'Voir le profil public')}</span>
            </Link>
          )}

          {commonGroups.length > 0 && (
            <>
              <div className={styles.sectionLabel}>{t('messaging.commonGroups', 'Groupes en commun')}</div>
              {commonGroups.map((group) => (
                <button key={group.id} type="button" className={styles.groupRow} onClick={() => onOpenConversation(group.id)}>
                  <UserAvatar user={group as any} size={44} variant={group.type === 'COMMUNAUTE' ? 'community' : 'group'} />
                  <span className={styles.groupBody}>
                    <span className={styles.groupName}>{group.titre || t('messaging.group', 'Groupe')}</span>
                    <span className={styles.groupPreview}>{group.participants?.length ?? 0} {t('messaging.members', 'membres')}</span>
                  </span>
                </button>
              ))}
            </>
          )}
          <div className={styles.spacer} />
        </div>
      </div>
    </div>
  )
}
