export type Scope = 'etablissement' | 'personnel' | 'admin'

export type Hospitalisation = {
  id: number
  numero: string
  centreId?: number | null
  centreNom?: string | null
  patientId?: string | null
  patientNom: string
  patientTelephone?: string | null
  serviceId?: number | null
  serviceNom?: string | null
  chambreId?: number | null
  chambreNumero?: string | null
  chambreConfort?: string | null
  litId?: number | null
  litNumero?: string | null
  statut: string
  modeEntree: string
  provenance?: string | null
  motif?: string | null
  diagnosticEntree?: string | null
  diagnosticPrincipal?: string | null
  dateAdmission: string
  dateSortiePrevue?: string | null
  dateSortieReelle?: string | null
  journees: number
  gardeMaladePresent: boolean
  gardeMaladeNom?: string | null
  gardeMaladeLien?: string | null
  gardeMaladeTelephone?: string | null
  gardeMaladePresence: string
  avance: number
  montantTotal: number
  solde: number
  devise: string
  modePaiement?: string | null
  quittanceNumero?: string | null
  regle: boolean
  commodites?: Array<Record<string, unknown>>
  tarifCommodites?: number
  typeSortie?: string | null
  motifSortie?: string | null
  destination?: string | null
  transport?: string | null
  compteRenduSortie?: string | null
  ordonnanceSortie?: string | null
  signataireNom?: string | null
  signataireFonction?: string | null
  dateSignature?: string | null
  bulletinNumero?: string | null
  mailEnvoye?: boolean
  pushEnvoye?: boolean
  archiveCote?: string | null
  archiveStatut?: string
  archiveDate?: string | null
  notes?: string | null
}

export type HospitalisationEvent = {
  id: number
  type: string
  description: string
  auteur: string
  createdAt: string
}

export type HospitalisationLoan = {
  id: number
  emprunteurNom: string
  emprunteurService?: string | null
  motif?: string | null
  statut: string
  dateSortie: string
  dateRetourPrevue?: string | null
  dateRetour?: string | null
}

export type HospitalisationConfig = {
  id: number
  centreId: number
  prefixeNumero: string
  devise: string
  tarifNuitDefaut: number
  cautionDefaut: number
  conservationAnnees: number
  gardeMaladeAutorise: boolean
  gardeMaladeNuitAutorisee: boolean
  commodites: Array<{ code: string; libelle: string; tarif: number }>
  regles: Record<string, unknown>
  actif: boolean
  updatedAt: string
}

export type HospitalServiceNode = {
  id: number
  code: string
  nom: string
  type: string
  ordre: number
  actif: boolean
  chambres?: HospitalRoomNode[]
}

export type HospitalRoomNode = {
  id: number
  serviceId: number
  numero: string
  libelle: string | null
  confort: string
  capacite: number
  tarifNuit: number
  equipements: string[]
  actif: boolean
  lits?: HospitalBedNode[]
}

export type HospitalBedNode = {
  id: number
  chambreId: number
  numero: string
  statut: string
  type: string
  statutAt: string
}

export type DashboardData = {
  config?: HospitalisationConfig
  counters?: Record<string, number>
  beds?: Record<string, number>
  services?: HospitalServiceNode[]
  recent?: Hospitalisation[]
  global?: Record<string, number>
  etablissements?: Array<Record<string, unknown>>
}

export type Filters = {
  q: string
  statut: string
  service: string
  modeEntree: string
  typeSortie: string
  archiveStatut: string
  gardeMalade: string
  soldeOuvert: string
  dateFrom: string
  dateTo: string
  centre: string
}

export const EMPTY_FILTERS: Filters = {
  q: '',
  statut: '',
  service: '',
  modeEntree: '',
  typeSortie: '',
  archiveStatut: '',
  gardeMalade: '',
  soldeOuvert: '',
  dateFrom: '',
  dateTo: '',
  centre: '',
}
