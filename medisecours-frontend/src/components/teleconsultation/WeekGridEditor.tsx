'use client'

import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import styles from './Teleconsultation.module.css'

export type WeekSlot = { id: string; day: number; start: string; end: string }

const DAYS = [
  { value: 1, key: 'monday' }, { value: 2, key: 'tuesday' }, { value: 3, key: 'wednesday' },
  { value: 4, key: 'thursday' }, { value: 5, key: 'friday' }, { value: 6, key: 'saturday' },
  { value: 0, key: 'sunday' },
]
const ROW_HEIGHT = 48
const PX_PER_MINUTE = ROW_HEIGHT / 60

function minutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0
  return h * 60 + m
}

function time(value: number): string {
  const bounded = Math.max(0, Math.min(24 * 60, Math.round(value)))
  return `${String(Math.floor(bounded / 60)).padStart(2, '0')}:${String(bounded % 60).padStart(2, '0')}`
}

type DragState = {
  id: string
  mode: 'move' | 'resize'
  pointerId: number
  originX: number
  originY: number
  originDay: number
  start: number
  end: number
}

type Props = {
  initial: WeekSlot[]
  onSave: (slots: WeekSlot[]) => Promise<void>
  startHour?: number
  endHour?: number
  stepMinutes?: number
  canEdit?: boolean
}

