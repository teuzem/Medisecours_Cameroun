'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { LoaderCircle, MessageCircle, MoreHorizontal, Pencil, Share2, ThumbsUp, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import { imgUrl } from '@/lib/config'
import { activityError, validPublicationContent, withActivityLock, type PersonnelPublication } from '@/lib/personnelActivity'
import ActivityComments from './ActivityComments'
import { ActivityAuthor, ActivityImage, ActivityText } from './ActivityPrimitives'
import styles from './PersonnelActivityFeed.module.css'

type Props = {
  publication: PersonnelPublication
  personnelId: string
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

export default function ActivityPost({ publication, personnelId, name, role, photo, identity, authenticated, revision, onChanged, onPatch, onDeleted, onCount }: Props) {
  const { t } = useTranslation()
  const toast = useToast()
  const editLabel = useId()
  const locks = useRef(new Set<string>())
  const menuRef = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState(false)
  const [content, setContent] = useState('')
  const [saving, setSaving] = useState(false)
  const [liking, setLiking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [comments, setComments] = useState(false)
  const [error, setError] = useState('')
  const loginHref = `/login?from=${encodeURIComponent(`/personnel/${personnelId}#publication-${publication.id}`)}`

  useEffect(() => {
    if (!menu) return
    const click = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenu(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenu(false); menuRef.current?.querySelector('button')?.focus() } }
    document.addEventListener('click', click)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('click', click); document.removeEventListener('keydown', key) }
  }, [menu])

  function like() {
    if (!authenticated) { setComments(true); return }
    void withActivityLock(locks.current, 'like', async () => {
      setLiking(true)
      try {
        const { data } = await api.post<{ aime: boolean; nbJaime: number }>(`/api/publications/${publication.id}/jaime`, { aime: !publication.aime })
        onPatch(publication.id, data)
        onChanged()
      } catch (err) { toast.error(activityError(err, t('personnel.profil.activite.impossible'))) }
      finally { setLiking(false) }
    })
  }

  function save() {
    void withActivityLock(locks.current, 'write', async () => {
      if (!validPublicationContent(content, Boolean(publication.imageUrl))) { setError(t('personnel.profil.activite.contenuCourt')); return }
      setSaving(true)
      setError('')
      try {
        const { data } = await api.patch<PersonnelPublication>(`/api/publications/${publication.id}`, { contenu: content.trim() })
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

  async function share() {
    const url = `${window.location.origin}/personnel/${personnelId}#publication-${publication.id}`
    try {
      if (navigator.share) await navigator.share({ title: name, text: publication.contenu.slice(0, 180), url })
      else { await navigator.clipboard.writeText(url); toast.success(t('personnel.profil.activite.lienCopie')) }
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) toast.error(t('personnel.profil.activite.partageIndisponible'))
    }
  }

  return <article id={`publication-${publication.id}`} className={styles.card}>
    <div className={styles.row}>
      <ActivityAuthor auteur={publication.auteur} fallback={name} fallbackRole={role} photo={photo} date={publication.createdAt} updatedAt={publication.updatedAt} />
      {publication.peutModifier || publication.peutSupprimer ? <div ref={menuRef} className={styles.menu}>
        <button type="button" className={styles.iconButton} aria-label={t('personnel.profil.activite.menu')} aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal aria-hidden="true" /></button>
        {menu ? <div className={styles.menuList}>
          {publication.peutModifier ? <button type="button" className={styles.button} onClick={() => { setContent(publication.contenu); setError(''); setEditing(true); setMenu(false) }}><Pencil aria-hidden="true" />{t('personnel.profil.activite.modifier')}</button> : null}
          {publication.peutSupprimer ? <button type="button" className={styles.button} disabled={deleting} onClick={remove}><Trash2 aria-hidden="true" />{t('personnel.profil.activite.supprimer')}</button> : null}
        </div> : null}
      </div> : null}
    </div>
    {editing ? <form onSubmit={(event) => { event.preventDefault(); save() }} className={styles.textBlock}>
      <label htmlFor={editLabel} className={styles.fieldLabel}>{t('personnel.profil.activite.modifier')}</label>
      <textarea id={editLabel} className={styles.textarea} value={content} onChange={(event) => setContent(event.target.value)} maxLength={3000} rows={4} disabled={saving} aria-invalid={Boolean(error)} aria-describedby={error ? `${editLabel}-error` : undefined} />
      {error ? <p id={`${editLabel}-error`} className={styles.notice} role="alert">{error}</p> : null}
      <div className={styles.composerActions}>
        <button type="button" className={styles.button} disabled={saving} onClick={() => setEditing(false)}>{t('personnel.profil.activite.annuler')}</button>
        <button type="submit" className={styles.primaryButton} disabled={saving}>{saving ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : null}{t('personnel.profil.activite.enregistrer')}</button>
      </div>
    </form> : publication.contenu ? <ActivityText content={publication.contenu} /> : null}
    {publication.imageUrl ? <ActivityImage key={publication.imageUrl} src={imgUrl(publication.imageUrl) ?? publication.imageUrl} alt={t('personnel.profil.activite.photoPublication')} /> : null}
    <div className={styles.metrics}>
      <span>{t('personnel.profil.activite.totalJaime', { defaultValue: '{{count}} mentions J’aime', count: publication.nbJaime })}</span>
      <span>{t('personnel.profil.activite.totalCommentaires', { defaultValue: '{{count}} commentaires', count: publication.nbCommentaires })}</span>
    </div>
    <div className={styles.actions}>
      <button type="button" className={styles.action} disabled={liking} onClick={like} aria-pressed={publication.aime}><ThumbsUp aria-hidden="true" fill={publication.aime ? 'currentColor' : 'none'} />{t('personnel.profil.activite.jaime')}</button>
      <button type="button" className={styles.action} onClick={() => setComments(!comments)} aria-expanded={comments} aria-controls={`commentaires-${publication.id}`}><MessageCircle aria-hidden="true" />{t('personnel.profil.activite.commenter')}</button>
      <button type="button" className={styles.action} onClick={() => void share()}><Share2 aria-hidden="true" />{t('personnel.profil.activite.partager')}</button>
    </div>
    {comments ? <ActivityComments personnelId={personnelId} publicationId={publication.id} identity={identity} authenticated={authenticated} loginHref={loginHref} count={publication.nbCommentaires} revision={revision} onChanged={onChanged} onCount={onCount} /> : null}
  </article>
}
