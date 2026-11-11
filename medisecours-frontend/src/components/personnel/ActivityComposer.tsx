'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { BarChart3, ImagePlus, LoaderCircle, Plus, Send, Trash2, Video, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import {
  activityError,
  PUBLICATION_TYPES,
  sondageOptionsValides,
  validPublicationContent,
  withActivityLock,
  type PersonnelPublication,
  type PublicationType,
} from '@/lib/personnelActivity'
import { ActivityAvatar, ActivityImage, TYPE_META } from './ActivityPrimitives'
import styles from './PersonnelActivityFeed.module.css'

const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime']

type LocalVideo = { file: File; url: string }

export default function ActivityComposer({ personnelId, name, photo, onPublished }: {
  personnelId: string
  name: string
  photo: string | null
  onPublished: (publication: PersonnelPublication) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const id = useId()
  const imageInput = useRef<HTMLInputElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const locks = useRef(new Set<string>())
  const [type, setType] = useState<PublicationType>('actualite')
  const [content, setContent] = useState('')
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const [video, setVideo] = useState<LocalVideo | null>(null)
  const [options, setOptions] = useState<string[]>(['', ''])
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url) }, [image])
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url) }, [video])

  function resetAttachment(nextType: PublicationType) {
    setType(nextType)
    setError('')
    if (nextType !== 'sondage') setOptions(['', ''])
    if (nextType !== 'video' && video) {
      URL.revokeObjectURL(video.url)
      setVideo(null)
      if (videoInput.current) videoInput.current.value = ''
    }
  }

  function selectType(next: PublicationType) {
    if (next === 'video') {
      resetAttachment('video')
      videoInput.current?.click()
      return
    }
    if (next === 'sondage') {
      if (image) {
        URL.revokeObjectURL(image.url)
        setImage(null)
        if (imageInput.current) imageInput.current.value = ''
      }
      resetAttachment('sondage')
      setOptions((current) => current.length >= 2 ? current : ['', ''])
      return
    }
    resetAttachment(next)
  }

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
    if (video) {
      URL.revokeObjectURL(video.url)
      setVideo(null)
      if (videoInput.current) videoInput.current.value = ''
    }
    if (type === 'video' || type === 'sondage') setType('actualite')
    setImage({ file, url: URL.createObjectURL(file) })
  }

  function chooseVideo(file: File | null) {
    setError('')
    if (!file) return
    if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
      setError(t('personnel.profil.activite.videoFormat', { defaultValue: 'Utilisez une vidéo MP4, WebM ou MOV.' }))
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      setError(t('personnel.profil.activite.videoTaille', { defaultValue: 'La vidéo ne doit pas dépasser 25 Mo.' }))
      return
    }
    if (image) {
      URL.revokeObjectURL(image.url)
      setImage(null)
      if (imageInput.current) imageInput.current.value = ''
    }
    setOptions(['', ''])
    setType('video')
    setVideo({ file, url: URL.createObjectURL(file) })
  }

  function updateOption(index: number, value: string) {
    setOptions((current) => current.map((option, position) => position === index ? value : option))
  }

  function addOption() {
    setOptions((current) => current.length >= 6 ? current : [...current, ''])
  }

  function removeOption(index: number) {
    setOptions((current) => current.length <= 2 ? current : current.filter((_, position) => position !== index))
  }

  function clearAll() {
    setContent('')
    setType('actualite')
    setOptions(['', ''])
    if (image) URL.revokeObjectURL(image.url)
    if (video) URL.revokeObjectURL(video.url)
    setImage(null)
    setVideo(null)
    if (imageInput.current) imageInput.current.value = ''
    if (videoInput.current) videoInput.current.value = ''
  }

  function publish(event: FormEvent) {
    event.preventDefault()
    void withActivityLock(locks.current, 'publish', async () => {
      const texte = content.trim()
      if (type === 'video') {
        if (!video) {
          setError(t('personnel.profil.activite.videoRequise', { defaultValue: 'Sélectionnez une vidéo à publier.' }))
          return
        }
        if (!validPublicationContent(texte, true)) {
          setError(t('personnel.profil.activite.contenuCourt'))
          return
        }
      } else if (type === 'sondage') {
        if (!validPublicationContent(texte, false)) {
          setError(t('personnel.profil.activite.sondageQuestion'))
          return
        }
        if (!sondageOptionsValides(options)) {
          setError(t('personnel.profil.activite.sondageOptionsInvalides'))
          return
        }
      } else if (!validPublicationContent(texte, Boolean(image))) {
        setError(t(texte ? 'personnel.profil.activite.contenuCourt' : 'personnel.profil.activite.contenuVide'))
        return
      }

      setSending(true)
      setError('')
      let publication: PersonnelPublication
      try {
        if (type === 'video' && video) {
          const form = new FormData()
          form.append('contenu', texte)
          form.append('video', video.file)
          publication = (await api.post<PersonnelPublication>(`/api/personnels-publics/${personnelId}/publications/video`, form)).data
        } else if (type === 'sondage') {
          publication = (await api.post<PersonnelPublication>(`/api/personnels-publics/${personnelId}/publications/sondage`, {
            contenu: texte,
            options: options.map((option) => option.trim()).filter(Boolean),
          })).data
        } else if (image) {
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
      clearAll()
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
            onClick={() => selectType(value)}>
            <Icon aria-hidden="true" />
            {t(`personnel.profil.activite.types.${value}`)}
          </button>
        )
      })}
    </div>

    {type === 'sondage' ? (
      <div className={styles.pollEditor}>
        <span className={styles.fieldLabel}>{t('personnel.profil.activite.sondageChoix', { defaultValue: 'Réponses proposées' })}</span>
        {options.map((option, index) => (
          <div key={index} className={styles.pollRow}>
            <input
              className={styles.pollInput}
              value={option}
              maxLength={120}
              disabled={sending}
              placeholder={t('personnel.profil.activite.sondageReponse', { defaultValue: 'Réponse {{n}}', n: index + 1 })}
              aria-label={t('personnel.profil.activite.sondageReponse', { defaultValue: 'Réponse {{n}}', n: index + 1 })}
              onChange={(event) => updateOption(index, event.target.value)}
            />
            {options.length > 2 ? (
              <button type="button" className={styles.iconButton} disabled={sending}
                aria-label={t('personnel.profil.activite.sondageRetirerOption', { defaultValue: 'Retirer cette réponse' })}
                onClick={() => removeOption(index)}>
                <Trash2 aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ))}
        {options.length < 6 ? (
          <button type="button" className={`${styles.button} ${styles.pollAdd}`} disabled={sending} onClick={addOption}>
            <Plus aria-hidden="true" />{t('personnel.profil.activite.sondageAjouter', { defaultValue: 'Ajouter une réponse' })}
          </button>
        ) : null}
        <p className={styles.pollHint}>
          {t('personnel.profil.activite.sondageAide', { defaultValue: 'Entre 2 et 6 réponses, 120 caractères maximum chacune.' })}
        </p>
      </div>
    ) : null}

    {video ? <div className={styles.preview}>
      <video className={styles.previewVideo} src={video.url} controls playsInline />
      <button type="button" className={`${styles.button} ${styles.removeImage}`} disabled={sending} aria-label={t('personnel.profil.activite.retirerVideo', { defaultValue: 'Retirer la vidéo' })}
        onClick={() => { URL.revokeObjectURL(video.url); setVideo(null); if (videoInput.current) videoInput.current.value = '' }}><X aria-hidden="true" /></button>
    </div> : null}
    {image ? <div className={styles.preview}>
      <ActivityImage key={image.url} src={image.url} alt={t('personnel.profil.activite.apercuPhoto')} />
      <button type="button" className={`${styles.button} ${styles.removeImage}`} disabled={sending} aria-label={t('personnel.profil.activite.retirerPhoto')}
        onClick={() => { setImage(null); if (imageInput.current) imageInput.current.value = '' }}><X aria-hidden="true" /></button>
    </div> : null}
    {error ? <p id={`${id}-error`} role="alert" className={styles.notice}>{error}</p> : null}
    <div className={styles.composerActions}>
      <input ref={imageInput} id={`${id}-image`} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={sending}
        onChange={(event) => { chooseImage(event.target.files?.[0] ?? null); event.target.value = '' }} />
      <input ref={videoInput} id={`${id}-video`} type="file" accept="video/mp4,video/webm,video/quicktime" hidden disabled={sending}
        onChange={(event) => { chooseVideo(event.target.files?.[0] ?? null); event.target.value = '' }} />
      <button type="button" className={styles.button} disabled={sending} onClick={() => imageInput.current?.click()}>
        <ImagePlus aria-hidden="true" />{t('personnel.profil.activite.ajouterPhoto')}
      </button>
      <button type="button" className={styles.button} disabled={sending} aria-pressed={type === 'video'} onClick={() => videoInput.current?.click()}>
        <Video aria-hidden="true" />{t('personnel.profil.activite.ajouterVideo', { defaultValue: 'Vidéo' })}
      </button>
      <button type="button" className={styles.button} disabled={sending} aria-pressed={type === 'sondage'} onClick={() => selectType('sondage')}>
        <BarChart3 aria-hidden="true" />{t('personnel.profil.activite.ajouterSondage', { defaultValue: 'Sondage' })}
      </button>
      <span className={styles.counter}>{content.length}/3000</span>
      <button type="submit" className={styles.primaryButton} disabled={sending}>
        {sending ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Send aria-hidden="true" />}
        {t(sending ? 'personnel.profil.activite.publicationEnCours' : 'personnel.profil.activite.publier')}
      </button>
    </div>
  </form>
}