/** Grille hebdomadaire avec glisser-déposer réel et précision à la minute. */
export default function WeekGridEditor({
  initial,
  onSave,
  startHour = 7,
  endHour = 21,
  stepMinutes = 15,
  canEdit = true,
}: Props) {
  const { t } = useTranslation()
  const [slots, setSlots] = useState<WeekSlot[]>(initial)
  const [saved, setSaved] = useState<WeekSlot[]>(initial)
  const [dragging, setDragging] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const gridRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const suppressClick = useRef(false)

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour],
  )
  const changed = JSON.stringify(slots) !== JSON.stringify(saved)

  const merge = (list: WeekSlot[]): WeekSlot[] => {
    const sorted = [...list].sort((a, b) => a.day - b.day || minutes(a.start) - minutes(b.start))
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
  }

  const update = (id: string, patch: Partial<WeekSlot>) => {
    setSlots((previous) => merge(previous.map((item) => item.id === id ? { ...item, ...patch } : item)))
  }

  const addAt = (day: number, minute: number) => {
    const start = Math.floor(minute / stepMinutes) * stepMinutes
    setSlots((previous) => merge([...previous, {
      id: `local-${crypto.randomUUID()}`,
      day,
      start: time(start),
      end: time(Math.min(start + stepMinutes, endHour * 60)),
    }]))
  }

  const pointerDown = (event: React.PointerEvent<HTMLElement>, item: WeekSlot, mode: 'move' | 'resize') => {
    if (!canEdit) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      id: item.id,
      mode,
      pointerId: event.pointerId,
      originX: event.clientX,
      originY: event.clientY,
      originDay: item.day,
      start: minutes(item.start),
      end: minutes(item.end),
    }
    setDragging(item.id)
    suppressClick.current = true
  }

  const pointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const columnWidth = (gridRef.current?.clientWidth ?? 700) / 7
    const snap = (value: number) => Math.round(value / stepMinutes) * stepMinutes
    const deltaMinutes = snap((event.clientY - drag.originY) / PX_PER_MINUTE)
    const deltaDay = Math.round((event.clientX - drag.originX) / columnWidth)

    if (drag.mode === 'move') {
      const nextStart = Math.max(startHour * 60, Math.min(endHour * 60 - (drag.end - drag.start), drag.start + deltaMinutes))
      const duration = drag.end - drag.start
      update(drag.id, {
        day: (drag.originDay + deltaDay + 7) % 7,
        start: time(nextStart),
        end: time(nextStart + duration),
      })
    } else {
      const nextEnd = Math.max(drag.start + stepMinutes, Math.min(endHour * 60, drag.end + deltaMinutes))
      update(drag.id, { end: time(nextEnd) })
    }
  }

  const pointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
    setDragging(null)
    window.setTimeout(() => { suppressClick.current = false }, 0)
  }

  const copyMonday = () => {
    const monday = slots.filter((slot) => slot.day === 1)
    const additions: WeekSlot[] = []
    for (const day of [2, 3, 4, 5, 6, 0]) {
      for (const slot of monday) {
        additions.push({ ...slot, id: `local-${crypto.randomUUID()}`, day })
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

  const gridHeight = hours.length * ROW_HEIGHT

  return (
    <div className={styles.card}>
      <div className={styles.row} style={{ marginBottom: 12 }}>
        <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} disabled={!canEdit} onClick={copyMonday}>
          <Copy size={13} aria-hidden="true" />{t('teleconsultation.availability.copyWeek')}
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} disabled={!canEdit} onClick={clearWeek}>
          <RotateCcw size={13} aria-hidden="true" />{t('teleconsultation.availability.clearWeek')}
        </button>
        <span className={styles.muted}>{t('teleconsultation.availability.step')} : {stepMinutes} min</span>
        {changed && <span className={styles.pill}>{t('teleconsultation.availability.changes')}</span>}
      </div>
      <p className={styles.help}>{t('teleconsultation.availability.help')}</p>

      <div className={styles.gridScroll}>
        <div className={styles.calendar} ref={gridRef} style={{ height: gridHeight }}>
          <div className={styles.dayHeaderRow}>
            {DAYS.map((day) => <div key={day.key} className={styles.calendarHead}>{t(`teleconsultation.availability.${day.key}`)}</div>)}
          </div>
          <div className={styles.dayColumns}>
            {DAYS.map((day) => (
              <div
                key={day.key}
                className={styles.dayColumn}
                style={{ height: gridHeight }}
                onDoubleClick={(event) => {
                  if (!canEdit || suppressClick.current) return
                  const rect = event.currentTarget.getBoundingClientRect()
                  addAt(day.value, startHour * 60 + (event.clientY - rect.top) / PX_PER_MINUTE)
                }}
              >
                {hours.map((hour) => (
                  <div key={hour} className={styles.hourLine} style={{ top: (hour - startHour) * ROW_HEIGHT }}>
                    <span>{String(hour).padStart(2, '0')}:00</span>
                  </div>
                ))}
                {slots.filter((slot) => slot.day === day.value).map((slot) => {
                  const top = (minutes(slot.start) - startHour * 60) * PX_PER_MINUTE
                  const height = Math.max(18, (minutes(slot.end) - minutes(slot.start)) * PX_PER_MINUTE)
                  return (
                    <div
                      key={slot.id}
                      className={`${styles.block}${dragging === slot.id ? ` ${styles.blockDragging}` : ''}`}
                      style={{ top, height }}
                      onPointerDown={(event) => pointerDown(event, slot, 'move')}
                      onPointerMove={pointerMove}
                      onPointerUp={pointerUp}
                      onPointerCancel={pointerUp}
                      title={`${slot.start} – ${slot.end}`}
                    >
                      <span className={styles.blockLabel}>{slot.start} – {slot.end}</span>
                      {canEdit && (
                        <span
                          className={styles.resize}
                          onPointerDown={(event) => pointerDown(event, slot, 'resize')}
                          onPointerMove={pointerMove}
                          onPointerUp={pointerUp}
                          onPointerCancel={pointerUp}
                        />
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {canEdit && (
        <div className={styles.windowPanel}>
          <h4 className={styles.windowTitle}>{t('teleconsultation.availability.exactTimes')}</h4>
          <p className={styles.help}>{t('teleconsultation.availability.exactHelp')}</p>
          {slots.length === 0 ? <p className={styles.help}>{t('teleconsultation.availability.noSlots')}</p> : null}
          {slots.map((slot) => (
            <div key={slot.id} className={styles.windowRow}>
              <select
                className={styles.select}
                style={{ width: 130 }}
                value={slot.day}
                onChange={(event) => update(slot.id, { day: Number(event.target.value) })}
              >
                {DAYS.map((day) => <option key={day.key} value={day.value}>{t(`teleconsultation.availability.${day.key}`)}</option>)}
              </select>
              <input className={styles.input} type="time" step={60} value={slot.start} onChange={(event) => update(slot.id, { start: event.target.value })} aria-label={t('teleconsultation.availability.start')} />
              <input className={styles.input} type="time" step={60} value={slot.end} onChange={(event) => update(slot.id, { end: event.target.value })} aria-label={t('teleconsultation.availability.end')} />
              <button type="button" className={styles.iconBtn} onClick={() => setSlots((previous) => previous.filter((item) => item.id !== slot.id))} aria-label={t('teleconsultation.availability.remove')}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`}
            onClick={() => addAt(1, startHour * 60)}
          >
            <Plus size={13} aria-hidden="true" />{t('teleconsultation.availability.addSlot')}
          </button>
        </div>
      )}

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
