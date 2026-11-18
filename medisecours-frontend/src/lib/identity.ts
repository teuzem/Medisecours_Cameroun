import type { TFunction } from 'i18next'

export type IdentitySpace = 'patient' | 'medecin' | 'personnel' | 'gestionnaire' | 'admin' | 'visiteur'

export function resolveIdentitySpace(roles: unknown): IdentitySpace {
  const list = Array.isArray(roles) ? roles.filter((r): r is string => typeof r === 'string') : []
  if (list.includes('ROLE_ADMIN')) return 'admin'
  if (list.includes('ROLE_MEDECIN')) return 'medecin'
  if (list.includes('ROLE_PERSONNEL')) return 'personnel'
  if (list.includes('ROLE_ETABLISSEMENT')) return 'gestionnaire'
  if (list.includes('ROLE_PATIENT')) return 'patient'
  return 'visiteur'
}

const trim = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

/**
 * Corps d'identification bilingue (clés dashboardFooter.whatsapp*) :
 * nom, rôle, spécialité, n° d'ordre, établissement, email, téléphone, ID compte.
 * Les champs absents du profil affichent « non renseigné ».
 */
export function buildIdentityLines(t: TFunction, user: any): string[] {
  const space = resolveIdentitySpace(user?.roles)
  const suffix = space.charAt(0).toUpperCase() + space.slice(1)
  const spaceLabel = t(`dashboardFooter.whatsappSpace${suffix}`)
  const roleLabel = t(`dashboardFooter.whatsappRole${suffix}`)
  const unknown = t('dashboardFooter.whatsappUnknown')

  const fullName = [trim(user?.prenom), trim(user?.nom)].filter(Boolean).join(' ') || unknown
  const specialite = trim(user?.specialite)
  const numeroOrdre = trim(user?.numeroOrdre)
  const etablissement =
    trim(user?.etablissementNom) ?? trim(user?.etablissement?.nom)

  const lines = [
    t('dashboardFooter.whatsappGreeting'),
    '',
    t('dashboardFooter.whatsappIntro', { space: spaceLabel }),
    t('dashboardFooter.whatsappIdentityLine', { fullName }),
    t('dashboardFooter.whatsappRoleLine', { role: roleLabel }),
  ]
  if (specialite) lines.push(t('dashboardFooter.whatsappSpecialiteLine', { specialite }))
  if (numeroOrdre) lines.push(t('dashboardFooter.whatsappOrdreLine', { numeroOrdre }))
  lines.push(t('dashboardFooter.whatsappEtablissementLine', { etablissement: etablissement ?? unknown }))
  lines.push(t('dashboardFooter.whatsappEmailLine', { email: trim(user?.email) ?? unknown }))
  lines.push(t('dashboardFooter.whatsappTelephoneLine', { telephone: trim(user?.telephone) ?? unknown }))
  lines.push(t('dashboardFooter.whatsappAccountLine', { id: user?.id ?? unknown }))
  return lines
}
