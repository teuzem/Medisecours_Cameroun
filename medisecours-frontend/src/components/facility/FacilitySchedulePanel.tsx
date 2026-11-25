'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { CalendarClock, Clock3, Info, MapPin, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

type Slot = { jour: number; debut: string; fin: string; source?: string }
type Rule = {
  id: number
  portee: string
  cible: string
  groupe: string | null
  type: string
  dateDebut: string | null
  dateFin: string | null
  creneaux: Array<{ jour: number; debut: string; fin: string }>
  note: string | null
}
type Schedule = {
  services: string[]
  groupes: string[]
  layers: { common: Rule[]; groups: Rule[]; services: Record<string, Rule[]> }
  exceptions: Rule[]
  effective: Record<string, Record<string, Slot[]>>
  today: Record<string, Record<string, Slot[]>>
  status: { open: boolean; services: string[]; next: { service: string; debut: string } | null; timezone: string }
  updatedAt: string | null
}

const SHORT_DAYS = ['D', 'L', 'M', 'M', 'J', 'V', 'S']

function slotTone(source?: string): string {
  if (!source) return 'border-slate-200 bg-white text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200'
  if (source === 'commun') return 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-200'
  if (source.startsWith('groupe:')) return 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-200'
  if (source === 'exception') return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200'
  return 'border-mint-200 bg-mint-50 text-mint-800 dark:border-mint-400/30 dark:bg-mint-400/10 dark:text-mint-200'
}

export default function FacilitySchedulePanel({
  centreId,
  compact = false,
}: {
  centreId: number
  compact?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const [selected, setSelected] = useState('all')
  const { data, isValidating } = useSWR<Schedule>(
    `/api/public/etablissements/${centreId}/horaires-effectifs`,
    { refreshInterval: 45_000, revalidateOnFocus: true }
  )

  const services = useMemo(
    () => (data?.services ?? []).filter((service) => selected === 'all' || service === selected),
    [data, selected],
  )

  if (!data) {
    return (
      <section className="rounded-md border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900/60">
        <p className="text-sm text-slate-500">{t('visitingHours.noSchedule')}</p>
      </section>
    )
  }

  const days = t('visitingHours.days', { returnObjects: true }) as string[]

  return (
    <section className="rounded-md border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900/60">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#0F2C52] dark:text-white">
            <CalendarClock className="h-4 w-4 shrink-0 text-mint-600 dark:text-mint-300" />
            {t('visitingHours.scheduleTitle')}
          </h3>
          <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{t('visitingHours.scheduleSubtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold ${data.status.open
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300'
            : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'}`}>
            <span className={`h-2 w-2 rounded-full ${data.status.open ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'}`} />
            {data.status.open ? t('visitingHours.openNow') : t('visitingHours.closedNow')}
          </span>
          {!data.status.open && data.status.next && (
            <span className="text-xs text-slate-500">
              {t('visitingHours.nextOpening', { time: data.status.next.debut })}
            </span>
          )}
          {isValidating && <Loader className="h-3.5 w-3.5 animate-spin text-slate-400" />}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm border border-sky-200 bg-sky-50 dark:border-sky-400/30 dark:bg-sky-400/10" />{t('visitingHours.legendCommon')}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm border border-violet-200 bg-violet-50 dark:border-violet-400/30 dark:bg-violet-400/10" />{t('visitingHours.legendGroup')}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm border border-mint-200 bg-mint-50 dark:border-mint-400/30 dark:bg-mint-400/10" />{t('visitingHours.legendService')}</span>
        {data.exceptions.length > 0 && (
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm border border-amber-200 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-400/10" />{t('visitingHours.legendException')}</span>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setSelected('all')} aria-pressed={selected === 'all'}
          className={`min-h-8 rounded-md border px-3 text-xs font-semibold transition ${selected === 'all' ? 'border-[#0F2C52] bg-[#0F2C52] text-white' : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5'}`}>
          {t('visitingHours.allServices')}
        </button>
        {(data.services ?? []).map((service) => (
          <button key={service} type="button" onClick={() => setSelected(service)} aria-pressed={selected === service}
            className={`min-h-8 rounded-md border px-3 text-xs font-semibold transition ${selected === service ? 'border-[#0F2C52] bg-[#0F2C52] text-white' : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5'}`}>
            {service}
          </button>
        ))}
      </div>

      <div className="mt-4 overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-[160px_repeat(7,minmax(0,1fr))] gap-1 border-b border-slate-100 pb-2 text-[11px] font-semibold text-slate-500 dark:border-white/10 dark:text-slate-400">
            <span />
            {days.map((day, index) => (
              <span key={index} className="text-center">{SHORT_DAYS[index]} · {day.slice(0, 3)}</span>
            ))}
          </div>
          {services.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-400">{t('visitingHours.noSchedule')}</p>
          )}
          {services.map((service) => (
            <div key={service} className="grid grid-cols-[160px_repeat(7,minmax(0,1fr))] gap-1 border-b border-slate-50 py-2 dark:border-white/5">
              <div className="min-w-0 pr-2">
                <p className="truncate text-[13px] font-semibold text-slate-800 dark:text-slate-100">{service}</p>
                {data.layers.services[service]?.[0]?.groupe && (
                  <p className="truncate text-[10px] text-violet-600 dark:text-violet-300">{data.layers.services[service][0].groupe}</p>
                )}
              </div>
              {Array.from({ length: 7 }, (_, day) => {
                const slots = data.effective[service]?.[String(day)] ?? []
                return (
                  <div key={day} className="flex min-h-[38px] flex-col justify-center gap-1 text-center">
                    {slots.length === 0 ? (
                      <span className="text-[11px] text-slate-300 dark:text-slate-600">—</span>
                    ) : slots.map((slot, index) => (
                      <span key={index} className={`inline-flex items-center justify-center rounded-sm border px-1 py-1 text-[10px] font-medium tabular-nums ${slotTone(slot.source)}`}>
                        {slot.debut}–{slot.fin}
                      </span>
                    ))}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {data.exceptions.length > 0 && (
        <div className="mt-5">
          <h4 className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 dark:text-slate-200">
            <Info className="h-3.5 w-3.5" />{t('visitingHours.exceptionsTitle')}
          </h4>
          <div className="mt-2 flex flex-wrap gap-2">
            {data.exceptions.map((exception) => (
              <span key={exception.id} className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
                <strong className="font-semibold">{exception.cible}</strong>
                {exception.dateDebut && <span className="ml-2 tabular-nums">{exception.dateDebut}{exception.dateFin && ` → ${exception.dateFin}`}</span>}
                {exception.type === 'FERMETURE' && <span className="ml-2 inline-flex items-center gap-1"><XCircle className="h-3 w-3" />{t('visitingHours.closedNow')}</span>}
                {exception.note && <span className="ml-2 opacity-80">{exception.note}</span>}
              </span>
            ))}
          </div>
        </div>
      )}

      {!compact && data.updatedAt && (
        <p className="mt-4 flex items-center gap-1.5 text-[11px] text-slate-400">
          <Clock3 className="h-3 w-3" />
          {t('visitingHours.updatedAt', { date: new Date(data.updatedAt).toLocaleString(locale) })}
          <span className="ml-1 inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{data.status.timezone}</span>
        </p>
      )}
    </section>
  )
}

function Loader({ className = '' }: { className?: string }) {
  return <span className={`inline-block rounded-full border-2 border-slate-300 border-t-transparent ${className}`} style={{ width: 14, height: 14 }} aria-hidden="true" />
}
