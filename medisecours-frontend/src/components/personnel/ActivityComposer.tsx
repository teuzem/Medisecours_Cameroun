'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ImagePlus, LoaderCircle, Send, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import {
  activityError,
  PUBLICATION_TYPES,
  validPublicationContent,
  withActivityLock,
  type PersonnelPublication,
  type PublicationType,
} from '@/lib/personnelActivity'
import { ActivityAvatar, ActivityImage, TYPE_META } from './ActivityPrimitives'
import styles from './PersonnelActivityFeed.module.css'

export default function ActivityComposer({ personnelId, name, photo, onPublished }: {
  personnelId: string
  name: string
  photo: string | null
  onPublished: (publication: PersonnelPublication) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const id = useId()
  const fileInput = useRef<HTMLInputElement>(null)
  const locks = useRef(new Set<string>())
  const [type, setType] = useState<PublicationType>('actualite')
  const [content, setContent] = useState('')
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url) }, [image])

  function chooseImage(file: File | null) {
    setError('')
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError(t('personnel.profil.activite.imageFormat'))
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      setError(t('personnel.profil.activite.imageTaille'))
      return
    }
    setImage({ file, url: URL.createObjectURL(file) })
  }

  function publish(event: FormEvent) {
    event.preventDefault()
    void withActivityLock(locks.current, 'publish', async () => {
      const texte = content.trim()
      if (!validPublicationContent(texte, Boolean(image))) {
        setError(t(texte ? 'personnel.profil.activite.contenuCourt' : 'personnel.profil.activite.contenuVide'))
        return
      }
      setSending(true)
      setError('')
      let publication: PersonnelPublication
      try {
        if (image) {
          const form = new FormData()
          form.append('contenu', texte)
          form.append('type', type)
          form.append('image', image.file)
          publication = (await api.post<PersonnelPublication>(`/api/personnels-publics/${personnelId}/publications/image`, form)).data
        } else {
          publication = (await api.post<PersonnelPublication>(`/api/personnels-publics/${personnelId}/publications`, { contenu: texte, type })).data
        }
      } catch (err) {
        setError(activityError(err, t('personnel.profil.activite.impossible')))
        return
      } finally {
        setSending(false)
      }
      // The write succeeded; a failed refresh must never invite a duplicate submission.
      setContent('')
      setImage(null)
      setType('actualite')
      if (fileInput.current) fileInput.current.value = ''
      toast.success(t('personnel.profil.activite.publicationPubliee'))
      onPublished(publication)
    })
  }

  return <form onSubmit={publish} className={`${styles.card} ${styles.composer}`} aria-busy={sending}>
    <div className={styles.composerTop}>
      <ActivityAvatar nom={name} photo={photo} />
      <div className={styles.grow}>
        <label htmlFor={id} className={styles.fieldLabel}>{t('personnel.profil.activite.composerLabel')}</label>
        <textarea id={id} className={styles.textarea} rows={3} maxLength={3000} value={content} disabled={sending}
          aria-describedby={error ? `${id}-error` : undefined} aria-invalid={Boolean(error)}
          onChange={(event) => setContent(event.target.value)} placeholder={t('personnel.profil.activite.composerPlaceholder')} />
      </div>
    </div>
    <div className={styles.composerTypes} role="group" aria-label={t('personnel.profil.activite.typeLabel')}>
      {PUBLICATION_TYPES.map((value) => {
        const { Icon } = TYPE_META[value]
        return (
          <button key={value} type="button" disabled={sending} aria-pressed={type === value}
            className={`${styles.typeTab} ${type === value ? styles.typeTabActive : ''}`}
            onClick={() => setType(value)}>
            <Icon aria-hidden="true" />
            {t(`personnel.profil.activite.types.${value}`)}
          </button>
        )
      })}
    </div>
    {image ? <div className={styles.preview}>
      <ActivityImage key={image.url} src={image.url} alt={t('personnel.profil.activite.apercuPhoto')} />
      <button type="button" className={`${styles.button} ${styles.removeImage}`} disabled={sending} aria-label={t('personnel.profil.activite.retirerPhoto')}
        onClick={() => { setImage(null); if (fileInput.current) fileInput.current.value = '' }}><X aria-hidden="true" /></button>
    </div> : null}
    {error ? <p id={`${id}-error`} role="alert" className={styles.notice}>{error}</p> : null}
    <div className={styles.composerActions}>
      <input ref={fileInput} id={`${id}-image`} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={sending}
        onChange={(event) => { chooseImage(event.target.files?.[0] ?? null); event.target.value = '' }} />
      <button type="button" className={styles.button} disabled={sending} onClick={() => fileInput.current?.click()}>
        <ImagePlus aria-hidden="true" />{t('personnel.profil.activite.ajouterPhoto')}
      </button>
      <span className={styles.counter}>{content.length}/3000</span>
      <button type="submit" className={styles.primaryButton} disabled={sending || (!content.trim() && !image)}>
        {sending ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Send aria-hidden="true" />}
        {t(sending ? 'personnel.profil.activite.publicationEnCours' : 'personnel.profil.activite.publier')}
      </button>
    </div>
  </form>
}

