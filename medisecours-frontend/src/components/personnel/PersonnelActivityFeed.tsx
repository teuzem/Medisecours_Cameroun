'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import useSWRInfinite from 'swr/infinite'
import {
  AlertCircle,
  ImagePlus,
  LoaderCircle,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Radio,
  RefreshCw,
  Send,
  Share2,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { usePhotoSrc } from '@/hooks/usePhotoSrc'
import { imgUrl } from '@/lib/config'
import type {
  CommentairesPage,
  PersonnelPublication,
  PublicationAuteur,
  PublicationCommentaire,
  PublicationsPage,
} from '@/lib/personnelActivity'
import { useToast } from '@/components/ui/Toast'

type LikeState = { aime: boolean; nbJaime: number }

function ActivityAvatar({
  nom,
  photo,
  size = 'h-10 w-10',
}: {
  nom?: string | null
  photo?: string | null
  size?: string
}) {
  const { src, onError } = usePhotoSrc(photo)
  const initial = (nom || 'U').trim().charAt(0).toUpperCase() || 'U'

  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#E7F7F0] font-bold text-[#14735A] ${size}`}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- photo distante ou média téléversé
        <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" onError={onError} />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </span>
  )
}

function auteurNom(auteur: PublicationAuteur | null, fallback: string): string {
  if (!auteur) return fallback
  return `${auteur.prenom ?? ''} ${auteur.nom ?? ''}`.replace(/\s+/g, ' ').trim() || fallback
}

function auteurRole(
  auteur: PublicationAuteur | null,
  t: (key: string) => string,
): string {
  if (!auteur) return ''
  if (auteur.fonction) return auteur.fonction
  if (auteur.type === 'personnel' && auteur.typePersonnel) {
    return t(`personnel.annuaire.types.${auteur.typePersonnel}`)
  }

  return t(`personnel.profil.activite.roles.${auteur.type}`)
}

