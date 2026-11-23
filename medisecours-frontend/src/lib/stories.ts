/** Types et helpers partagés par les témoignages MediSecours+ (Stories). */

export type StoryAuthor = {
  id?: string
  nom?: string | null
  prenom?: string | null
  photoProfil?: string | null
  type?: string
  roleLabel: string
  fonction?: string | null
}

export type Story = {
  id: number
  titre: string
  slug: string
  resume?: string | null
  extrait?: string
  contenu?: TiptapDoc | null
  couverture?: string | null
  auteur: StoryAuthor
  statut?: 'BROUILLON' | 'PUBLIE'
  vues?: number
  createdAt?: string
  publishedAt?: string | null
}

export type TiptapNode = {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  content?: TiptapNode[]
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>
}

export type TiptapDoc = { type: 'doc'; content?: TiptapNode[] }

export const EMPTY_DOC: TiptapDoc = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}

export const STORIES_KEY = '/api/stories?limit=20'
export const MY_STORIES_KEY = '/api/stories/mine'
export const storyKey = (slug: string) => `/api/stories/${encodeURIComponent(slug)}`

/** Un administrateur (ou super administrateur) ne peut pas rédiger de story. */
export function canWriteStories(user: { roles?: string[] } | null | undefined): boolean {
  if (!user) return false
  const roles = user.roles ?? []
  return roles.includes('ROLE_USER')
    && !roles.includes('ROLE_ADMIN')
    && !roles.includes('ROLE_SUPER_ADMIN')
}

export function authorName(author: StoryAuthor): string {
  return `${author.prenom ?? ''} ${author.nom ?? ''}`.replace(/\s+/g, ' ').trim() || 'Membre de la plateforme'
}

/** Extrait le texte d'un document Tiptap pour l'aperçu du carrousel. */
export function storyText(doc?: TiptapDoc | null): string {
  if (!doc) return ''
  const parts: string[] = []
  const visit = (node: TiptapNode) => {
    if (node.text) parts.push(node.text)
    node.content?.forEach(visit)
  }
  doc.content?.forEach(visit)
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

export function formatStoryDate(value?: string | null, locale = 'fr-FR'): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}
