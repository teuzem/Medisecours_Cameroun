/**
 * Matrice de capacités du personnel d'établissement (front).
 *
 * Source de vérité miroir de `PersonnelAccessTrait::GROUP_*` côté backend.
 * Aucun écran ne doit afficher ou rendre accessible une fonctionnalité hors
 * de ces groupes : le back reste la frontière de sécurité, le front évite
 * d'exposer des actions interdites et explique le refus.
 */

export type TypePersonnel =
  | 'RECEPTIONNISTE'
  | 'INFIRMIER'
  | 'AIDE_SOIGNANT'
  | 'SAGE_FEMME'
  | 'TECHNICIEN_LABO'
  | 'MANIPULATEUR_RADIO'
  | 'ARCHIVISTE'
  | 'PHARMACIEN'
  | 'AMBULANCIER'

export const TYPES_PERSONNEL: TypePersonnel[] = [
  'RECEPTIONNISTE',
  'INFIRMIER',
  'AIDE_SOIGNANT',
  'SAGE_FEMME',
  'TECHNICIEN_LABO',
  'MANIPULATEUR_RADIO',
  'ARCHIVISTE',
  'PHARMACIEN',
  'AMBULANCIER',
]

export const GROUP_ACCUEIL: readonly TypePersonnel[] = ['RECEPTIONNISTE', 'INFIRMIER', 'AIDE_SOIGNANT']
export const GROUP_SOINS: readonly TypePersonnel[] = ['INFIRMIER', 'AIDE_SOIGNANT']
export const GROUP_VACCINATION: readonly TypePersonnel[] = ['SAGE_FEMME', 'INFIRMIER', 'AIDE_SOIGNANT']
export const GROUP_CERTIFIES: readonly TypePersonnel[] = ['INFIRMIER', 'SAGE_FEMME']
export const GROUP_DOSSIER_LECTURE: readonly TypePersonnel[] = [
  'RECEPTIONNISTE',
  'INFIRMIER',
  'AIDE_SOIGNANT',
  'SAGE_FEMME',
  'TECHNICIEN_LABO',
  'MANIPULATEUR_RADIO',
  'ARCHIVISTE',
]
export const GROUP_DOCUMENTS: readonly TypePersonnel[] = GROUP_DOSSIER_LECTURE
export const GROUP_NOTES_CLINIQUES: readonly TypePersonnel[] = ['INFIRMIER', 'AIDE_SOIGNANT', 'SAGE_FEMME']

/** Actions liées aux pages et fonctionnalités du circuit personnel. */
export const CAPABILITIES = {
  /** Suivi temps réel (compteurs établissement). */
  suivi: GROUP_ACCUEIL,
  /** Cerveau accueil : admissions + recueil des constantes. */
  accueil: GROUP_ACCUEIL,
  /** Feuille de soins. */
  soins: GROUP_SOINS,
  /** Feuille de nursing. */
  nursing: GROUP_SOINS,
  /** Circuit de maternité (CPN, accouchement, postnatal). */
  maternite: ['SAGE_FEMME'] as readonly TypePersonnel[],
  /** Suivi vaccinal EPI. */
  vaccinations: GROUP_VACCINATION,
  /** Émission de documents officiels signés + cachetés. */
  documentOfficiel: GROUP_CERTIFIES,
  /** Clôture signée d'un dossier médical. */
  clotureDossier: GROUP_CERTIFIES,
  /** Notes cliniques de type NOTE. */
  noteClinique: GROUP_NOTES_CLINIQUES,
  /** Résultats de laboratoire (note LABO). */
  noteLabo: ['TECHNICIEN_LABO'] as readonly TypePersonnel[],
  /** Compte rendus d'imagerie (note RADIO). */
  noteRadio: ['MANIPULATEUR_RADIO'] as readonly TypePersonnel[],
  /** Lecture des documents officiels de l'établissement. */
  documentsListe: GROUP_DOCUMENTS,
  /** Lecture des dossiers (liste + chronologie). */
  dossiersLecture: GROUP_DOSSIER_LECTURE,
} as const

export type Capability = keyof typeof CAPABILITIES

export function canFor(capability: Capability, typePersonnel: string | null | undefined): boolean {
  if (!typePersonnel) return false
  return (CAPABILITIES[capability] as readonly string[]).includes(typePersonnel)
}

/** Types de note proposés à ce rôle (les options d'écriture sont masquées le cas échéant). */
export function noteTypesPour(typePersonnel: string | null | undefined): string[] {
  const types: string[] = []
  if (canFor('noteClinique', typePersonnel)) types.push('NOTE')
  if (canFor('noteLabo', typePersonnel)) types.push('LABO')
  if (canFor('noteRadio', typePersonnel)) types.push('RADIO')
  return types
}
