'use client'

import RouteErrorFallback from '../components/ui/RouteErrorFallback'

/**
 * Frontière de secours racine : capture les erreurs de rendu non gérées
 * par les frontières des espaces (personnel, médecin, établissement, admin,
 * patient) et les routes publiques. Affiche un écran de récupération au
 * lieu d'une page blanche ou du 500 brut du serveur.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return <RouteErrorFallback error={error} retry={reset} />
}
