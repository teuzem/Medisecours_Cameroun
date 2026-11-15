'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { BarChart3, FileText, ImagePlus, LoaderCircle, Plus, Send, Trash2, Video, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import { useAuth } from '@/hooks/useAuth'
import {
  activityError,
  PUBLICATION_TYPES,
  sondageOptionsValides,
  validPublicationContent,
  withActivityLock,
  type ArticleBloc,
  type PersonnelPublication,
  type PublicationMetadata,
  type PublicationType,
} from '@/lib/personnelActivity'
import ArticleBodyEditor from './ArticleBodyEditor'
import { ActivityAvatar, ActivityImage, TYPE_META } from './ActivityPrimitives'
import styles from './PersonnelActivityFeed.module.css'

const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime']
const ALLOWED_DOCUMENT_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]

type LocalVideo = { file: File; url: string }
type EventFormat = 'presentiel' | 'en_ligne' | 'hybride'

type MetaDraft = {
  dateEvenement: string
  format: EventFormat
  lieu: string
  lien: string
  jours: number[]
  heureDebut: string
  heureFin: string
  disponibiliteMode: EventFormat
  dateDebut: string
  dateFin: string
  poste: string
  contrat: string
  salaire: string
  organisme: string
  dateLimite: string
  lienCandidature: string
  email: string
  titre: string
  sousTitre: string
  blocs: ArticleBloc[]
  occasion: string
}

const EMPTY_META: MetaDraft = {
  dateEvenement: '',
  format: 'presentiel',
  lieu: '',
  lien: '',
  jours: [1, 2, 3, 4, 5],
  heureDebut: '08:00',
  heureFin: '17:00',
  disponibiliteMode: 'presentiel',
  dateDebut: '',
  dateFin: '',
  poste: '',
  contrat: '',
  salaire: '',
  organisme: '',
  dateLimite: '',
  lienCandidature: '',
  email: '',
  titre: '',
  sousTitre: '',
  blocs: [],
  occasion: '',
}

const JOURS_SEMAINE: { value: number }[] = [
  { value: 1 }, { value: 2 }, { value: 3 }, { value: 4 }, { value: 5 }, { value: 6 }, { value: 0 },
]

const CONTENU_LABEL: Record<PublicationType, { key: string; defaultValue: string }> = {
  actualite: { key: 'composerLabel', defaultValue: "Qu'avez-vous à partager ?" },
  conseil: { key: 'composerLabelConseil', defaultValue: 'Partagez un conseil pratique' },
  disponibilite: { key: 'composerLabelDisponibilite', defaultValue: 'Précisez vos disponibilités' },
  formation: { key: 'composerLabelFormation', defaultValue: 'Présentez cette formation' },
  evenement: { key: 'composerLabelEvenement', defaultValue: "À propos de l'événement" },
  offre_emploi: { key: 'composerLabelOffre', defaultValue: 'Décrivez le poste' },
  article: { key: 'composerLabelArticle', defaultValue: "Chapeau de l'article" },
  celebration: { key: 'composerLabelCelebration', defaultValue: 'Votre message' },
  video: { key: 'composerLabelVideo', defaultValue: 'Légende de la vidéo' },
  document: { key: 'composerLabelDocument', defaultValue: 'Légende du document' },
  sondage: { key: 'composerLabelSondage', defaultValue: 'Posez votre question' },
}

function toIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function blocTexte(bloc: ArticleBloc): string {
  switch (bloc.type) {
    case 'paragraphe':
    case 'titre':
    case 'citation':
      return bloc.texte
    case 'liste':
      return bloc.items.join(' ')
    case 'code':
      return bloc.langage ? `${bloc.langage} ${bloc.code}` : bloc.code
    case 'tableau':
      return [...bloc.entetes, ...bloc.lignes.flat()].join(' ')
    case 'formule':
      return bloc.legende ?? ''
    case 'graphique':
      return [bloc.titre ?? '', ...bloc.donnees.map((point) => point.label)].join(' ')
    default:
      return ''
  }
}

