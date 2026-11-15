'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  LoaderCircle,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Send,
  Share2,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import { imgUrl } from '@/lib/config'
import {
  activityError,
  applyReaction,
  reactionTotal,
  REACTIONS,
  validPublicationContent,
  withActivityLock,
  type PersonnelPublication,
  type PublicationType,
  type ReactionType,
} from '@/lib/personnelActivity'
import ActivityComments from './ActivityComments'
import ActivityPoll from './ActivityPoll'
import { ArticleBlocksView } from './ArticleBlocks'
import {
  ActivityArticleDetails,
  ActivityAuthor,
  ActivityAvailability,
  ActivityCelebration,
  ActivityDocument,
  ActivityEventDetails,
  ActivityFormationDetails,
  ActivityImage,
  ActivityJobDetails,
  ActivityText,
  ActivityTypeBadge,
  ActivityVideo,
  REACTION_META,
  TYPE_META,
} from './ActivityPrimitives'
import styles from './PersonnelActivityFeed.module.css'

type Props = {
  publication: PersonnelPublication
  personnelId: string
  basePath: string
  name: string
  role: string
  photo: string | null
  identity: string
  authenticated: boolean
  revision: number
  onChanged: () => void
  onPatch: (id: number, patch: Partial<PersonnelPublication>) => void
  onDeleted: (id: number) => void
  onCount: (id: number, total: number) => void
}

type LikeResponse = { aime: boolean; reaction: ReactionType | null; nbJaime: number; reactions: Partial<Record<ReactionType, number>> }
type ShareResponse = { partage: boolean; nbPartages: number }
type SaveResponse = { enregistre: boolean }

/** Structured and media formats keep their own attachment, so editing only retags text formats. */
const EDIT_TYPES: readonly PublicationType[] = ['actualite', 'conseil', 'disponibilite', 'formation']

