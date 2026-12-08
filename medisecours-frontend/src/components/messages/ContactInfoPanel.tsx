'use client'

/**
 * Panneau « Infos du contact » pleine page, fidèle à WhatsApp :
 * en-tête profil, actions Voix/Vidéo/Rechercher, médias-liens-documents,
 * messages importants, mode silencieux, messages éphémères, discussion
 * restreinte (code PIN), thème, chiffrement, groupes en commun, favoris,
 * listes, export, effacer, bloquer, signaler, supprimer la discussion.
 * Chaque bouton est branché sur une action réelle du parent.
 */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Ban, BellOff, Check, CircleMinus, Download, Flag, Heart, HeartOff, Images, ListPlus,
  LockKeyhole, Palette, Phone, Search, ShieldCheck, Star, Timer, Trash2, Video, X,
} from 'lucide-react'
import type { ChatConversation } from '@/hooks/useMessaging'
import { resolveImgPath } from '@/lib/config'
import UserAvatar from './UserAvatar'
import Toggle from '../ui/Toggle'
import styles from './ContactInfoPanel.module.css'

type Peer = ChatConversation['participants'][number]
type ChatList = { id: string; name: string; conversationIds: number[] }
type Theme = 'default' | 'dark' | 'light'
type Sheet = 'ephemeral' | 'theme' | 'lists' | 'encryption' | 'pinSet' | 'pinUnlock' | 'pinRemove'
  | 'confirmClear' | 'confirmBlock' | 'confirmDelete' | 'report' | 'export' | null

type Props = {
  conversation: ChatConversation
  peer: Peer
  presenceLabel: string
  onClose: () => void
  onCall: (kind: 'AUDIO' | 'VIDEO') => void
  onSearch: () => void
  onOpenMedia: () => void
  loadMedia: () => Promise<{ medias: any[]; documents: any[]; links: any[]; counts: { medias: number; documents: number; links: number } }>
  muted: boolean
  onToggleMute: (next: boolean) => void | Promise<void>
  favorite: boolean
  onToggleFavorite: () => void | Promise<void>
  importantCount: number
  onOpenImportant: () => void
  ephemeralSeconds: number | null
  onSetEphemeral: (seconds: number) => Promise<boolean>
  locked: boolean
  onLockSet: (pin: string, currentPin?: string) => Promise<boolean>
  onLockVerify: (pin: string) => Promise<boolean>
  onLockRemove: (pin: string) => Promise<boolean>
  theme: Theme
  onSetTheme: (theme: Theme) => void
  commonGroups: ChatConversation[]
  onOpenConversation: (id: number) => void
  blocked: boolean
  onToggleBlock: () => Promise<boolean>
  onExport: (range?: { from?: string; to?: string }) => void
  onClear: () => Promise<boolean>
  onDelete: () => Promise<boolean>
  onReport: (reason: string) => Promise<boolean>
  chatLists: ChatList[]
  onToggleConversationList: (listId: string, included: boolean) => Promise<boolean>
  onCreateList: (name: string) => Promise<boolean>
  initialSheet?: string | null
}

function formatPhone(raw?: string | null): string {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  const compact = value.replace(/[\s()-]/g, '')
  if (/^\+\d+$/.test(compact) && compact.length >= 11) {
    const head = compact.slice(0, 4)
    const rest = compact.slice(4).replace(/(\d{2})(?=.)/g, '$1 ')
    return `${head} ${rest}`
  }
  return value
}

function ephemeralLabel(seconds: number | null, t: (k: string, d: string) => string): string {
  if (!seconds) return t('messaging.no', 'Non')
  if (seconds === 86400) return t('messaging.ephemeral24h', '24 heures')
  if (seconds === 604800) return t('messaging.ephemeral7d', '7 jours')
  return t('messaging.ephemeral90d', '90 jours')
}

