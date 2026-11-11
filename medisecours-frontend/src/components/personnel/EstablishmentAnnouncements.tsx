'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import { ImagePlus, LoaderCircle, Megaphone, Pencil, Send, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/components/ui/Toast'
import { annonceActive, ANNONCE_CATEGORIES, type AnnonceCategorie, type AnnonceEtablissement, type AnnoncesResponse } from '@/lib/personnelActivity'
import EstablishmentAnnouncementCard from './EstablishmentAnnouncementCard'
import styles from './PersonnelActivityFeed.module.css'

async function fetchAnnonces(url: string): Promise<AnnoncesResponse> {
  const response = await api.get<AnnoncesResponse>(url)
  return {
    items: Array.isArray(response.data?.items) ? response.data.items : [],
    peutGerer: Boolean(response.data?.peutGerer),
  }
}

function localInputToIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function inputFromIso(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

type Draft = {
  titre: string
  contenu: string
  categorie: AnnonceCategorie
  lien: string
  expireAt: string
}

const EMPTY_DRAFT: Draft = { titre: '', contenu: '', categorie: 'information', lien: '', expireAt: '' }

export default function EstablishmentAnnouncements({ centreId, centreNom }: { centreId: number; centreNom: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const { isAuthenticated, mounted } = useAuth()
  const formId = useId()
  const imageInput = useRef<HTMLInputElement>(null)
  const locks = useRef(new Set<string>())
  const [editing, setEditing] = useState<AnnonceEtablissement | 'new' | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const [removeImage, setRemoveImage] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState<number | null>(null)

  const { data, error: loadError, isLoading, mutate } = useSWR<AnnoncesResponse>(
    `/api/etablissements/${centreId}/annonces?limit=30&inclureExpirees=1`,
    fetchAnnonces,
    { revalidateOnFocus: true, refreshInterval: 60000 },
  )

  const items = data?.items ?? []
  const peutGerer = mounted && isAuthenticated && Boolean(data?.peutGerer)
  const activeItems = items.filter((item) => (peutGerer ? true : annonceActive(item)))

  function openNew() {
    if (image) URL.revokeObjectURL(image.url)
    setImage(null)
    setRemoveImage(false)
    setDraft(EMPTY_DRAFT)
    setError('')
    setEditing('new')
  }

  function openEdit(annonce: AnnonceEtablissement) {
    if (image) URL.revokeObjectURL(image.url)
    setImage(null)
    setRemoveImage(false)
    setDraft({
      titre: annonce.titre,
      contenu: annonce.contenu,
      categorie: annonce.categorie,
      lien: annonce.lien ?? '',
      expireAt: inputFromIso(annonce.expireAt),
    })
    setError('')
    setEditing(annonce)
  }

  function closeEditor() {
    if (image) URL.revokeObjectURL(image.url)
    setImage(null)
    setRemoveImage(false)
    setEditing(null)
    setError('')
  }

  function chooseImage(file: File | null) {
    if (image) URL.revokeObjectURL(image.url)
    setImage(null)
    if (imageInput.current) imageInput.current.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError(t('personnel.profil.activite.imageFormat'))
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      setError(t('personnel.profil.activite.imageTaille'))
      return
    }
    setError('')
    setRemoveImage(false)
    setImage({ file, url: URL.createObjectURL(file) })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!editing || locks.current.has('save')) return
    const titre = draft.titre.trim()
    const contenu = draft.contenu.trim()
    if (Array.from(titre).length < 3) {
      setError(t('personnel.profil.annonces.titreCourt', { defaultValue: 'Le titre doit contenir au moins 3 caractères.' }))
      return
    }
    if (Array.from(contenu).length < 3) {
      setError(t('personnel.profil.annonces.contenuCourt', { defaultValue: 'Le message doit contenir au moins 3 caractères.' }))
      return
    }
    locks.current.add('save')
    setSaving(true)
    setError('')
    try {
      const form = new FormData()
      form.append('titre', titre)
      form.append('contenu', contenu)
      form.append('categorie', draft.categorie)
      if (draft.lien.trim()) form.append('lien', draft.lien.trim())
      const expire = localInputToIso(draft.expireAt)
      if (expire) form.append('expireAt', expire)
      if (image) form.append('image', image.file)
      if (removeImage) form.append('supprimerImage', '1')

      if (editing === 'new') {
        await api.post(`/api/etablissements/${centreId}/annonces`, form)
        toast.success(t('personnel.profil.annonces.publiee', { defaultValue: 'Annonce publiée.' }))
      } else {
        await api.post(`/api/annonces/${editing.id}`, form)
        toast.success(t('personnel.profil.annonces.modifiee', { defaultValue: 'Annonce mise à jour.' }))
      }
      closeEditor()
      await mutate()
    } catch (err) {
      const detail = (err as { response?: { data?: { detail?: string; error?: string } } })?.response?.data
      setError(detail?.detail || detail?.error || t('personnel.profil.activite.impossible'))
    } finally {
      locks.current.delete('save')
      setSaving(false)
    }
  }

  async function remove(annonce: AnnonceEtablissement) {
    if (locks.current.has('delete')) return
    if (!window.confirm(t('personnel.profil.annonces.supprimerConfirmation', { defaultValue: 'Supprimer définitivement cette annonce ?' }))) return
    locks.current.add('delete')
    setDeleting(annonce.id)
    try {
      await api.delete(`/api/annonces/${annonce.id}`)
      toast.success(t('personnel.profil.annonces.supprimee', { defaultValue: 'Annonce supprimée.' }))
      await mutate()
    } catch (err) {
      const detail = (err as { response?: { data?: { detail?: string; error?: string } } })?.response?.data
      toast.error(detail?.detail || detail?.error || t('personnel.profil.activite.impossible'))
    } finally {
      locks.current.delete('delete')
      setDeleting(null)
    }
  }

  return (
    <section id="annonces" className={styles.annoncesSection}>
      <header className={styles.annoncesHeader}>
        <div>
          <h2 className={styles.headerTitle}>
            <span className={styles.headerIcon}><Megaphone aria-hidden="true" /></span>
            {t('personnel.profil.annonces.titre', { defaultValue: 'Annonces de l’établissement' })}
          </h2>
          <p className={styles.headerIntro}>
            {t('personnel.profil.annonces.intro', {
              defaultValue: 'Offres d’emploi, campagnes sanitaires, communiqués et informations pratiques publiés par {{nom}}.',
              nom: centreNom,
            })}
          </p>
        </div>
        {peutGerer && editing === null ? (
          <button type="button" className={styles.primaryButton} onClick={openNew}>
            <Megaphone aria-hidden="true" />
            {t('personnel.profil.annonces.nouvelle', { defaultValue: 'Nouvelle annonce' })}
          </button>
        ) : null}
      </header>

      {peutGerer && editing !== null ? (
        <form onSubmit={submit} className={`${styles.card} ${styles.composer}`} aria-busy={saving}>
          <div className="flex items-start justify-between gap-3">
            <h3 className={styles.shareTitle}>
              {editing === 'new'
                ? t('personnel.profil.annonces.nouvelle', { defaultValue: 'Nouvelle annonce' })
                : t('personnel.profil.annonces.modifier', { defaultValue: 'Modifier l’annonce' })}
            </h3>
            <button type="button" className={styles.iconButton} onClick={closeEditor} aria-label={t('personnel.profil.activite.fermer')}>
              <X aria-hidden="true" />
            </button>
          </div>
          <div className={styles.metaEditor}>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.annonces.titreChamp', { defaultValue: 'Titre' })}</span>
              <input className={styles.metaInput} value={draft.titre} maxLength={160} disabled={saving}
                onChange={(event) => setDraft((current) => ({ ...current, titre: event.target.value }))} />
            </label>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.annonces.categorie', { defaultValue: 'Catégorie' })}</span>
              <select className={styles.metaInput} value={draft.categorie} disabled={saving}
                onChange={(event) => setDraft((current) => ({ ...current, categorie: event.target.value as AnnonceCategorie }))}>
                {ANNONCE_CATEGORIES.map((categorie) => (
                  <option key={categorie} value={categorie}>
                    {t(`personnel.profil.activite.annonceCategories.${categorie}`, { defaultValue: categorie })}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.annonces.message', { defaultValue: 'Message' })}</span>
              <textarea id={formId} className={styles.textarea} rows={5} maxLength={2000} value={draft.contenu} disabled={saving}
                onChange={(event) => setDraft((current) => ({ ...current, contenu: event.target.value }))} />
            </label>
            <div className={styles.metaGrid}>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.annonces.lien', { defaultValue: 'Lien (facultatif)' })}</span>
                <input className={styles.metaInput} value={draft.lien} maxLength={500} inputMode="url" disabled={saving} placeholder="https://"
                  onChange={(event) => setDraft((current) => ({ ...current, lien: event.target.value }))} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.annonces.expiration', { defaultValue: 'Fin d’affichage (facultative)' })}</span>
                <input type="datetime-local" className={styles.metaInput} value={draft.expireAt} disabled={saving}
                  onChange={(event) => setDraft((current) => ({ ...current, expireAt: event.target.value }))} />
              </label>
            </div>
          </div>

          {image ? (
            <div className={styles.preview}>
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the selected file */}
              <img src={image.url} alt="" className="w-full rounded-xl" />
              <button type="button" className={`${styles.button} ${styles.removeImage}`} disabled={saving}
                aria-label={t('personnel.profil.activite.retirerPhoto')}
                onClick={() => {
                  if (image) URL.revokeObjectURL(image.url)
                  setImage(null)
                  if (imageInput.current) imageInput.current.value = ''
                }}>
                <X aria-hidden="true" />
              </button>
            </div>
          ) : editing !== 'new' && editing.imageUrl && !removeImage ? (
            <div className={styles.notice}>
              <p>{t('personnel.profil.annonces.imageActuelle', { defaultValue: 'Une image est jointe à cette annonce.' })}</p>
              <button type="button" className={styles.button} onClick={() => setRemoveImage(true)}>
                <Trash2 aria-hidden="true" />{t('personnel.profil.annonces.retirerImage', { defaultValue: 'Retirer l’image' })}
              </button>
            </div>
          ) : null}

          {error ? <p role="alert" className={styles.notice}>{error}</p> : null}
          <div className={styles.composerActions}>
            <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={saving}
              onChange={(event) => { chooseImage(event.target.files?.[0] ?? null); event.target.value = '' }} />
            <button type="button" className={styles.button} disabled={saving} onClick={() => imageInput.current?.click()}>
              <ImagePlus aria-hidden="true" />{t('personnel.profil.activite.ajouterPhoto')}
            </button>
            <span className={styles.counter}>{draft.contenu.length}/2000</span>
            <button type="button" className={styles.button} disabled={saving} onClick={closeEditor}>
              {t('personnel.profil.activite.annuler')}
            </button>
            <button type="submit" className={styles.primaryButton} disabled={saving}>
              {saving ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Send aria-hidden="true" />}
              {t('personnel.profil.annonces.enregistrer', { defaultValue: 'Publier' })}
            </button>
          </div>
        </form>
      ) : null}

      {isLoading && items.length === 0 ? (
        <div className={styles.card} role="status" aria-label={t('personnel.profil.annonces.chargement', { defaultValue: 'Chargement des annonces' })}>
          <div className={styles.skeletonCard}>
            <span className={`${styles.skeleton} ${styles.skeletonLine}`} style={{ width: '45%' }} aria-hidden="true" />
            <span className={`${styles.skeleton} ${styles.skeletonBlock}`} aria-hidden="true" />
          </div>
        </div>
      ) : null}

      {loadError && items.length === 0 ? (
        <div className={styles.notice} role="status">
          <p>{t('personnel.profil.annonces.erreur', { defaultValue: 'Les annonces sont momentanément indisponibles.' })}</p>
          <button type="button" className={styles.button} onClick={() => void mutate().catch(() => undefined)}>
            {t('personnel.profil.activite.reessayer')}
          </button>
        </div>
      ) : null}

      {!isLoading && activeItems.length === 0 && !loadError ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden="true"><Megaphone /></span>
          <p className={styles.emptyTitle}>{t('personnel.profil.annonces.videTitre', { defaultValue: 'Aucune annonce en cours' })}</p>
          <p>
            {peutGerer
              ? t('personnel.profil.annonces.videGestionnaire', { defaultValue: 'Publiez une annonce pour informer vos patients et vos équipes.' })
              : t('personnel.profil.annonces.videTexte', { defaultValue: 'Les annonces de l’établissement apparaîtront ici.' })}
          </p>
        </div>
      ) : null}

      {activeItems.map((annonce) => (
        <EstablishmentAnnouncementCard
          key={annonce.id}
          annonce={annonce}
          actions={peutGerer ? (
            <>
            <button type="button" className={styles.button} onClick={() => openEdit(annonce)}>
                <Pencil aria-hidden="true" />{t('personnel.profil.activite.modifier')}
              </button>
              <button type="button" className={styles.button} disabled={deleting === annonce.id} onClick={() => void remove(annonce)}>
              {deleting === annonce.id ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                {t('personnel.profil.activite.supprimer')}
              </button>
            </>
          ) : undefined}
        />
      ))}
    </section>
  )
}
