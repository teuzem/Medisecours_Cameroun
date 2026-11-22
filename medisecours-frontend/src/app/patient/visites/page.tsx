'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { ArrowRight, CalendarClock, MapPin, Search, SlidersHorizontal } from 'lucide-react'
import { fetcher } from '@/lib/fetcher'
import { slotsByDay, VISIT_DAYS, type ServiceVisitingSchedule } from '@/lib/visitingSchedule'
import styles from '@/components/visiting/VisitingHours.module.css'

type Centre = {
  id: number
  nom: string
  ville?: string | null
  region?: string | null
  adresse?: string | null
  type?: string | null
  statut?: string | null
  verificationStatut?: string | null
  specialites?: string[] | null
  services?: string[] | null
}

type ApiVisitingService = {
  id: number | null
  service: string
  note: string | null
  creneaux: Array<{ jour: number; debut: string; fin: string }>
  updatedAt: string
}

type VisitingService = ServiceVisitingSchedule & { id: number | null; updatedAt: string }

type VisitingCentre = {
  centreId: number
  centreNom: string
  ville?: string | null
  region?: string | null
  logoUrl?: string | null
  services: ApiVisitingService[]
}

type NormalizedCentre = Omit<VisitingCentre, 'services'> & { services: VisitingService[] }

type SortKey = 'name' | 'city' | 'recent'

