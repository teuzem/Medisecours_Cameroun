'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { ImageOff, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePhotoSrc } from '@/hooks/usePhotoSrc'
import { publicAuthorHref, type PublicationAuteur } from '@/lib/personnelActivity'
import styles from './PersonnelActivityFeed.module.css'

export function ActivityAvatar({ nom, photo }: { nom: string; photo?: string | null }) {
  const { src, onError } = usePhotoSrc(photo)
  return (
    <span className={styles.avatar}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- public uploaded avatar, with initials on error
        <img src={src} alt="" loading="lazy" onError={onError} />
      ) : <span aria-hidden="true">{nom.trim().charAt(0).toUpperCase() || 'U'}</span>}
    </span>
  )
}

export function ActivityAuthor({ auteur, fallback, fallbackRole, photo, date, updatedAt }: {
  auteur: PublicationAuteur | null
  fallback: string
  fallbackRole?: string
  photo?: string | null
  date: string
  updatedAt?: string
}) {
  const { t, i18n } = useTranslation()
  const nom = auteur ? `${auteur.prenom ?? ''} ${auteur.nom ?? ''}`.trim() || fallback : fallback
  const href = publicAuthorHref(auteur)
  const role = auteur?.fonction || (auteur?.typePersonnel
    ? t(`personnel.annuaire.types.${auteur.typePersonnel}`)
    : auteur ? t(`personnel.profil.activite.roles.${auteur.type}`) : fallbackRole)
  const parsed = new Date(date)
  const validDate = !Number.isNaN(parsed.getTime())
  const absolute = validDate ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(parsed) : ''
  const seconds = validDate ? Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 1000)) : 0
  const relative = seconds < 60 ? t('personnel.profil.activite.maintenant')
    : seconds < 3600 ? t('personnel.profil.activite.ilYaMinutes', { count: Math.floor(seconds / 60) })
      : seconds < 86400 ? t('personnel.profil.activite.ilYaHeures', { count: Math.floor(seconds / 3600) })
        : seconds < 604800 ? t('personnel.profil.activite.ilYaJours', { count: Math.floor(seconds / 86400) }) : absolute
  return (
    <div className={styles.author}>
      <ActivityAvatar nom={nom} photo={auteur?.photoProfil ?? photo} />
      <div className={styles.authorDetails}>
        {href ? <Link href={href} className={styles.authorName}>{nom}</Link> : <strong className={styles.authorName}>{nom}</strong>}
        {role ? <p className={styles.meta}>{role}{auteur?.etablissement ? ` · ${auteur.etablissement}` : ''}</p> : null}
        {validDate ? <time dateTime={date} title={absolute} className={styles.meta}>
          {relative}{updatedAt && new Date(updatedAt).getTime() - parsed.getTime() > 1000 ? ` · ${t('personnel.profil.activite.modifiee')}` : ''}
        </time> : null}
      </div>
    </div>
  )
}

export function ActivityText({ content }: { content: string }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const long = content.length > 480 || content.split('\n').length > 6
  return <div className={styles.textBlock}>
    <p id={id} className={`${styles.content} ${long && !expanded ? styles.collapsed : ''}`}>{content}</p>
    {long ? <button type="button" className={styles.textButton} aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
      {expanded ? t('personnel.profil.activite.reduire', { defaultValue: 'Voir moins' }) : t('personnel.profil.activite.developper', { defaultValue: 'Lire la suite' })}
    </button> : null}
  </div>
}

export function ActivityImage({ src, alt }: { src: string; alt: string }) {
  const { t } = useTranslation()
  const [failed, setFailed] = useState(false)
  return <div className={styles.media}>
    {failed ? <div className={styles.mediaError} role="status">
      <ImageOff aria-hidden="true" />
      <p>{t('personnel.profil.activite.imageIndisponible', { defaultValue: 'Image indisponible' })}</p>
      <button type="button" className={styles.button} onClick={() => setFailed(false)}><RefreshCw aria-hidden="true" />{t('personnel.profil.activite.reessayer')}</button>
    </div> : (
      // eslint-disable-next-line @next/next/no-img-element -- uploaded API image or local preview, bounded without cropping
      <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />
    )}
  </div>
}

export function ActivityLoadError({ retry }: { retry: () => void }) {
  const { t } = useTranslation()
  return <div className={styles.notice} role="status">
    <p>{t('personnel.profil.activite.erreur')}</p>
    <button type="button" className={styles.button} onClick={retry}><RefreshCw aria-hidden="true" />{t('personnel.profil.activite.reessayer')}</button>
  </div>
}
