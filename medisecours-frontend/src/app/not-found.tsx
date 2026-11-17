'use client'

import ErrorShell from '../components/ui/ErrorShell'

/**
 * Route inexistante : shell d'erreur unique de la plateforme.
 */
export default function NotFound() {
  return <ErrorShell kind="notFound" />
}