export default function ContactInfoPanel(props: Props) {
  const { t } = useTranslation()
  const { conversation, peer } = props
  const [sheet, setSheet] = useState<Sheet>((props.initialSheet as Sheet) ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPhoto, setShowPhoto] = useState(false)
  const [mediaItems, setMediaItems] = useState<any[]>([])
  const [mediaCount, setMediaCount] = useState(0)
  const [pin, setPin] = useState('')
  const [pinConfirm, setPinConfirm] = useState('')
  const [currentPin, setCurrentPin] = useState('')
  const [reportReason, setReportReason] = useState('')
  const [newListName, setNewListName] = useState('')
  const [exportMode, setExportMode] = useState<'all' | 'custom'>('all')
  const [exportFrom, setExportFrom] = useState('')
  const [exportTo, setExportTo] = useState('')

  const name = `${peer.prenom ?? ''} ${peer.nom ?? ''}`.trim() || t('messaging.unknown', 'Correspondant')
  const firstName = String(peer.prenom ?? name.split(' ')[0] ?? name)
  const phone = formatPhone(peer.telephone)
  const meta = [peer.specialite, peer.etablissementNom].filter(Boolean).join(' · ')
  const photoSrc = peer.photoProfil ? resolveImgPath(peer.photoProfil) : null

  useEffect(() => {
    let alive = true
    void props.loadMedia().then((r) => {
      if (!alive) return
      const mine = (items: any[]) => items.filter((it) => Number(it.conversationId) === Number(conversation.id))
      const medias = mine(r.medias ?? [])
      setMediaItems(medias)
      setMediaCount(medias.length + mine(r.documents ?? []).length + mine(r.links ?? []).length)
    }).catch(() => { if (alive) { setMediaItems([]); setMediaCount(0) } })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id])

  const closeSheet = () => { setSheet(null); setError(''); setPin(''); setPinConfirm(''); setCurrentPin(''); setReportReason('') }

  const run = async (action: () => Promise<boolean>) => {
    setBusy(true); setError('')
    try {
      const ok = await action()
      if (ok) closeSheet()
      else setError(t('messaging.error', 'Une erreur est survenue.'))
    } catch {
      setError(t('messaging.error', 'Une erreur est survenue.'))
    } finally { setBusy(false) }
  }

  const submitPinSet = () => {
    if (!/^\d{4,6}$/.test(pin)) { setError(t('messaging.pinFormat', 'Le code PIN doit comporter 4 à 6 chiffres.')); return }
    if (pin !== pinConfirm) { setError(t('messaging.pinMismatch', 'Les codes PIN ne correspondent pas.')); return }
    if (props.locked && !/^\d{4,6}$/.test(currentPin)) { setError(t('messaging.pinFormat', 'Le code PIN doit comporter 4 à 6 chiffres.')); return }
    void run(() => props.onLockSet(pin, props.locked ? currentPin : undefined))
  }

  const themeLabel = props.theme === 'dark' ? t('messaging.themeDark', 'Sombre')
    : props.theme === 'light' ? t('messaging.themeLight', 'Clair') : t('messaging.themeDefault', 'Par défaut')

  const row = (
    icon: React.ReactNode, label: string, value?: string, onClick?: () => void, danger = false, dangerBg = false,
  ) => (
    <button
      type="button"
      className={`${styles.row} ${dangerBg ? styles.rowDangerBg : ''}`}
      onClick={onClick}
      disabled={!onClick}
    >
      <span className={`${styles.rowIcon} ${danger ? styles.rowIconDanger : ''}`}>{icon}</span>
      <span className={styles.rowBody}>
        <span className={`${styles.rowLabel} ${danger ? styles.rowLabelDanger : ''}`}>{label}</span>
        {value !== undefined && <span className={styles.rowValue} style={{ display: 'block' }}>{value}</span>}
      </span>
    </button>
  )

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <button type="button" className={styles.closeBtn} onClick={props.onClose} title={t('messaging.close', 'Fermer')} aria-label={t('messaging.close', 'Fermer')}>
          <X size={22} />
        </button>
        <h2 className={styles.headerTitle}>{t('messaging.contactInfo', 'Infos du contact')}</h2>
      </div>

      <div className={styles.scroll}>
        <div className={styles.profileHead}>
          {photoSrc ? (
            <button type="button" className={styles.avatarBtn} onClick={() => setShowPhoto(true)} title={name}>
              <UserAvatar user={peer as any} size={132} />
            </button>
          ) : (
            <UserAvatar user={peer as any} size={132} />
          )}
          <h3 className={styles.contactName}>{name}</h3>
          {phone && (
            <a className={styles.contactPhone} href={`tel:${phone.replace(/\s/g, '')}`}>{phone}</a>
          )}
          <div className={styles.contactMeta}>{meta || props.presenceLabel}</div>
          {meta && <div className={styles.contactMeta} style={{ color: '#667781' }}>{props.presenceLabel}</div>}
        </div>

        {!props.blocked && (
          <div className={styles.actions}>
            <button type="button" className={styles.action} onClick={() => props.onCall('AUDIO')}>
              <span className={styles.actionCircle}><Phone size={22} /></span>
              {t('messaging.voiceCallShort', 'Voix')}
            </button>
            <button type="button" className={styles.action} onClick={() => props.onCall('VIDEO')}>
              <span className={styles.actionCircle}><Video size={22} /></span>
              {t('messaging.videoCallShort', 'Vidéo')}
            </button>
            <button type="button" className={styles.action} onClick={props.onSearch}>
              <span className={styles.actionCircle}><Search size={22} /></span>
              {t('messaging.searchShort', 'Rechercher')}
            </button>
          </div>
        )}

        <button type="button" className={styles.mediaHead} onClick={props.onOpenMedia}>
          <span className={styles.mediaIcon}><Images size={22} /></span>
          <span className={styles.mediaTitle}>{t('messaging.mediaLinksDocuments', 'Médias, liens et documents')}</span>
          <span className={styles.mediaCount}>{mediaCount}</span>
        </button>
        {mediaItems.length > 0 ? (
          <div className={styles.mediaStrip}>
            {mediaItems.slice(0, 4).map((it, i) => (
              <button key={`${it.id}-${i}`} type="button" className={styles.mediaThumb} onClick={props.onOpenMedia} title={it.name ?? ''}>
                <img src={it.url} alt={it.name ?? ''} loading="lazy" />
              </button>
            ))}
          </div>
        ) : (
          <p className={styles.mediaEmpty}>{t('messaging.noMediaShared', 'Aucun média partagé dans cette discussion.')}</p>
        )}

        <div className={styles.divider} />
        {row(<Star size={22} />, t('messaging.starredMessages', 'Messages importants'), props.importantCount > 0 ? String(props.importantCount) : undefined, props.onOpenImportant)}

        <div className={`${styles.row} ${styles.rowStatic}`} role="switch" aria-checked={props.muted}>
          <span className={styles.rowIcon}><BellOff size={22} /></span>
          <span className={styles.rowBody}><span className={styles.rowLabel}>{t('messaging.silentMode', 'Mode silencieux')}</span></span>
          <Toggle checked={props.muted} onChange={(next) => void props.onToggleMute(next)} aria-label={t('messaging.silentMode', 'Mode silencieux')} />
        </div>

        {row(<Timer size={22} />, t('messaging.ephemeralMessages', 'Messages éphémères'), ephemeralLabel(props.ephemeralSeconds, t), () => { setError(''); setSheet('ephemeral') })}
        {row(<LockKeyhole size={22} />, t('messaging.lockedChat', 'Discussion restreinte'), props.locked ? t('messaging.enabled', 'Activée') : t('messaging.disabled', 'Désactivée'), () => { setError(''); setSheet(props.locked ? 'pinUnlock' : 'pinSet') })}
        {row(<Palette size={22} />, t('messaging.chatTheme', 'Thème de la discussion'), themeLabel, () => { setError(''); setSheet('theme') })}
        {row(<ShieldCheck size={22} />, t('messaging.encryption', 'Chiffrement'), t('messaging.encryptionSub', 'Les messages sont chiffrés pendant la transmission. Cliquez pour en savoir plus.'), () => { setError(''); setSheet('encryption') })}

        {props.commonGroups.length > 0 && (
          <>
            <div className={styles.sectionLabel}>
              {props.commonGroups.length === 1
                ? t('messaging.oneCommonGroup', '1 groupe en commun')
                : t('messaging.commonGroupsCount', { count: props.commonGroups.length })}
            </div>
            {props.commonGroups.map((g) => (
              <button key={g.id} type="button" className={styles.groupRow} onClick={() => props.onOpenConversation(g.id)}>
                <UserAvatar user={g as any} size={46} variant={g.type === 'COMMUNAUTE' ? 'community' : 'group'} />
                <span className={styles.groupBody}>
                  <span className={styles.groupName}>{g.titre || t('messaging.group', 'Groupe')}</span>
                  <span className={styles.groupPreview} style={{ display: 'block' }}>
                    {(g.participants ?? []).map((p) => `${p.prenom ?? ''} ${p.nom ?? ''}`.trim()).filter(Boolean).join(', ')}
                  </span>
                </span>
              </button>
            ))}
          </>
        )}

        <div className={styles.divider} />
        {row(
          props.favorite ? <HeartOff size={22} /> : <Heart size={22} />,
          props.favorite ? t('messaging.removeFavorite', 'Retirer des favoris') : t('messaging.addFavorite', 'Ajouter aux favoris'),
          undefined,
          () => void props.onToggleFavorite(),
        )}
        {row(<ListPlus size={22} />, t('messaging.changeList', 'Changer la liste'), undefined, () => { setError(''); setSheet('lists') })}
        {row(<Download size={22} />, t('messaging.exportChat', 'Exporter la discussion'), undefined, () => { setError(''); setExportMode('all'); setExportFrom(''); setExportTo(''); setSheet('export') })}
        <div className={styles.divider} />
        {row(<CircleMinus size={22} />, t('messaging.clearChat', 'Effacer la discussion'), undefined, () => { setError(''); setSheet('confirmClear') }, true, true)}
        {row(<Ban size={22} />, props.blocked ? t('messaging.unblock', 'Débloquer {{name}}', { name: firstName }) : t('messaging.block', 'Bloquer {{name}}', { name: firstName }), undefined, () => { setError(''); setSheet('confirmBlock') }, true)}
        {row(<Flag size={22} />, t('messaging.reportContact', 'Signaler {{name}}', { name: firstName }), undefined, () => { setError(''); setSheet('report') }, true)}
        {row(<Trash2 size={22} />, t('messaging.deleteChat', 'Supprimer la discussion'), undefined, () => { setError(''); setSheet('confirmDelete') }, true)}
        <div className={styles.spacer} />
      </div>

      {sheet === 'ephemeral' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.ephemeralMessages', 'Messages éphémères')}</h3>
            <p className={styles.sheetText}>{t('messaging.ephemeralHint', 'Après activation, les nouveaux messages disparaissent de cette discussion après le délai choisi. Les messages déjà affichés avant l’activation sont masqués.')}</p>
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
            <label className={styles.fieldLabel} htmlFor="ms-new-list">{t('messaging.newList', 'Nouvelle liste')}</label>
            <input id="ms-new-list" className={styles.field} value={newListName} onChange={(e) => setNewListName(e.target.value)} placeholder={t('messaging.listNamePlaceholder', 'Nom de la liste')} maxLength={60} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnPrimary} disabled={busy || !newListName.trim()} onClick={() => void run(async () => { const ok = await props.onCreateList(newListName.trim()); if (ok) setNewListName(''); return ok })}>{t('messaging.create', 'Créer')}</button>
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
                <label htmlFor="ms-export-from">{t('messaging.dateFrom', 'Du')}</label>
                <input id="ms-export-from" className={styles.dateField} type="date" value={exportFrom} onChange={(e) => setExportFrom(e.target.value)} />
                <label htmlFor="ms-export-to">{t('messaging.dateTo', 'Jusqu’au')}</label>
                <input id="ms-export-to" className={styles.dateField} type="date" value={exportTo} onChange={(e) => setExportTo(e.target.value)} />
              </div>
            )}
            {error && <p className={styles.errorText}>{error}</p>}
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

      {sheet === 'encryption' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.encryption', 'Chiffrement')}</h3>
            <p className={styles.sheetText}>{t('messaging.encryptionText', 'Vos messages sont chiffrés pendant leur transmission entre votre appareil et les serveurs MediSecours+ (connexion sécurisée TLS), et conservés sous forme chiffrée au repos. Contrairement à WhatsApp, MediSecours+ n’est pas un système de chiffrement de bout en bout entre appareils : les serveurs de la plateforme traitent les messages pour les distribuer de façon sécurisée aux participants de la conversation.')}</p>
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
                <label className={styles.fieldLabel} htmlFor="ms-pin-current">{t('messaging.currentPin', 'Code PIN actuel')}</label>
                <input id="ms-pin-current" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={currentPin} onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))} />
              </>
            )}
            <label className={styles.fieldLabel} htmlFor="ms-pin-new">{t('messaging.newPin', 'Nouveau code PIN')}</label>
            <input id="ms-pin-new" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
            <label className={styles.fieldLabel} htmlFor="ms-pin-confirm">{t('messaging.confirmPin', 'Confirmer le code PIN')}</label>
            <input id="ms-pin-confirm" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pinConfirm} onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))} />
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
            <label className={styles.fieldLabel} htmlFor="ms-pin-unlock">{t('messaging.yourPin', 'Votre code PIN')}</label>
            <input id="ms-pin-unlock" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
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
            <h3 className={styles.sheetTitle}>{t('messaging.manageLock', 'Gérer le verrouillage')}</h3>
            <button type="button" className={styles.sheetRow} onClick={() => { setSheet('pinSet'); setError('') }}>{t('messaging.changeLockPin', 'Changer le code PIN')}</button>
            <label className={styles.fieldLabel} htmlFor="ms-pin-remove">{t('messaging.yourPin', 'Votre code PIN')}</label>
            <input id="ms-pin-remove" className={styles.field} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnDanger} disabled={busy || !pin} onClick={() => void run(() => props.onLockRemove(pin))}>{t('messaging.removeLock', 'Retirer le verrouillage')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'confirmClear' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.clearChat', 'Effacer la discussion')}</h3>
            <p className={styles.sheetText}>{t('messaging.clearChatConfirm', 'Tous les messages de cette discussion seront supprimés sur votre compte. Cette action ne supprime pas les messages chez les autres participants.')}</p>
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnDanger} disabled={busy} onClick={() => void run(props.onClear)}>{t('messaging.clear', 'Effacer')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'confirmBlock' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{props.blocked ? t('messaging.unblockTitle', 'Débloquer {{name}} ?', { name }) : t('messaging.blockTitle', 'Bloquer {{name}} ?', { name })}</h3>
            <p className={styles.sheetText}>{props.blocked
              ? t('messaging.unblockHint', '{{name}} pourra de nouveau vous envoyer des messages et vous appeler. Les messages envoyés pendant le blocage ne seront pas livrés.', { name })
              : t('messaging.blockHint', '{{name}} ne pourra plus vous envoyer de messages ni vous appeler. Il ne sera pas averti que vous l’avez bloqué.', { name })}</p>
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnDanger} disabled={busy} onClick={() => void run(props.onToggleBlock)}>{props.blocked ? t('messaging.unblockAction', 'Débloquer') : t('messaging.blockAction', 'Bloquer')}</button>
            </div>
          </div>
        </div>
      )}

      {sheet === 'confirmDelete' && (
        <div className={styles.sheetBackdrop} onClick={closeSheet}>
          <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className={styles.sheetHandle} />
            <h3 className={styles.sheetTitle}>{t('messaging.deleteChat', 'Supprimer la discussion')}</h3>
            <p className={styles.sheetText}>{t('messaging.deleteChatConfirm', 'La discussion sera supprimée de votre liste. Elle réapparaîtra si l’autre participant vous envoie un nouveau message.')}</p>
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
            <h3 className={styles.sheetTitle}>{t('messaging.reportContactTitle', 'Signaler {{name}}', { name })}</h3>
            <p className={styles.sheetText}>{t('messaging.reportHint', 'Ce signalement sera transmis à l’équipe de modération MediSecours+. Le contact signalé ne sera pas averti.')}</p>
            <label className={styles.fieldLabel} htmlFor="ms-report-reason">{t('messaging.reportReason', 'Motif du signalement')}</label>
            <textarea id="ms-report-reason" className={styles.textarea} value={reportReason} onChange={(e) => setReportReason(e.target.value)} maxLength={500} placeholder={t('messaging.reportReason', 'Motif du signalement')} />
            {error && <p className={styles.errorText}>{error}</p>}
            <div className={styles.sheetActions}>
              <button type="button" className={styles.btnGhost} onClick={closeSheet}>{t('messaging.cancel', 'Annuler')}</button>
              <button type="button" className={styles.btnDanger} disabled={busy || !reportReason.trim()} onClick={() => void run(() => props.onReport(reportReason.trim()))}>{t('messaging.report', 'Signaler')}</button>
            </div>
          </div>
        </div>
      )}

      {showPhoto && photoSrc && (
        <div className={styles.photoOverlay} onClick={() => setShowPhoto(false)} role="dialog" aria-modal="true" aria-label={name}>
          <img src={photoSrc} alt={name} />
        </div>
      )}
    </div>
  )
}
