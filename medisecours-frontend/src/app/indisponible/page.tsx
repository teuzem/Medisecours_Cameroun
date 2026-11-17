'use client'

import ErrorShell from '../../components/ui/ErrorShell'

/**
 * Page de maintenance / indisponibilité serveur (HTTP 503).
 * Affichée quand l'API est en panne ou en maintenance technique : un geste
 * pour recharger, un chemin de sortie, et le support au bout du fil.
 */
export default function IndisponiblePage() {
  return <ErrorShell kind="unavailable" />
}
