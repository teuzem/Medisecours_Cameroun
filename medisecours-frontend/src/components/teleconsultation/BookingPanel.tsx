'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import api from '@/api/axios'
import styles from './Teleconsultation.module.css'
import type { Booking, Slot, Tarif } from './types'

type Doctor = { id: string; nom: string; prenom: string; specialite?: string | null }

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export default function BookingPanel({ notify }: { notify: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const { data: doctors } = useSWR<{ items: Doctor[] }>('/api/medecins-publics?limit=60&disponible=true', fetcher)
  const [doctorId, setDoctorId] = useState('')
  const [date, setDate] = useState(isoDate(new Date()))
  const [specialite, setSpecialite] = useState('')
  const [motif, setMotif] = useState('')
  const [phone, setPhone] = useState('')
  const [provider, setProvider] = useState<'GOOGLE_MEET' | 'ZOOM'>('GOOGLE_MEET')
  const [paymentProvider, setPaymentProvider] = useState('FLUTTERWAVE')
  const [slot, setSlot] = useState<Slot | null>(null)
  const [booking, setBooking] = useState<Booking | null>(null)
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null)
  const [transactionId, setTransactionId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  const doctor = (doctors?.items ?? []).find((item) => item.id === doctorId)
  const effectiveSpecialite = specialite || doctor?.specialite || ''

  const { data: tariffs } = useSWR<{ items: Tarif[] }>('/api/teleconsultation/tarifs', fetcher)
  const tarif = (tariffs?.items ?? []).find((item) => item.specialite === effectiveSpecialite && item.actif)
  const { data: slotsData, isLoading: slotsLoading } = useSWR<{ creneaux: Slot[] }>(
    doctorId && date && tarif ? `/api/teleconsultation/medecins/${doctorId}/slots?date=${date}&duree=${tarif.dureeMinutes}` : null,
    fetcher,
  )

  const submit = async () => {
    if (!slot || !doctorId || !tarif) {
      notify(t('teleconsultation.booking.chooseSlot'), 'error')
      return
    }
    setBusy(true)
    try {
      const response = await api.post('/api/teleconsultation/reservations', {
        medecinId: doctorId,
        centreId: tarif.centreId,
        specialite: effectiveSpecialite,
        motif,
        debut: slot.start,
        meetingProvider: provider,
      })
      setBooking(response.data.consultation)
      notify(t('teleconsultation.messages.created'))
    } catch (error: any) {
      notify(error?.response?.data?.message ?? t('teleconsultation.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const pay = async () => {
    if (!booking) return
    setBusy(true)
    try {
      const response = await api.post(`/api/teleconsultation/reservations/${booking.id}/payer`, {
        provider: paymentProvider,
        telephone: phone,
      })
      setPaymentUrl(response.data.url ?? null)
      setTransactionId(response.data.transactionId ?? null)
      notify(t('teleconsultation.messages.paymentStarted'))
    } catch (error: any) {
      notify(error?.response?.data?.message ?? t('teleconsultation.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const verify = async () => {
    if (!transactionId) return
    setBusy(true)
    try {
      const response = await api.post(`/api/teleconsultation/paiements/${transactionId}/verifier`)
      if (response.data.succes) {
        notify(t('teleconsultation.messages.paymentOk'))
        setPaymentUrl(null)
      } else {
        notify(t('teleconsultation.messages.paymentPending'), 'error')
      }
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>{t('teleconsultation.tabs.reserver')}</h3>
      <div className={styles.grid}>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.booking.doctor')}</span>
          <select className={styles.select} value={doctorId} onChange={(event) => { setDoctorId(event.target.value); setSlot(null); setBooking(null) }}>
            <option value="">...</option>
            {(doctors?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.prenom} {item.nom}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.booking.date')}</span>
          <input className={styles.input} type="date" value={date} min={isoDate(new Date())} onChange={(event) => { setDate(event.target.value); setSlot(null) }} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.booking.reason')}</span>
          <input className={styles.input} value={motif} onChange={(event) => setMotif(event.target.value)} />
        </label>
      </div>

      {tarif && (
        <p className={styles.notice}>
          {tarif.specialite} · {new Intl.NumberFormat('fr-CM').format(tarif.montant)} FCFA · {tarif.dureeMinutes} min
        </p>
      )}
      {!tarif && doctor && <p className={styles.error}>{t('teleconsultation.booking.noTariff')}</p>}

      {slotsLoading && <p className={styles.help}>{t('teleconsultation.list.loading')}</p>}
      {slotsData && slotsData.creneaux.length === 0 && <p className={styles.help}>{t('teleconsultation.booking.noSlots')}</p>}
      {slotsData && slotsData.creneaux.length > 0 && (
        <div className={styles.row} style={{ margin: '10px 0' }}>
          {slotsData.creneaux.map((item) => (
            <button
              key={item.start}
              type="button"
              disabled={!item.disponible}
              className={`${styles.btn} ${styles.btnSmall} ${slot?.start === item.start ? styles.btnMint : styles.btnGhost}`}
              onClick={() => setSlot(item)}
              title={item.motif}
            >
              {new Date(item.start).toLocaleTimeString('fr-CM', { hour: '2-digit', minute: '2-digit' })}
            </button>
          ))}
        </div>
      )}

      <div className={styles.grid}>
        <div className={styles.field}>
          <span className={styles.label}>{t('teleconsultation.booking.meeting')}</span>
          <div className={styles.row}>
            {(['GOOGLE_MEET', 'ZOOM'] as const).map((item) => (
              <label key={item} className={`${styles.provider}${provider === item ? ` ${styles.providerActive}` : ''}`}>
                <input type="radio" checked={provider === item} onChange={() => setProvider(item)} />
                <img className={item === 'ZOOM' ? styles.zoomLogo : styles.meetLogo} src={item === 'ZOOM' ? '/brand/zoom.png' : '/brand/google-meet.svg'} alt="" />
                <span>{t(`teleconsultation.meeting.${item === 'ZOOM' ? 'zoom' : 'google'}`)}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {booking ? (
        <div style={{ marginTop: 14 }}>
          <p className={styles.success}>{t(`teleconsultation.status.${booking.statutRendezVous}`)}</p>
          <p className={styles.help}>
            {new Date(booking.dateDebut ?? '').toLocaleString('fr-CM')} · {new Intl.NumberFormat('fr-CM').format(booking.montant)} FCFA
          </p>
          {paymentUrl && <p className={styles.notice}><a href={paymentUrl} target="_blank" rel="noreferrer">{t('teleconsultation.messages.paymentStarted')}</a></p>}
          <div className={styles.row}>
            <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void pay()} disabled={busy}>{t('teleconsultation.booking.pay')}</button>
            {transactionId && <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => void verify()} disabled={busy}>{t('teleconsultation.list.check')}</button>}
          </div>
        </div>
      ) : (
        <div className={styles.row} style={{ marginTop: 14 }}>
          <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void submit()} disabled={busy || !slot}>{t('teleconsultation.booking.confirm')}</button>
        </div>
      )}

      {booking && (
        <div className={styles.grid} style={{ marginTop: 12 }}>
          <label className={styles.field}>
            <span className={styles.label}>{t('teleconsultation.booking.phone')}</span>
            <input className={styles.input} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="6 00 00 00 00" />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('teleconsultation.booking.payment')}</span>
            <select className={styles.select} value={paymentProvider} onChange={(event) => setPaymentProvider(event.target.value)}>
              <option value="FLUTTERWAVE">{t('teleconsultation.booking.flutterwave')}</option>
              <option value="MTN_MOMO">{t('teleconsultation.booking.mtn')}</option>
              <option value="PAWAPAY">{t('teleconsultation.booking.pawapay')}</option>
              <option value="PAYSTACK">{t('teleconsultation.booking.paystack')}</option>
            </select>
          </label>
        </div>
      )}
      <p className={styles.help} style={{ marginTop: 10 }}>{t('teleconsultation.booking.phoneHelp')}</p>
    </div>
  )
}
