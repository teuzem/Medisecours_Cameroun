import { resolveImgPath } from './config'

export type TeamMember = {
  id: number
  fullName: string
  role: string
  bio: string | null
  photo: string | null
  photoPosition: 'center' | 'top' | 'bottom'
  socialLinks: Record<string, string>
  displayOrder: number
  isFounder: boolean
  active: boolean
}

export type TeamPayload = Omit<TeamMember, 'id'>

export const SOCIAL_NETWORKS = [
  'linkedin', 'x', 'facebook', 'instagram', 'youtube', 'tiktok', 'threads',
  'github', 'gitlab', 'stackoverflow', 'medium', 'substack', 'telegram',
  'whatsapp', 'pinterest', 'dribbble', 'behance', 'website',
] as const

export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number]

/** Les portraits livrés avec le projet sont des fichiers publics du frontend ;
 *  les portraits téléversés par l'admin sont servis par l'API. */
export function resolveTeamPhoto(photo: string | null | undefined): string | null {
  if (!photo) return null
  if (photo.startsWith('/images/')) return photo
  return resolveImgPath(photo)
}
