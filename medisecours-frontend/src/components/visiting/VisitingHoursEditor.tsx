'use client'

import { Fragment, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import api from '@/api/axios'
import styles from './VisitingHours.module.css'
import {
  VISIT_DAYS,
  VISIT_END_HOUR,
  VISIT_START_HOUR,
  clock,
  isValidVisitSlot,
  mergeVisitSlots,
  isSameEveryDay,
  minutes,
  repeatEveryDay,
  slotsByDay,
  type ServiceVisitingSchedule,
  type VisitSlot,
} from '@/lib/visitingSchedule'

const HOURS = Array.from({ length: VISIT_END_HOUR - VISIT_START_HOUR }, (_, i) => VISIT_START_HOUR + i)

type Props = {
  centreId: number
  initial: ServiceVisitingSchedule[]
  canEdit?: boolean
  onSaved?: () => void
}

type Translate = (key: string, options?: Record<string, unknown>) => string

/** Grille horizontale : un service par colonne, sept jours en lignes (composant partagé). */
function ServiceMatrix({ services, t }: { services: ServiceVisitingSchedule[]; t: Translate }) {
  if (services.length === 0) {
    return <p className={styles.empty}>{t('visitingHours.noHours')}</p>
  }

  return (
    <div>
      {services.length > 3 ? <p className={styles.swipeHint}>{t('visitingHours.swipeHint')}</p> : null}
      <div className={styles.matrixScroll}>
        <div
          className={styles.matrix}
          style={{ gridTemplateColumns: `112px repeat(${services.length}, minmax(186px, 1fr))` }}
        >
          <div className={styles.matrixCorner}>{t('visitingHours.serviceColumn')}</div>
          {services.map((service) => (
            <div key={service.service} className={styles.matrixHead}>
              <span>{service.label || service.service}</span>
              {service.note ? <small>{service.note}</small> : null}
            </div>
          ))}
          {VISIT_DAYS.map((day) => (
            <Fragment key={day.key}>
              <div className={styles.matrixDay}>{t(`visitingHours.days.${day.key}`)}</div>
              {services.map((service) => {
                const byDay = slotsByDay(service.slots)
                const slots = byDay.get(day.value) ?? []
                return (
                  <div key={`${day.key}-${service.service}`} className={styles.matrixCell}>
                    {slots.length === 0
                      ? <span className={styles.matrixEmpty}>—</span>
                      : slots.map((slot, index) => (
                        <span key={`${day.value}-${index}`} className={styles.slot}>{slot.start} – {slot.end}</span>
                      ))}
                  </div>
                )
              })}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function VisitingHoursEditor({ centreId, initial, canEdit = true, onSaved }: Props) {
  const { t } = useTranslation()
  const [drafts, setDrafts] = useState<ServiceVisitingSchedule[]>(initial)
  const [saved, setSaved] = useState<ServiceVisitingSchedule[]>(initial)
  const [selected, setSelected] = useState<string[]>(initial.length > 0 ? [initial[0].service] : [])
  const [newService, setNewService] = useState('')
  const [dragged, setDragged] = useState<string | null>(null)
  const [resizing, setResizing] = useState<{ id: string; startY: number; originalEnd: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [windowDay, setWindowDay] = useState(1)
  const [windowStart, setWindowStart] = useState('06:00')
  const [windowEnd, setWindowEnd] = useState('08:00')

  // La grille affiche le premier service sélectionné ; toutes les modifications
  // sont appliquées à chacun des services sélectionnés (horaires identiques).
  const reference = drafts.find((item) => item.service === selected[0]) ?? drafts.find((item) => selected.includes(item.service))
  const changed = useMemo(() => JSON.stringify(drafts) !== JSON.stringify(saved), [drafts, saved])

  const applyToSelected = (updater: (service: ServiceVisitingSchedule) => ServiceVisitingSchedule) => {
    if (selected.length === 0) return
    setDrafts((previous) => previous.map((item) => selected.includes(item.service) ? updater(item) : item))
    setDone(false)
  }

  const addSlot = (dayIndex: number, hour: number) => {
    const day = VISIT_DAYS[dayIndex].value
    const start = clock(hour * 60)
    const slot: VisitSlot = {
      id: `slot-${day}-${start}`,
      day,
      start,
      end: clock(hour * 60 + 60),
    }
    applyToSelected((service) => ({ ...service, slots: mergeVisitSlots([...service.slots, slot]) }))
  }

  const moveSlot = (dayIndex: number, hour: number) => {
    if (!dragged || !reference) return
    const source = reference.slots.find((slot) => slot.id === dragged)
    if (!source) return
    const duration = minutes(source.end) - minutes(source.start)
    const start = clock(hour * 60)
    const day = VISIT_DAYS[dayIndex].value
    applyToSelected((service) => ({
      ...service,
      slots: mergeVisitSlots(service.slots.map((slot) => slot.id === dragged
        ? { ...slot, day, start, end: clock(hour * 60 + duration) }
        : slot)),
    }))
    setDragged(null)
  }

  const resizeStart = (event: React.PointerEvent, slot: VisitSlot) => {
    event.stopPropagation()
    setResizing({ id: slot.id ?? '', startY: event.clientY, originalEnd: slot.end })
  }

  const resizeMove = (event: React.PointerEvent) => {
    if (!resizing || !reference) return
    const source = reference.slots.find((slot) => slot.id === resizing.id)
    if (!source) return
    const delta = Math.round((event.clientY - resizing.startY) / 26) * 60
    const end = Math.max(minutes(source.start) + 60, minutes(resizing.originalEnd) + delta)
    applyToSelected((service) => ({
      ...service,
      slots: service.slots.map((slot) => slot.id === resizing.id
        ? { ...slot, end: clock(Math.min(end, VISIT_END_HOUR * 60)) }
        : slot),
    }))
  }

  const copyMonday = () => {
    applyToSelected((service) => {
      const monday = service.slots.filter((slot) => slot.day === 1)
      if (monday.length === 0) return service
      const additions: VisitSlot[] = []
      for (const day of [2, 3, 4, 5]) {
        for (const slot of monday) {
          additions.push({ ...slot, id: `slot-${day}-${slot.start}`, day })
        }
      }
      return { ...service, slots: mergeVisitSlots([...service.slots, ...additions]) }
    })
  }

  const clearWeek = () => applyToSelected((service) => ({ ...service, slots: [] }))

  const toggleService = (name: string) => {
    setSelected((previous) => previous.includes(name)
      ? previous.filter((item) => item !== name)
      : [...previous, name])
    setDone(false)
  }

  const selectAll = () => {
    setSelected(drafts.map((item) => item.service))
    setDone(false)
  }

  const addService = () => {
    const name = newService.trim()
    if (name === '' || drafts.some((item) => item.service.toLowerCase() === name.toLowerCase())) return
    setDrafts((previous) => [...previous, { service: name, note: '', slots: [] }])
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

  if (!canEdit) {
    return <ServiceMatrix services={drafts} t={t} />
  }

  return (
    <div className={styles.wrap} style={{ padding: 0 }}>
      <h3 className={styles.title}>{t('visitingHours.editorTitle')}</h3>
      <p className={styles.subtitle}>{t('visitingHours.editorHelp')}</p>

      <div className={styles.tabs}>
        {drafts.map((service) => (
          <span key={service.service} className={styles.chip}>
            <label className={styles.checkLabel}>
              <input
                type="checkbox"
                checked={selected.includes(service.service)}
                onChange={() => toggleService(service.service)}
              />
              <span>{service.label || service.service}</span>
            </label>
            <button
              type="button"
              className={styles.chipRemove}
              onClick={() => removeService(service.service)}
              aria-label={t('visitingHours.removeService')}
            >
              <Trash2 size={12} aria-hidden="true" />
            </button>
          </span>
        ))}
        <div className={styles.row}>
          <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={selectAll} disabled={drafts.length === 0}>
            {t('visitingHours.selectAll')}
          </button>
          <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => setSelected([])} disabled={selected.length === 0}>
            {t('visitingHours.clearSelection')}
          </button>
          <input
            className={styles.input}
            style={{ width: 170 }}
            value={newService}
            onChange={(event) => setNewService(event.target.value)}
            placeholder={t('visitingHours.newServicePlaceholder')}
            aria-label={t('visitingHours.newServicePlaceholder')}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addService() } }}
          />
          <button type="button" className={styles.btn} onClick={addService} disabled={newService.trim() === ''}>
            <Plus size={13} aria-hidden="true" />{t('visitingHours.addService')}
          </button>
        </div>
      </div>

      <p className={styles.help} aria-live="polite">{t('visitingHours.selectedCount', { count: selected.length })}</p>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      {reference ? (
        <div className={styles.card}>
          <div className={styles.toolbar}>
            <label className={styles.row} style={{ flex: '1 1 260px' }}>
              <span className={styles.help}>{t('visitingHours.note')}</span>
              <input
                className={styles.input}
                value={reference.note ?? ''}
                onChange={(event) => applyToSelected((service) => ({ ...service, note: event.target.value }))}
                maxLength={500}
              />
            </label>
            <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={copyMonday} disabled={selected.length === 0}>
              <Copy size={13} aria-hidden="true" />{t('visitingHours.copyWeek')}
            </button>
            <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={clearWeek} disabled={selected.length === 0}>
              <RotateCcw size={13} aria-hidden="true" />{t('visitingHours.clearWeek')}
            </button>
            {changed ? <span className={styles.pill}>{t('visitingHours.unsaved')}</span> : null}
            {done ? <span className={styles.slot}>{t('visitingHours.saved')}</span> : null}
          </div>

          {selected.length === 0 ? (
            <p className={styles.empty}>{t('visitingHours.selectAtLeastOne')}</p>
          ) : (
            <div
              className={styles.calendar}
              onPointerMove={resizeMove}
              onPointerUp={() => setResizing(null)}
              onPointerLeave={() => setResizing(null)}
            >
              <div className={styles.calendarHead} />
              {VISIT_DAYS.map((day) => (
                <div key={day.key} className={styles.calendarHead}>{t(`visitingHours.days.${day.key}`)}</div>
              ))}
              {HOURS.map((hour) => (
                <div key={hour} style={{ display: 'contents' }}>
                  <div className={styles.calendarHour}>{String(hour).padStart(2, '0')}:00</div>
                  {VISIT_DAYS.map((day, dayIndex) => {
                    const start = hour * 60
                    const end = start + 60
                    const overlapping = reference.slots.filter((slot) => slot.day === day.value
                      && minutes(slot.start) < end && minutes(slot.end) > start)
                    return (
                      <div
                        key={`${dayIndex}-${hour}`}
                        className={styles.cell}
                        onClick={() => addSlot(dayIndex, hour)}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={() => moveSlot(dayIndex, hour)}
                      >
                        {overlapping.map((slot) => {
                          const top = Math.max(0, (minutes(slot.start) - start) / 60 * 26)
                          const height = Math.min(26 - top, (minutes(slot.end) - Math.max(minutes(slot.start), start)) / 60 * 26)
                          return (
                            <div
                              key={slot.id}
                              className={styles.block}
                              style={{ top, height: Math.max(12, height) }}
                              draggable
                              title={`${slot.start} – ${slot.end}`}
                              onDragStart={() => setDragged(slot.id ?? null)}
                              onDragEnd={() => setDragged(null)}
                            >
                              {slot.start}
                              <span className={styles.resize} onPointerDown={(event) => resizeStart(event, slot)} />
                            </div>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )}

          <div className={styles.toolbar} style={{ marginTop: 14 }}>
            <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void save()} disabled={!changed || saving}>
              <Save size={14} aria-hidden="true" />{saving ? t('visitingHours.saving') : t('visitingHours.save')}
            </button>
            <button type="button" className={styles.btn} onClick={() => { setDrafts(saved); setDone(false) }} disabled={!changed}>
              {t('visitingHours.discard')}
            </button>
          </div>
        </div>
      ) : (
        <p className={styles.empty}>{t('visitingHours.addServiceHint')}</p>
      )}
    </div>
  )
}

export function VisitingHoursReadonly({ services }: { services: ServiceVisitingSchedule[] }) {
  const { t } = useTranslation()
  return <ServiceMatrix services={services} t={t} />
}
