/**
 * Logique partagée des horaires de visite (services d'hospitalisation).
 *
 * Les jours suivent la convention backend déjà utilisée par les disponibilités
 * des médecins : 0 = dimanche, 1 = lundi … 6 = samedi.
 */

export type VisitSlot = {
  id?: string
  day: number
  start: string
  end: string
}

export type ServiceVisitingSchedule = {
  service: string
  label?: string | null
  note?: string | null
  slots: VisitSlot[]
}

export const VISIT_DAYS = [
  { value: 1, key: 'monday' },
  { value: 2, key: 'tuesday' },
  { value: 3, key: 'wednesday' },
  { value: 4, key: 'thursday' },
  { value: 5, key: 'friday' },
  { value: 6, key: 'saturday' },
  { value: 0, key: 'sunday' },
] as const

export const VISIT_START_HOUR = 6
export const VISIT_END_HOUR = 21

export function minutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0
  return h * 60 + m
}

export function clock(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

/** Fusionne les créneaux qui se chevauchent ou se touchent, jour par jour. */
export function mergeVisitSlots(slots: VisitSlot[]): VisitSlot[] {
  const result: VisitSlot[] = []
  const ordered = [...slots].sort((a, b) => a.day - b.day || minutes(a.start) - minutes(b.start))
  for (const slot of ordered) {
    const last = result[result.length - 1]
    if (last && last.day === slot.day && minutes(slot.start) <= minutes(last.end)) {
      last.end = clock(Math.max(minutes(last.end), minutes(slot.end)))
    } else {
      result.push({ ...slot })
    }
  }
  return result
}

/** Un créneau est valide s'il reste dans la journée et commence avant sa fin. */
export function isValidVisitSlot(slot: VisitSlot): boolean {
  return Number.isInteger(slot.day) && slot.day >= 0 && slot.day <= 6
    && /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.start)
    && /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.end)
    && minutes(slot.start) < minutes(slot.end)
}

/** Regroupe les créneaux par jour, dans l'ordre lundi → dimanche. */
export function slotsByDay(slots: VisitSlot[]): Map<number, VisitSlot[]> {
  const grouped = new Map<number, VisitSlot[]>()
  for (const { value } of VISIT_DAYS) grouped.set(value, [])
  for (const slot of mergeVisitSlots(slots)) {
    const list = grouped.get(slot.day)
    if (list) list.push(slot)
    else grouped.set(slot.day, [slot])
  }
  for (const list of grouped.values()) list.sort((a, b) => minutes(a.start) - minutes(b.start))
  return grouped
}

/** Répète les plages d'un jour sur les sept jours, pour les établissements
 * dont les horaires de visite sont identiques tous les jours. */
export function repeatEveryDay(slots: VisitSlot[], sourceDay: number): VisitSlot[] {
  const source = slots.filter((slot) => slot.day === sourceDay)
  if (source.length === 0) return slots
  const result: VisitSlot[] = []
  for (const { value } of VISIT_DAYS) {
    for (const slot of source) {
      result.push({ ...slot, id: `slot-${value}-${slot.start}-${result.length}`, day: value })
    }
  }
  return mergeVisitSlots(result)
}

/** Vrai quand chaque journée propose exactement les mêmes plages. */
export function isSameEveryDay(slots: VisitSlot[]): boolean {
  const grouped = slotsByDay(slots)
  const reference = [...grouped.values()].find((list) => list.length > 0)
  if (!reference) return false
  const signature = (list: VisitSlot[]) => list.map((slot) => `${slot.start}-${slot.end}`).join('|')
  return [...grouped.values()].every((list) => signature(list) === signature(reference))
}

/** « 14:00 – 16:30 » — format court et lisible dans les cartes. */
export function formatSlotRange(slot: VisitSlot): string {
  return `${slot.start} – ${slot.end}`
}
