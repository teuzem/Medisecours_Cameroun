/** Normalise les coordonnées SOS, quel que soit le format renvoyé par l'API. */
export function normalizeSosCoord(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (Array.isArray(value)) return normalizeSosCoord(value[0])
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return normalizeSosCoord(obj.latitude ?? obj.lat ?? obj.longitude ?? obj.lng)
  }
  return null
}

/** Une alerte en sirène ou ouverte doit afficher des ondes rouges ; pas une alerte close. */
export function sosPulseActif(sireneActive: boolean | undefined, statut?: string | null): boolean {
  if (sireneActive) return true
  return !statut || ['EN_COURS', 'VERIFIEE', 'EN_PRISE_EN_CHARGE'].includes(statut)
}
