/**
 * Types du fil d'activité public d'un professionnel de santé.
 *
 * Le serveur ne renvoie que des données publiques : identité professionnelle,
 * texte de la publication, photo jointe, réactions et commentaires. Aucun
 * email, téléphone ou identifiant privé n'est exposé.
 */
export type PublicationAuteur = {
  id: string
  nom: string | null
  prenom: string | null
  photoProfil: string | null
  type: 'patient' | 'medecin' | 'personnel' | 'etablissement' | 'centre' | 'admin'
  typePersonnel: string | null
  fonction: string | null
  etablissement: string | null
}

export type PublicationType =
  | 'actualite'
  | 'conseil'
  | 'disponibilite'
  | 'formation'
  | 'video'
  | 'sondage'
  | 'document'
  | 'evenement'
  | 'offre_emploi'
  | 'article'
  | 'celebration'

/** Formats illustrés qui passent par une zone de publication dédiée. */
export const MEDIA_PUBLICATION_TYPES: readonly PublicationType[] = ['video', 'sondage', 'document']

export type ReactionType = 'like' | 'love' | 'support' | 'celebrate' | 'insightful'

export const PUBLICATION_TYPES: readonly PublicationType[] = [
  'actualite',
  'conseil',
  'disponibilite',
  'formation',
  'evenement',
  'offre_emploi',
  'article',
  'celebration',
  'video',
  'document',
  'sondage',
]

/** Le recrutement est réservé aux établissements de santé. */
export const PERSONNEL_PUBLICATION_TYPES: readonly PublicationType[] = PUBLICATION_TYPES.filter(
  (type) => type !== 'offre_emploi',
)

export type ArticleBloc =
  | { type: 'paragraphe'; texte: string }
  | { type: 'titre'; niveau: 2 | 3; texte: string }
  | { type: 'liste'; ordonnee?: boolean; items: string[] }
  | { type: 'citation'; texte: string; auteur?: string | null }
  | { type: 'code'; langage?: string | null; code: string }
  | { type: 'tableau'; entetes: string[]; lignes: string[][]; legende?: string | null }
  | { type: 'formule'; latex: string; legende?: string | null }
  | { type: 'graphique'; titre?: string | null; donnees: { label: string; valeur: number }[] }

export type ArticleBlocType = ArticleBloc['type']

export const ARTICLE_BLOC_TYPES: readonly ArticleBlocType[] = [
  'paragraphe',
  'titre',
  'liste',
  'citation',
  'code',
  'tableau',
  'formule',
  'graphique',
]

export type PublicationMetadata = {
  dateEvenement?: string | null
  format?: 'presentiel' | 'en_ligne' | 'hybride' | null
  jours?: number[] | null
  heureDebut?: string | null
  heureFin?: string | null
  mode?: 'presentiel' | 'en_ligne' | 'hybride' | null
  dateDebut?: string | null
  dateFin?: string | null
  lieu?: string | null
  lien?: string | null
  poste?: string | null
  contrat?: string | null
  salaire?: string | null
  organisme?: string | null
  dateLimite?: string | null
  lienCandidature?: string | null
  email?: string | null
  titre?: string | null
  sousTitre?: string | null
  tempsLecture?: number | null
  blocs?: ArticleBloc[] | null
  occasion?: string | null
}

export type PublicationEtablissement = {
  id: number
  nom: string | null
  ville: string | null
  region: string | null
  type: string | null
  logoUrl: string | null
}

export type SondageOption = {
  index: number
  label: string
  votes: number
  pourcentage: number
}

export type SondageResultat = {
  options: SondageOption[]
  totalVotes: number
  monOption: number | null
}

export const REACTIONS: readonly ReactionType[] = [
  'like',
  'love',
  'support',
  'celebrate',
  'insightful',
]

export type PublicationCommentaire = {
  id: number
  publicationId: number
  parentId: number | null
  contenu: string
  createdAt: string
  auteur: PublicationAuteur | null
  nbJaime: number
  aime: boolean
  reaction: ReactionType | null
  peutSupprimer: boolean
}

