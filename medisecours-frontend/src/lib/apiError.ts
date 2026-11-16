/**
 * Extraction d'un message d'erreur lisible depuis n'importe quelle erreur
 * axios/SWR. Le backend répond au format problème (Symfony) :
 *   { error, detail, status, title? }
 * ou en JSON applicatif : { error, message? }.
 *
 * Règles :
 * - on pioche `error`, puis `detail`, puis `message`, puis `hydra:description` ;
 * - si le corps est une chaîne courte et non vide, on la renvoie ;
 * - un statut 401/403/429 remonte le message du serveur s'il existe,
 *   sinon un libellé générique compréhensible ;
 * - jamais de "Internal Server Error" brut ni de objet sérialisé.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') {
    return fallback
  }

  const err = error as {
    response?: { status?: number; data?: unknown }
    message?: string
  }
  const status = err.response?.status
  const data = err.response?.data

  if (data && typeof data === 'object') {
    const body = data as Record<string, unknown>
    for (const key of ['error', 'detail', 'message', 'hydra:description', 'description'] as const) {
      const value = body[key]
      if (typeof value === 'string' && sanitize(value)) return sanitize(value) as string
    }
    for (const key of ['errors', 'violations'] as const) {
      const value = body[key]
      const first = firstViolation(value)
      if (first) return first
    }
  } else if (typeof data === 'string') {
    const value = sanitize(data)
    if (value) return value
  }

  if (status === 429) return 'Trop de tentatives. Réessayez dans quelques instants.'
  if (status === 401) return 'Session expirée. Reconnectez-vous.'
  if (status === 403) return 'Accès refusé.'
  if (status && status >= 500) return 'Une erreur interne est survenue. Réessayez plus tard.'

  return fallback
}

function sanitize(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  // Ne jamais afficher les enveloppes de framework ni le HTML brut.
  if (/^<!doctype|^<html/i.test(trimmed)) return null
  // Enveloppes génériques renvoyées par Symfony en production : sans valeur.
  if (/^(internal server error|an error occurred|server error|erreur interne|not found)$/i.test(trimmed)) return null
  return trimmed.length > 300 ? `${trimmed.slice(0, 297)}…` : trimmed
}

function firstViolation(value: unknown): string | null {
  if (!value) return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const candidate = violationText(item)
      if (candidate) return candidate
    }
    return null
  }
  if (typeof value === 'object') {
    return violationText(value)
  }
  return null
}

function violationText(item: unknown): string | null {
  if (typeof item === 'string') return sanitize(item)
  if (!item || typeof item !== 'object') return null
  const entry = item as Record<string, unknown>
  const message = entry.message ?? entry.title ?? entry.description ?? entry.propertyPath
  if (typeof message !== 'string') return null
  const prefix = typeof entry.propertyPath === 'string' && entry.propertyPath ? `${entry.propertyPath} : ` : ''
  return sanitize(`${prefix}${message}`)
}
