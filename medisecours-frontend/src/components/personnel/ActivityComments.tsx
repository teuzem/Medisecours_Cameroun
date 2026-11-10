'use client'

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import useSWRInfinite from 'swr/infinite'
import { LoaderCircle, Send, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import { activityError, activityPageKey, uniqueActivityItems, withActivityLock, type ActivityKey, type CommentairesPage } from '@/lib/personnelActivity'
import { ActivityAuthor, ActivityLoadError, ActivityText } from './ActivityPrimitives'
import styles from './PersonnelActivityFeed.module.css'

const fetchComments = async (key: ActivityKey): Promise<CommentairesPage> => (await api.get<CommentairesPage>(key[3])).data

export default function ActivityComments({ personnelId, publicationId, identity, authenticated, loginHref, count, revision, onChanged, onCount }: {
  personnelId: string
  publicationId: number
  identity: string
  authenticated: boolean
  loginHref: string
  count: number
  revision: number
  onChanged: () => void
  onCount: (id: number, total: number) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const id = useId()
  const locks = useRef(new Set<string>())
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [writeError, setWriteError] = useState('')
  const { data, error, isLoading, isValidating, size, setSize, mutate } = useSWRInfinite<CommentairesPage>(
    (index, previous) => activityPageKey(personnelId, identity, index, previous, publicationId),
    fetchComments,
    { keepPreviousData: false, revalidateAll: true, revalidateOnMount: true, refreshInterval: 20000 },
  )
  const comments = uniqueActivityItems(data?.flatMap((page) => page.items) ?? [])
  const serverTotal = data?.[0]?.total
  const total = serverTotal ?? count
  const last = data?.[data.length - 1]
  const hasMore = Boolean(last?.items.length && last.page * last.limit < total)
  const refresh = useCallback(() => { void mutate().catch(() => undefined) }, [mutate])

  useEffect(() => { refresh() }, [revision, refresh])
  useEffect(() => {
    if (serverTotal !== undefined) onCount(publicationId, serverTotal)
  }, [serverTotal, publicationId, onCount])

  function submit(event: FormEvent) {
    event.preventDefault()
    void withActivityLock(locks.current, 'send', async () => {
      const contenu = draft.trim()
      if (!authenticated || !contenu) return
      if (Array.from(contenu).length > 1000) {
        setWriteError(t('personnel.profil.activite.commentaireTropLong'))
        return
      }
      setSending(true)
      setWriteError('')
      try {
        await api.post(`/api/publications/${publicationId}/commentaires`, { contenu })
      } catch (err) {
        setWriteError(activityError(err, t('personnel.profil.activite.impossible')))
        return
      } finally {
        setSending(false)
      }
      setDraft('')
      toast.success(t('personnel.profil.activite.commentairePublie'))
      refresh()
      onChanged()
    })
  }

  function remove(commentId: number) {
    void withActivityLock(locks.current, 'delete', async () => {
      if (!window.confirm(t('personnel.profil.activite.supprimerCommentaireConfirmation'))) return
      setDeleting(commentId)
      try {
        await api.delete(`/api/publication-commentaires/${commentId}`)
      } catch (err) {
        toast.error(activityError(err, t('personnel.profil.activite.impossible')))
        return
      } finally {
        setDeleting(null)
      }
      toast.success(t('personnel.profil.activite.commentaireSupprime'))
      // Remove only the confirmed deletion, then let paginated server data refill gaps.
      void mutate((pages) => pages?.map((page) => ({ ...page,
        total: Math.max(0, page.total - 1), items: page.items.filter((item) => item.id !== commentId),
      })), { revalidate: false }).then(() => { refresh(); onChanged() }).catch(() => { refresh(); onChanged() })
    })
  }

  function loadMore() {
    void withActivityLock(locks.current, 'pages', async () => {
      try { await setSize(size + 1) } catch { /* SWR exposes the error without discarding earlier pages. */ }
    })
  }

  return <section id={`commentaires-${publicationId}`} className={styles.comments} aria-label={t('personnel.profil.activite.commenter')}>
    <p className={styles.meta} aria-live="polite">{t('personnel.profil.activite.commentairesAffiches', {
      defaultValue: '{{shown}} sur {{count}} commentaires', shown: comments.length, count: total,
    })}</p>
    {isLoading ? <p role="status">{t('personnel.profil.activite.chargementCommentaires')}</p> : null}
    {error ? <ActivityLoadError retry={refresh} /> : null}
    {!isLoading && !error && comments.length === 0 ? <p className={styles.meta}>{t('personnel.profil.activite.aucunCommentaire')}</p> : null}
    <ol className={styles.commentList}>
      {comments.map((comment) => <li key={comment.id} className={styles.comment}>
        <div className={styles.row}>
          <ActivityAuthor auteur={comment.auteur} fallback={t('personnel.profil.activite.utilisateur')} date={comment.createdAt} />
          {comment.peutSupprimer ? <button type="button" className={styles.iconButton} disabled={deleting !== null}
            aria-label={t('personnel.profil.activite.supprimerCommentaire')} onClick={() => remove(comment.id)}>
            {deleting === comment.id ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
          </button> : null}
        </div>
        <ActivityText content={comment.contenu} />
      </li>)}
    </ol>
    {hasMore && !error ? <button type="button" className={styles.button} disabled={isValidating} onClick={loadMore}>
      {isValidating ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : null}
      {t('personnel.profil.activite.plusCommentaires', { defaultValue: 'Charger plus de commentaires' })}
    </button> : null}
    {authenticated ? <form onSubmit={submit} className={styles.commentForm} aria-busy={sending}>
      <label htmlFor={id} className={styles.fieldLabel}>{t('personnel.profil.activite.commenterPlaceholder')}</label>
      <textarea id={id} value={draft} disabled={sending} rows={2} maxLength={1000} className={styles.textarea}
        aria-describedby={`${id}-help${writeError ? ` ${id}-error` : ''}`} aria-invalid={Boolean(writeError)}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }
        }} />
      {writeError ? <p role="alert" id={`${id}-error`} className={styles.notice}>{writeError}</p> : null}
      <div className={styles.composerActions}>
        <p id={`${id}-help`} className={styles.meta}>{t('personnel.profil.activite.raccourciCommentaire', { defaultValue: 'Ctrl / ⌘ + Entrée pour envoyer' })}</p>
        <button type="submit" className={styles.primaryButton} disabled={sending || !draft.trim()}>
          {sending ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Send aria-hidden="true" />}{t('personnel.profil.activite.envoyer')}
        </button>
      </div>
    </form> : <p className={styles.loginPrompt}>{t('personnel.profil.activite.connectezPourInteragir')} <Link href={loginHref}>{t('personnel.profil.activite.seConnecter')}</Link></p>}
  </section>
}
