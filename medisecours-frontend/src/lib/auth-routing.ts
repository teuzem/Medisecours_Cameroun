type AuthenticatedUser = {
  roles?: string[]
}

const STAFF_HOME: Array<[string, string]> = [
  ['ROLE_ADMIN', '/admin'],
  ['ROLE_MEDECIN', '/medecin'],
  ['ROLE_ETABLISSEMENT', '/espace-etablissement'],
  ['ROLE_PERSONNEL', '/personnel/tableau-de-bord'],
]

const ADMIN_ROLES = ['ROLE_ADMIN', 'ROLE_SUPER_ADMIN']
export const ADMIN_PORTAL_REQUIRED_CODE = 'ADMIN_PORTAL_REQUIRED'

/** Vrai pour un compte d'administration, quel que soit le portail utilisé. */
export function isAdminProfile(user: AuthenticatedUser | null | undefined): boolean {
  return ADMIN_ROLES.some((role) => user?.roles?.includes(role))
}

/**
 * Le serveur refuse déjà les administrateurs sur les formulaires grand public.
 * Ce garde-fou côté client empêche en plus la session d'être mémorisée si une
 * réponse inattendue contenait un profil d'administration.
 */
export function adminPortalRequiredError(): Error & { code: string } {
  const error = new Error('Compte réservé au portail d’administration.') as Error & { code: string }
  error.code = ADMIN_PORTAL_REQUIRED_CODE
  return error
}

export function isAdminPortalRequiredError(error: unknown): boolean {
  return Boolean(
    error
    && typeof error === 'object'
    && (error as { code?: unknown }).code === ADMIN_PORTAL_REQUIRED_CODE,
  )
}

/**
 * Destination d'accueil selon le rôle.
 *
 * Un membre du personnel soignant ne doit jamais atterrir sur la page publique
 * de connexion `/personnel` après authentification : c'est un portail, pas un
 * tableau de bord. On renvoie donc chaque rôle vers son espace de travail réel.
 * Les patients conservent un deep-link explicite lorsqu'il est fourni.
 */
/** Chemin vers la page Sécurité du tableau de bord correspondant au rôle. */
export function securityPathForUser(user: AuthenticatedUser): string {
  for (const [role, home] of STAFF_HOME) {
    if (user.roles?.includes(role)) {
      if (role === 'ROLE_ETABLISSEMENT') return '/espace-etablissement/securite'
      if (role === 'ROLE_PERSONNEL') return '/personnel/securite'
      return `${home}/securite`
    }
  }

  return '/patient/securite'
}

export function destinationForUser(user: AuthenticatedUser, requestedPath = '/') {
  for (const [role, home] of STAFF_HOME) {
    if (user.roles?.includes(role)) return home
  }

  if (user.roles?.includes('ROLE_PATIENT')) {
    const safePath = requestedPath.startsWith('/') && !requestedPath.startsWith('//') ? requestedPath : '/patient'
    return safePath === '/' ? '/patient' : safePath
  }

  return requestedPath.startsWith('/') && !requestedPath.startsWith('//') ? requestedPath : '/'
}
