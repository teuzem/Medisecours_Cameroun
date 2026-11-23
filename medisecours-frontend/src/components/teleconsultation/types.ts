export type Booking = {
  id: number
  statut: string
  motif?: string | null
  compteRendu?: string | null
  notesTeleconsultation?: string | null
  dateConsultation?: string | null
  specialite?: string | null
  mode: string
  montant: number
  devise: string
  dateDebut?: string | null
  dateFin?: string | null
  statutRendezVous: string
  paymentProvider?: string | null
  paymentReference?: string | null
  paymentStatus: string
  meetingProvider?: string | null
  meetingUrl?: string | null
  meetingAccessible: boolean
  meetingId?: string | null
  googleEventId?: string | null
  reunionOuverteAt?: string | null
  termineeAt?: string | null
  reminderOffsets?: number[]
  rappels?: Array<{ offset: number; statut: string; fireAt: string }>
  patient?: { id?: string; nom?: string; prenom?: string; email?: string }
  medecin?: { id?: string; nom?: string; prenom?: string; email?: string }
  etablissement?: { id?: number; nom?: string }
}

export type AvailabilityBlock = {
  id: string
  jourSemaine: number | null
  dateExacte?: string | null
  heureDebut: string
  heureFin: string
  actif: boolean
}

export type Absence = {
  id: number
  dateDebut: string
  dateFin: string
  type: string
  motif?: string | null
}

export type Tarif = {
  id: number
  centreId: number
  centreNom?: string
  specialite: string
  montant: number
  devise: string
  dureeMinutes: number
  teleconsultation: boolean
  actif: boolean
}

export type Analytics = {
  periodeJours: number
  consultations: number
  parStatut: Record<string, number>
  chiffreAffaires: number
  paiementsReussis: number
  encaisse: number
  parJour: Array<{ jour: string; total: number }>
  parMedecin: Array<{ medecinId: string; nom: string; prenom: string; total: number; montant: number }>
}

export type Slot = { start: string; end: string; disponible: boolean; motif: string }

export const MEETING_PROVIDERS = ['GOOGLE_MEET', 'ZOOM'] as const
