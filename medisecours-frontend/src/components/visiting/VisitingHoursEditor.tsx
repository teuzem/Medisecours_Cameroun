'use client'

import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import api from '@/api/axios'
import styles from './VisitingHours.module.css'
import {
  VISIT_DAYS,
  VISIT_END_HOUR,
  VISIT_START_HOUR,
  clock,
  isSameEveryDay,
  isValidVisitSlot,
  mergeVisitSlots,
  minutes,
  repeatEveryDay,
  slotsByDay,
  type ServiceVisitingSchedule,
  type VisitSlot,
} from '@/lib/visitingSchedule'

const ROW_HEIGHT = 48
const PX_PER_MINUTE = ROW_HEIGHT / 60
const HOURS = Array.from({ length: VISIT_END_HOUR - VISIT_START_HOUR }, (_, i) => VISIT_START_HOUR + i)

type Props = {
  centreId: number
  initial: ServiceVisitingSchedule[]
  canEdit?: boolean
  onSaved?: () => void
}

function sameSlots(a: ServiceVisitingSchedule[], b: ServiceVisitingSchedule[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export default function VisitingHoursEditor({ centreId, initial, canEdit = true, onSaved }: Props) {
  const { t } = useTranslation()
  const [drafts, setDrafts] = useState<ServiceVisitingSchedule[]>(initial)
  const [saved, setSaved] = useState<ServiceVisitingSchedule[]>(initial)
  const [selected, setSelected] = useState<string[]>(initial.length > 0 ? [initial[0].service] : [])
  const [newService, setNewService] = useState('')
  const [note, setNote] = useState(initial[0]?.note ?? '')
  const [sourceDay, setSourceDay] = useState(1)
  const [windowStart, setWindowStart] = useState('06:00')
  const [windowEnd, setWindowEnd] = useState('08:00')
  const [windowDay, setWindowDay] = useState(1)
  const [dragging, setDragging] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const dragRef = useRef<{ id: string; mode: 'move' | 'resize'; pointerId: number; x: number; y: number; day: number; start: number; end: number } | null>(null)
  const suppressClick = useRef(false)

  const reference = drafts.find((item) => selected.includes(item.service))
  const changed = useMemo(() => !sameSlots(drafts, saved), [drafts, saved])

  const apply = (updater: (service: ServiceVisitingSchedule) => ServiceVisitingSchedule) => {
    setDrafts((previous) => previous.map((item) => selected.includes(item.service) ? updater(item) : item))
    setDone(false)
  }

  const updateSlot = (id: string, patch: Partial<VisitSlot>) => {
    apply((service) => ({
      ...service,
      slots: mergeVisitSlots(service.slots.map((slot) => (slot.id === id ? { ...slot, ...patch } : slot))),
    }))
  }

  const addAt = (day: number, minute: number) => {
    const start = Math.floor(minute / 15) * 15
    const slot: VisitSlot = {
      id: `slot-${crypto.randomUUID()}`,
      day,
      start: clock(start),
      end: clock(Math.min(start + 60, VISIT_END_HOUR * 60)),
    }
    apply((service) => ({ ...service, slots: mergeVisitSlots([...service.slots, slot]) }))
  }

  const pointerDown = (event: React.PointerEvent<HTMLElement>, slot: VisitSlot, mode: 'move' | 'resize') => {
    if (!canEdit) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      id: slot.id ?? '', mode, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      day: slot.day, start: minutes(slot.start), end: minutes(slot.end),
    }
    setDragging(slot.id ?? null)
    suppressClick.current = true
  }

  const pointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const snap = (value: number) => Math.round(value / 15) * 15
    const deltaMin = snap((event.clientY - drag.y) / PX_PER_MINUTE)
    if (drag.mode === 'move') {
      const next = Math.max(VISIT_START_HOUR * 60, Math.min(VISIT_END_HOUR * 60 - (drag.end - drag.start), drag.start + deltaMin))
      updateSlot(drag.id, { day: drag.day, start: clock(next), end: clock(next + (drag.end - drag.start)) })
    } else {
      const next = Math.max(drag.start + 15, Math.min(VISIT_END_HOUR * 60, drag.end + deltaMin))
      updateSlot(drag.id, { end: clock(next) })
    }
  }

  const pointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    dragRef.current = null
    setDragging(null)
    window.setTimeout(() => { suppressClick.current = false }, 0)
  }

  const addWindow = () => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(windowStart) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(windowEnd)
      || minutes(windowStart) >= minutes(windowEnd)) return
    const slot: VisitSlot = { id: `slot-${crypto.randomUUID()}`, day: windowDay, start: windowStart, end: windowEnd }
    apply((service) => ({ ...service, slots: mergeVisitSlots([...service.slots, slot]) }))
  }

  const removeWindow = (slot: VisitSlot) => {
    apply((service) => ({
      ...service,
      slots: service.slots.filter((item) => !(item.day === slot.day && item.start === slot.start && item.end === slot.end)),
    }))
  }

  const toggleService = (name: string) => {
    setSelected((previous) => previous.includes(name) ? previous.filter((item) => item !== name) : [...previous, name])
    setDone(false)
  }

  const addService = () => {
    const name = newService.trim()
    if (!name || drafts.some((item) => item.service.toLowerCase() === name.toLowerCase())) return
    setDrafts((previous) => [...previous, { service: name, note: note || null, slots: [] }])
    setSelected((previous) => [...previous, name])
    setNewService('')
    setDone(false)
  }

  const removeService = (name: string) => {
    setDrafts((previous) => previous.filter((item) => item.service !== name))
    setSelected((previous) => previous.filter((item) => item !== name))
    setDone(false)
  }

  const save = async () => {
    setError(null)
    if (drafts.some((service) => service.slots.some((slot) => !isValidVisitSlot(slot)))) {
      setError(t('visitingHours.errorInvalid'))
      return
    }
    setSaving(true)
    try {
      await api.put('/api/carte/horaires-visite', {
        centre: centreId,
        services: drafts.map((service) => ({
          service: service.service,
          note: service.note || null,
          creneaux: service.slots.map((slot) => ({ jour: slot.day, debut: slot.start, fin: slot.end })),
        })),
      })
      setSaved(drafts)
      setDone(true)
      onSaved?.()
    } catch {
      setError(t('visitingHours.errorSave'))
    } finally {
      setSaving(false)
    }
  }

  if (!canEdit) return <VisitingHoursReadonly services={drafts} />

  const gridHeight = HOURS.length * ROW_HEIGHT

  return (
    <div className={styles.vhWrap}>
      <div className={styles.vhHead}>
        <div>
          <h3 className={styles.vhTitle}>{t('visitingHours.editorTitle')}</h3>
          <p className={styles.help}>{t('visitingHours.editorHelp')}</p>
        </div>
      </div>

      <div className={styles.vhChips}>
        {drafts.map((service) => (
          <span key={service.service} className={`${styles.vhChip}${selected.includes(service.service) ? ` ${styles.vhChipActive}` : ''}`}>
            <label className={styles.vhRow}>
              <input type="checkbox" checked={selected.includes(service.service)} onChange={() => toggleService(service.service)} />
              {service.label || service.service}
            </label>
            <button type="button" className={styles.vhChipRemove} onClick={() => removeService(service.service)} aria-label={t('visitingHours.removeService')}>
              <Trash2 size={12} aria-hidden="true" />
            </button>
          </span>
        ))}
      </div>

      <div className={styles.vhRow}>
        <input className={styles.vhInput} style={{ width: 190 }} value={newService} onChange={(event) => setNewService(event.target.value)} placeholder={t('visitingHours.newServicePlaceholder')} />
        <button type="button" className={styles.vhBtn} onClick={addService} disabled={!newService.trim()}><Plus size={13} aria-hidden="true" />{t('visitingHours.addService')}</button>
        {reference ? (
          <>
            <button type="button" className={styles.vhBtn} onClick={() => apply((service) => ({ ...service, slots: [] }))}><RotateCcw size={13} aria-hidden="true" />{t('visitingHours.clearWeek')}</button>
            <select className={styles.vhSelect} value={sourceDay} onChange={(event) => setSourceDay(Number(event.target.value))}>
              {VISIT_DAYS.map((day) => <option key={day.key} value={day.value}>{t(`visitingHours.days.${day.key}`)}</option>)}
            </select>
            <button
              type="button"
              className={styles.vhBtn}
              disabled={(reference.slots.filter((slot) => slot.day === sourceDay).length === 0)}
              onClick={() => apply((service) => ({ ...service, slots: repeatEveryDay(service.slots, sourceDay) }))}
            >
              <Copy size={13} aria-hidden="true" />{t('visitingHours.sameEveryDay')}
            </button>
            {isSameEveryDay(reference.slots) ? <span className={styles.pill}>{t('visitingHours.identicalEveryDay')}</span> : null}
          </>
        ) : null}
      </div>

      {reference ? (
        <>
          <label className={styles.vhRow}>
            <span className={styles.help}>{t('visitingHours.note')}</span>
            <input className={styles.vhInput} style={{ flex: 1 }} value={note} onChange={(event) => { setNote(event.target.value); apply((service) => ({ ...service, note: event.target.value })) }} maxLength={500} />
          </label>

          <div className={styles.vhGridScroll}>
            <div className={styles.vhCalendar} style={{ height: gridHeight }}>
              <div className={styles.vhDayHeader}>
                {VISIT_DAYS.map((day) => <div key={day.key}>{t(`visitingHours.days.${day.key}`)}</div>)}
              </div>
              <div className={styles.vhDayColumns}>
                {VISIT_DAYS.map((day) => (
                  <div
                    key={day.key}
                    className={styles.vhDayCol}
                    style={{ height: gridHeight }}
                    onDoubleClick={(event) => {
                      if (suppressClick.current) return
                      const rect = event.currentTarget.getBoundingClientRect()
                      addAt(day.value, VISIT_START_HOUR * 60 + (event.clientY - rect.top) / PX_PER_MINUTE)
                    }}
                  >
                    {HOURS.map((hour) => (
                      <div key={hour} className={styles.vhHourLine} style={{ top: (hour - VISIT_START_HOUR) * ROW_HEIGHT }}>
                        <span>{String(hour).padStart(2, '0')}:00</span>
                      </div>
                    ))}
                    {reference.slots.filter((slot) => slot.day === day.value).map((slot) => {
                      const top = (minutes(slot.start) - VISIT_START_HOUR * 60) * PX_PER_MINUTE
                      const height = Math.max(18, (minutes(slot.end) - minutes(slot.start)) * PX_PER_MINUTE)
                      return (
                        <div
                          key={slot.id}
                          className={`${styles.vhBlock}${dragging === slot.id ? ` ${styles.vhBlockDragging}` : ''}`}
                          style={{ top, height }}
                          onPointerDown={(event) => pointerDown(event, slot, 'move')}
                          onPointerMove={pointerMove}
                          onPointerUp={pointerUp}
                          onPointerCancel={pointerUp}
                          title={`${slot.start} – ${slot.end}`}
                        >
                          {slot.start} – {slot.end}
                          <span className={styles.vhResize} onPointerDown={(event) => pointerDown(event, slot, 'resize')} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} />
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={styles.vhWindowPanel}>
            <h4 className={styles.vhTitle} style={{ fontSize: 13 }}>{t('visitingHours.windowEditorTitle')}</h4>
            <p className={styles.help}>{t('visitingHours.windowEditorHelp')}</p>
            <div className={styles.vhRow}>
              <select className={styles.vhSelect} value={windowDay} onChange={(event) => setWindowDay(Number(event.target.value))}>
                {VISIT_DAYS.map((day) => <option key={day.key} value={day.value}>{t(`visitingHours.days.${day.key}`)}</option>)}
              </select>
              <input className={styles.vhInput} type="time" step={60} value={windowStart} onChange={(event) => setWindowStart(event.target.value)} />
              <input className={styles.vhInput} type="time" step={60} value={windowEnd} onChange={(event) => setWindowEnd(event.target.value)} />
              <button type="button" className={styles.vhBtn} onClick={addWindow}><Plus size={13} aria-hidden="true" />{t('visitingHours.addWindow')}</button>
            </div>
            <div className={styles.vhWindowList}>
              {VISIT_DAYS.map((day) => {
                const slots = reference.slots.filter((slot) => slot.day === day.value)
                return (
                  <div key={day.key} className={styles.vhWindowDay}>
                    <strong>{t(`visitingHours.days.${day.key}`)}</strong>
                    {slots.length === 0 ? <span className={styles.help}>{t('visitingHours.noHours')}</span> : null}
                    {slots.map((slot) => (
                      <span key={slot.id} className={styles.vhWindowChip}>
                        {slot.start} – {slot.end}
                        <button type="button" onClick={() => removeWindow(slot)} aria-label={t('visitingHours.removeWindow')}><Trash2 size={12} aria-hidden="true" /></button>
                      </span>
                    ))}
                  </div>
                )
              })}
            </div>
          </div>
        </>
      ) : (
        <p className={styles.empty}>{t('visitingHours.addServiceHint')}</p>
      )}

      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <div className={styles.vhRow}>
        <button type="button" className={`${styles.vhBtn} ${styles.vhBtnMint}`} onClick={() => void save()} disabled={!changed || saving}>
          <Save size={14} aria-hidden="true" />{saving ? t('visitingHours.saving') : t('visitingHours.save')}
        </button>
        <button type="button" className={styles.vhBtn} onClick={() => { setDrafts(saved); setDone(false) }} disabled={!changed}>{t('visitingHours.discard')}</button>
        {done ? <span className={styles.pill}>{t('visitingHours.saved')}</span> : null}
      </div>
    </div>
  )
}

export function VisitingHoursReadonly({ services }: { services: ServiceVisitingSchedule[] }) {
  const { t } = useTranslation()
  const identical = services.length > 0 && services.every((service) => isSameEveryDay(service.slots))
  return (
    <div className={styles.vhWrap}>
      {identical ? <p className={styles.pill}>{t('visitingHours.identicalEveryDay')}</p> : null}
      <div className={styles.vhMatrix}>
        {VISIT_DAYS.map((day) => (
          <div key={day.key} className={styles.vhMatrixRow}>
            <div className={styles.vhMatrixDay}>{t(`visitingHours.days.${day.key}`)}</div>
            {services.map((service) => {
              const slots = slotsByDay(service.slots).get(day.value) ?? []
              return (
                <div key={service.service} className={styles.vhMatrixCell}>
                  <strong>{service.label || service.service}</strong>
                  {slots.length === 0 ? <p className={styles.help}>{t('visitingHours.noHours')}</p> : null}
                  {slots.map((slot, index) => <p key={`${day.value}-${index}`}>{slot.start} – {slot.end}</p>)}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