export default function ActivityPost({
  publication, personnelId, basePath, name, role, photo, identity, authenticated, revision, onChanged, onPatch, onDeleted, onCount,
}: Props) {
  const { t } = useTranslation()
  const toast = useToast()
  const editLabel = useId()
  const locks = useRef(new Set<string>())
  const menuRef = useRef<HTMLDivElement>(null)
  const shareRef = useRef<HTMLTextAreaElement>(null)
  const shareDialogRef = useRef<HTMLDivElement>(null)
  const pickerTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState(false)
  const [content, setContent] = useState('')
  const [editType, setEditType] = useState<PublicationType>(publication.type ?? 'actualite')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [comments, setComments] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [shareText, setShareText] = useState('')
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState('')
  const loginHref = `/login?from=${encodeURIComponent(`${basePath}#publication-${publication.id}`)}`
  const shareUrl = typeof window === 'undefined' ? '' : `${window.location.origin}${basePath}#publication-${publication.id}`

  const reactions = publication.reactions ?? {}
  const myReaction = publication.reaction ?? null
  const totalReactions = publication.nbJaime || reactionTotal(reactions)
  const reactionTypes = REACTIONS.filter((reaction) => Number(reactions[reaction] ?? 0) > 0)
  const visibleReactions = reactionTypes.length > 0
    ? reactionTypes
    : (publication.aime ? [myReaction ?? 'like'] : [])

  useEffect(() => {
    if (!menu) return
    const click = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenu(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenu(false); menuRef.current?.querySelector('button')?.focus() } }
    document.addEventListener('click', click)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('click', click); document.removeEventListener('keydown', key) }
  }, [menu])

  useEffect(() => {
    if (!shareOpen) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = shareDialogRef.current
    ;(shareRef.current ?? dialog?.querySelector('button'))?.focus()
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShareOpen(false)
      if (event.key !== 'Tab') return
      const controls = dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], textarea:not([disabled])')
      const first = controls?.[0]
      const last = controls?.[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      previousFocus?.focus()
    }
  }, [shareOpen])

  useEffect(() => () => {
    if (pickerTimer.current) clearTimeout(pickerTimer.current)
  }, [])

  function openPickerSoon() {
    if (pickerTimer.current) clearTimeout(pickerTimer.current)
    pickerTimer.current = setTimeout(() => setPickerOpen(true), 280)
  }

  function closePickerSoon() {
    if (pickerTimer.current) clearTimeout(pickerTimer.current)
    pickerTimer.current = setTimeout(() => setPickerOpen(false), 220)
  }

  function react(reaction: ReactionType) {
    if (locks.current.has('reaction')) return
    setPickerOpen(false)
    if (!authenticated) {
      toast.info(t('personnel.profil.activite.connectezPourInteragir'))
      return
    }
    const next = myReaction === reaction ? null : reaction
    const previous = {
      aime: publication.aime,
      reaction: myReaction,
      reactions,
      nbJaime: totalReactions,
    }
    const optimistic = applyReaction(reactions, myReaction, next)
    onPatch(publication.id, {
      aime: next !== null,
      reaction: next,
      reactions: optimistic,
      nbJaime: reactionTotal(optimistic),
    })
    void withActivityLock(locks.current, 'reaction', async () => {
      try {
        const { data } = next
          ? await api.post<LikeResponse>(`/api/publications/${publication.id}/jaime`, { reaction: next })
          : await api.delete<LikeResponse>(`/api/publications/${publication.id}/jaime`)
        onPatch(publication.id, {
          aime: data.aime,
          reaction: data.reaction,
          reactions: data.reactions,
          nbJaime: data.nbJaime,
        })
      } catch (err) {
        onPatch(publication.id, previous)
        toast.error(activityError(err, t('personnel.profil.activite.impossible')))
      }
    })
  }

  function toggleSave() {
    if (locks.current.has('save')) return
    if (!authenticated) {
      toast.info(t('personnel.profil.activite.connectezPourInteragir'))
      return
    }
    const next = !publication.enregistre
    onPatch(publication.id, { enregistre: next })
    void withActivityLock(locks.current, 'save', async () => {
      try {
        const { data } = next
          ? await api.post<SaveResponse>(`/api/publications/${publication.id}/enregistrer`)
          : await api.delete<SaveResponse>(`/api/publications/${publication.id}/enregistrer`)
        onPatch(publication.id, { enregistre: data.enregistre })
        toast.success(t(next
          ? 'personnel.profil.activite.publicationEnregistree'
          : 'personnel.profil.activite.publicationRetiree'))
      } catch (err) {
        onPatch(publication.id, { enregistre: !next })
        toast.error(activityError(err, t('personnel.profil.activite.impossible')))
      }
    })
  }

  function save() {
    void withActivityLock(locks.current, 'write', async () => {
      if (!validPublicationContent(content, Boolean(publication.imageUrl))) { setError(t('personnel.profil.activite.contenuCourt')); return }
      setSaving(true)
      setError('')
      try {
        const { data } = await api.patch<PersonnelPublication>(`/api/publications/${publication.id}`, {
          contenu: content.trim(),
          type: editType,
        })
        setEditing(false)
        onPatch(publication.id, data)
        toast.success(t('personnel.profil.activite.publicationModifiee'))
        onChanged()
      } catch (err) { setError(activityError(err, t('personnel.profil.activite.impossible'))) }
      finally { setSaving(false) }
    })
  }

  function remove() {
    void withActivityLock(locks.current, 'write', async () => {
      if (!window.confirm(t('personnel.profil.activite.supprimerConfirmation'))) return
      setDeleting(true)
      try {
        await api.delete(`/api/publications/${publication.id}`)
        toast.success(t('personnel.profil.activite.publicationSupprimee'))
        onDeleted(publication.id)
      } catch (err) { toast.error(activityError(err, t('personnel.profil.activite.impossible'))) }
      finally { setDeleting(false); setMenu(false) }
    })
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl)
      toast.success(t('personnel.profil.activite.lienCopie'))
      return true
    } catch {
      toast.error(t('personnel.profil.activite.partageIndisponible'))
      return false
    }
  }

  async function share() {
    if (!authenticated) {
      await copyLink()
      return
    }
    if (!shareText.trim()) {
      const copied = await copyLink()
      if (copied) setShareOpen(false)
      return
    }
    void withActivityLock(locks.current, 'share', async () => {
      setSharing(true)
      try {
        const { data } = await api.post<ShareResponse>(`/api/publications/${publication.id}/partager`, {
          commentaire: shareText.trim(),
        })
        onPatch(publication.id, { aPartage: data.partage, nbPartages: data.nbPartages })
        toast.success(t('personnel.profil.activite.publicationPartagee'))
        setShareText('')
        setShareOpen(false)
      } catch (err) { toast.error(activityError(err, t('personnel.profil.activite.impossible'))) }
      finally { setSharing(false) }
    })
  }

  function unshare() {
    void withActivityLock(locks.current, 'share', async () => {
      setSharing(true)
      try {
        const { data } = await api.delete<ShareResponse>(`/api/publications/${publication.id}/partager`)
        onPatch(publication.id, { aPartage: data.partage, nbPartages: data.nbPartages })
        toast.success(t('personnel.profil.activite.partageRetire'))
        setShareText('')
        setShareOpen(false)
      } catch (err) { toast.error(activityError(err, t('personnel.profil.activite.impossible'))) }
      finally { setSharing(false) }
    })
  }

  const ReactionIcon = myReaction ? REACTION_META[myReaction].Icon : null
  const reactionLabel = myReaction
    ? t(`personnel.profil.activite.${REACTION_META[myReaction].labelKey}`)
    : t('personnel.profil.activite.jaime')

  return <article id={`publication-${publication.id}`} className={styles.card}>
    <div className={styles.cardBody}>
      <div className={styles.row}>
        <ActivityAuthor
          auteur={publication.auteur}
          fallback={name}
          fallbackRole={role}
          photo={photo}
          date={publication.createdAt}
          updatedAt={publication.updatedAt}
          badge={<ActivityTypeBadge type={publication.type} />}
        />
        {publication.peutModifier || publication.peutSupprimer ? (
          <div ref={menuRef} className={styles.menu}>
            <button type="button" className={styles.iconButton} aria-label={t('personnel.profil.activite.menu')} aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}>
              <MoreHorizontal aria-hidden="true" />
            </button>
            {menu ? <div className={styles.menuList} role="menu">
              {publication.peutModifier ? (
                <button type="button" role="menuitem" onClick={() => { setContent(publication.contenu); setEditType(publication.type ?? 'actualite'); setError(''); setEditing(true); setMenu(false) }}>
                  <Pencil aria-hidden="true" />{t('personnel.profil.activite.modifier')}
                </button>
              ) : null}
              {publication.peutSupprimer ? (
                <button type="button" role="menuitem" disabled={deleting} onClick={remove}>
                  <Trash2 aria-hidden="true" />{t('personnel.profil.activite.supprimer')}
                </button>
              ) : null}
            </div> : null}
          </div>
        ) : null}
      </div>

      {editing ? (
        <form onSubmit={(event) => { event.preventDefault(); save() }} className={styles.textBlock}>
          <label htmlFor={editLabel} className={styles.fieldLabel}>{t('personnel.profil.activite.modifier')}</label>
          <textarea id={editLabel} className={styles.textarea} value={content} onChange={(event) => setContent(event.target.value)} maxLength={3000} rows={4} disabled={saving} aria-invalid={Boolean(error)} aria-describedby={error ? `${editLabel}-error` : undefined} />
          <div className={styles.composerTypes} role="group" aria-label={t('personnel.profil.activite.typeLabel')}>
            {EDIT_TYPES.map((value) => {
              const { Icon } = TYPE_META[value]
              return (
                <button key={value} type="button" disabled={saving} aria-pressed={editType === value}
                  className={`${styles.typeTab} ${editType === value ? styles.typeTabActive : ''}`}
                  onClick={() => setEditType(value)}>
                  <Icon aria-hidden="true" />
                  {t(`personnel.profil.activite.types.${value}`)}
                </button>
              )
            })}
          </div>
          {error ? <p id={`${editLabel}-error`} className={styles.notice} role="alert">{error}</p> : null}
          <div className={styles.composerActions}>
            <button type="button" className={styles.button} disabled={saving} onClick={() => setEditing(false)}>{t('personnel.profil.activite.annuler')}</button>
            <button type="submit" className={styles.primaryButton} disabled={saving}>{saving ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : null}{t('personnel.profil.activite.enregistrer')}</button>
          </div>
        </form>
      ) : publication.contenu ? <ActivityText content={publication.contenu} /> : null}

      {publication.type === 'evenement' ? <ActivityEventDetails metadata={publication.metadata} /> : null}
      {publication.type === 'formation' ? <ActivityFormationDetails metadata={publication.metadata} /> : null}
      {publication.type === 'offre_emploi' ? <ActivityJobDetails metadata={publication.metadata} /> : null}
      {publication.type === 'article' ? <ActivityArticleDetails metadata={publication.metadata} /> : null}
      {publication.type === 'article' ? <ArticleBlocksView blocs={publication.metadata?.blocs} /> : null}
      {publication.type === 'disponibilite' ? <ActivityAvailability metadata={publication.metadata} /> : null}
      {publication.type === 'celebration' ? <ActivityCelebration metadata={publication.metadata} /> : null}

      {publication.videoUrl ? <ActivityVideo key={publication.videoUrl} src={imgUrl(publication.videoUrl) ?? publication.videoUrl} /> : null}

      {publication.sondage ? (
        <ActivityPoll publication={publication} authenticated={authenticated} onPatch={onPatch} />
      ) : null}

      {publication.documentUrl ? (
        <ActivityDocument
          key={publication.documentUrl}
          src={imgUrl(publication.documentUrl) ?? publication.documentUrl}
          nom={publication.documentNom}
          taille={publication.documentTaille}
        />
      ) : null}

      {publication.imageUrl ? <ActivityImage key={publication.imageUrl} src={imgUrl(publication.imageUrl) ?? publication.imageUrl} alt={t('personnel.profil.activite.photoPublication')} /> : null}

      {totalReactions > 0 || publication.nbCommentaires > 0 || publication.nbPartages > 0 ? (
        <div className={styles.metrics}>
          <span className={styles.reactionStack}>
            {visibleReactions.length > 0 ? (
              <span className={styles.reactionGlyphs} aria-hidden="true">
                {visibleReactions.slice(0, 3).map((reaction) => {
                  const meta = REACTION_META[reaction]
                  return <span key={reaction} className={`${styles.reactionGlyph} ${meta.tone}`}><meta.Icon /></span>
                })}
              </span>
            ) : null}
            <span>{t('personnel.profil.activite.totalReactions', { count: totalReactions })}</span>
          </span>
          <span className="flex flex-wrap items-center gap-3">
            {publication.nbCommentaires > 0 ? <span>{t('personnel.profil.activite.totalCommentaires', { count: publication.nbCommentaires })}</span> : null}
            {publication.nbPartages > 0 ? <span>{t('personnel.profil.activite.totalPartages', { count: publication.nbPartages })}</span> : null}
          </span>
        </div>
      ) : null}
    </div>

    <div className={styles.actions}>
      <div className={styles.reactionWrap} onMouseEnter={openPickerSoon} onMouseLeave={closePickerSoon}>
        <div className="flex items-stretch">
          <button type="button" className={`${styles.action} flex-1 ${myReaction ? styles.actionActive : ''}`}
            aria-pressed={Boolean(myReaction)} onClick={() => react(myReaction ?? 'like')}
            aria-label={reactionLabel}>
            {ReactionIcon ? <ReactionIcon aria-hidden="true" style={{ color: REACTION_META[myReaction as ReactionType].color }} /> : <ThumbsUp aria-hidden="true" />}
            <span className="hidden sm:inline">{reactionLabel}</span>
          </button>
          <button type="button" className={`${styles.action} px-1`} aria-label={t('personnel.profil.activite.choisirReaction')}
            aria-haspopup="menu" aria-expanded={pickerOpen} onClick={() => setPickerOpen(!pickerOpen)}>
            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
        {pickerOpen ? (
          <div className={styles.reactionPicker} role="menu" aria-label={t('personnel.profil.activite.choisirReaction')}
            onMouseEnter={openPickerSoon} onMouseLeave={closePickerSoon}>
            {REACTIONS.map((reaction) => {
              const meta = REACTION_META[reaction]
              return (
                <button key={reaction} type="button" role="menuitemradio" aria-checked={myReaction === reaction}
                  title={t(`personnel.profil.activite.${meta.labelKey}`)}
                  aria-label={t(`personnel.profil.activite.${meta.labelKey}`)}
                  className={`${styles.reactionOption} ${meta.tone} ${myReaction === reaction ? styles.reactionOptionActive : ''}`}
                  onClick={() => react(reaction)}>
                  <meta.Icon aria-hidden="true" />
                </button>
              )
            })}
          </div>
        ) : null}
      </div>

      <button type="button" className={styles.action} onClick={() => { if (!authenticated) { toast.info(t('personnel.profil.activite.connectezPourInteragir')); }
        setComments(!comments) }} aria-label={t('personnel.profil.activite.commenter')} aria-expanded={comments} aria-controls={`commentaires-${publication.id}`}>
        <MessageCircle aria-hidden="true" />
        <span className="hidden sm:inline">{t('personnel.profil.activite.commenter')}</span>
        {publication.nbCommentaires > 0 ? <span className="tabular-nums text-[11px] opacity-70">{publication.nbCommentaires}</span> : null}
      </button>

      <button type="button" className={styles.action} aria-label={t('personnel.profil.activite.partager')} onClick={() => setShareOpen(true)}>
        <Share2 aria-hidden="true" />
        <span className="hidden sm:inline">{t('personnel.profil.activite.partager')}</span>
        {publication.nbPartages > 0 ? <span className="tabular-nums text-[11px] opacity-70">{publication.nbPartages}</span> : null}
      </button>

      <button type="button" className={`${styles.action} ${publication.enregistre ? styles.actionSaved : ''}`}
        aria-label={t(publication.enregistre ? 'personnel.profil.activite.enregistre' : 'personnel.profil.activite.enregistrerPublication')}
        aria-pressed={Boolean(publication.enregistre)} onClick={toggleSave}>
        {publication.enregistre ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
        <span className="hidden sm:inline">{t(publication.enregistre
          ? 'personnel.profil.activite.enregistre'
          : 'personnel.profil.activite.enregistrerPublication')}</span>
      </button>
    </div>

    {comments ? <ActivityComments personnelId={personnelId} publicationId={publication.id} identity={identity} authenticated={authenticated} loginHref={loginHref} count={publication.nbCommentaires} revision={revision} onChanged={onChanged} onCount={onCount} /> : null}

    {shareOpen ? (
      <div className={styles.shareOverlay} role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setShareOpen(false) }}>
        <div ref={shareDialogRef} className={styles.shareDialog} role="dialog" aria-modal="true" aria-labelledby={`share-${publication.id}`}>
          <div className="flex items-start justify-between gap-3">
            <h3 id={`share-${publication.id}`} className={styles.shareTitle}>{t('personnel.profil.activite.partagerTitre')}</h3>
            <button type="button" className={styles.iconButton} aria-label={t('personnel.profil.activite.fermer')} onClick={() => setShareOpen(false)}>
              <X aria-hidden="true" />
            </button>
          </div>
          <div className={styles.sharePreview}>
            <p className="font-semibold text-[#0F2C52]">{name}</p>
            {publication.contenu ? <p className="mt-1 line-clamp-3 whitespace-pre-wrap">{publication.contenu}</p> : null}
          </div>
          {authenticated ? (
            <div className="mt-3">
              <label htmlFor={`share-text-${publication.id}`} className={styles.fieldLabel}>{t('personnel.profil.activite.motPartage')}</label>
              <textarea ref={shareRef} id={`share-text-${publication.id}`} className={styles.textarea} rows={3} maxLength={1000}
                value={shareText} disabled={sharing} onChange={(event) => setShareText(event.target.value)}
                placeholder={t('personnel.profil.activite.motPartagePlaceholder')} />
            </div>
          ) : null}
          <div className={styles.shareActions}>
            <button type="button" className={styles.button} onClick={() => void copyLink()}>
              <LinkIcon />{t('personnel.profil.activite.copierLien')}
            </button>
            {authenticated ? (
              publication.aPartage ? (
                <button type="button" className={styles.button} disabled={sharing} onClick={unshare}>
                  {sharing ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                  {t('personnel.profil.activite.retirerPartage')}
                </button>
              ) : null
            ) : (
              <Link href={loginHref} className={styles.primaryButton}>{t('personnel.profil.activite.seConnecter')}</Link>
            )}
            {authenticated ? (
              <button type="button" className={styles.primaryButton} disabled={sharing || !shareText.trim()} onClick={() => void share()}>
                {sharing ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Send aria-hidden="true" />}
                {t('personnel.profil.activite.publierPartage')}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    ) : null}
  </article>
}

function LinkIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  )
}

