'use client'

/**
 * Planifier un message : fenêtre fidèle à la capture WhatsApp.
 * Date et heure choisies, puis envoi vert géant à droite.
 */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, Clock, Repeat, Send, X } from 'lucide-react'
import styles from './ScheduleSendModal.module.css'

export type ScheduleRecurrence = { freq: 'DAILY' | 'WEEKLY' | 'MONTHLY'; until?: string }

type Props = {
  onClose: () => void
  onConfirm: (date: Date, recurrence?: ScheduleRecurrence) => void | Promise<void>
  /** Diffusion : propose la répétition quotidienne/hebdomadaire/mensuelle. */
  allowRecurrence?: boolean
}

function localInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export default function ScheduleSendModal({ onClose, onConfirm, allowRecurrence = false }: Props) {
  const { t } = useTranslation()
  const [value, setValue] = useState(() => {
    const d = new Date()
    d.setMinutes(d.getMinutes() + 5, 0, 0)
    return localInputValue(d)
  })
  // Répétition d'une diffusion : aucune, quotidienne, hebdomadaire ou mensuelle,
  // avec une fin facultative (sinon la série continue jusqu'à annulation).
  const [repeat, setRepeat] = useState<'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'>('NONE')
  const [until, setUntil] = useState('')
  const [busy, setBusy] = useState(false)
  const [now] = useState(() => Date.now())
  const parsed = useMemo(() => new Date(value), [value])
  const valid = !Number.isNaN(parsed.getTime()) && parsed.getTime() > now
  const displayDate = useMemo(() => {
    if (Number.isNaN(parsed.getTime())) return ''
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(parsed)
  }, [parsed])
  const displayTime = useMemo(() => {
    if (Number.isNaN(parsed.getTime())) return ''
    return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(parsed)
  }, [parsed])

  const confirm = async () => {
    if (!valid || busy) return
    setBusy(true)
    try {
      const recurrence = allowRecurrence && repeat !== 'NONE'
        ? { freq: repeat, until: until ? new Date(until).toISOString() : undefined }
        : undefined
      await onConfirm(parsed, recurrence)
    } finally { setBusy(false) }
  }

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div className={styles.card} role="dialog" aria-modal="true" aria-label={t('messaging.schedule.title', 'Planifier un message')} onClick={(e) => e.stopPropagation()}>
        <div className={styles.head}>
          <button type="button" onClick={onClose} aria-label={t('messaging.close', 'Fermer')}><X size={24} /></button>
          <h3>{t('messaging.schedule.title', 'Planifier un message')}</h3>
        </div>

        <label className={styles.label} htmlFor="scheduled-datetime">{t('messaging.schedule.dateTime', 'Date et heure')}</label>
        <div className={styles.fields}>
          <div className={styles.field}>
            <span>{displayDate || t('messaging.schedule.date', 'Date')}</span>
            <CalendarDays size={20} />
            <input id="scheduled-datetime" type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} aria-label={t('messaging.schedule.dateTime', 'Date et heure')} />
          </div>
          <div className={styles.field}>
            <span>{displayTime || t('messaging.schedule.time', 'Heure')}</span>
            <Clock size={20} />
          </div>
        </div>

        {allowRecurrence && (
          <>
            <label className={styles.label} htmlFor="scheduled-repeat" style={{ marginTop: 18 }}>{t('messaging.schedule.repeat', 'Répéter')}</label>
            <div className={styles.field}>
              <Repeat size={20} />
              <select
                id="scheduled-repeat"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value as typeof repeat)}
                aria-label={t('messaging.schedule.repeat', 'Répéter')}
                style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 16, color: '#111b21', appearance: 'auto', cursor: 'pointer' }}
              >
                <option value="NONE">{t('messaging.schedule.noRepeat', 'Ne pas répéter')}</option>
                <option value="DAILY">{t('messaging.schedule.daily', 'Tous les jours')}</option>
                <option value="WEEKLY">{t('messaging.schedule.weekly', 'Chaque semaine')}</option>
                <option value="MONTHLY">{t('messaging.schedule.monthly', 'Chaque mois')}</option>
              </select>
            </div>
            {repeat !== 'NONE' && (
              <>
                <label className={styles.label} htmlFor="scheduled-until" style={{ marginTop: 14 }}>{t('messaging.schedule.until', 'Jusqu’au (optionnel)')}</label>
                <div className={styles.field}>
                  <CalendarDays size={20} />
                  <input id="scheduled-until" type="date" value={until} onChange={(e) => setUntil(e.target.value)}
                    aria-label={t('messaging.schedule.until', 'Jusqu’au (optionnel)')}
                    style={{ position: 'static', opacity: 1, flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 16, color: '#111b21', width: 'auto', height: 'auto' }} />
                </div>
              </>
            )}
          </>
        )}

        {!valid && <p className={styles.error}>{t('messaging.schedule.futureRequired', 'Choisissez une date et une heure dans le futur.')}</p>}

        <div className={styles.actions}>
          <button type="button" className={styles.sendBtn} onClick={() => void confirm()} disabled={!valid || busy} aria-label={t('messaging.schedule.confirm', 'Planifier l’envoi')}>
            <Send size={25} />
          </button>
        </div>
      </div>
    </div>
  )
}