function relativeTime(
  value: string,
  language: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000))
  if (seconds < 60) return t('personnel.profil.activite.maintenant')
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return t('personnel.profil.activite.ilYaMinutes', { count: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('personnel.profil.activite.ilYaHeures', { count: hours })
  const days = Math.floor(hours / 24)
  if (days === 1) return t('personnel.profil.activite.hier')
  if (days < 7) return t('personnel.profil.activite.ilYaJours', { count: days })

  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

async function fetchPublications(url: string): Promise<PublicationsPage> {
  const response = await api.get(url)
  return {
    items: Array.isArray(response.data?.items) ? (response.data.items as PersonnelPublication[]) : [],
    total: Number(response.data?.total ?? 0),
    page: Number(response.data?.page ?? 1),
    limit: Number(response.data?.limit ?? 8),
  }
}

function errorMessage(error: any, fallback: string): string {
  const detail = error?.response?.data?.detail || error?.response?.data?.error
  return typeof detail === 'string' && detail.trim() !== '' ? detail : fallback
}

export default function PersonnelActivityFeed({
  personnelId,
  personnelName,
  personnelRole,
  personnelPhoto,
  canPublish,
}: {
  personnelId: string
  personnelName: string
  personnelRole: string
  personnelPhoto: string | null
  canPublish: boolean
}) {
  const { t, i18n } = useTranslation()
  const { user, isAuthenticated } = useAuth()
  const toast = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const getKey = (pageIndex: number, previousPage: PublicationsPage | null) => {
    if (previousPage && previousPage.items.length === 0) return null
    return `/api/personnels-publics/${personnelId}/publications?page=${pageIndex + 1}&limit=8`
  }

  const {
    data,
    size,
    setSize,
    isLoading,
    isValidating,
    error,
    mutate,
  } = useSWRInfinite<PublicationsPage>(getKey, fetchPublications, {
    revalidateFirstPage: true,
    keepPreviousData: true,
    revalidateOnFocus: true,
    refreshInterval: 20000,
  })

  const pages = data ?? []
  const publications = useMemo(() => pages.flatMap((page) => page.items), [pages])
  const total = pages[0]?.total ?? 0
  const hasMore = publications.length < total

  const [contenu, setContenu] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const imagePreview = useMemo(() => (imageFile ? URL.createObjectURL(imageFile) : null), [imageFile])
  const [composerError, setComposerError] = useState('')
  const [sending, setSending] = useState(false)
  const [menuOuvert, setMenuOuvert] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editContenu, setEditContenu] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [likeOverrides, setLikeOverrides] = useState<Record<number, LikeState>>({})
  const [commentsOuverts, setCommentsOuverts] = useState<Record<number, boolean>>({})
  const [commentsComplets, setCommentsComplets] = useState<Record<number, PublicationCommentaire[]>>({})
  const [commentsChargement, setCommentsChargement] = useState<number | null>(null)
  const [commentDrafts, setCommentDrafts] = useState<Record<number, string>>({})
  const [commentSending, setCommentSending] = useState<number | null>(null)

  useEffect(() => {
    if (!imagePreview) return
    return () => URL.revokeObjectURL(imagePreview)
  }, [imagePreview])

  useEffect(() => {
    if (menuOuvert === null) return
    const close = () => setMenuOuvert(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [menuOuvert])

  const loginHref = `/login?from=${encodeURIComponent(`/personnel/${personnelId}#activite`)}`

  const choisirImage = (file: File | null) => {
    setComposerError('')
    if (!file) {
      setImageFile(null)
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setComposerError(t('personnel.profil.activite.imageFormat'))
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      setComposerError(t('personnel.profil.activite.imageTaille'))
      return
    }
    setImageFile(file)
  }

  const publier = async (event: React.FormEvent) => {
    event.preventDefault()
    const texte = contenu.trim()
    if (!texte && !imageFile) {
      setComposerError(t('personnel.profil.activite.contenuVide'))
      return
    }
    if (texte.length > 0 && texte.length < 3) {
      setComposerError(t('personnel.profil.activite.contenuCourt'))
      return
    }

    setSending(true)
    setComposerError('')
    try {
      if (imageFile) {
        const form = new FormData()
        form.append('contenu', texte)
        form.append('image', imageFile)
        await api.post(`/api/personnels-publics/${personnelId}/publications/image`, form)
      } else {
        await api.post(`/api/personnels-publics/${personnelId}/publications`, { contenu: texte })
      }
      setContenu('')
      setImageFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      await mutate()
      toast.success(t('personnel.profil.activite.publicationPubliee'))
    } catch (err) {
      setComposerError(errorMessage(err, t('personnel.profil.activite.impossible')))
    } finally {
      setSending(false)
    }
  }

  const aimer = async (publication: PersonnelPublication) => {
    if (!isAuthenticated) {
      toast.error(t('personnel.profil.activite.connectezPourInteragir'))
      return
    }
    const actuel = likeOverrides[publication.id] ?? {
      aime: publication.aime,
      nbJaime: publication.nbJaime,
    }
    const souhaite = !actuel.aime
    setLikeOverrides((current) => ({
      ...current,
      [publication.id]: {
        aime: souhaite,
        nbJaime: Math.max(0, actuel.nbJaime + (souhaite ? 1 : -1)),
      },
    }))

    try {
      const response = await api.post(`/api/publications/${publication.id}/jaime`, { aime: souhaite })
      setLikeOverrides((current) => ({
        ...current,
        [publication.id]: {
          aime: Boolean(response.data?.aime),
          nbJaime: Number(response.data?.nbJaime ?? 0),
        },
      }))
    } catch (err) {
      setLikeOverrides((current) => ({ ...current, [publication.id]: actuel }))
      toast.error(errorMessage(err, t('personnel.profil.activite.impossible')))
    }
  }

  const chargerCommentaires = async (publication: PersonnelPublication) => {
    if (commentsComplets[publication.id]) {
      setCommentsOuverts((current) => ({ ...current, [publication.id]: !current[publication.id] }))
      return
    }
    setCommentsChargement(publication.id)
    try {
      const response = await api.get(`/api/publications/${publication.id}/commentaires?limit=100`)
      const payload = response.data as CommentairesPage
      setCommentsComplets((current) => ({
        ...current,
        [publication.id]: Array.isArray(payload.items) ? payload.items : [],
      }))
      setCommentsOuverts((current) => ({ ...current, [publication.id]: true }))
    } catch (err) {
      toast.error(errorMessage(err, t('personnel.profil.activite.impossible')))
    } finally {
      setCommentsChargement(null)
    }
  }

  const commenter = async (publication: PersonnelPublication) => {
    if (!isAuthenticated) {
      toast.error(t('personnel.profil.activite.connectezPourInteragir'))
      return
    }
    const texte = (commentDrafts[publication.id] ?? '').trim()
    if (!texte) return
    if (texte.length > 1000) {
      toast.error(t('personnel.profil.activite.commentaireTropLong'))
      return
    }

    setCommentSending(publication.id)
    try {
      const response = await api.post(`/api/publications/${publication.id}/commentaires`, { contenu: texte })
      const commentaire = response.data as PublicationCommentaire
      setCommentDrafts((current) => ({ ...current, [publication.id]: '' }))
      setCommentsComplets((current) => {
        const loaded = current[publication.id]
        return loaded ? { ...current, [publication.id]: [...loaded, commentaire] } : current
      })
      setCommentsOuverts((current) => ({ ...current, [publication.id]: true }))
      await mutate()
      toast.success(t('personnel.profil.activite.commentairePublie'))
    } catch (err) {
      toast.error(errorMessage(err, t('personnel.profil.activite.impossible')))
    } finally {
      setCommentSending(null)
    }
  }

  const supprimerCommentaire = async (publicationId: number, commentaire: PublicationCommentaire) => {
    if (!window.confirm(t('personnel.profil.activite.supprimerCommentaireConfirmation'))) return
    try {
      await api.delete(`/api/publication-commentaires/${commentaire.id}`)
      setCommentsComplets((current) => {
        const loaded = current[publicationId]
        return loaded
          ? { ...current, [publicationId]: loaded.filter((item) => item.id !== commentaire.id) }
          : current
      })
      await mutate()
      toast.success(t('personnel.profil.activite.commentaireSupprime'))
    } catch (err) {
      toast.error(errorMessage(err, t('personnel.profil.activite.impossible')))
    }
  }

  const enregistrerModification = async (publication: PersonnelPublication) => {
    const texte = editContenu.trim()
    if (texte.length < 3) {
      toast.error(t('personnel.profil.activite.contenuCourt'))
      return
    }
    setSavingEdit(true)
    try {
      await api.patch(`/api/publications/${publication.id}`, { contenu: texte })
      setEditingId(null)
      setEditContenu('')
      await mutate()
      toast.success(t('personnel.profil.activite.publicationModifiee'))
    } catch (err) {
      toast.error(errorMessage(err, t('personnel.profil.activite.impossible')))
    } finally {
      setSavingEdit(false)
    }
  }

  const supprimerPublication = async (publication: PersonnelPublication) => {
    if (!window.confirm(t('personnel.profil.activite.supprimerConfirmation'))) return
    try {
      await api.delete(`/api/publications/${publication.id}`)
      setMenuOuvert(null)
      await mutate()
      toast.success(t('personnel.profil.activite.publicationSupprimee'))
    } catch (err) {
      toast.error(errorMessage(err, t('personnel.profil.activite.impossible')))
    }
  }

  const partager = async (publication: PersonnelPublication) => {
    const url = `${window.location.origin}/personnel/${personnelId}#publication-${publication.id}`
    try {
      if (navigator.share) {
        await navigator.share({ title: personnelName, text: publication.contenu.slice(0, 180), url })
      } else {
        await navigator.clipboard.writeText(url)
        toast.success(t('personnel.profil.activite.lienCopie'))
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        toast.error(t('personnel.profil.activite.partageIndisponible'))
      }
    }
  }

  const renderCommentaire = (publication: PersonnelPublication, commentaire: PublicationCommentaire) => {
    const nom = auteurNom(commentaire.auteur, t('personnel.profil.activite.utilisateur'))
    return (
      <div key={commentaire.id} className="flex min-w-0 items-start gap-2.5">
        <ActivityAvatar nom={nom} photo={commentaire.auteur?.photoProfil} size="h-8 w-8 text-[11px]" />
        <div className="min-w-0 flex-1 rounded-xl bg-[#F5F7F9] px-3 py-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <p className="text-[12px] font-semibold text-[#142B44]">{nom}</p>
            <p className="text-[10px] text-[#8A97A8]">
              {auteurRole(commentaire.auteur, t)}
              {commentaire.auteur?.etablissement ? ` · ${commentaire.auteur.etablissement}` : ''}
            </p>
            <time dateTime={commentaire.createdAt} className="ml-auto text-[10px] text-[#98A3B1]">
              {relativeTime(commentaire.createdAt, i18n.language, t)}
            </time>
            {commentaire.peutSupprimer ? (
              <button
                type="button"
                onClick={() => void supprimerCommentaire(publication.id, commentaire)}
                className="grid h-6 w-6 place-items-center rounded-md text-[#98A3B1] transition hover:bg-white hover:text-red-600"
                aria-label={t('personnel.profil.activite.supprimerCommentaire')}
                title={t('personnel.profil.activite.supprimerCommentaire')}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-5 text-[#42556C]">
            {commentaire.contenu}
          </p>
        </div>
      </div>
    )
  }

  return (
    <section
      id="activite"
      className="scroll-mt-36 overflow-hidden rounded-2xl border border-[#E1DCD0] bg-white"
      aria-labelledby="activite-titre"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF1F4] px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id="activite-titre" className="font-display text-lg font-bold text-[#0F2C52]">
            {t('personnel.profil.activiteTitre')}
          </h2>
          <p className="mt-1 text-[11px] leading-5 text-[#8793A3]">
            {t('personnel.profil.activiteSousTitre')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isValidating && !isLoading ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#98A3B1]" aria-hidden="true" />
          ) : null}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7F0] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.04em] text-[#14735A]">
            <Radio className="h-3 w-3 animate-pulse" aria-hidden="true" />
            {t('personnel.profil.activite.enDirect')}
          </span>
        </div>
      </header>

      {canPublish ? (
        <form onSubmit={publier} className="border-b border-[#EEF1F4] px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <ActivityAvatar nom={personnelName} photo={personnelPhoto} />
            <div className="min-w-0 flex-1">
              <label htmlFor="publication-contenu" className="sr-only">
                {t('personnel.profil.activite.composerLabel')}
              </label>
              <textarea
                id="publication-contenu"
                value={contenu}
                onChange={(event) => setContenu(event.target.value)}
                rows={3}
                maxLength={3000}
                placeholder={t('personnel.profil.activite.composerPlaceholder')}
                className="w-full resize-y rounded-xl border border-[#DDE3EA] bg-[#FBFCFD] px-3.5 py-3 text-[13px] leading-6 text-[#142B44] outline-none transition placeholder:text-[#A2ACB8] focus:border-[#1E3A5F] focus:bg-white focus:ring-4 focus:ring-[#1E3A5F]/8"
              />
              {imagePreview ? (
                <div className="relative mt-2 overflow-hidden rounded-xl border border-[#DDE3EA] bg-[#0B1A33]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local avant envoi */}
                  <img src={imagePreview} alt={t('personnel.profil.activite.apercuPhoto')} className="block max-h-80 w-full object-contain" />
                  <button
                    type="button"
                    onClick={() => {
                      setImageFile(null)
                      if (fileInputRef.current) fileInputRef.current.value = ''
                    }}
                    className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-[#0B1A33]/80 text-white transition hover:bg-[#0B1A33]"
                    aria-label={t('personnel.profil.activite.retirerPhoto')}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
              {composerError ? (
                <p role="alert" className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-red-600">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {composerError}
                </p>
              ) : null}
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(event) => choisirImage(event.target.files?.[0] ?? null)}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold text-[#5D6C80] transition hover:bg-[#F1F4F7] hover:text-[#1E3A5F]"
                >
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.profil.activite.ajouterPhoto')}
                </button>
                <span className="ml-auto text-[10px] tabular-nums text-[#A2ACB8]">{contenu.length}/3000</span>
                <button
                  type="submit"
                  disabled={sending || (contenu.trim().length === 0 && !imageFile)}
                  className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[#1E3A5F] px-4 text-xs font-semibold text-white transition hover:bg-[#142B44] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
                  {sending ? t('personnel.profil.activite.publicationEnCours') : t('personnel.profil.activite.publier')}
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : null}

      <div className="px-5 sm:px-6">
        {isLoading ? (
          <div className="space-y-4 py-6" aria-label={t('personnel.profil.activite.chargement')}>
            {[0, 1].map((index) => (
              <div key={index} className="animate-pulse rounded-xl border border-[#EEF1F4] p-4">
                <div className="flex gap-3">
                  <span className="h-10 w-10 rounded-full bg-[#EEF1F4]" />
                  <div className="flex-1 space-y-2">
                    <span className="block h-3 w-40 rounded bg-[#EEF1F4]" />
                    <span className="block h-2.5 w-28 rounded bg-[#F3F5F7]" />
                  </div>
                </div>
                <span className="mt-4 block h-3 w-full rounded bg-[#F3F5F7]" />
                <span className="mt-2 block h-3 w-4/5 rounded bg-[#F3F5F7]" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="py-10 text-center">
            <AlertCircle className="mx-auto h-6 w-6 text-[#B3BCC8]" aria-hidden="true" />
            <p className="mt-3 text-[13px] font-semibold text-[#4B5B71]">{t('personnel.profil.activite.erreur')}</p>
            <button
              type="button"
              onClick={() => void mutate()}
              className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-full border border-[#D6D0C3] px-4 text-xs font-semibold text-[#1E3A5F] transition hover:bg-[#F7F9FB]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('personnel.profil.activite.reessayer')}
            </button>
          </div>
        ) : publications.length === 0 ? (
          <div className="py-12 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#F1F4F7] text-[#7C8A9C]">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-[13px] font-semibold text-[#4B5B71]">{t('personnel.profil.activite.videTitre')}</p>
            <p className="mx-auto mt-1 max-w-sm text-[11px] leading-5 text-[#8793A3]">
              {canPublish ? t('personnel.profil.activite.videProprietaire') : t('personnel.profil.activite.videTexte')}
            </p>
          </div>
        ) : (
          <div>
            {publications.map((publication) => {
              const nom = auteurNom(publication.auteur, personnelName)
              const role = auteurRole(publication.auteur, t)
              const like = likeOverrides[publication.id] ?? {
                aime: publication.aime,
                nbJaime: publication.nbJaime,
              }
              const ouvert = Boolean(commentsOuverts[publication.id])
              const commentaires = commentsComplets[publication.id] ?? publication.commentaires
              const enModification = editingId === publication.id
              const modifie = new Date(publication.updatedAt).getTime() - new Date(publication.createdAt).getTime() > 1000

              return (
                <article
                  key={publication.id}
                  id={`publication-${publication.id}`}
                  className="scroll-mt-36 border-b border-[#EEF1F4] py-5 last:border-b-0"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <ActivityAvatar nom={nom} photo={publication.auteur?.photoProfil} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <p className="text-[13px] font-bold text-[#142B44]">{nom}</p>
                        {role ? (
                          <p className="min-w-0 truncate text-[11px] text-[#5D6C80]">
                            {role}
                            {publication.auteur?.etablissement ? ` · ${publication.auteur.etablissement}` : ''}
                          </p>
                        ) : null}
                        <time dateTime={publication.createdAt} className="ml-auto text-[10px] text-[#98A3B1]">
                          {relativeTime(publication.createdAt, i18n.language, t)}
                          {modifie ? ` · ${t('personnel.profil.activite.modifiee')}` : ''}
                        </time>
                      </div>
                    </div>

                    {publication.peutModifier || publication.peutSupprimer ? (
                      <div className="relative shrink-0" onClick={(event) => event.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setMenuOuvert((current) => (current === publication.id ? null : publication.id))}
                          className="grid h-8 w-8 place-items-center rounded-full text-[#8A97A8] transition hover:bg-[#F1F4F7] hover:text-[#1E3A5F]"
                          aria-label={t('personnel.profil.activite.menu')}
                          aria-expanded={menuOuvert === publication.id}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>
                        {menuOuvert === publication.id ? (
                          <div
                            className="absolute right-0 top-9 z-20 w-52 overflow-hidden rounded-xl border border-[#E1DCD0] bg-white py-1 shadow-[0_18px_40px_-20px_rgba(15,35,58,0.45)]"
                            role="menu"
                          >
                            {publication.peutModifier ? (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuOuvert(null)
                                  setEditingId(publication.id)
                                  setEditContenu(publication.contenu)
                                }}
                                className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-[12px] font-medium text-[#42556C] transition hover:bg-[#F7F9FB]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('personnel.profil.activite.modifier')}
                              </button>
                            ) : null}
                            {publication.peutSupprimer ? (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => void supprimerPublication(publication)}
                                className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-[12px] font-medium text-red-600 transition hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('personnel.profil.activite.supprimer')}
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {enModification ? (
                    <div className="mt-3">
                      <textarea
                        value={editContenu}
                        onChange={(event) => setEditContenu(event.target.value)}
                        rows={4}
                        maxLength={3000}
                        className="w-full resize-y rounded-xl border border-[#DDE3EA] bg-white px-3.5 py-3 text-[13px] leading-6 text-[#142B44] outline-none transition focus:border-[#1E3A5F] focus:ring-4 focus:ring-[#1E3A5F]/8"
                      />
                      <div className="mt-2 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null)
                            setEditContenu('')
                          }}
                          className="min-h-8 rounded-lg px-3 text-[11px] font-semibold text-[#5D6C80] transition hover:bg-[#F1F4F7]"
                        >
                          {t('personnel.profil.activite.annuler')}
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void enregistrerModification(publication)}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 text-[11px] font-semibold text-white transition hover:bg-[#142B44] disabled:opacity-60"
                        >
                          {savingEdit ? <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
                          {t('personnel.profil.activite.enregistrer')}
                        </button>
                      </div>
                    </div>
                  ) : publication.contenu ? (
                    <p className="mt-3 whitespace-pre-wrap break-words text-[13.5px] leading-6 text-[#2F435A]">
                      {publication.contenu}
                    </p>
                  ) : null}

                  {publication.imageUrl ? (
                    <div className="mt-3 overflow-hidden rounded-xl border border-[#E6EAF0] bg-[#0B1A33]">
                      {/* eslint-disable-next-line @next/next/no-img-element -- média téléversé servi par l'API */}
                      <img
                        src={imgUrl(publication.imageUrl) ?? publication.imageUrl}
                        alt={t('personnel.profil.activite.photoPublication')}
                        loading="lazy"
                        className="block max-h-[520px] w-full object-contain"
                      />
                    </div>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#EEF1F4] pt-3">
                    <button
                      type="button"
                      onClick={() => void aimer(publication)}
                      aria-pressed={like.aime}
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold transition ${
                        like.aime ? 'text-[#1E3A5F]' : 'text-[#6B7C93] hover:text-[#1E3A5F]'
                      }`}
                    >
                      <ThumbsUp className={`h-4 w-4 ${like.aime ? 'fill-current' : ''}`} aria-hidden="true" />
                      {t('personnel.profil.activite.jaime')}
                      {like.nbJaime > 0 ? (
                        <span className={`inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 text-[10px] tabular-nums ${
                          like.aime ? 'bg-[#1E3A5F] text-white' : 'bg-[#F1F4F7] text-[#5D6C80]'
                        }`}>
                          {like.nbJaime}
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => void chargerCommentaires(publication)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#6B7C93] transition hover:text-[#1E3A5F]"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      {t('personnel.profil.activite.commenter')}
                      {publication.nbCommentaires > 0 ? (
                        <span className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#F1F4F7] px-1.5 text-[10px] tabular-nums text-[#5D6C80]">
                          {publication.nbCommentaires}
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => void partager(publication)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#6B7C93] transition hover:text-[#1E3A5F]"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      {t('personnel.profil.activite.partager')}
                    </button>
                  </div>

                  {publication.nbCommentaires > 0 && !ouvert ? (
                    <button
                      type="button"
                      onClick={() => void chargerCommentaires(publication)}
                      className="mt-2 text-[11px] font-semibold text-[#5D6C80] transition hover:text-[#1E3A5F]"
                    >
                      {commentsChargement === publication.id
                        ? t('personnel.profil.activite.chargementCommentaires')
                        : t('personnel.profil.activite.voirCommentaires', { count: publication.nbCommentaires })}
                    </button>
                  ) : null}

                  {ouvert ? (
                    <div className="mt-3 space-y-2.5">
                      {commentsChargement === publication.id ? (
                        <p className="flex items-center gap-2 text-[11px] text-[#8A97A8]">
                          <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          {t('personnel.profil.activite.chargementCommentaires')}
                        </p>
                      ) : commentaires.length === 0 ? (
                        <p className="text-[11px] text-[#8A97A8]">{t('personnel.profil.activite.aucunCommentaire')}</p>
                      ) : (
                        commentaires.map((commentaire) => renderCommentaire(publication, commentaire))
                      )}

                      {isAuthenticated ? (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault()
                            void commenter(publication)
                          }}
                          className="flex items-end gap-2 pt-1"
                        >
                          <label htmlFor={`commentaire-${publication.id}`} className="sr-only">
                            {t('personnel.profil.activite.commenterPlaceholder')}
                          </label>
                          <textarea
                            id={`commentaire-${publication.id}`}
                            value={commentDrafts[publication.id] ?? ''}
                            onChange={(event) => setCommentDrafts((current) => ({ ...current, [publication.id]: event.target.value }))}
                            rows={1}
                            maxLength={1000}
                            placeholder={t('personnel.profil.activite.commenterPlaceholder')}
                            className="min-h-9 min-w-0 flex-1 resize-y rounded-xl border border-[#DDE3EA] bg-[#FBFCFD] px-3 py-2 text-[12px] leading-5 text-[#142B44] outline-none transition placeholder:text-[#A2ACB8] focus:border-[#1E3A5F] focus:bg-white focus:ring-4 focus:ring-[#1E3A5F]/8"
                          />
                          <button
                            type="submit"
                            disabled={commentSending === publication.id || (commentDrafts[publication.id] ?? '').trim() === ''}
                            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#1E3A5F] px-3 text-[11px] font-semibold text-white transition hover:bg-[#142B44] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {commentSending === publication.id ? (
                              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {t('personnel.profil.activite.envoyer')}
                          </button>
                        </form>
                      ) : (
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#7B889A]">
                          {t('personnel.profil.activite.connectezPourInteragir')}
                          <Link href={loginHref} className="font-semibold text-[#1E3A5F] underline-offset-2 hover:underline">
                            {t('personnel.profil.activite.seConnecter')}
                          </Link>
                        </p>
                      )}
                    </div>
                  ) : null}
                </article>
              )
            })}

            {hasMore ? (
              <div className="border-t border-[#EEF1F4] py-4 text-center">
                <button
                  type="button"
                  onClick={() => void setSize(size + 1)}
                  disabled={isValidating}
                  className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[#D6D0C3] px-4 text-xs font-semibold text-[#1E3A5F] transition hover:bg-[#F7F9FB] disabled:opacity-60"
                >
                  {isValidating ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                  {t('personnel.profil.activite.chargerPlus')}
                </button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  )
}
