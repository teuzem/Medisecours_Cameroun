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
  type: 'patient' | 'medecin' | 'personnel' | 'etablissement' | 'admin'
  typePersonnel: string | null
  fonction: string | null
  etablissement: string | null
}

export type PublicationCommentaire = {
  id: number
  publicationId: number
  contenu: string
  createdAt: string
  auteur: PublicationAuteur | null
  peutSupprimer: boolean
}

export type PersonnelPublication = {
  id: number
  personnelId?: string
  contenu: string
  imageUrl: string | null
  createdAt: string
  updatedAt: string
  auteur: PublicationAuteur | null
  nbJaime: number
  aime: boolean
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
): ActivityKey | null {
  if (previous && (previous.items.length === 0 || previous.page * previous.limit >= previous.total)) return null
  const url = publicationId === undefined
    ? `/api/personnels-publics/${encodeURIComponent(personnelId)}/publications`
    : `/api/publications/${publicationId}/commentaires`
  return [publicationId === undefined ? 'personnel-feed' : 'personnel-comments', personnelId, identity,
    `${url}?page=${pageIndex + 1}&limit=${publicationId === undefined ? 8 : 20}`]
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

export function publicationIdFromHash(hash: string): number | null {
  const match = /^#publication-([1-9]\d*)$/.exec(hash)
  const id = match ? Number(match[1]) : NaN
  return Number.isSafeInteger(id) ? id : null
}

export function publicAuthorHref(auteur: PublicationAuteur | null): string | null {
  if (!auteur?.id) return null
  if (auteur.type === 'personnel') return `/personnel/${encodeURIComponent(auteur.id)}`
  if (auteur.type === 'medecin') return `/medecins/${encodeURIComponent(auteur.id)}`
  return null // Never manufacture a public patient, admin or manager profile.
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
