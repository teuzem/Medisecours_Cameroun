'use client'

import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, RotateCcw, Save } from 'lucide-react'
import styles from './Teleconsultation.module.css'

export type WeekSlot = { id: string; day: number; start: string; end: string }

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const
const BACKEND_DAY = [1, 2, 3, 4, 5, 6, 0]

function minutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

function time(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

type Props = {
  initial: WeekSlot[]
  onSave: (slots: WeekSlot[]) => Promise<void>
  startHour?: number
  endHour?: number
  canEdit?: boolean
}

/** Grille hebdomadaire commune aux disponibilités du médecin et aux horaires d'établissement. */
export default function WeekGridEditor({ initial, onSave, startHour = 7, endHour = 20, canEdit = true }: Props) {
  const { t } = useTranslation()
  const [slots, setSlots] = useState<WeekSlot[]>(initial)
  const [saved, setSaved] = useState<WeekSlot[]>(initial)
  const [dragged, setDragged] = useState<string | null>(null)
  const [resizing, setResizing] = useState<{ id: string; startY: number; originalEnd: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const hours = useMemo(() => Array.from({ length: endHour - startHour }, (_, i) => startHour + i), [startHour, endHour])
  const changed = JSON.stringify(slots) !== JSON.stringify(saved)

  const merge = useCallback((list: WeekSlot[]): WeekSlot[] => {
    const sorted = [...list].sort((a, b) => minutes(a.start) - minutes(b.start))
    const result: WeekSlot[] = []
    for (const item of sorted) {
      const last = result[result.length - 1]
      if (last && last.day === item.day && minutes(item.start) <= minutes(last.end)) {
        last.end = time(Math.max(minutes(last.end), minutes(item.end)))
      } else {
        result.push({ ...item })
      }
    }
    return result
  }, [])

  const add = (dayIndex: number, hour: number) => {
    const debut = hour * 60
    setSlots((previous) => merge([...previous, {
      id: `local-${crypto.randomUUID()}`,
      day: BACKEND_DAY[dayIndex],
      start: time(debut),
      end: time(debut + 60),
    }]))
  }

  const move = (dayIndex: number, hour: number) => {
    if (!dragged) return
    const source = slots.find((item) => item.id === dragged)
    if (!source) return
    const duration = minutes(source.end) - minutes(source.start)
    const debut = hour * 60
    setSlots((previous) => merge(previous.map((item) => item.id === dragged
      ? { ...item, day: BACKEND_DAY[dayIndex], start: time(debut), end: time(debut + duration) }
      : item)))
    setDragged(null)
  }

  const resizeStart = (event: React.PointerEvent, item: WeekSlot) => {
    event.stopPropagation()
    setResizing({ id: item.id, startY: event.clientY, originalEnd: item.end })
  }

  const resizeMove = (event: React.PointerEvent) => {
    if (!resizing) return
    const next = Math.max(0, minutes(resizing.originalEnd) + Math.round((event.clientY - resizing.startY) / 26) * 60)
    setSlots((previous) => previous.map((item) => item.id === resizing.id
      ? { ...item, end: time(Math.min(next, endHour * 60)) }
      : item))
  }

  const copyMonday = () => {
    const monday = slots.filter((item) => item.day === 1)
    const additions: WeekSlot[] = []
    for (const day of BACKEND_DAY.slice(0, 5)) {
      if (day === 1) continue
      for (const item of monday) {
        additions.push({ ...item, id: `local-${crypto.randomUUID()}`, day })
      }
    }
    setSlots((previous) => merge([...previous, ...additions]))
  }

  const clearWeek = () => setSlots([])

  const save = async () => {
    setBusy(true)
    try {
      await onSave(slots)
      setSaved(slots)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.card}>
      <div className={styles.row} style={{ marginBottom: 12 }}>
        <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} disabled={!canEdit} onClick={copyMonday}>
          <Copy size={13} aria-hidden="true" />{t('teleconsultation.availability.copyWeek')}
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} disabled={!canEdit} onClick={clearWeek}>
          <RotateCcw size={13} aria-hidden="true" />{t('teleconsultation.availability.clearWeek')}
        </button>
        {changed && <span className={styles.pill}>{t('teleconsultation.availability.changes')}</span>}
      </div>
      <p className={styles.help}>{t('teleconsultation.availability.help')}</p>

      <div className={styles.calendar} onPointerMove={resizeMove} onPointerUp={() => setResizing(null)} onPointerLeave={() => setResizing(null)}>
        <div className={styles.calendarHead} />
        {DAYS.map((day) => <div key={day} className={styles.calendarHead}>{t(`teleconsultation.availability.${day}`)}</div>)}
        {hours.map((hour) => (
          <div key={hour} style={{ display: 'contents' }}>
            <div className={styles.calendarHour}>{String(hour).padStart(2, '0')}:00</div>
            {DAYS.map((_, dayIndex) => {
              const day = BACKEND_DAY[dayIndex]
              const cellStart = hour * 60
              const cellEnd = cellStart + 60
              const overlapping = slots.filter((item) => item.day === day && minutes(item.start) < cellEnd && minutes(item.end) > cellStart)
              return (
                <div
                  key={`${dayIndex}-${hour}`}
                  className={styles.cell}
                  onClick={() => canEdit && add(dayIndex, hour)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => canEdit && move(dayIndex, hour)}
                >
                  {overlapping.map((item) => {
                    const top = Math.max(0, (minutes(item.start) - cellStart) / 60 * 26)
                    const height = Math.min(26 - top, (minutes(item.end) - Math.max(minutes(item.start), cellStart)) / 60 * 26)
                    return (
                      <div
                        key={item.id}
                        className={styles.block}
                        style={{ top, height: Math.max(12, height) }}
                        draggable={canEdit}
                        onDragStart={() => setDragged(item.id)}
                        onDragEnd={() => setDragged(null)}
                        title={`${item.start} - ${item.end}`}
                      >
                        {item.start}
                        {canEdit && <span className={styles.resize} onPointerDown={(event) => resizeStart(event, item)} />}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        ))}
      </div>

      <div className={styles.row} style={{ marginTop: 14 }}>
        <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void save()} disabled={!changed || busy || !canEdit}>
          <Save size={14} aria-hidden="true" />{t('teleconsultation.availability.save')}
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => setSlots(saved)} disabled={!changed || !canEdit}>
          {t('teleconsultation.availability.discard')}
        </button>
      </div>
    </div>
  )
}