export default function PatientVisitingHoursPage() {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState('')
  const [service, setService] = useState('')
  const [sort, setSort] = useState<SortKey>('name')

  const { data: centresData, isLoading: centresLoading } = useSWR<Centre[]>(
    '/api/carte/etablissements?limit=500',
    fetcher,
    { revalidateOnFocus: false, refreshInterval: 60_000 },
  )
  const { data: hoursData, isLoading: hoursLoading } = useSWR<{ centres?: VisitingCentre[] }>(
    '/api/public/horaires-visite',
    fetcher,
    { revalidateOnFocus: false, refreshInterval: 30_000 },
  )

  const centres = useMemo(
    () => (centresData ?? []).filter((item) => item.verificationStatut === 'VERIFIE'),
    [centresData],
  )
  const verifiedIds = useMemo(() => new Set(centres.map((item) => item.id)), [centres])
  const hours = useMemo(() => (hoursData?.centres ?? [])
    .filter((centre) => verifiedIds.has(centre.centreId))
    .map((centre) => ({
    ...centre,
    services: centre.services.map((item) => ({
      id: item.id,
      service: item.service,
      note: item.note,
      updatedAt: item.updatedAt,
      slots: (item.creneaux ?? []).map((slot) => ({
        day: slot.jour,
        start: slot.debut,
        end: slot.fin,
      })),
    })),
  })), [hoursData, verifiedIds])
  const needle = query.trim().toLocaleLowerCase()
  const hoursByCentre = useMemo(() => {
    const map = new Map<number, NormalizedCentre>()
    for (const item of hours) map.set(item.centreId, item)
    return map
  }, [hours])

  const regions = useMemo(
    () => [...new Set(centres.map((item) => item.region).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, 'fr')),
    [centres],
  )
  const allServices = useMemo(
    () => [...new Set([
      ...centres.flatMap((item) => item.services ?? []),
      ...hours.flatMap((item) => item.services.map((service) => service.service)),
    ])].sort((a, b) => a.localeCompare(b, 'fr')),
    [centres, hours],
  )

  const results = useMemo(() => {
    const filtered = centres.filter((centre) => {
      const schedule = hoursByCentre.get(centre.id)
      const haystack = [centre.nom, centre.ville, centre.region, centre.adresse,
        ...(centre.specialites ?? []), ...(centre.services ?? []),
        ...(schedule?.services.flatMap((item) => [item.service, item.note ?? '']) ?? []),
      ].filter(Boolean).join(' ').toLocaleLowerCase()
      if (needle && !haystack.includes(needle)) return false
      if (region && centre.region !== region) return false
      if (service && !(centre.services ?? []).includes(service) && !schedule?.services.some((item) => item.service === service)) return false
      return true
    })
    const sorted = [...filtered]
    if (sort === 'city') sorted.sort((a, b) => (a.ville ?? '').localeCompare(b.ville ?? '', 'fr') || a.nom.localeCompare(b.nom, 'fr'))
    else if (sort === 'recent') sorted.sort((a, b) => {
      const da = hoursByCentre.get(a.id)?.services.reduce((max, item) => Math.max(max, new Date(item.updatedAt).getTime()), 0) ?? 0
      const db = hoursByCentre.get(b.id)?.services.reduce((max, item) => Math.max(max, new Date(item.updatedAt).getTime()), 0) ?? 0
      return db - da || a.nom.localeCompare(b.nom, 'fr')
    })
    else sorted.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
    return sorted
  }, [centres, hoursByCentre, needle, region, service, sort])

  const locale = i18n.language?.toLowerCase().startsWith('en') ? 'en-GB' : 'fr-FR'
  const suffix = results.length > 1 ? (i18n.language?.toLowerCase().startsWith('en') ? 'ies' : 's') : (i18n.language?.toLowerCase().startsWith('en') ? 'y' : '')

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <h1 className={styles.title}>{t('visitingHours.patient.title')}</h1>
        <p className={styles.subtitle}>{t('visitingHours.patient.subtitle')}</p>
      </div>

      <div className={styles.filters}>
        <label>
          <span className={styles.help}>{t('visitingHours.patient.searchPlaceholder')}</span>
          <div style={{ position: 'relative' }}>
            <Search size={15} aria-hidden="true" style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
            <input
              className={styles.input}
              style={{ paddingLeft: 32 }}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('visitingHours.patient.searchPlaceholder')}
              aria-label={t('visitingHours.patient.searchPlaceholder')}
            />
          </div>
        </label>
        <label>
          <span className={styles.help}>{t('visitingHours.patient.regionAll')}</span>
          <select className={styles.select} value={region} onChange={(event) => setRegion(event.target.value)} aria-label={t('visitingHours.patient.regionAll')}>
            <option value="">{t('visitingHours.patient.regionAll')}</option>
            {regions.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label>
          <span className={styles.help}>{t('visitingHours.patient.serviceAll')}</span>
          <select className={styles.select} value={service} onChange={(event) => setService(event.target.value)} aria-label={t('visitingHours.patient.serviceAll')}>
            <option value="">{t('visitingHours.patient.serviceAll')}</option>
            {allServices.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>

      <div className={styles.toolbar}>
        <SlidersHorizontal size={14} aria-hidden="true" />
        <select className={styles.select} style={{ width: 'auto' }} value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label={t('visitingHours.patient.sortName')}>
          <option value="name">{t('visitingHours.patient.sortName')}</option>
          <option value="city">{t('visitingHours.patient.sortCity')}</option>
          <option value="recent">{t('visitingHours.patient.sortRecent')}</option>
        </select>
        <span className={styles.badge} aria-live="polite">{t('visitingHours.patient.results', { count: results.length, suffix })}</span>
      </div>

      {centresLoading || hoursLoading ? (
        <p className={styles.empty}>{t('visitingHours.admin.loading')}</p>
      ) : results.length === 0 ? (
        <p className={styles.empty}>{t('visitingHours.patient.empty')}</p>
      ) : (
        <div className={styles.grid}>
          {results.map((centre) => {
            const schedule = hoursByCentre.get(centre.id)
            const services = schedule?.services ?? []
            const updated = services.reduce((max, item) => Math.max(max, new Date(item.updatedAt).getTime()), 0)
            return (
              <article key={centre.id} className={styles.centerCard}>
                <h2 className={styles.centerName}>{centre.nom}</h2>
                <p className={styles.centerMeta}>
                  <MapPin size={12} aria-hidden="true" /> {[centre.ville, centre.region].filter(Boolean).join(' · ')}
                </p>
                {services.length === 0 ? (
                  <p className={styles.badge}>{t('visitingHours.patient.notPublished')}</p>
                ) : (
                  services.map((item) => (
                    <section key={item.id ?? item.service} className={styles.serviceBlock}>
                      <h3 className={styles.serviceName}>
                        <CalendarClock size={13} aria-hidden="true" /> {item.label || item.service}
                      </h3>
                      {item.note ? <p className={styles.serviceNote}>{item.note}</p> : null}
                      {[...slotsByDay(item.slots).entries()].map(([day, slots]) =>
                        slots.length === 0 ? null : (
                          <div key={day} className={styles.dayLine}>
                            <span className={styles.dayLabel}>{t(`visitingHours.days.${VISIT_DAYS.find((entry) => entry.value === day)?.key ?? 'monday'}`)}</span>
                            {slots.map((slot, index) => (
                              <span key={`${day}-${index}`} className={styles.slot}>{slot.start} – {slot.end}</span>
                            ))}
                          </div>
                        ),
                      )}
                    </section>
                  ))
                )}
                <div className={styles.toolbar} style={{ marginTop: 12 }}>
                  {updated > 0 ? (
                    <span className={styles.help}>{t('visitingHours.patient.updatedAt', { date: new Date(updated).toLocaleDateString(locale) })}</span>
                  ) : null}
                  <Link href={`/etablissements/${centre.id}`} className={styles.btn}>
                    {t('visitingHours.patient.viewFacility')}
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

