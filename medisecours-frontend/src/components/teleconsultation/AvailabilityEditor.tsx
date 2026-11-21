'use client'

import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, RotateCcw, Save } from 'lucide-react'
import api from '@/api/axios'
import styles from './Teleconsultation.module.css'
import type { AvailabilityBlock } from './types'

type Props = {
  apiBase: string
  medecinId: string
  initial: AvailabilityBlock[]
  notify: (message: string, kind?: 'success' | 'error') => void
}

const START_HOUR = 7
const END_HOUR = 20
const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i)
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const
const BACKEND_DAY = [1, 2, 3, 4, 5, 6, 0]

function minutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

function time(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

export default function AvailabilityEditor({ apiBase, medecinId, initial, notify }: Props) {
  const { t } = useTranslation()
  const [blocks, setBlocks] = useState<AvailabilityBlock[]>(initial)
  const [saved, setSaved] = useState<AvailabilityBlock[]>(initial)
  const [dragged, setDragged] = useState<string | null>(null)
  const [resizing, setResizing] = useState<{ id: string; startY: number; originalEnd: string } | null>(null)

  const changed = useMemo(() => JSON.stringify(blocks) !== JSON.stringify(saved), [blocks, saved])

  const merge = useCallback((list: AvailabilityBlock[]): AvailabilityBlock[] => {
    const sorted = [...list].sort((a, b) => minutes(a.heureDebut) - minutes(b.heureDebut))
    const result: AvailabilityBlock[] = []
    for (const block of sorted) {
      const last = result[result.length - 1]
      if (last && last.jourSemaine === block.jourSemaine && minutes(block.heureDebut) <= minutes(last.heureFin)) {
        last.heureFin = time(Math.max(minutes(last.heureFin), minutes(block.heureFin)))
      } else {
        result.push({ ...block })
      }
    }
    return result
  }, [])

  const add = (dayIndex: number, hour: number) => {
    const jour = BACKEND_DAY[dayIndex]
    const debut = hour * 60
    setBlocks((previous) => merge([...previous, {
      id: `local-${crypto.randomUUID()}`,
      jourSemaine: jour,
      heureDebut: time(debut),
      heureFin: time(debut + 60),
      actif: true,
    }]))
  }

  const move = (dayIndex: number, hour: number) => {
    if (!dragged) return
    const source = blocks.find((item) => item.id === dragged)
    if (!source) return
    const duration = minutes(source.heureFin) - minutes(source.heureDebut)
    const debut = hour * 60
    setBlocks((previous) => merge(previous.map((item) => item.id === dragged
      ? { ...item, jourSemaine: BACKEND_DAY[dayIndex], heureDebut: time(debut), heureFin: time(debut + duration) }
      : item)))
    setDragged(null)
  }

  const resizeStart = (event: React.PointerEvent, block: AvailabilityBlock) => {
    event.stopPropagation()
    setResizing({ id: block.id, startY: event.clientY, originalEnd: block.heureFin })
  }

  const resizeMove = (event: React.PointerEvent) => {
    if (!resizing) return
    const deltaMinutes = Math.round((event.clientY - resizing.startY) / 26) * 60
    const original = blocks.find((item) => item.id === resizing.id)
    if (!original) return
    const next = Math.max(minutes(original.heureDebut) + 60, minutes(resizing.originalEnd) + deltaMinutes)
    setBlocks((previous) => previous.map((item) => item.id === resizing.id ? { ...item, heureFin: time(Math.min(next, END_HOUR * 60)) } : item))
  }

  const copyMonday = () => {
    const monday = blocks.filter((item) => item.jourSemaine === 1)
    if (monday.length === 0) return
    const additions: AvailabilityBlock[] = []
    for (const day of BACKEND_DAY.slice(0, 5)) {
      if (day === 1) continue
      for (const block of monday) {
        additions.push({ ...block, id: `local-${crypto.randomUUID()}`, jourSemaine: day })
      }
    }
    setBlocks((previous) => merge([...previous, ...additions]))
  }

  const clearWeek = () => setBlocks((previous) => previous.filter((item) => item.jourSemaine === null))

  const save = async () => {
    try {
      await api.put(`${apiBase}/medecins/${medecinId}/disponibilites`, { items: blocks })
      setSaved(blocks)
      notify(t('teleconsultation.availability.saved'))
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    }
  }

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>{t('teleconsultation.tabs.disponibilites')}</h3>
      <p className={styles.help}>{t('teleconsultation.availability.help')}</p>
      <div className={styles.row} style={{ marginBottom: 12 }}>
        <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={copyMonday}>
          <Copy size={13} aria-hidden="true" />{t('teleconsultation.availability.copyWeek')}
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={clearWeek}>
          <RotateCcw size={13} aria-hidden="true" />{t('teleconsultation.availability.clearWeek')}
        </button>
        {changed && <span className={styles.pill}>{t('teleconsultation.availability.changes')}</span>}
      </div>

      <div className={styles.calendar} onPointerMove={resizeMove} onPointerUp={() => setResizing(null)} onPointerLeave={() => setResizing(null)}>
        <div className={styles.calendarHead} />
        {DAYS.map((day) => <div key={day} className={styles.calendarHead}>{t(`teleconsultation.availability.${day}`)}</div>)}

        {HOURS.map((hour) => (
          <div key={hour} style={{ display: 'contents' }}>
            <div className={styles.calendarHour}>{String(hour).padStart(2, '0')}:00</div>
            {DAYS.map((_, dayIndex) => {
              const jour = BACKEND_DAY[dayIndex]
              const cellStart = hour * 60
              const cellEnd = cellStart + 60
              const overlapping = blocks.filter((item) => item.jourSemaine === jour
                && minutes(item.heureDebut) < cellEnd && minutes(item.heureFin) > cellStart)
              return (
                <div
                  key={`${dayIndex}-${hour}`}
                  className={styles.cell}
                  onClick={() => add(dayIndex, hour)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => move(dayIndex, hour)}
                >
                  {overlapping.map((item) => {
                    const top = Math.max(0, (minutes(item.heureDebut) - cellStart) / 60 * 26)
                    const height = Math.min(26 - top, (minutes(item.heureFin) - Math.max(minutes(item.heureDebut), cellStart)) / 60 * 26)
                    return (
                      <div
                        key={item.id}
                        className={styles.block}
                        style={{ top, height: Math.max(12, height) }}
                        draggable
                        onDragStart={() => setDragged(item.id)}
                        onDragEnd={() => setDragged(null)}
                        title={`${item.heureDebut} - ${item.heureFin}`}
                      >
                        {item.heureDebut}
                        <span className={styles.resize} onPointerDown={(event) => resizeStart(event, item)} />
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
        <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void save()} disabled={!changed}>
          <Save size={14} aria-hidden="true" />{t('teleconsultation.availability.save')}
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => setBlocks(saved)} disabled={!changed}>
          {t('teleconsultation.availability.discard')}
        </button>
      </div>
    </div>
  )
}