function estimerLecture(contenu: string, titre: string, sousTitre: string, blocs: ArticleBloc[]): number {
  const mots = [contenu, titre, sousTitre, ...blocs.map(blocTexte)]
    .join(' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length
  return Math.max(1, Math.min(90, Math.round(mots / 200)))
}

export default function ActivityComposer({
  endpoint,
  name,
  photo,
  etablissementNom,
  types = PUBLICATION_TYPES,
  onPublished,
}: {
  endpoint: string
  name: string
  photo: string | null
  etablissementNom?: string
  types?: readonly PublicationType[]
  onPublished: (publication: PersonnelPublication) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const { user } = useAuth()
  const id = useId()
  const imageInput = useRef<HTMLInputElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const documentInput = useRef<HTMLInputElement>(null)
  const locks = useRef(new Set<string>())
  const [type, setType] = useState<PublicationType>('actualite')
  const [asEstablishment, setAsEstablishment] = useState(Boolean(etablissementNom))
  const [content, setContent] = useState('')
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const [video, setVideo] = useState<LocalVideo | null>(null)
  const [document, setDocument] = useState<File | null>(null)
  const [options, setOptions] = useState<string[]>(['', ''])
  const [meta, setMeta] = useState<MetaDraft>(EMPTY_META)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url) }, [image])
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url) }, [video])

  const clearImage = () => {
    if (image) URL.revokeObjectURL(image.url)
    setImage(null)
    if (imageInput.current) imageInput.current.value = ''
  }
  const clearVideo = () => {
    if (video) URL.revokeObjectURL(video.url)
    setVideo(null)
    if (videoInput.current) videoInput.current.value = ''
  }
  const clearDocument = () => {
    setDocument(null)
    if (documentInput.current) documentInput.current.value = ''
  }

  function resetAttachment(nextType: PublicationType) {
    setType(nextType)
    setError('')
    if (nextType !== 'sondage') setOptions(['', ''])
    if (nextType !== 'video') clearVideo()
    if (nextType !== 'document') clearDocument()
  }

  function selectType(next: PublicationType) {
    if (next === 'video') {
      resetAttachment('video')
      videoInput.current?.click()
      return
    }
    if (next === 'document') {
      resetAttachment('document')
      documentInput.current?.click()
      return
    }
    if (next === 'sondage') {
      clearImage()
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
    clearVideo()
    clearDocument()
    if (type === 'video' || type === 'document' || type === 'sondage') setType('actualite')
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
    clearImage()
    clearDocument()
    setOptions(['', ''])
    setType('video')
    setVideo({ file, url: URL.createObjectURL(file) })
  }

  function chooseDocument(file: File | null) {
    setError('')
    if (!file) return
    const extensionAllowed = /\.(pdf|doc|docx|ppt|pptx)$/i.test(file.name)
    if (!ALLOWED_DOCUMENT_TYPES.includes(file.type) && !extensionAllowed) {
      setError(t('personnel.profil.activite.documentFormat', { defaultValue: 'Utilisez un PDF, un document Word ou PowerPoint.' }))
      return
    }
    if (file.size > 15 * 1024 * 1024) {
      setError(t('personnel.profil.activite.documentTaille', { defaultValue: 'Le document ne doit pas dépasser 15 Mo.' }))
      return
    }
    clearImage()
    clearVideo()
    setOptions(['', ''])
    setType('document')
    setDocument(file)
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

  function setMetaField(field: keyof MetaDraft, value: string) {
    setMeta((current) => ({ ...current, [field]: value }))
  }

  function setBlocs(blocs: ArticleBloc[]) {
    setMeta((current) => ({ ...current, blocs }))
  }

  function toggleJour(jour: number) {
    setMeta((current) => ({
      ...current,
      jours: current.jours.includes(jour)
        ? current.jours.filter((value) => value !== jour)
        : [...current.jours, jour].sort((a, b) => a - b),
    }))
  }

  function clearAll() {
    setContent('')
    setType('actualite')
    setOptions(['', ''])
    setMeta(EMPTY_META)
    if (image) URL.revokeObjectURL(image.url)
    if (video) URL.revokeObjectURL(video.url)
    setImage(null)
    setVideo(null)
    setDocument(null)
    setAsEstablishment(Boolean(etablissementNom))
    if (imageInput.current) imageInput.current.value = ''
    if (videoInput.current) videoInput.current.value = ''
    if (documentInput.current) documentInput.current.value = ''
  }

  function prepareBlocs(blocs: ArticleBloc[]): { blocs: ArticleBloc[]; error: string | null } {
    const gardes: ArticleBloc[] = []
    for (const bloc of blocs) {
      switch (bloc.type) {
        case 'paragraphe':
          if (bloc.texte.trim()) gardes.push({ type: 'paragraphe', texte: bloc.texte.trim() })
          break
        case 'titre':
          if (bloc.texte.trim()) gardes.push({ ...bloc, texte: bloc.texte.trim() })
          break
        case 'liste': {
          const items = bloc.items.map((item) => item.trim()).filter(Boolean).slice(0, 20)
          if (items.length) gardes.push({ type: 'liste', ordonnee: Boolean(bloc.ordonnee), items })
          break
        }
        case 'citation':
          if (bloc.texte.trim()) {
            gardes.push({ type: 'citation', texte: bloc.texte.trim(), auteur: bloc.auteur?.trim() || null })
          }
          break
        case 'code':
          if (bloc.code.trim()) gardes.push({ type: 'code', langage: bloc.langage?.trim() || null, code: bloc.code })
          break
        case 'tableau': {
          const entetes = bloc.entetes.map((entete) => entete.trim())
          const lignes = bloc.lignes
            .map((ligne) => ligne.map((cellule) => cellule.trim()))
            .filter((ligne) => ligne.some(Boolean))
          if (!entetes.some(Boolean) && !lignes.length) break
          if (entetes.some((entete) => !entete)) {
            return { blocs: [], error: t('personnel.profil.activite.blocs.tableauEntetesRequis', { defaultValue: 'Complétez chaque en-tête du tableau.' }) }
          }
          gardes.push({ type: 'tableau', entetes, lignes, legende: bloc.legende?.trim() || null })
          break
        }
        case 'formule':
          if (bloc.latex.trim()) gardes.push({ type: 'formule', latex: bloc.latex.trim(), legende: bloc.legende?.trim() || null })
          break
        case 'graphique': {
          const donnees = bloc.donnees.filter((point) => point.label.trim())
          if (!donnees.length) break
          if (donnees.length < 2) {
            return { blocs: [], error: t('personnel.profil.activite.blocs.graphiqueValeursRequises', { defaultValue: 'Un graphique doit comporter au moins deux valeurs nommées.' }) }
          }
          gardes.push({
            type: 'graphique',
            titre: bloc.titre?.trim() || null,
            donnees: donnees.map((point) => ({ label: point.label.trim(), valeur: Number.isFinite(point.valeur) ? point.valeur : 0 })),
          })
          break
        }
      }
    }
    return { blocs: gardes, error: null }
  }

  function buildMetadata(): { metadata: PublicationMetadata | null; error: string | null } {
    switch (type) {
      case 'disponibilite':
        if (meta.jours.length === 0) {
          return { metadata: null, error: t('personnel.profil.activite.disponibiliteJoursRequis', { defaultValue: 'Choisissez au moins un jour de disponibilité.' }) }
        }
        if (!meta.heureDebut || !meta.heureFin || meta.heureFin <= meta.heureDebut) {
          return { metadata: null, error: t('personnel.profil.activite.disponibiliteHorairesInvalides', { defaultValue: "L'heure de fin doit suivre l'heure de début." }) }
        }
        if (meta.dateDebut && meta.dateFin && meta.dateFin < meta.dateDebut) {
          return { metadata: null, error: t('personnel.profil.activite.formationDatesInvalides') }
        }
        return {
          metadata: {
            jours: meta.jours,
            heureDebut: meta.heureDebut,
            heureFin: meta.heureFin,
            mode: meta.disponibiliteMode,
            lieu: meta.lieu.trim() || null,
            dateDebut: toIso(meta.dateDebut),
            dateFin: toIso(meta.dateFin),
          },
          error: null,
        }
      case 'evenement':
        if (!meta.dateEvenement) {
          return { metadata: null, error: t('personnel.profil.activite.evenementDateRequise', { defaultValue: "Indiquez la date de l'événement." }) }
        }
        return {
          metadata: {
            dateEvenement: toIso(meta.dateEvenement),
            format: meta.format,
            lieu: meta.lieu.trim() || null,
            lien: meta.lien.trim() || null,
          },
          error: null,
        }
      case 'formation':
        if (!meta.organisme.trim()) {
          return { metadata: null, error: t('personnel.profil.activite.formationOrganismeRequis', { defaultValue: "Indiquez l'organisme de formation." }) }
        }
        if (meta.dateDebut && meta.dateFin && meta.dateFin < meta.dateDebut) {
          return { metadata: null, error: t('personnel.profil.activite.formationDatesInvalides', { defaultValue: 'La date de fin doit suivre la date de début.' }) }
        }
        return {
          metadata: {
            organisme: meta.organisme.trim(),
            dateDebut: toIso(meta.dateDebut),
            dateFin: toIso(meta.dateFin),
            format: meta.format,
            lieu: meta.lieu.trim() || null,
            lien: meta.lien.trim() || null,
          },
          error: null,
        }
      case 'offre_emploi':
        if (!meta.poste.trim()) {
          return { metadata: null, error: t('personnel.profil.activite.offrePosteRequis', { defaultValue: "Indiquez l'intitulé du poste." }) }
        }
        return {
          metadata: {
            poste: meta.poste.trim(),
            contrat: meta.contrat.trim() || null,
            lieu: meta.lieu.trim() || null,
            salaire: meta.salaire.trim() || null,
            dateLimite: toIso(meta.dateLimite),
            lienCandidature: meta.lienCandidature.trim() || null,
            email: meta.email.trim() || null,
          },
          error: null,
        }
      case 'article': {
        if (!meta.titre.trim()) {
          return { metadata: null, error: t('personnel.profil.activite.articleTitreRequis', { defaultValue: "Donnez un titre à votre article." }) }
        }
        const { blocs, error: blocsError } = prepareBlocs(meta.blocs)
        if (blocsError) return { metadata: null, error: blocsError }
        return {
          metadata: {
            titre: meta.titre.trim(),
            sousTitre: meta.sousTitre.trim() || null,
            tempsLecture: estimerLecture(content, meta.titre, meta.sousTitre, meta.blocs),
            blocs,
          },
          error: null,
        }
      }
      case 'celebration':
        if (!meta.occasion.trim()) {
          return { metadata: null, error: t('personnel.profil.activite.celebrationOccasionRequise', { defaultValue: "Indiquez l'occasion de cette célébration." }) }
        }
        return {
          metadata: {
            occasion: meta.occasion.trim(),
            dateEvenement: toIso(meta.dateEvenement),
          },
          error: null,
        }
      default:
        return { metadata: null, error: null }
    }
  }

  function publish(event: FormEvent) {
    event.preventDefault()
    void withActivityLock(locks.current, 'publish', async () => {
      const texte = content.trim()
      if (!allowedTypes.includes(type)) {
        setError(t('personnel.profil.activite.offreReservee', { defaultValue: "Les offres d’emploi doivent être publiées au nom d’un établissement." }))
        return
      }
      if (type === 'video') {
        if (!video) {
          setError(t('personnel.profil.activite.videoRequise', { defaultValue: 'Sélectionnez une vidéo à publier.' }))
          return
        }
        if (!validPublicationContent(texte, true)) {
          setError(t('personnel.profil.activite.contenuCourt'))
          return
        }
      } else if (type === 'document') {
        if (!document) {
          setError(t('personnel.profil.activite.documentRequis', { defaultValue: 'Sélectionnez un document à publier.' }))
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
      } else {
        const structured = ['evenement', 'disponibilite', 'offre_emploi', 'article', 'celebration'].includes(type)
        if (!validPublicationContent(texte, !structured && Boolean(image))) {
          setError(t(texte ? 'personnel.profil.activite.contenuCourt' : 'personnel.profil.activite.contenuVide'))
          return
        }
      }

      const { metadata, error: metaError } = buildMetadata()
      if (metaError) {
        setError(metaError)
        return
      }

      setSending(true)
      setError('')
      const auNom = etablissementNom ? asEstablishment : undefined
      let publication: PersonnelPublication
      try {
        if (type === 'video' && video) {
          const form = new FormData()
          form.append('contenu', texte)
          form.append('video', video.file)
          if (auNom !== undefined) form.append('auNomEtablissement', String(auNom))
          publication = (await api.post<PersonnelPublication>(`${endpoint}/video`, form)).data
        } else if (type === 'document' && document) {
          const form = new FormData()
          form.append('contenu', texte)
          form.append('document', document)
          if (auNom !== undefined) form.append('auNomEtablissement', String(auNom))
          publication = (await api.post<PersonnelPublication>(`${endpoint}/document`, form)).data
        } else if (type === 'sondage') {
          publication = (await api.post<PersonnelPublication>(`${endpoint}/sondage`, {
            contenu: texte,
            options: options.map((option) => option.trim()).filter(Boolean),
            ...(auNom !== undefined ? { auNomEtablissement: auNom } : {}),
          })).data
        } else if (image) {
          const form = new FormData()
          form.append('contenu', texte)
          form.append('type', type)
          form.append('image', image.file)
          if (metadata) form.append('metadata', JSON.stringify(metadata))
          if (auNom !== undefined) form.append('auNomEtablissement', String(auNom))
          publication = (await api.post<PersonnelPublication>(`${endpoint}/image`, form)).data
        } else {
          publication = (await api.post<PersonnelPublication>(endpoint, {
            contenu: texte,
            type,
            ...(metadata ? { metadata } : {}),
            ...(auNom !== undefined ? { auNomEtablissement: auNom } : {}),
          })).data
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

  const structured = type === 'evenement' || type === 'formation' || type === 'disponibilite' || type === 'offre_emploi' || type === 'article' || type === 'celebration'
  const personalName = `${user?.prenom ?? ''} ${user?.nom ?? ''}`.trim() || name
  const postingAsEstablishment = Boolean(etablissementNom && asEstablishment)
  const allowedTypes = types.filter((value) => value !== 'offre_emploi' || postingAsEstablishment)
  const displayName = postingAsEstablishment ? (etablissementNom as string) : personalName
  const displayPhoto = postingAsEstablishment ? photo : (user?.photoProfil ?? photo)

  return <form onSubmit={publish} className={`${styles.card} ${styles.composer}`} aria-busy={sending}>
    <div className={styles.composerTop}>
      <ActivityAvatar nom={displayName} photo={displayPhoto} />
      <div className={styles.grow}>
        <label htmlFor={id} className={styles.fieldLabel}>
          {t(CONTENU_LABEL[type].key, { defaultValue: CONTENU_LABEL[type].defaultValue })}
        </label>
        <textarea id={id} className={styles.textarea} rows={3} maxLength={3000} value={content} disabled={sending}
          aria-describedby={error ? `${id}-error` : undefined} aria-invalid={Boolean(error)}
          onChange={(event) => setContent(event.target.value)} placeholder={t('personnel.profil.activite.composerPlaceholder')} />
      </div>
    </div>

    {etablissementNom ? (
      <div className={styles.identitySwitch} role="group" aria-label={t('personnel.profil.activite.publierEnTantQue', { defaultValue: 'Publier en tant que' })}>
        <button type="button" disabled={sending} aria-pressed={asEstablishment} onClick={() => setAsEstablishment(true)}
          className={asEstablishment ? styles.identityActive : ''}>
          {t('personnel.profil.activite.identiteEtablissement', { nom: etablissementNom, defaultValue: '{{nom}}' })}
        </button>
        <button type="button" disabled={sending} aria-pressed={!asEstablishment} onClick={() => { setAsEstablishment(false); if (type === 'offre_emploi') setType('actualite') }}
          className={!asEstablishment ? styles.identityActive : ''}>
          {t('personnel.profil.activite.identitePersonnelle', { nom: personalName, defaultValue: '{{nom}} à titre personnel' })}
        </button>
      </div>
    ) : null}

    <div className={styles.composerTypes} role="group" aria-label={t('personnel.profil.activite.typeLabel')}>
      {allowedTypes.map((value) => {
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

    {structured ? (
      <div className={styles.metaEditor}>
        {type === 'evenement' ? (
          <>
            <div className={styles.metaGrid}>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.evenementDate', { defaultValue: 'Date et heure' })}</span>
                <input type="datetime-local" className={styles.metaInput} value={meta.dateEvenement} disabled={sending}
                  onChange={(event) => setMetaField('dateEvenement', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.evenementFormat', { defaultValue: 'Format' })}</span>
                <select className={styles.metaInput} value={meta.format} disabled={sending}
                  onChange={(event) => setMetaField('format', event.target.value)}>
                  <option value="presentiel">{t('personnel.profil.activite.evenementFormats.presentiel', { defaultValue: 'Sur place' })}</option>
                  <option value="en_ligne">{t('personnel.profil.activite.evenementFormats.en_ligne', { defaultValue: 'En ligne' })}</option>
                  <option value="hybride">{t('personnel.profil.activite.evenementFormats.hybride', { defaultValue: 'Hybride' })}</option>
                </select>
              </label>
            </div>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.evenementLieu', { defaultValue: 'Lieu' })}</span>
              <input className={styles.metaInput} value={meta.lieu} maxLength={160} disabled={sending}
                placeholder={t('personnel.profil.activite.evenementLieuPlaceholder', { defaultValue: 'Salle, adresse ou plateforme' })}
                onChange={(event) => setMetaField('lieu', event.target.value)} />
            </label>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.evenementLien', { defaultValue:"Lien d'inscription" })}</span>
              <input className={styles.metaInput} value={meta.lien} maxLength={500} inputMode="url" disabled={sending}
                placeholder="https://" onChange={(event) => setMetaField('lien', event.target.value)} />
            </label>
          </>
        ) : null}

        {type === 'formation' ? (
          <>
            <div className={styles.metaGrid}>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.formationOrganisme', { defaultValue: 'Organisme de formation' })}</span>
                <input className={styles.metaInput} value={meta.organisme} maxLength={160} disabled={sending} required
                  onChange={(event) => setMetaField('organisme', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.evenementFormat', { defaultValue: 'Format' })}</span>
                <select className={styles.metaInput} value={meta.format} disabled={sending}
                  onChange={(event) => setMetaField('format', event.target.value as EventFormat)}>
                  <option value="presentiel">{t('personnel.profil.activite.evenementFormats.presentiel', { defaultValue: 'Sur place' })}</option>
                  <option value="en_ligne">{t('personnel.profil.activite.evenementFormats.en_ligne', { defaultValue: 'En ligne' })}</option>
                  <option value="hybride">{t('personnel.profil.activite.evenementFormats.hybride', { defaultValue: 'Hybride' })}</option>
                </select>
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.formationDebut', { defaultValue: 'Début (facultatif)' })}</span>
                <input type="date" className={styles.metaInput} value={meta.dateDebut} disabled={sending}
                  onChange={(event) => setMetaField('dateDebut', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.formationFin', { defaultValue: 'Fin (facultatif)' })}</span>
                <input type="date" className={styles.metaInput} value={meta.dateFin} disabled={sending}
                  onChange={(event) => setMetaField('dateFin', event.target.value)} />
              </label>
            </div>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.evenementLieu', { defaultValue: 'Lieu' })}</span>
              <input className={styles.metaInput} value={meta.lieu} maxLength={160} disabled={sending}
                placeholder={t('personnel.profil.activite.evenementLieuPlaceholder', { defaultValue: 'Salle, adresse ou plateforme' })}
                onChange={(event) => setMetaField('lieu', event.target.value)} />
            </label>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.evenementLien', { defaultValue: "Lien d'inscription" })}</span>
              <input className={styles.metaInput} value={meta.lien} maxLength={500} inputMode="url" disabled={sending}
                placeholder="https://" onChange={(event) => setMetaField('lien', event.target.value)} />
            </label>
          </>
        ) : null}

        {type === 'offre_emploi' ? (
          <>
            <div className={styles.metaGrid}>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.offrePoste', { defaultValue: 'Poste à pourvoir' })}</span>
                <input className={styles.metaInput} value={meta.poste} maxLength={120} disabled={sending} required
                  onChange={(event) => setMetaField('poste', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.offreContrat', { defaultValue: 'Contrat' })}</span>
                <input className={styles.metaInput} value={meta.contrat} maxLength={40} disabled={sending}
                  placeholder={t('personnel.profil.activite.offreContratPlaceholder', { defaultValue: 'CDI, CDD, stage' })}
                  onChange={(event) => setMetaField('contrat', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.offreSalaire', { defaultValue: 'Rémunération' })}</span>
                <input className={styles.metaInput} value={meta.salaire} maxLength={80} disabled={sending}
                  onChange={(event) => setMetaField('salaire', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.offreDateLimite', { defaultValue: 'Clôture' })}</span>
                <input type="date" className={styles.metaInput} value={meta.dateLimite} disabled={sending}
                  onChange={(event) => setMetaField('dateLimite', event.target.value)} />
              </label>
            </div>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.evenementLieu', { defaultValue: 'Lieu' })}</span>
              <input className={styles.metaInput} value={meta.lieu} maxLength={160} disabled={sending}
                onChange={(event) => setMetaField('lieu', event.target.value)} />
            </label>
            <div className={styles.metaGrid}>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.offreLienCandidature', { defaultValue: 'Lien pour postuler' })}</span>
                <input className={styles.metaInput} value={meta.lienCandidature} maxLength={500} inputMode="url" disabled={sending}
                  placeholder="https://" onChange={(event) => setMetaField('lienCandidature', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.offreEmail', { defaultValue: 'E-mail de contact' })}</span>
                <input type="email" className={styles.metaInput} value={meta.email} maxLength={160} disabled={sending}
                  onChange={(event) => setMetaField('email', event.target.value)} />
              </label>
            </div>
          </>
        ) : null}

        {type === 'article' ? (
          <>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.articleTitre', { defaultValue:"Titre de l'article" })}</span>
              <input className={styles.metaInput} value={meta.titre} maxLength={160} disabled={sending} required
                onChange={(event) => setMetaField('titre', event.target.value)} />
            </label>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.articleSousTitre', { defaultValue: 'Sous-titre' })}</span>
              <input className={styles.metaInput} value={meta.sousTitre} maxLength={220} disabled={sending}
                onChange={(event) => setMetaField('sousTitre', event.target.value)} />
            </label>
            <p className={styles.metaHint}>
              {t('personnel.profil.activite.articleTempsAuto', {
                count: estimerLecture(content, meta.titre, meta.sousTitre, meta.blocs),
                defaultValue: 'Environ {{count}} min de lecture, calculé automatiquement.',
              })}
            </p>
            <ArticleBodyEditor blocs={meta.blocs} onChange={setBlocs} disabled={sending} />
          </>
        ) : null}

        {type === 'celebration' ? (
          <div className={styles.metaGrid}>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.celebrationOccasion', { defaultValue: 'Occasion' })}</span>
              <input className={styles.metaInput} value={meta.occasion} maxLength={120} disabled={sending} required
                placeholder={t('personnel.profil.activite.celebrationPlaceholder', { defaultValue: 'Nouvelle équipe, inauguration, distinction' })}
                onChange={(event) => setMetaField('occasion', event.target.value)} />
            </label>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.celebrationDate', { defaultValue: 'Date (facultative)' })}</span>
              <input type="date" className={styles.metaInput} value={meta.dateEvenement} disabled={sending}
                onChange={(event) => setMetaField('dateEvenement', event.target.value)} />
            </label>
          </div>
        ) : null}

        {type === 'disponibilite' ? (
          <>
            <fieldset className={styles.dayFieldset}>
              <legend className={styles.fieldLabel}>{t('personnel.profil.activite.disponibiliteJours', { defaultValue: 'Jours de disponibilité' })}</legend>
              <div className={styles.dayPicker} role="group" aria-label={t('personnel.profil.activite.disponibiliteJours', { defaultValue: 'Jours de disponibilité' })}>
                {JOURS_SEMAINE.map((jour) => (
                  <button key={jour.value} type="button" disabled={sending} aria-pressed={meta.jours.includes(jour.value)}
                    className={`${styles.dayButton} ${meta.jours.includes(jour.value) ? styles.dayActive : ''}`}
                    onClick={() => toggleJour(jour.value)}>
                    {t(`personnel.profil.activite.disponibiliteJoursCourts.${jour.value}`)}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className={styles.metaGrid}>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.disponibiliteHeureDebut', { defaultValue: 'À partir de' })}</span>
                <input type="time" className={styles.metaInput} value={meta.heureDebut} disabled={sending}
                  onChange={(event) => setMetaField('heureDebut', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.disponibiliteHeureFin', { defaultValue: "Jusqu'à" })}</span>
                <input type="time" className={styles.metaInput} value={meta.heureFin} disabled={sending}
                  onChange={(event) => setMetaField('heureFin', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.disponibiliteMode', { defaultValue: 'Mode de consultation' })}</span>
                <select className={styles.metaInput} value={meta.disponibiliteMode} disabled={sending}
                  onChange={(event) => setMetaField('disponibiliteMode', event.target.value as EventFormat)}>
                  <option value="presentiel">{t('personnel.profil.activite.evenementFormats.presentiel', { defaultValue: 'Sur place' })}</option>
                  <option value="en_ligne">{t('personnel.profil.activite.evenementFormats.en_ligne', { defaultValue: 'En ligne' })}</option>
                  <option value="hybride">{t('personnel.profil.activite.evenementFormats.hybride', { defaultValue: 'Hybride' })}</option>
                </select>
              </label>
            </div>
            <label className={styles.metaField}>
              <span className={styles.fieldLabel}>{t('personnel.profil.activite.disponibiliteLieu', { defaultValue: 'Lieu de consultation (facultatif)' })}</span>
              <input className={styles.metaInput} value={meta.lieu} maxLength={160} disabled={sending}
                placeholder={t('personnel.profil.activite.evenementLieuPlaceholder', { defaultValue: 'Salle, adresse ou plateforme' })}
                onChange={(event) => setMetaField('lieu', event.target.value)} />
            </label>
            <div className={styles.metaGrid}>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.disponibiliteDateDebut', { defaultValue: 'Valable à partir du (facultatif)' })}</span>
                <input type="date" className={styles.metaInput} value={meta.dateDebut} disabled={sending}
                  onChange={(event) => setMetaField('dateDebut', event.target.value)} />
              </label>
              <label className={styles.metaField}>
                <span className={styles.fieldLabel}>{t('personnel.profil.activite.disponibiliteDateFin', { defaultValue: "Valable jusqu'au (facultatif)" })}</span>
                <input type="date" className={styles.metaInput} value={meta.dateFin} disabled={sending}
                  onChange={(event) => setMetaField('dateFin', event.target.value)} />
              </label>
            </div>
            <p className={styles.metaHint}>
              {t('personnel.profil.activite.disponibiliteAide', { defaultValue: 'Ces horaires sont affichés sur votre profil public dans le fuseau horaire local.' })}
            </p>
          </>
        ) : null}
      </div>
    ) : null}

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

    {document ? <div className={styles.preview}>
      <div className={styles.document}>
        <span className={styles.documentIcon}><FileText aria-hidden="true" /></span>
        <span className={styles.documentBody}>
          <span className={styles.documentName}>{document.name}</span>
          <span className={styles.documentMeta}>{Math.max(1, Math.round(document.size / 1024))} Ko</span>
        </span>
        <button type="button" className={`${styles.button} ${styles.removeInline}`} disabled={sending}
          aria-label={t('personnel.profil.activite.retirerDocument', { defaultValue: 'Retirer le document' })}
          onClick={() => { clearDocument(); setType('actualite') }}>
          <X aria-hidden="true" />
        </button>
      </div>
    </div> : null}
    {video ? <div className={styles.preview}>
      <video className={styles.previewVideo} src={video.url} controls playsInline />
      <button type="button" className={`${styles.button} ${styles.removeImage}`} disabled={sending} aria-label={t('personnel.profil.activite.retirerVideo', { defaultValue: 'Retirer la vidéo' })}
        onClick={() => { clearVideo(); setType('actualite') }}><X aria-hidden="true" /></button>
    </div> : null}
    {image ? <div className={styles.preview}>
      <ActivityImage key={image.url} src={image.url} alt={t('personnel.profil.activite.apercuPhoto')} />
      <button type="button" className={`${styles.button} ${styles.removeImage}`} disabled={sending} aria-label={t('personnel.profil.activite.retirerPhoto')}
        onClick={clearImage}><X aria-hidden="true" /></button>
    </div> : null}
    {error ? <p id={`${id}-error`} role="alert" className={styles.notice}>{error}</p> : null}
    <div className={styles.composerActions}>
      <input ref={imageInput} id={`${id}-image`} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={sending}
        onChange={(event) => { chooseImage(event.target.files?.[0] ?? null); event.target.value = '' }} />
      <input ref={videoInput} id={`${id}-video`} type="file" accept="video/mp4,video/webm,video/quicktime" hidden disabled={sending}
        onChange={(event) => { chooseVideo(event.target.files?.[0] ?? null); event.target.value = '' }} />
      <input ref={documentInput} id={`${id}-document`} type="file"
        accept=".pdf,.doc,.docx,.ppt,.pptx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
        hidden disabled={sending}
        onChange={(event) => { chooseDocument(event.target.files?.[0] ?? null); event.target.value = '' }} />
      <button type="button" className={styles.button} disabled={sending} onClick={() => imageInput.current?.click()}>
        <ImagePlus aria-hidden="true" />{t('personnel.profil.activite.ajouterPhoto')}
      </button>
      <button type="button" className={styles.button} disabled={sending} aria-pressed={type === 'video'} onClick={() => videoInput.current?.click()}>
        <Video aria-hidden="true" />{t('personnel.profil.activite.ajouterVideo', { defaultValue: 'Vidéo' })}
      </button>
      <button type="button" className={styles.button} disabled={sending} aria-pressed={type === 'document'} onClick={() => documentInput.current?.click()}>
        <FileText aria-hidden="true" />{t('personnel.profil.activite.ajouterDocument', { defaultValue: 'Document' })}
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
