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
