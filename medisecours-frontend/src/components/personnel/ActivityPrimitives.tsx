'use client'

import { useId, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  BarChart3,
  Briefcase,
  CalendarClock,
  CalendarDays,
  Clock,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Handshake,
  Heart,
  ImageOff,
  Lightbulb,
  MapPin,
  Megaphone,
  Newspaper,
  PartyPopper,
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
  safeUrl,
  type PublicationAuteur,
  type PublicationMetadata,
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

export const TYPE_META: Record<PublicationType, { Icon: LucideIcon }> = {
  actualite: { Icon: Megaphone },
  conseil: { Icon: Lightbulb },
  disponibilite: { Icon: CalendarClock },
  formation: { Icon: GraduationCap },
  evenement: { Icon: CalendarDays },
  offre_emploi: { Icon: Briefcase },
  article: { Icon: Newspaper },
  celebration: { Icon: PartyPopper },
  video: { Icon: Video },
  document: { Icon: FileText },
  sondage: { Icon: BarChart3 },
}

export function ActivityTypeBadge({ type }: { type?: PublicationType }) {
  const { t } = useTranslation()
  const resolved = type && TYPE_META[type] ? type : 'actualite'
  const { Icon } = TYPE_META[resolved]

  return (
    <span className={styles.typeBadge}>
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

function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}

function longDate(value: string | null | undefined, language: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'fr-FR', { dateStyle: 'long' }).format(date)
}

export function ActivityDocument({ src, nom, taille }: { src: string; nom?: string | null; taille?: number | null }) {
  const { t } = useTranslation()
  const size = formatFileSize(taille)
  return (
    <a
      className={styles.document}
      href={src}
      target="_blank"
      rel="noopener noreferrer"
      download
    >
      <span className={styles.documentIcon}><FileText aria-hidden="true" /></span>
      <span className={styles.documentBody}>
        <span className={styles.documentName}>{nom || t('personnel.profil.activite.document', { defaultValue: 'Document' })}</span>
        <span className={styles.documentMeta}>
          {size || t('personnel.profil.activite.documentOuvrir', { defaultValue: 'Ouvrir le document' })}
        </span>
      </span>
      <Download aria-hidden="true" className={styles.documentAction} />
    </a>
  )
}

export function ActivityEventDetails({ metadata }: { metadata: PublicationMetadata | null }) {
  const { t, i18n } = useTranslation()
  if (!metadata) return null
  const date = longDate(metadata.dateEvenement, i18n.language)
  const link = safeUrl(metadata.lien)
  const format = metadata.format
    ? t(`personnel.profil.activite.evenementFormats.${metadata.format}`, { defaultValue: metadata.format })
    : ''
  return (
    <div className={styles.detailCard}>
      <div className={styles.detailHead}>
        <span className={styles.detailIcon}><CalendarDays aria-hidden="true" /></span>
        <p className={styles.detailTitle}>
          {date || t('personnel.profil.activite.evenementDateAConfirmer', { defaultValue: 'Date à confirmer' })}
        </p>
      </div>
      <div className={styles.detailFacts}>
        {format ? (
          <span className={styles.detailFact}>
            {metadata.format === 'presentiel' ? <MapPin aria-hidden="true" /> : <Video aria-hidden="true" />}
            {format}
          </span>
        ) : null}
        {metadata.lieu ? <span className={styles.detailFact}><MapPin aria-hidden="true" />{metadata.lieu}</span> : null}
      </div>
      {link ? (
        <a className={styles.detailLink} href={link} target="_blank" rel="noopener noreferrer nofollow">
          <ExternalLink aria-hidden="true" />
          {t('personnel.profil.activite.evenementInscription', { defaultValue: "S'inscrire ou en savoir plus" })}
        </a>
      ) : null}
    </div>
  )
}

export function ActivityFormationDetails({ metadata }: { metadata: PublicationMetadata | null }) {
  const { t, i18n } = useTranslation()
  if (!metadata) return null
  const debut = longDate(metadata.dateDebut, i18n.language)
  const fin = longDate(metadata.dateFin, i18n.language)
  const link = safeUrl(metadata.lien)
  const format = metadata.format
    ? t(`personnel.profil.activite.evenementFormats.${metadata.format}`, { defaultValue: metadata.format })
    : ''
  const periode = debut
    ? (fin ? t('personnel.profil.activite.formationPeriode', { debut, fin, defaultValue: 'Du {{debut}} au {{fin}}' }) : debut)
    : fin
  return (
    <div className={styles.detailCard}>
      <div className={styles.detailHead}>
        <span className={styles.detailIcon}><GraduationCap aria-hidden="true" /></span>
        <p className={styles.detailTitle}>{metadata.organisme || t('personnel.profil.activite.formationOrganisme', { defaultValue: 'Organisme de formation' })}</p>
      </div>
      <div className={styles.detailFacts}>
        {periode ? <span className={styles.detailFact}><CalendarDays aria-hidden="true" />{periode}</span> : null}
        {format ? <span className={styles.detailFact}><Video aria-hidden="true" />{format}</span> : null}
        {metadata.lieu ? <span className={styles.detailFact}><MapPin aria-hidden="true" />{metadata.lieu}</span> : null}
      </div>
      {link ? (
        <a className={styles.detailLink} href={link} target="_blank" rel="noopener noreferrer nofollow">
          <ExternalLink aria-hidden="true" />
          {t('personnel.profil.activite.formationInscription', { defaultValue: "S'informer ou s'inscrire" })}
        </a>
      ) : null}
    </div>
  )
}

export function ActivityJobDetails({ metadata }: { metadata: PublicationMetadata | null }) {
  const { t, i18n } = useTranslation()
  if (!metadata) return null
  const deadline = longDate(metadata.dateLimite, i18n.language)
  const apply = safeUrl(metadata.lienCandidature)
  const email = safeUrl(metadata.email, { mailto: true })
  return (
    <div className={styles.detailCard}>
      <div className={styles.detailHead}>
        <span className={styles.detailIcon}><Briefcase aria-hidden="true" /></span>
        <p className={styles.detailTitle}>{metadata.poste || t('personnel.profil.activite.offrePoste', { defaultValue: 'Poste à pourvoir' })}</p>
      </div>
      <dl className={styles.detailGrid}>
        {metadata.contrat ? (<><dt>{t('personnel.profil.activite.offreContrat', { defaultValue: 'Contrat' })}</dt><dd>{metadata.contrat}</dd></>) : null}
        {metadata.salaire ? (<><dt>{t('personnel.profil.activite.offreSalaire', { defaultValue: 'Rémunération' })}</dt><dd>{metadata.salaire}</dd></>) : null}
        {deadline ? (<><dt>{t('personnel.profil.activite.offreDateLimite', { defaultValue: 'Clôture' })}</dt><dd>{deadline}</dd></>) : null}
      </dl>
      <div className={styles.detailActions}>
        {apply ? (
          <a className={styles.detailPrimary} href={apply} target="_blank" rel="noopener noreferrer nofollow">
            {t('personnel.profil.activite.offrePostuler', { defaultValue: 'Postuler' })}
          </a>
        ) : null}
        {email ? (
          <a className={styles.detailSecondary} href={email}>
            {t('personnel.profil.activite.offreEcrire', { defaultValue: 'Écrire à l’équipe' })}
          </a>
        ) : null}
      </div>
    </div>
  )
}

export function ActivityArticleDetails({ metadata }: { metadata: PublicationMetadata | null }) {
  const { t } = useTranslation()
  if (!metadata) return null
  const link = safeUrl(metadata.lien)
  return (
    <div className={`${styles.detailCard} ${styles.article}`}>
      {metadata.titre ? <p className={styles.articleTitle}>{metadata.titre}</p> : null}
      {metadata.sousTitre ? <p className={styles.articleSubtitle}>{metadata.sousTitre}</p> : null}
      <div className={styles.articleFoot}>
        {metadata.tempsLecture ? (
          <span className={styles.detailFact}><Clock aria-hidden="true" />{t('personnel.profil.activite.articleTemps', { count: metadata.tempsLecture, defaultValue: '{{count}} min de lecture' })}</span>
        ) : null}
        {link ? (
          <a className={styles.detailLink} href={link} target="_blank" rel="noopener noreferrer nofollow">
            <ExternalLink aria-hidden="true" />
            {t('personnel.profil.activite.articleLire', { defaultValue: "Lire l'article" })}
          </a>
        ) : null}
      </div>
    </div>
  )
}

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

function weekdayLabel(value: number, language: string): string {
  const mondayBased = (value + 6) % 7
  const date = new Date(Date.UTC(2024, 0, 1 + mondayBased))
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'fr-FR', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(date).replace('.', '')
}

function weekdayGroups(jours: number[]): number[][] {
  const sorted = WEEK_ORDER.filter((day) => jours.includes(day))
  const groups: number[][] = []
  for (const day of sorted) {
    const current = groups[groups.length - 1]
    if (current && WEEK_ORDER.indexOf(day) === WEEK_ORDER.indexOf(current[current.length - 1]) + 1) {
      current.push(day)
    } else {
      groups.push([day])
    }
  }
  return groups
}

export function ActivityAvailability({ metadata }: { metadata: PublicationMetadata | null }) {
  const { t, i18n } = useTranslation()
  const jours = Array.isArray(metadata?.jours)
    ? metadata.jours.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    : []
  if (!jours.length) return null

  const labels = weekdayGroups(jours).map((group) => group.length > 2
    ? `${weekdayLabel(group[0], i18n.language)} – ${weekdayLabel(group[group.length - 1], i18n.language)}`
    : group.map((day) => weekdayLabel(day, i18n.language)).join(', '))
  const horaires = metadata?.heureDebut && metadata?.heureFin
    ? t('personnel.profil.activite.disponibiliteHoraire', {
      debut: metadata.heureDebut,
      fin: metadata.heureFin,
      defaultValue: '{{debut}} à {{fin}}',
    })
    : ''
  const mode = metadata?.mode
    ? t(`personnel.profil.activite.evenementFormats.${metadata.mode}`, { defaultValue: metadata.mode })
    : ''
  const debut = longDate(metadata?.dateDebut, i18n.language)
  const fin = longDate(metadata?.dateFin, i18n.language)
  const validite = debut || fin
    ? t('personnel.profil.activite.disponibiliteValidite', {
      debut: debut || t('personnel.profil.activite.disponibiliteDesMaintenant', { defaultValue: 'dès maintenant' }),
      fin: fin || t('personnel.profil.activite.disponibiliteSansEcheance', { defaultValue: 'sans échéance' }),
      defaultValue: 'Du {{debut}} au {{fin}}',
    })
    : ''

  return (
    <div className={styles.detailCard}>
      <div className={styles.detailHead}>
        <span className={styles.detailIcon}><CalendarClock aria-hidden="true" /></span>
        <p className={styles.detailTitle}>{labels.join(' · ')}</p>
      </div>
      <div className={styles.detailFacts}>
        {horaires ? <span className={styles.detailFact}><Clock aria-hidden="true" />{horaires}</span> : null}
        {mode ? <span className={styles.detailFact}><CalendarDays aria-hidden="true" />{mode}</span> : null}
        {metadata?.lieu ? <span className={styles.detailFact}><MapPin aria-hidden="true" />{metadata.lieu}</span> : null}
        {validite ? <span className={styles.detailFact}><CalendarClock aria-hidden="true" />{validite}</span> : null}
      </div>
    </div>
  )
}

export function ActivityCelebration({ metadata }: { metadata: PublicationMetadata | null }) {
  if (!metadata?.occasion) return null
  return (
    <div className={styles.celebration}>
      <PartyPopper aria-hidden="true" />
      <span>{metadata.occasion}</span>
    </div>
  )
}

