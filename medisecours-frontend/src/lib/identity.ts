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
 * En-tête d'un message WhatsApp, propre et sans contenu imposé :
 * uniquement les informations réellement connues sont affichées.
 *
 * @param overrides valeurs du formulaire (prioritaires) : nom, email saisis par le visiteur.
 */
export function buildIdentityLines(
  t: TFunction,
  user: any,
  overrides?: { fullName?: string; email?: string },
): string[] {
  const space = resolveIdentitySpace(user?.roles)
  const suffix = space.charAt(0).toUpperCase() + space.slice(1)
  const roleLabel = t(`dashboardFooter.whatsappRole${suffix}`)
  const etablissement = trim(user?.etablissementNom) ?? trim(user?.etablissement?.nom)

  const hour = new Date().getHours()
  const greetingKey = hour < 12 ? 'whatsappGreetingMorning' : hour < 18 ? 'whatsappGreetingAfternoon' : 'whatsappGreetingEvening'

  const intro =
    space === 'visiteur'
      ? t('dashboardFooter.whatsappIntroVisiteur')
      : etablissement
        ? t('dashboardFooter.whatsappIntroRoleEtablissement', { role: roleLabel, etablissement })
        : t('dashboardFooter.whatsappIntroRole', { role: roleLabel })

  const lines = [t(`dashboardFooter.${greetingKey}`), '', intro]

  const fullName = trim(overrides?.fullName) ?? [trim(user?.prenom), trim(user?.nom)].filter(Boolean).join(' ')
  if (fullName) lines.push(t('dashboardFooter.whatsappIdentityLine', { fullName }))

  if (user) {
    lines.push(t('dashboardFooter.whatsappRoleLine', { role: roleLabel }))
  }

  const specialite = trim(user?.specialite)
  if (specialite) lines.push(t('dashboardFooter.whatsappSpecialiteLine', { specialite }))

  const numeroOrdre = trim(user?.numeroOrdre)
  if (numeroOrdre) lines.push(t('dashboardFooter.whatsappOrdreLine', { numeroOrdre }))

  if (etablissement) lines.push(t('dashboardFooter.whatsappEtablissementLine', { etablissement }))

  const email = trim(overrides?.email) ?? trim(user?.email)
  if (email) lines.push(t('dashboardFooter.whatsappEmailLine', { email }))

  const telephone = trim(user?.telephone)
  if (telephone) lines.push(t('dashboardFooter.whatsappTelephoneLine', { telephone }))

  if (user?.id) lines.push(t('dashboardFooter.whatsappAccountLine', { id: user.id }))

  return lines
}
