/**
 * Historique local des recherches (palette du header).
 *
 * Stocké dans localStorage - aucun envoi serveur, aucun compte requis.
 * Dédoublonné par requête pliée, limité aux 8 plus récentes.
 */
export const RECENT_SEARCHES_KEY = 'medisecours.recent-searches'
const MAX_ENTRIES = 8

function safeParse(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
  } catch {
    return []
  }
}

export function getRecentSearches(): string[] {
  if (typeof window === 'undefined') return []
  try {
    return safeParse(window.localStorage.getItem(RECENT_SEARCHES_KEY)).slice(0, MAX_ENTRIES)
  } catch {
    return []
  }
}

export function rememberSearch(query: string): void {
  if (typeof window === 'undefined') return
  const cleaned = query.trim().replace(/\s+/g, ' ').slice(0, 100)
  if (cleaned.length < 2) return

  const folded = cleaned
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

  try {
    const current = getRecentSearches().filter(
      (entry) =>
        entry
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase() !== folded,
    )
    const next = [cleaned, ...current].slice(0, MAX_ENTRIES)
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next))
  } catch {
    /* stockage indisponible (navigation privée) - silencieux */
  }
}

export function removeRecentSearch(query: string): void {
  if (typeof window === 'undefined') return
  const folded = foldKey(query)
  try {
    const next = getRecentSearches().filter((entry) => foldKey(entry) !== folded)
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next))
  } catch {
    /* silencieux */
  }
}

export function clearRecentSearches(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY)
  } catch {
    /* silencieux */
  }
}

function foldKey(text: string): string {
  return text
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}