export type PersonnelPublication = {
  id: number
  personnelId?: string
  etablissementId?: number | null
  contenu: string
  type?: PublicationType
  imageUrl: string | null
  videoUrl: string | null
  documentUrl: string | null
  documentNom: string | null
  documentTaille: number | null
  sondage: SondageResultat | null
  metadata: PublicationMetadata | null
  etablissement: PublicationEtablissement | null
  auNomEtablissement?: boolean
  createdAt: string
  updatedAt: string
  auteur: PublicationAuteur | null
  nbJaime: number
  aime: boolean
  reaction: ReactionType | null
  reactions: Partial<Record<ReactionType, number>>
  nbPartages: number
  aPartage: boolean
  enregistre: boolean
  nbCommentaires: number
  commentaires: PublicationCommentaire[]
  peutModifier: boolean
  peutSupprimer: boolean
}

export type PublicationsPage = {
  items: PersonnelPublication[]
  total: number
  page: number
  limit: number
  peutPublier?: boolean
  peutPublierAuNom?: boolean
}

export type AnnonceCategorie =
  | 'information'
  | 'urgence'
  | 'evenement'
  | 'recrutement'
  | 'service'
  | 'prevention'
  | 'offre_emploi'
  | 'opportunite'
  | 'campagne'
  | 'communique'
  | 'travaux'

export const ANNONCE_CATEGORIES: readonly AnnonceCategorie[] = [
  'information',
  'urgence',
  'evenement',
  'recrutement',
  'service',
  'prevention',
  'offre_emploi',
  'opportunite',
  'campagne',
  'communique',
  'travaux',
]

/** Annonce publiée par l'établissement d'exercice du professionnel. */
export type AnnonceEtablissement = {
  id: number
  titre: string
  contenu: string
  categorie: AnnonceCategorie
  lien: string | null
  imageUrl: string | null
  createdAt: string
  updatedAt: string
  expireAt: string | null
  expiree: boolean
  auteur: { id: string; nom: string | null; prenom: string | null; photoProfil: string | null } | null
  etablissement: {
    id: number
    nom: string | null
    ville: string | null
    region: string | null
    logoUrl: string | null
  } | null
  peutModifier: boolean
}

export type AnnoncesResponse = {
  items: AnnonceEtablissement[]
  peutGerer: boolean
}

export function sondageOptionsValides(options: string[]): boolean {
  const cleaned = options.map((option) => option.trim()).filter(Boolean)
  return cleaned.length >= 2
    && cleaned.length <= 6
    && cleaned.every((option) => Array.from(option).length <= 120)
    && new Set(cleaned).size === cleaned.length
}

export function annonceActive(annonce: AnnonceEtablissement): boolean {
  return !annonce.expiree && (!annonce.expireAt || new Date(annonce.expireAt).getTime() > Date.now())
}

export type CommentairesPage = {
  items: PublicationCommentaire[]
  total: number
  page: number
  limit: number
}

export type PersonnelActiviteEvent = {
  personnelId: string
  publicationId: number
  action: string
}

export type ActivityKey = readonly [string, string, string, string]

export function activityIdentity(userId: string | null, token: string | null): string {
  return JSON.stringify([userId, token])
}

/** Every page, including anonymous reads, belongs to one profile and auth session. */
export function activityPageKey(
  personnelId: string,
  identity: string,
  pageIndex: number,
  previous: { items: unknown[]; page: number; limit: number; total: number } | null,
  publicationId?: number,
  profileType: 'personnel' | 'medecin' = 'personnel',
): ActivityKey | null {
  if (previous && (previous.items.length === 0 || previous.page * previous.limit >= previous.total)) return null
  const url = publicationId === undefined
    ? `/api/${profileType === 'medecin' ? 'medecins-publics' : 'personnels-publics'}/${encodeURIComponent(personnelId)}/publications`
    : `/api/publications/${publicationId}/commentaires`
  return [publicationId === undefined ? 'personnel-feed' : 'personnel-comments', personnelId, identity,
    `${url}?page=${pageIndex + 1}&limit=${publicationId === undefined ? 8 : 50}`]
}

/** Same pagination contract for the public social feed of a health establishment. */
export function etablissementActivityPageKey(
  centreId: number,
  identity: string,
  pageIndex: number,
  previous: { items: unknown[]; page: number; limit: number; total: number } | null,
): ActivityKey | null {
  if (previous && (previous.items.length === 0 || previous.page * previous.limit >= previous.total)) return null
  return ['etablissement-feed', String(centreId), identity,
    `/api/etablissements/${centreId}/publications?page=${pageIndex + 1}&limit=8`]
}

