'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import api from '@/api/axios'
import { CheckCircle2, Video } from 'lucide-react'
import styles from './Teleconsultation.module.css'
import TeleconsultationJitsiRoom from './TeleconsultationJitsiRoom'
import type { Booking } from './types'

function tone(status: string): string {
  if (status === 'CONFIRME') return styles.pillMint
  if (status === 'ANNULE' || status === 'ECHEC') return styles.pillRed
  if (status === 'EN_ATTENTE_PAIEMENT') return styles.pillAmber
  return styles.pill
}

export default function BookingsList({ role, notify }: { role: 'patient' | 'medecin' | 'manager' | 'admin'; notify: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const { data, mutate } = useSWR<{ items: Booking[] }>('/api/teleconsultation/reservations', fetcher, { refreshInterval: 30000 })
  const [busy, setBusy] = useState(false)
  const [reportId, setReportId] = useState<number | null>(null)
  const [reportText, setReportText] = useState('')
  const [notesId, setNotesId] = useState<number | null>(null)
  const [notesText, setNotesText] = useState('')
  const [viewReportId, setViewReportId] = useState<number | null>(null)
  const [jitsiRoom, setJitsiRoom] = useState<{ bookingId: number; room: string } | null>(null)

  const act = async (url: string, message: string) => {
    setBusy(true)
    try {
      await api.post(url)
      await mutate()
      notify(t(message))
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const join = async (booking: Booking) => {
    setBusy(true)
    try {
      const response = await api.post(`/api/teleconsultation/reservations/${booking.id}/ouvrir`)
      if (booking.meetingProvider === 'JITSI' && response.data.url) {
        setJitsiRoom({ bookingId: booking.id, room: response.data.room || booking.meetingId || `medisecours-${booking.id}` })
      } else {
        window.open(response.data.url, '_blank', 'noopener,noreferrer')
      }
      await mutate()
    } catch {
      notify(t('teleconsultation.meeting.notYet'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const saveNotes = async () => {
    if (notesId === null) return
    setBusy(true)
    try {
      await api.patch(`/api/teleconsultation/reservations/${notesId}/notes`, { notes: notesText })
      await mutate()
      notify(t('teleconsultation.meeting.notesSaved'))
      setNotesId(null)
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const items = data?.items ?? []
  const viewedReport = items.find((item) => item.id === viewReportId) ?? null
  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>{t('teleconsultation.tabs.reservations')}</h3>
      {items.length === 0 ? (
        <p className={styles.empty}>{t('teleconsultation.list.empty')}</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t('teleconsultation.list.when')}</th>
                <th>{role === 'medecin' ? t('teleconsultation.list.patient') : t('teleconsultation.list.doctor')}</th>
                <th>{t('teleconsultation.list.amount')}</th>
                <th>{t('teleconsultation.list.status')}</th>
                <th>{t('teleconsultation.list.meeting')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const person = role === 'medecin' ? item.patient : item.medecin
                return (
                  <tr key={item.id}>
                    <td>{item.dateDebut ? new Date(item.dateDebut).toLocaleString('fr-CM') : ''}</td>
                    <td className={styles.strong}>{person ? `${person.prenom ?? ''} ${person.nom ?? ''}`.trim() : ''}</td>
                    <td className={styles.mono}>{new Intl.NumberFormat('fr-CM').format(item.montant)} {item.devise}</td>
                    <td><span className={`${styles.pill} ${tone(item.statutRendezVous)}`}>{t(`teleconsultation.status.${item.statutRendezVous}`)}</span></td>
                    <td>
                      <div className={styles.row}>
                        {item.compteRendu && (
                          <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => setViewReportId(item.id)}>
                            {t('teleconsultation.meeting.viewReport')}
                          </button>
                        )}
                        {role === 'medecin' && !['ANNULE', 'TERMINE'].includes(item.statutRendezVous) && (
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`}
                            disabled={busy}
                            onClick={() => { setNotesId(item.id); setNotesText(item.notesTeleconsultation ?? '') }}
                          >
                            {t('teleconsultation.meeting.notes')}
                          </button>
                        )}
                        {item.meetingUrl && (
                          <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnMint}`} disabled={busy || !item.meetingAccessible} onClick={() => void join(item)}>
                            <Video size={13} aria-hidden="true" />{t('teleconsultation.meeting.join')}
                          </button>
                        )}
                        {role === 'medecin' && item.statutRendezVous === 'TERMINE' && <span className={styles.muted}>{t('teleconsultation.meeting.ended')}</span>}
                        {role === 'medecin' && item.statutRendezVous === 'CONFIRME' && (
                          <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} disabled={busy} onClick={() => { setReportId(item.id); setReportText('') }}>
                            <CheckCircle2 size={13} aria-hidden="true" />{t('teleconsultation.meeting.finish')}
                          </button>
                        )}
                        {(role === 'patient' || role === 'medecin') && !['ANNULE', 'TERMINE'].includes(item.statutRendezVous) && (
                          <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} disabled={busy} onClick={() => void act(`/api/teleconsultation/reservations/${item.id}/annuler`, 'teleconsultation.messages.cancelled')}>
                            {t('teleconsultation.list.cancel')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {reportId !== null && (
        <div className={styles.modalBackdrop} onClick={() => setReportId(null)}>
          <div className={styles.card} role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 560 }}>
            <h3 className={styles.cardTitle}>{t('teleconsultation.meeting.reportTitle')}</h3>
            <textarea className={styles.textarea} value={reportText} onChange={(event) => setReportText(event.target.value)} placeholder={t('teleconsultation.meeting.reportHint')} />
            <div className={styles.row} style={{ marginTop: 12 }}>
              <button type="button" className={`${styles.btn} ${styles.btnMint}`} disabled={busy} onClick={async () => {
                setBusy(true)
                try {
                  await api.post(`/api/teleconsultation/reservations/${reportId}/terminer`, { compteRendu: reportText })
                  await mutate()
                  notify(t('teleconsultation.meeting.ended'))
                  setReportId(null)
                } catch {
                  notify(t('teleconsultation.messages.error'), 'error')
                } finally {
                  setBusy(false)
                }
              }}>{t('teleconsultation.meeting.finish')}</button>
              <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => setReportId(null)}>{t('teleconsultation.list.cancel')}</button>
            </div>
          </div>
        </div>
      )}

      {notesId !== null && (
        <div className={styles.modalBackdrop} onClick={() => setNotesId(null)}>
          <div className={styles.card} role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 560 }}>
            <h3 className={styles.cardTitle}>{t('teleconsultation.meeting.notes')}</h3>
            <p className={styles.help}>{t('teleconsultation.meeting.notesHint')}</p>
            <textarea className={styles.textarea} value={notesText} onChange={(event) => setNotesText(event.target.value)} />
            <div className={styles.row} style={{ marginTop: 12 }}>
              <button type="button" className={`${styles.btn} ${styles.btnMint}`} disabled={busy} onClick={() => void saveNotes()}>
                {t('teleconsultation.meeting.notesSaved')}
              </button>
              <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => setNotesId(null)}>{t('teleconsultation.list.cancel')}</button>
            </div>
          </div>
        </div>
      )}

      {jitsiRoom !== null && (
        <div className={styles.modalBackdrop}>
          <div className={styles.card} role="dialog" aria-modal="true" style={{ maxWidth: 960, width: '100%' }}>
            <TeleconsultationJitsiRoom
              room={jitsiRoom.room}
              bookingId={jitsiRoom.bookingId}
              onEnded={() => { setJitsiRoom(null); void mutate() }}
            />
          </div>
        </div>
      )}

      {viewedReport !== null && (
        <div className={styles.modalBackdrop} onClick={() => setViewReportId(null)}>
          <div className={styles.card} role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 560 }}>
            <h3 className={styles.cardTitle}>{t('teleconsultation.meeting.reportLabel')}</h3>
            <p className={styles.help}>{viewedReport.dateDebut ? new Date(viewedReport.dateDebut).toLocaleString('fr-CM') : ''}</p>
            <p className={styles.help} style={{ whiteSpace: 'pre-wrap' }}>{viewedReport.compteRendu || t('teleconsultation.meeting.noReport')}</p>
            <div className={styles.row} style={{ marginTop: 12 }}>
              <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => setViewReportId(null)}>{t('accreditations.medecin.actions.close')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
