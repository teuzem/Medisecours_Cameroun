'use client'

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import useSWRInfinite from 'swr/infinite'
import { CornerDownRight, LoaderCircle, Send, ThumbsUp, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import {
  activityError,
  activityPageKey,
  patchCommentPages,
  uniqueActivityItems,
  withActivityLock,
  type ActivityKey,
  type CommentairesPage,
  type PublicationCommentaire,
} from '@/lib/personnelActivity'
import { ActivityAvatar, ActivityLoadError, ActivityText, formatRelativeTime } from './ActivityPrimitives'
import styles from './PersonnelActivityFeed.module.css'

const fetchComments = async (key: ActivityKey): Promise<CommentairesPage> => (await api.get<CommentairesPage>(key[3])).data

type CommentLikeResponse = { aime: boolean; reaction: PublicationCommentaire['reaction']; nbJaime: number }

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
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const id = useId()
  const locks = useRef(new Set<string>())
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<{ rootId: number; name: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [writeError, setWriteError] = useState('')
  const { data, error, isLoading, isValidating, size, setSize, mutate } = useSWRInfinite<CommentairesPage>(
    (index, previous) => activityPageKey(personnelId, identity, index, previous, publicationId),
    fetchComments,
    { keepPreviousData: false, revalidateAll: true, revalidateOnMount: true, refreshInterval: 30000 },
  )
  const comments = uniqueActivityItems(data?.flatMap((page) => page.items) ?? [])
  const serverTotal = data?.[0]?.total
  const total = serverTotal ?? count
  const last = data?.[data.length - 1]
  const hasMore = Boolean(last?.items.length && last.page * last.limit < total)
  const refresh = useCallback(() => { void mutate().catch(() => undefined) }, [mutate])
  const knownIds = new Set(comments.map((comment) => comment.id))
  const roots = comments.filter((comment) => comment.parentId === null || !knownIds.has(comment.parentId))
  const repliesOf = (rootId: number) => comments.filter((comment) => comment.parentId === rootId && comment.id !== rootId)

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
        await api.post(`/api/publications/${publicationId}/commentaires`, {
          contenu,
          ...(replyTo ? { parentId: replyTo.rootId } : {}),
        })
      } catch (err) {
        setWriteError(activityError(err, t('personnel.profil.activite.impossible')))
        return
      } finally {
        setSending(false)
      }
      setDraft('')
      setReplyTo(null)
      toast.success(t(replyTo ? 'personnel.profil.activite.reponsePubliee' : 'personnel.profil.activite.commentairePublie'))
      refresh()
      onChanged()
    })
  }

  function startReply(root: PublicationCommentaire, name: string) {
    setReplyTo({ rootId: root.id, name })
    setWriteError('')
  }

  function toggleLike(comment: PublicationCommentaire) {
    if (!authenticated) return
    void withActivityLock(locks.current, `like-${comment.id}`, async () => {
      const next = !comment.aime
      const optimistic = {
        aime: next,
        reaction: next ? ('like' as const) : null,
        nbJaime: Math.max(0, comment.nbJaime + (next ? 1 : -1)),
      }
      void mutate((pages) => patchCommentPages(pages, comment.id, optimistic), { revalidate: false })
      try {
        const { data: result } = next
          ? await api.post<CommentLikeResponse>(`/api/publication-commentaires/${comment.id}/jaime`, { reaction: 'like' })
          : await api.delete<CommentLikeResponse>(`/api/publication-commentaires/${comment.id}/jaime`)
        void mutate((pages) => patchCommentPages(pages, comment.id, result), { revalidate: false })
      } catch (err) {
        void mutate((pages) => patchCommentPages(pages, comment.id, {
          aime: comment.aime,
          reaction: comment.reaction,
          nbJaime: comment.nbJaime,
        }), { revalidate: false })
        toast.error(activityError(err, t('personnel.profil.activite.impossible')))
      }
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
      void mutate((pages) => pages?.map((page) => ({
        ...page,
        total: Math.max(0, page.total - 1),
        items: page.items.filter((item) => item.id !== commentId && item.parentId !== commentId),
      })), { revalidate: false }).then(() => { refresh(); onChanged() }).catch(() => { refresh(); onChanged() })
    })
  }

  function loadMore() {
    void withActivityLock(locks.current, 'pages', async () => {
      try { await setSize(size + 1) } catch { /* SWR exposes the error without discarding earlier pages. */ }
    })
  }

  function CommentRow({ comment, isReply = false }: { comment: PublicationCommentaire; isReply?: boolean }) {
    const nom = comment.auteur
      ? `${comment.auteur.prenom ?? ''} ${comment.auteur.nom ?? ''}`.replace(/\s+/g, ' ').trim()
      : t('personnel.profil.activite.utilisateur')
    const time = formatRelativeTime(comment.createdAt, i18n.language, t)

    return (
      <div className={styles.commentRow}>
        <ActivityAvatar nom={nom} photo={comment.auteur?.photoProfil} />
        <div className={styles.grow}>
          <div className={styles.commentBubble}>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <strong className="text-[13px] font-semibold text-[var(--act-ink)]">{nom}</strong>
              {comment.auteur?.fonction ? <span className={styles.meta}>{comment.auteur.fonction}</span> : null}
              <time dateTime={comment.createdAt} className={`${styles.meta} ml-auto`}>{time}</time>
            </div>
            <ActivityText content={comment.contenu} />
          </div>
          <div className={styles.commentTools}>
            {authenticated ? (
              <button type="button" className={`${styles.commentTool} ${comment.aime ? styles.commentToolActive : ''}`}
                aria-pressed={comment.aime} onClick={() => toggleLike(comment)}>
                <ThumbsUp aria-hidden="true" fill={comment.aime ? 'currentColor' : 'none'} />
                {t('personnel.profil.activite.jaime')}
                {comment.nbJaime > 0 ? <span className="tabular-nums">{comment.nbJaime}</span> : null}
              </button>
            ) : comment.nbJaime > 0 ? (
              <span className={styles.commentTool}>
                <ThumbsUp aria-hidden="true" />{comment.nbJaime}
              </span>
            ) : null}
            {authenticated && !isReply ? (
              <button type="button" className={styles.commentTool} onClick={() => startReply(comment, nom)}>
                <CornerDownRight aria-hidden="true" />
                {t('personnel.profil.activite.repondre')}
              </button>
            ) : null}
            {comment.peutSupprimer ? (
              <button type="button" className={styles.commentTool} disabled={deleting !== null}
                aria-label={t('personnel.profil.activite.supprimerCommentaire')} onClick={() => remove(comment.id)}>
                {deleting === comment.id ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                {t('personnel.profil.activite.supprimer')}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  return <section id={`commentaires-${publicationId}`} className={styles.comments} aria-label={t('personnel.profil.activite.commenter')}>
    <div className={styles.commentsHeader}>
      <p className={styles.meta} aria-live="polite">{t('personnel.profil.activite.commentairesAffiches', {
        defaultValue: '{{shown}} sur {{count}} commentaires', shown: comments.length, count: total,
      })}</p>
      {total > 0 ? <span className={styles.savedHint}>{t('personnel.profil.activite.filDeDiscussion')}</span> : null}
    </div>
    {isLoading ? <p role="status" className={styles.meta}>{t('personnel.profil.activite.chargementCommentaires')}</p> : null}
    {error ? <ActivityLoadError retry={refresh} /> : null}
    {!isLoading && !error && comments.length === 0 ? <p className={styles.meta}>{t('personnel.profil.activite.aucunCommentaire')}</p> : null}
    <ol className={styles.commentList}>
      {roots.map((root) => {
        const replies = repliesOf(root.id)
        return (
          <li key={root.id} className={styles.comment}>
            <CommentRow comment={root} />
            {replies.length > 0 ? (
              <ol className={styles.replyList}>
                {replies.map((reply) => (
                  <li key={reply.id}>
                    <CommentRow comment={reply} isReply />
                  </li>
                ))}
              </ol>
            ) : null}
            {replyTo?.rootId === root.id ? (
              <div className={styles.replyForm} aria-live="polite">
                <p className={styles.meta}>{t('personnel.profil.activite.reponseA', { name: replyTo.name })}</p>
                <form onSubmit={submit} className={styles.commentForm} aria-busy={sending}>
                  <label htmlFor={`${id}-reply-${root.id}`} className={styles.fieldLabel}>{t('personnel.profil.activite.repondre')}</label>
                  <textarea id={`${id}-reply-${root.id}`} value={draft} disabled={sending} rows={2} maxLength={1000}
                    className={styles.textarea} aria-invalid={Boolean(writeError)}
                    onChange={(event) => setDraft(event.target.value)} />
                  {writeError ? <p role="alert" className={styles.notice}>{writeError}</p> : null}
                  <div className={styles.composerActions}>
                    <button type="button" className={styles.button} disabled={sending}
                      onClick={() => { setReplyTo(null); setDraft(''); setWriteError('') }}>
                      {t('personnel.profil.activite.annuler')}
                    </button>
                    <button type="submit" className={styles.primaryButton} disabled={sending || !draft.trim()}>
                      {sending ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Send aria-hidden="true" />}
                      {t('personnel.profil.activite.envoyer')}
                    </button>
                  </div>
                </form>
              </div>
            ) : null}
          </li>
        )
      })}
    </ol>
    {hasMore && !error ? <button type="button" className={styles.button} disabled={isValidating} onClick={loadMore}>
      {isValidating ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : null}
      {t('personnel.profil.activite.plusCommentaires', { defaultValue: 'Charger plus de commentaires' })}
    </button> : null}
    {authenticated ? (
      replyTo ? null : (
        <form onSubmit={submit} className={styles.commentForm} aria-busy={sending}>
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
        </form>
      )
    ) : <p className={styles.loginPrompt}>{t('personnel.profil.activite.connectezPourInteragir')} <Link href={loginHref}>{t('personnel.profil.activite.seConnecter')}</Link></p>}
  </section>
}

