'use client'

import { useId, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  BarChart3,
  CalendarClock,
  GraduationCap,
  Handshake,
  Heart,
  ImageOff,
  Lightbulb,
  Megaphone,
  RefreshCw,
  Sparkles,
  ThumbsUp,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePhotoSrc } from '@/hooks/usePhotoSrc'
import {
  publicAuthorHref,
  type PublicationAuteur,
  type PublicationType,
  type ReactionType,
} from '@/lib/personnelActivity'
import styles from './PersonnelActivityFeed.module.css'

export const REACTION_META: Record<ReactionType, { Icon: LucideIcon; tone: string; labelKey: string; color: string }> = {
  like: { Icon: ThumbsUp, tone: styles.reactionLike, labelKey: 'reactions.like', color: '#2563eb' },
  love: { Icon: Heart, tone: styles.reactionLove, labelKey: 'reactions.love', color: '#e11d48' },
  support: { Icon: Handshake, tone: styles.reactionSupport, labelKey: 'reactions.support', color: '#0f766e' },
  celebrate: { Icon: Sparkles, tone: styles.reactionCelebrate, labelKey: 'reactions.celebrate', color: '#b45309' },
  insightful: { Icon: Lightbulb, tone: styles.reactionInsightful, labelKey: 'reactions.insightful', color: '#7c3aed' },
}

export const TYPE_META: Record<PublicationType, { Icon: LucideIcon; color: string }> = {
  actualite: { Icon: Megaphone, color: '#1e3a5f' },
  conseil: { Icon: Lightbulb, color: '#14735a' },
  disponibilite: { Icon: CalendarClock, color: '#8a5a00' },
  formation: { Icon: GraduationCap, color: '#5140a8' },
  video: { Icon: Video, color: '#b02a37' },
  sondage: { Icon: BarChart3, color: '#0f6b8a' },
}

export function ActivityTypeBadge({ type }: { type?: PublicationType }) {
  const { t } = useTranslation()
  const resolved = type && TYPE_META[type] ? type : 'actualite'
  const { Icon, color } = TYPE_META[resolved]

  return (
    <span className={styles.typeBadge} style={{ backgroundColor: `${color}16`, color }}>
      <Icon aria-hidden="true" />
      {t(`personnel.profil.activite.types.${resolved}`)}
    </span>
  )
}

export function formatRelativeTime(value: string, language: string, t: (key: string, options?: Record<string, unknown>) => string): string {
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

export function ActivityAuthor({ auteur, fallback, fallbackRole, photo, date, updatedAt, badge }: {
  auteur: PublicationAuteur | null
  fallback: string
  fallbackRole?: string
  photo?: string | null
  date: string
  updatedAt?: string
  badge?: ReactNode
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
  const relative = validDate ? formatRelativeTime(date, i18n.language, t) : ''
  const edited = updatedAt && validDate && new Date(updatedAt).getTime() - parsed.getTime() > 1000
  return (
    <div className={styles.author}>
      <ActivityAvatar nom={nom} photo={auteur?.photoProfil ?? photo} />
      <div className={styles.authorDetails}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {href ? <Link href={href} className={styles.authorName}>{nom}</Link> : <strong className={styles.authorName}>{nom}</strong>}
          {badge}
        </div>
        {role ? <p className={styles.meta}>{role}{auteur?.etablissement ? ` · ${auteur.etablissement}` : ''}</p> : null}
        {validDate ? (
          <time dateTime={date} title={absolute} className={styles.meta}>
            {relative}{edited ? ` · ${t('personnel.profil.activite.modifiee')}` : ''}
          </time>
        ) : null}
      </div>
    </div>
  )
}

const RICH_TOKEN = /(#[\p{L}\p{N}_-]{2,50}|@[A-Za-zÀ-ÿ0-9._-]{2,40})/gu

export function ActivityText({ content }: { content: string }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const long = content.length > 480 || content.split('\n').length > 6
  const parts = content.split(RICH_TOKEN)

  return <div className={styles.textBlock}>
    <p id={id} className={`${styles.content} ${long && !expanded ? styles.collapsed : ''}`}>
      {parts.map((part, index) => {
        if (!part) return null
        if (part.startsWith('#') && part.length > 1) {
          return (
            <Link key={index} href={`/personnels?q=${encodeURIComponent(part)}`} className={styles.highlight}>
              {part}
            </Link>
          )
        }
        if (part.startsWith('@') && part.length > 1) {
          return <span key={index} className={styles.highlight}>{part}</span>
        }
        return <span key={index}>{part}</span>
      })}
    </p>
    {long ? (
      <button type="button" className={`${styles.textButton} mt-1`} aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
        {expanded
          ? t('personnel.profil.activite.reduire', { defaultValue: 'Voir moins' })
          : t('personnel.profil.activite.developper', { defaultValue: 'Lire la suite' })}
      </button>
    ) : null}
  </div>
}

export function ActivityImage({ src, alt }: { src: string; alt: string }) {
  const { t } = useTranslation()
  const [failed, setFailed] = useState(false)
  return <div className={styles.media}>
    {failed ? <div className={styles.mediaError} role="status">
      <ImageOff aria-hidden="true" />
      <p>{t('personnel.profil.activite.imageIndisponible', { defaultValue: 'Image indisponible' })}</p>
      <button type="button" className={styles.button} onClick={() => setFailed(false)}>
        <RefreshCw aria-hidden="true" />{t('personnel.profil.activite.reessayer')}
      </button>
    </div> : (
      // eslint-disable-next-line @next/next/no-img-element -- uploaded API image or local preview, bounded without cropping
      <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />
    )}
  </div>
}

export function ActivityVideo({ src }: { src: string }) {
  const { t } = useTranslation()
  const [failed, setFailed] = useState(false)
  return (
    <div className={`${styles.media} ${styles.video}`}>
      {failed ? <div className={styles.mediaError} role="status">
        <Video aria-hidden="true" />
        <p>{t('personnel.profil.activite.videoIndisponible', { defaultValue: 'Vidéo indisponible' })}</p>
        <button type="button" className={styles.button} onClick={() => setFailed(false)}>
          <RefreshCw aria-hidden="true" />{t('personnel.profil.activite.reessayer')}
        </button>
      </div> : (
        <video
          key={src}
          src={src}
          controls
          playsInline
          preload="metadata"
          aria-label={t('personnel.profil.activite.videoPublication', { defaultValue: 'Vidéo de la publication' })}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  )
}

export function ActivityLoadError({ retry }: { retry: () => void }) {
  const { t } = useTranslation()
  return <div className={styles.notice} role="status">
    <p>{t('personnel.profil.activite.erreur')}</p>
    <button type="button" className={styles.button} onClick={retry}>
      <RefreshCw aria-hidden="true" />{t('personnel.profil.activite.reessayer')}
    </button>
  </div>
}