/** Offset pagination can overlap when newer entries arrive; the first copy wins. */
export function uniqueActivityItems<T extends { id: number }>(items: T[]): T[] {
  const seen = new Set<number>()
  return items.filter((item) => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

export function patchPublicationPages(
  pages: PublicationsPage[] | undefined,
  id: number,
  patch: Partial<PersonnelPublication>,
): PublicationsPage[] | undefined {
  return pages?.map((page) => ({
    ...page,
    items: page.items.map((item) => item.id === id ? { ...item, ...patch } : item),
  }))
}

export function patchCommentPages(
  pages: CommentairesPage[] | undefined,
  id: number,
  patch: Partial<PublicationCommentaire>,
): CommentairesPage[] | undefined {
  return pages?.map((page) => ({
    ...page,
    items: page.items.map((item) => item.id === id ? { ...item, ...patch } : item),
  }))
}

export function insertPublication(pages: PublicationsPage[] | undefined, publication: PersonnelPublication): PublicationsPage[] {
  if (!pages?.length) return [{ items: [publication], total: 1, page: 1, limit: 8 }]
  const exists = pages.some((page) => page.items.some((item) => item.id === publication.id))
  return pages.map((page, index) => ({
    ...page,
    total: page.total + (exists ? 0 : 1),
    items: index === 0
      ? [publication, ...page.items.filter((item) => item.id !== publication.id)]
      : page.items.filter((item) => item.id !== publication.id),
  }))
}

export function reactionTotal(reactions: Partial<Record<ReactionType, number>> | undefined | null): number {
  if (!reactions) return 0
  return REACTIONS.reduce((total, reaction) => total + Number(reactions[reaction] ?? 0), 0)
}

/** Adds one reaction and removes the previous one for an optimistic local update. */
export function applyReaction(
  reactions: Partial<Record<ReactionType, number>> | undefined,
  previous: ReactionType | null,
  next: ReactionType | null,
): Partial<Record<ReactionType, number>> {
  const draft: Partial<Record<ReactionType, number>> = { ...(reactions ?? {}) }
  if (previous) draft[previous] = Math.max(0, Number(draft[previous] ?? 0) - 1)
  if (next) draft[next] = Number(draft[next] ?? 0) + 1
  return draft
}

export function publicationIdFromHash(hash: string): number | null {
  const match = /^#publication-([1-9]\d*)$/.exec(hash)
  const id = match ? Number(match[1]) : NaN
  return Number.isSafeInteger(id) ? id : null
}

export function publicAuthorHref(auteur: PublicationAuteur | null): string | null {
  if (!auteur?.id) return null
  if (auteur.type === 'personnel') return `/personnel/${encodeURIComponent(auteur.id)}`
  if (auteur.type === 'medecin') return `/medecins/${encodeURIComponent(auteur.id)}`
  if (auteur.type === 'centre') return `/etablissements/${encodeURIComponent(auteur.id)}`
  return null // Never manufacture a public patient, admin or manager profile.
}

/**
 * Author-provided links are rendered as anchors, so only http(s) and explicit
 * mailto addresses are accepted. Anything else is dropped instead of executed.
 */
export function safeUrl(value: string | null | undefined, options: { mailto?: boolean } = {}): string | null {
  if (!value) return null
  const raw = value.trim()
  if (!raw) return null
  if (options.mailto && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return `mailto:${raw}`
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

export function validPublicationContent(content: string, hasImage: boolean): boolean {
  const length = Array.from(content.trim()).length
  return length <= 3000 && (length >= 3 || (hasImage && length === 0))
}

export function activityError(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: { detail?: unknown; error?: unknown } } })?.response?.data
  const detail = data?.detail || data?.error
  return typeof detail === 'string' && detail.trim() ? detail : fallback
}

/** The lock is acquired synchronously, before React can render a disabled button. */
export async function withActivityLock<K>(locks: Set<K>, key: K, task: () => Promise<void>): Promise<void> {
  if (locks.has(key)) return
  locks.add(key)
  try {
    await task()
  } finally {
    locks.delete(key)
  }
}
