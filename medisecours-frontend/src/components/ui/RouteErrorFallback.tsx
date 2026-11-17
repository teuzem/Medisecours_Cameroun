'use client'

import { useEffect } from 'react'
import ErrorShell from './ErrorShell'

/**
 * Limite d'erreur partagée par les segments de l'application. L'erreur est
 * journalisée en console (visible dans les outils de développement) et la
 * référence est transmise à l'écran d'erreur pour affichage en un clic.
 */
export default function RouteErrorFallback({
  error,
  retry,
  homeHref = '/',
}: {
  error: Error & { digest?: string }
  retry: () => void
  homeHref?: string
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return <ErrorShell kind="serverError" digest={error?.digest} error={error} retry={retry} homeHref={homeHref} />
}
