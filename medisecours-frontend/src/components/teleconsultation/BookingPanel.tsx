'use client'

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import api from '@/api/axios'
import { Clock, Search, SlidersHorizontal, Star, UserRound, Users } from 'lucide-react'
import VerifiedMark from '@/components/ui/VerifiedMark'
import styles from './Teleconsultation.module.css'
import type { Booking, Slot } from './types'

type Doctor = {
  id: string
  nom: string
  prenom: string
  specialite?: string | null
  photoProfil?: string | null
  noteMoyenne?: number
  totalAvis?: number
  centres: Array<{ id: number; nom: string; ville?: string; teleconsultation: boolean }>
  tarifs: Array<{ id: number; centreId: number; centreNom: string; specialite: string; montant: number; montantTotal?: number; dureeMinutes: number }>
  meetingProviders: string[]
  disponibilitesLabel?: string | null
  verified?: boolean
  numeroOrdre?: string | null
  prochainCreneau?: string | null
  creneauxDisponibles?: number
}

type Centre = { id: number; nom: string }

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export default function BookingPanel({ notify }: { notify: (message: string, kind?: 'success' | 'error') => void }) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [specialite, setSpecialite] = useState('')
  const [centre, setCentre] = useState('')
  const [service, setService] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [hourFilter, setHourFilter] = useState('')
  const [meetingFilter, setMeetingFilter] = useState('')
  const [doctor, setDoctor] = useState<Doctor | null>(null)
  const [date, setDate] = useState(isoDate(new Date()))
  const [motif, setMotif] = useState('')
  const [phone, setPhone] = useState('')
  const [meetingProvider, setMeetingProvider] = useState('JITSI')
  const [paymentProvider, setPaymentProvider] = useState('FLUTTERWAVE')
  const [slot, setSlot] = useState<Slot | null>(null)
  const [booking, setBooking] = useState<Booking | null>(null)
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null)
  const [transactionId, setTransactionId] = useState<number | null>(null)
  const [groupDoctors, setGroupDoctors] = useState<Doctor[]>([])
  const [busy, setBusy] = useState(false)

  const { data: centres } = useSWR<Centre[] | { items?: Centre[]; member?: Centre[] }>('/api/carte/etablissements?limit=500', fetcher)
  // La route carte renvoie un tableau nu quand la pagination est désactivée.
  // Les autres endpoints renvoient {items:[]}. Les deux formes sont acceptées.
  const centreList = Array.isArray(centres)
    ? centres
    : (centres?.items ?? centres?.member ?? [])
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  if (specialite) params.set('specialite', specialite)
  if (centre) params.set('centre', centre)
  if (service) params.set('service', service)
  if (dateFilter) params.set('date', dateFilter)
  if (hourFilter) params.set('heure', hourFilter)
  if (meetingFilter) params.set('meeting', meetingFilter)
  params.set('limit', '60')
  const { data: doctorsData, isLoading } = useSWR<{ items: Doctor[] }>(
    `/api/teleconsultation/medecins?${params.toString()}`,
    fetcher,
  )
  const doctors = useMemo(() => doctorsData?.items ?? [], [doctorsData])

  const specialties = useMemo(() => {
    const set = new Set<string>()
    doctors.forEach((item) => { if (item.specialite) set.add(item.specialite) })
    return [...set].sort((a, b) => a.localeCompare(b, 'fr'))
  }, [doctors])

  const services = useMemo(() => {
    const set = new Set<string>()
    doctors.forEach((item) => item.tarifs.forEach((tarif) => {
      if (!centre || tarif.centreId === Number(centre)) set.add(tarif.specialite)
    }))
    return [...set].sort((a, b) => a.localeCompare(b, 'fr'))
  }, [doctors, centre])

  const tarif = doctor?.tarifs.find((item) => (!centre || item.centreId === Number(centre)) && (!service || item.specialite === service))
  const meetingOptions = [...new Set(doctor?.meetingProviders ?? [])]
  const { data: slotsData, isLoading: slotsLoading } = useSWR<{ creneaux: Slot[] }>(
    doctor && tarif ? `/api/teleconsultation/medecins/${doctor.id}/slots?date=${date}&duree=${tarif.dureeMinutes}&centre=${tarif.centreId}&service=${encodeURIComponent(tarif.specialite)}` : null,
    fetcher,
  )

  const submit = async () => {
    if (!slot || !doctor || !tarif) {
      notify(t('teleconsultation.booking.chooseSlot'), 'error')
      return
    }
    setBusy(true)
    try {
      const response = await api.post('/api/teleconsultation/reservations', {
        medecinId: doctor.id,
        centreId: tarif.centreId,
        specialite: tarif.specialite,
        motif,
        debut: slot.start,
        meetingProvider,
      })
      setBooking(response.data.consultation)
      notify(t('teleconsultation.messages.created'))
    } catch (error: any) {
      notify(error?.response?.data?.message ?? t('teleconsultation.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const submitGroup = async () => {
    const usable = groupDoctors.filter((item) => item.prochainCreneau && item.tarifs[0])
    if (usable.length < 2) {
      notify(t('teleconsultation.group.help'), 'error')
      return
    }
    setBusy(true)
    try {
      const response = await api.post('/api/teleconsultation/groupes', {
        consultations: usable.map((item) => ({
          medecinId: item.id,
          centreId: item.tarifs[0].centreId,
          specialite: item.tarifs[0].specialite,
          debut: item.prochainCreneau,
          motif: motif || t('teleconsultation.group.title'),
          meetingProvider: 'JITSI',
        })),
      })
      notify(`${t('teleconsultation.group.title')} · ${response.data.groupeRef}`)
      setGroupDoctors([])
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

  const refreshBooking = async () => {
    if (!booking) return
    const response = await api.get(`/api/teleconsultation/reservations/${booking.id}`)
    if (response.data?.consultation) setBooking(response.data.consultation)
  }

  const verify = async () => {
    if (!transactionId) return
    setBusy(true)
    try {
      const response = await api.post(`/api/teleconsultation/paiements/${transactionId}/verifier`)
      if (response.data.succes) {
        notify(t('teleconsultation.messages.paymentOk'))
        setPaymentUrl(null)
        await refreshBooking()
      } else {
        notify(t('teleconsultation.messages.paymentPending'), 'error')
      }
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const join = async () => {
    if (!booking) return
    setBusy(true)
    try {
      // Passer par /ouvrir conserve le contrôle des cinq minutes et l'horodatage
      // de l'ouverture de la réunion. Le lien brut n'est jamais exposé.
      const response = await api.post(`/api/teleconsultation/reservations/${booking.id}/ouvrir`)
      window.open(response.data.url, '_blank', 'noopener,noreferrer')
      await refreshBooking()
    } catch {
      notify(t('teleconsultation.meeting.notYet'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setDoctor(null)
    setSlot(null)
    setBooking(null)
    setPaymentUrl(null)
    setTransactionId(null)
  }

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>{t('teleconsultation.tabs.reserver')}</h3>

      {!doctor || booking ? (
        <>
          <div className={styles.filterBar}>
            <h4 className={styles.filterBarTitle}><SlidersHorizontal size={15} aria-hidden="true" />{t('teleconsultation.booking.advancedFilters')}</h4>
            <div className={styles.grid}>
            <label className={styles.field}>
              <span className={styles.label}>{t('teleconsultation.booking.searchDoctor')}</span>
              <input className={styles.input} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('teleconsultation.booking.searchPlaceholder')} />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>{t('teleconsultation.booking.specialty')}</span>
              <select className={styles.select} value={specialite} onChange={(event) => setSpecialite(event.target.value)}>
                <option value="">{t('teleconsultation.filters.all')}</option>
                {specialties.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>{t('teleconsultation.booking.establishment')}</span>
              <select className={styles.select} value={centre} onChange={(event) => { setCentre(event.target.value); setService('') }}>
                <option value="">{t('teleconsultation.filters.all')}</option>
                {centreList.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>{t('teleconsultation.booking.service')}</span>
              <select className={styles.select} value={service} onChange={(event) => setService(event.target.value)}>
                <option value="">{t('teleconsultation.filters.all')}</option>
                {services.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>{t('teleconsultation.booking.date')}</span>
              <input className={styles.input} type="date" value={dateFilter} min={isoDate(new Date())} onChange={(event) => setDateFilter(event.target.value)} />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>{t('teleconsultation.booking.time')}</span>
              <input className={styles.input} type="time" value={hourFilter} onChange={(event) => setHourFilter(event.target.value)} />
            </label>
            </div>
            <div className={styles.chipRow}>
              <button type="button" className={`${styles.chip}${meetingFilter === '' ? ` ${styles.chipActive}` : ''}`} onClick={() => setMeetingFilter('')}>
                {t('teleconsultation.filters.all')}
              </button>
              {['JITSI', 'GOOGLE_MEET', 'ZOOM'].map((provider) => (
                <button key={provider} type="button" className={`${styles.chip}${meetingFilter === provider ? ` ${styles.chipActive}` : ''}`} onClick={() => setMeetingFilter(provider)}>
                  <img className={provider === 'ZOOM' ? styles.zoomLogo : styles.meetLogo} src={provider === 'ZOOM' ? '/brand/zoom.png' : provider === 'JITSI' ? '/brand/jitsi.svg' : '/brand/google-meet.svg'} alt="" />
                  {t(`teleconsultation.meeting.${provider === 'ZOOM' ? 'zoom' : provider === 'JITSI' ? 'jitsi' : 'google'}`)}
                </button>
              ))}
            </div>
          </div>

          <p className={styles.help} style={{ marginTop: 10 }}>
            <Search size={13} aria-hidden="true" /> {isLoading ? t('teleconsultation.table.loading') : `${doctors.length} ${t('teleconsultation.booking.doctorsFound')}`}
          </p>
          <div className={styles.doctorGrid}>
            {doctors.map((item) => (
              <article key={item.id} className={styles.doctorCard}>
                <div className={styles.doctorTop}>
                  {item.photoProfil ? (
                    <img className={styles.doctorAvatar} src={item.photoProfil} alt="" />
                  ) : (
                    <span className={styles.doctorAvatarFallback} aria-hidden="true"><UserRound size={22} /></span>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h4 className={styles.doctorName}>
                      Dr {item.prenom} {item.nom}
                      {item.verified ? (
                        <VerifiedMark
                          className="ml-1 inline-block h-3.5 w-3.5 shrink-0 align-[-0.1em]"
                          label={t('teleconsultation.booking.verified')}
                        />
                      ) : null}
                    </h4>
                    <p className={styles.doctorSpecialty}>{item.specialite ?? ''}</p>
                    <p className={styles.doctorMeta}>{item.centres.map((c) => c.nom).join(' · ')}{item.numeroOrdre ? ` · ${item.numeroOrdre}` : ''}</p>
                  </div>
                  {item.tarifs[0] && (
                    <span className={styles.doctorPrice}>
                      {new Intl.NumberFormat('fr-CM').format(item.tarifs[0].montantTotal ?? item.tarifs[0].montant)} FCFA
                      <span>{t('teleconsultation.booking.consultation')}</span>
                    </span>
                  )}
                </div>
                <div className={styles.row}>
                  {item.totalAvis > 0 && <span className={styles.rating}><Star size={13} aria-hidden="true" /> {Number(item.noteMoyenne).toFixed(1)} ({item.totalAvis})</span>}
                  {item.prochainCreneau && (
                    <span className={styles.slotHint}><Clock size={13} aria-hidden="true" /> {new Date(item.prochainCreneau).toLocaleString('fr-CM', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                  )}
                </div>
                <div className={styles.doctorFoot}>
                  <div className={styles.doctorIcons}>
                    {[...new Set(item.meetingProviders)].map((provider) => (
                      <img
                        key={provider}
                        className={provider === 'ZOOM' ? styles.cardProviderLogoZoom : styles.cardProviderLogo}
                        src={provider === 'ZOOM' ? '/brand/zoom.png' : provider === 'JITSI' ? '/brand/jitsi.svg' : '/brand/google-meet.svg'}
                        alt={t(`teleconsultation.meeting.${provider === 'ZOOM' ? 'zoom' : provider === 'JITSI' ? 'jitsi' : 'google'}`) as string}
                      />
                    ))}
                  </div>
                  <button type="button" aria-label={t('teleconsultation.group.title') as string}
                    className={`${styles.btn} ${styles.btnSmall} ${styles.groupBtn} ${groupDoctors.some((d) => d.id === item.id) ? styles.btnMint : styles.btnGhost}`}
                    onClick={() => setGroupDoctors((prev) => prev.some((d) => d.id === item.id) ? prev.filter((d) => d.id !== item.id) : [...prev, item].slice(-5))}>
                    <Users size={14} aria-hidden="true" />
                    <span className={styles.groupBtnLabel}>{t('teleconsultation.group.short')}</span>
                  </button>
                  <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnMint}`} onClick={() => { setDoctor(item); setBooking(null); setSlot(null); setDate(dateFilter || isoDate(new Date())) }}>
                    {t('teleconsultation.booking.choose')}
                  </button>
                </div>
              </article>
            ))}
          </div>
          {!isLoading && doctors.length === 0 && <p className={styles.empty}>{t('teleconsultation.booking.noDoctor')}</p>}
          {groupDoctors.length > 0 && (
            <div className={styles.notice} style={{ marginTop: 12 }}>
              <p className={styles.help}>{t('teleconsultation.group.help')}</p>
              <p className={styles.help}>{groupDoctors.map((d) => `Dr ${d.prenom} ${d.nom}`).join(' · ')}</p>
              {groupDoctors.length >= 2 && (
                <button type="button" className={`${styles.btn} ${styles.btnMint}`} disabled={busy} onClick={() => void submitGroup()}>
                  {t('teleconsultation.group.create')} ({groupDoctors.length})
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <p className={styles.success}>Dr {doctor?.prenom} {doctor?.nom} · {tarif?.specialite} · {new Intl.NumberFormat('fr-CM').format(tarif?.montantTotal ?? tarif?.montant ?? 0)} FCFA</p>
          <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={reset}>{t('teleconsultation.booking.changeDoctor')}</button>

          {!booking ? (
            <>
              <div className={styles.grid} style={{ marginTop: 12 }}>
                <label className={styles.field}>
                  <span className={styles.label}>{t('teleconsultation.booking.date')}</span>
                  <input className={styles.input} type="date" value={date} min={isoDate(new Date())} onChange={(event) => { setDate(event.target.value); setSlot(null) }} />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>{t('teleconsultation.booking.reason')}</span>
                  <input className={styles.input} value={motif} onChange={(event) => setMotif(event.target.value)} />
                </label>
              </div>
              {slotsLoading && <p className={styles.help}>{t('teleconsultation.table.loading')}</p>}
              {slotsData && slotsData.creneaux.length === 0 && <p className={styles.help}>{t('teleconsultation.booking.noSlots')}</p>}
              <div className={styles.row} style={{ margin: '10px 0' }}>
                {slotsData?.creneaux.filter((item) => item.disponible).map((item) => (
                  <button key={item.start} type="button" className={`${styles.btn} ${styles.btnSmall} ${slot?.start === item.start ? styles.btnMint : styles.btnGhost}`} onClick={() => setSlot(item)}>
                    {new Date(item.start).toLocaleTimeString('fr-CM', { hour: '2-digit', minute: '2-digit' })}
                  </button>
                ))}
              </div>
              <div className={styles.field}>
                <span className={styles.label}>{t('teleconsultation.booking.meeting')}</span>
                <div className={styles.row}>
                  {meetingOptions.map((provider) => (
                    <label key={provider} className={`${styles.provider}${meetingProvider === provider ? ` ${styles.providerActive}` : ''}`}>
                      <input type="radio" checked={meetingProvider === provider} onChange={() => setMeetingProvider(provider)} />
                      <img className={provider === 'ZOOM' ? styles.zoomLogo : styles.meetLogo} src={provider === 'ZOOM' ? '/brand/zoom.png' : provider === 'JITSI' ? '/brand/jitsi.svg' : '/brand/google-meet.svg'} alt={t(`teleconsultation.meeting.${provider === 'ZOOM' ? 'zoom' : provider === 'JITSI' ? 'jitsi' : 'google'}`) as string} />
                      <span>{t(`teleconsultation.meeting.${provider === 'ZOOM' ? 'zoom' : provider === 'JITSI' ? 'jitsi' : 'google'}`)}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className={styles.row} style={{ marginTop: 14 }}>
                <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void submit()} disabled={busy || !slot}>
                  {t('teleconsultation.booking.confirm')}
                </button>
              </div>
            </>
          ) : (
            <div style={{ marginTop: 12 }}>
              <p className={styles.success}>{t(`teleconsultation.status.${booking.statutRendezVous}`)}</p>
              <p className={styles.help}>{new Date(booking.dateDebut ?? '').toLocaleString('fr-CM')}</p>
              {paymentUrl && <p className={styles.notice}><a href={paymentUrl} target="_blank" rel="noreferrer">{t('teleconsultation.messages.paymentStarted')}</a></p>}
              {booking.meetingUrl && booking.paymentStatus === 'PAYE' && (
                <p className={styles.notice}>
                  <button type="button" className={`${styles.btn} ${styles.btnMint}`} disabled={busy || !booking.meetingAccessible} onClick={() => void join()}>
                    {t('teleconsultation.meeting.join')}
                  </button>
                  {!booking.meetingAccessible && <span className={styles.help}>{t('teleconsultation.meeting.notYet')}</span>}
                </p>
              )}
              <div className={styles.grid} style={{ marginTop: 10 }}>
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
              <div className={styles.row} style={{ marginTop: 10 }}>
                <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void pay()} disabled={busy}>{t('teleconsultation.booking.pay')}</button>
                {transactionId && <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => void verify()} disabled={busy}>{t('teleconsultation.list.check')}</button>}
              </div>
              <p className={styles.help} style={{ marginTop: 10 }}>{t('teleconsultation.booking.phoneHelp')}</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
