'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Stethoscope, UsersRound, Video } from 'lucide-react'
import { useTranslation } from 'react-i18next'

type Doctor = {
  medecinId?: string
  nom?: string | null
  prenom?: string | null
  specialite?: string | null
  fonction?: string | null
  salle?: string | null
  teleconsultation?: boolean
}

type Staff = {
  id?: string | number
  nom?: string | null
  prenom?: string | null
  fonction?: string | null
  typePersonnel?: string | null
  photoProfil?: string | null
  estEnLigne?: boolean
}

function initials(item: { nom?: string | null; prenom?: string | null }): string {
  return `${item?.prenom?.[0] ?? ''}${item?.nom?.[0] ?? ''}`.toUpperCase() || '—'
}

export default function FacilityTeamPanel({
  medecins = [],
  personnels = [],
}: {
  medecins?: Doctor[]
  personnels?: Staff[]
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'doctors' | 'staff'>('doctors')

  const doctors = useMemo(() => medecins.filter((item) => item?.nom || item?.prenom), [medecins])
  const staff = useMemo(() => personnels.filter((item) => item?.nom || item?.prenom), [personnels])

  return (
    <section className="rounded-md border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900/60">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#0F2C52] dark:text-white">
          <UsersRound className="h-4 w-4 shrink-0 text-mint-600 dark:text-mint-300" />
          {t('visitingHours.teamTitle')}
        </h3>
        <div className="flex gap-1 rounded-md bg-slate-100 p-1 dark:bg-white/5" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'doctors'} onClick={() => setTab('doctors')}
            className={`min-h-8 rounded-sm px-3 text-xs font-semibold transition ${tab === 'doctors' ? 'bg-white text-[#0F2C52] shadow-sm dark:bg-white/10 dark:text-white' : 'text-slate-500'}`}>
            {t('visitingHours.doctorsTab')} · {doctors.length}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'staff'} onClick={() => setTab('staff')}
            className={`min-h-8 rounded-sm px-3 text-xs font-semibold transition ${tab === 'staff' ? 'bg-white text-[#0F2C52] shadow-sm dark:bg-white/10 dark:text-white' : 'text-slate-500'}`}>
            {t('visitingHours.staffTab')} · {staff.length}
          </button>
        </div>
      </div>

      {tab === 'doctors' ? (
        doctors.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">{t('visitingHours.noDoctors')}</p>
        ) : (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {doctors.map((doctor, index) => (
              <Link key={doctor.medecinId ?? `${doctor.nom}-${index}`} href={`/medecins/${doctor.medecinId ?? ''}`}
                className="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-3 transition hover:border-mint-300 hover:bg-mint-50/40 dark:border-white/10 dark:hover:bg-white/5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0F2C52] text-xs font-semibold text-white">Dr</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-slate-800 dark:text-slate-100">Dr {doctor.prenom} {doctor.nom}</span>
                  <span className="block truncate text-[11px] text-slate-500">{doctor.specialite || doctor.fonction || '—'}{doctor.salle ? ` · ${doctor.salle}` : ''}</span>
                </span>
                {doctor.teleconsultation && <Video className="h-4 w-4 shrink-0 text-mint-600 dark:text-mint-300" aria-hidden="true" />}
              </Link>
            ))}
          </div>
        )
      ) : staff.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">{t('visitingHours.noStaff')}</p>
      ) : (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {staff.map((member, index) => (
            <Link key={member.id ?? `${member.nom}-${index}`} href={member.id ? `/personnel/${member.id}` : '#'}
              className="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-3 transition hover:border-mint-300 hover:bg-mint-50/40 dark:border-white/10 dark:hover:bg-white/5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">{initials(member)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-slate-800 dark:text-slate-100">{member.prenom} {member.nom}</span>
                <span className="block truncate text-[11px] text-slate-500">{member.fonction || member.typePersonnel || '—'}</span>
              </span>
              {member.estEnLigne && <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-label="En ligne" />}
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
