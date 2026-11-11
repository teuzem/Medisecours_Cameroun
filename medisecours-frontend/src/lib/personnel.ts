/**
 * Modèle public d'un personnel de santé.
 *
 * Il reflète exactement la charge utile de `GET /api/personnels-publics` :
 * aucune donnée privée (e-mail, téléphone) n'est exposée sur les profils
 * publics. Les helpers ci-dessous centralisent le nom complet et les libellés
 * de poste pour éviter que chaque écran réinvente son propre mapping.
 */
export type PersonnelPublic = {
  id: string
  nom: string
  prenom: string
  photoProfil: string | null
  photoCouverture: string | null
  typePersonnel: string
  fonction: string | null
  numeroOrdre: string | null
  noteMoyenne: number
  totalAvis: number
  estValide: boolean
  estEnLigne?: boolean
  dernierePresence?: string | null
  siteWeb?: string | null
  linkedinUrl?: string | null
  facebookUrl?: string | null
  instagramUrl?: string | null
  xUrl?: string | null
  tiktokUrl?: string | null
  youtubeUrl?: string | null
  etablissement: {
    id: number
    nom: string
    type: string
    ville: string | null
    adresse?: string | null
    telephone?: string | null
    logoUrl: string | null
    imageUrl: string | null
  } | null
  avis?: Array<{
    id: number
    note: number
    commentaire: string | null
    createdAt: string
    auteurId: string | null
    auteurNom: string | null
    auteurPhoto: string | null
  }>
  distribution?: Record<string, number>
}

export const PERSONNEL_TYPES = [
  'RECEPTIONNISTE',
  'INFIRMIER',
  'AIDE_SOIGNANT',
  'PHARMACIEN',
  'AMBULANCIER',
  'SAGE_FEMME',
  'TECHNICIEN_LABO',
  'MANIPULATEUR_RADIO',
  'ARCHIVISTE',
] as const

export type PersonnelType = (typeof PERSONNEL_TYPES)[number]

export function personnelFullName(personnel: Pick<PersonnelPublic, 'prenom' | 'nom'>): string {
  return `${personnel.prenom ?? ''} ${personnel.nom ?? ''}`.replace(/\s+/g, ' ').trim()
}

export function personnelInitials(personnel: Pick<PersonnelPublic, 'prenom' | 'nom'>): string {
  const initiales = `${personnel.prenom?.[0] ?? ''}${personnel.nom?.[0] ?? ''}`.toUpperCase()
  return initiales || 'P'
}

/** Libellé de poste : fonction libre si renseignée, sinon type traduit. */
export function personnelRoleLabel(
  personnel: Pick<PersonnelPublic, 'fonction' | 'typePersonnel'>,
  t: (key: string) => string,
): string {
  return personnel.fonction || t(`personnel.annuaire.types.${personnel.typePersonnel}`)
}
