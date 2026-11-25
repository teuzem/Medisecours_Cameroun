export type VerificationRole = 'medecin' | 'admin' | 'etablissement'

export type Checks = {
  missing: string[]
  errors: string[]
  warnings: string[]
  ok: boolean
}

export type AccreditationDocument = {
  id: number
  type: string
  nom: string
  mime: string
  taille: number
  statut: string
  note: string | null
  creeLe: string
  url: string
}

export type VerificationEvent = {
  id: number
  action: string
  detail: string
  auteur: string
  date: string
  donnees: Record<string, unknown>
}

export type Accreditation = {
  id: number
  specialite: string
  numeroOrdre: string | null
  numeroOrdreNormalise?: string | null
  typeAttestation?: string
  dateDelivrance?: string | null
  dateExpiration?: string | null
  statut: string
  verificationOrdreStatut: string
  verificationOrdreReference?: string | null
  verificationOrdreAt?: string | null
  motifRejet?: string | null
  commentaireAdmin?: string | null
  soumisAt: string | null
  reviewedAt: string | null
  createdAt: string
  controles?: Checks
  documents: AccreditationDocument[]
  evenements?: VerificationEvent[]
  fonction?: string | null
  affiliationStatut?: string | null
  medecin?: MedecinSummary
}

export type MedecinSummary = {
  id: string
  nom: string
  email: string
  telephone?: string | null
  specialite?: string | null
  specialites?: string[]
  numeroOrdre?: string | null
  estValide?: boolean
  verificationIdentiteComplete?: boolean
}

export type ContextDossier = {
  id: number
  specialite: string
  statut: string
  numeroOrdre: string | null
  verificationOrdreStatut: string
  soumisAt: string | null
  documents: number
}

export type ContextStructure = {
  id: number
  statut: string
  fonction: string | null
  salle: string | null
  teleconsultation: boolean
  etablissementId: number | null
  etablissementNom: string | null
  etablissementVille: string | null
  actif: boolean
}

export type VerificationContext = {
  specialites: string[]
  specialite: string | null
  numeroOrdre: string | null
  etablissementActifId: number | null
  dossiers: ContextDossier[]
  structures: ContextStructure[]
  comptes: Record<string, number>
}

export type ContextResponse = {
  etablissementActifId: number | null
  etablissementActifNom: string | null
  etablissements: Array<{
    id: number
    etablissementId: number
    nom: string
    ville: string | null
    fonction: string | null
  }>
  specialites: string[]
}

export type ListResponse = {
  accreditations: Accreditation[]
  specialites?: string[]
  comptes?: Record<string, number>
  total?: number
  centreId?: number
  centreNom?: string
}

export type DetailResponse = {
  accreditation: Accreditation
  medecin: MedecinSummary
  contexte?: VerificationContext
  centre?: { id: number; nom: string }
}

export const DOCUMENT_TYPES = [
  'DIPLOME',
  'ATTESTATION_ORDRE',
  'CARTE_PROFESSIONNELLE',
  'CNI',
  'PHOTO',
  'EQUIVALENCE',
  'CASIER_JUDICIAIRE',
  'ATTESTATION_FORMATION',
  'AUTRE',
] as const

export const REQUIRED_DOCUMENT_TYPES = ['DIPLOME', 'ATTESTATION_ORDRE', 'CNI', 'PHOTO'] as const

export const STATUSES = ['SOUMIS', 'EN_REVUE', 'BROUILLON', 'VALIDE', 'REJETE', 'SUSPENDU'] as const
