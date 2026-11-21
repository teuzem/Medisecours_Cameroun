'use client'

import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock3,
  CreditCard,
  MessageSquareText,
  Search,
  ShieldCheck,
  Star,
  Video,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }

const DOCTORS = [
  { name: 'Dr Roger Ngono', specialty: 'Médecine générale', place: 'Hôpital Central de Yaoundé', online: false, rating: '4,8', reviews: '128', tone: 'teal' },
  { name: 'Dr Ngaïdé Amina', specialty: 'Odontologie et soins dentaires', place: 'Hôpital Central de Yaoundé', online: true, rating: '4,9', reviews: '96', tone: 'teal' },
  { name: 'Dr Léa Fogue', specialty: 'Cardiologie', place: 'Hôpital Général de Yaoundé', online: false, rating: '4,7', reviews: '74', tone: 'teal' },
]

const DAYS = ['Mer. 18 nov.', 'Jeu. 19 nov.', 'Ven. 20 nov.']
const SLOTS = ['09:00', '10:00', '14:30', '16:00']

/** Téléphone brandé identique à celui de la recherche de centres. */
function PhoneShell({
  children,
  tab,
  tabs,
}: {
  children: React.ReactNode
  tab: number
  tabs: { label: string; icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }> }[]
}) {
  return (
    <div className="relative z-10 w-[244px] rounded-[30px] border-[7px] border-[#102237] bg-white shadow-[0_30px_70px_-30px_rgba(16,34,55,0.75)] sm:w-[264px]">
      <div className="absolute left-1/2 top-1.5 z-20 h-1.5 w-12 -translate-x-1/2 rounded-full bg-white/25" aria-hidden="true" />
      <div className="overflow-hidden rounded-[22px] bg-[#F7FAFB]">
        <div className="flex items-center justify-between px-3 pb-1 pt-2.5 text-[8px] font-bold text-[#1A3958]">
          <span>09:41</span>
          <svg width="18" height="8" viewBox="0 0 18 8" fill="currentColor" aria-hidden="true">
            <rect x="0" y="5" width="3" height="3" rx="0.5" />
            <rect x="5" y="3" width="3" height="5" rx="0.5" />
            <rect x="10" y="1" width="3" height="7" rx="0.5" />
            <rect x="15" y="0" width="3" height="8" rx="0.5" opacity="0.35" />
          </svg>
        </div>
        <div className="flex items-center justify-between px-3 pb-2 pt-1">
          <Image src="/brand/medisecours-logo.png" width={74} height={26} alt="MediSecours+" />
          <span className="text-[8px] font-semibold text-[#8AA0B4]">Yaoundé</span>
        </div>
        <div className="h-[530px] overflow-hidden">{children}</div>
        <div className="flex items-center justify-around border-t border-[#E4EAF0] bg-white px-2 py-1.5">
          {tabs.map((item, index) => {
            const Icon = item.icon
            const active = index === tab
            return (
              <div key={item.label} className={`flex flex-col items-center gap-0.5 text-[7px] font-semibold ${active ? 'text-[#1E7A93]' : 'text-[#9DB1C8]'}`}>
                <Icon className="h-3 w-3" aria-hidden="true" />
                {item.label}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default function TeleconsultDemo() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features.teleconsult'
  const raw = t(`${base}.steps`, { returnObjects: true })
  const steps = (Array.isArray(raw) ? raw : []) as Step[]
  const labels = steps.map((s) => s.label)
  const { step, selectStep, playing, toggle, replay } = useDemoPlayback(steps.length || 7)
  const s = (key: string) => t(`${base}.scene.${key}`)
  const tabs = [
    { label: s('tabHome'), icon: ShieldCheck },
    { label: s('tabSearch'), icon: Search },
    { label: s('tabSos'), icon: Video },
    { label: s('tabProfile'), icon: Building2 },
  ]
  const selectedDay = step >= 4 ? (step >= 5 ? 1 : 0) : -1
  const selectedSlot = step >= 4 ? (step >= 5 ? 1 : 1) : -1

  return (
    <>
      <div className="relative flex min-h-[620px] flex-1 items-center justify-center overflow-hidden bg-[linear-gradient(165deg,#EAF2F5_0%,#F8FAFB_48%,#F7EDE9_100%)] px-3 py-5 sm:min-h-[660px] sm:px-5">
        <div className="absolute -right-14 -top-16 h-56 w-56 rounded-full bg-[#3085A2]/10 blur-2xl" aria-hidden="true" />
        <div className="absolute -bottom-16 -left-12 h-56 w-56 rounded-full bg-[#E33745]/10 blur-2xl" aria-hidden="true" />

        <PhoneShell tab={step <= 2 ? 1 : 3} tabs={tabs}>
          <AnimatePresence mode="wait">
            {/* 1. Annuaire des médecins */}
            {step <= 2 && (
              <motion.div key="annuaire" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="px-3 py-2">
                <div className="flex items-center gap-1.5 rounded-full border border-[#DCE3E8] bg-white px-2 py-1.5">
                  <Search className="h-3 w-3 text-[#1A3958]" aria-hidden="true" />
                  <span className="truncate text-[8.5px] text-[#8AA0B4]">{s('search')}</span>
                </div>
                <div className="mt-2 flex gap-1 overflow-hidden">
                  <span className="shrink-0 border border-[#1E7A93] bg-[#EAF5F8] px-1.5 py-0.5 text-[7.5px] font-bold text-[#1A3958]">{s('dentiste')}</span>
                  <span className="shrink-0 border border-[#DCE6EE] bg-white px-1.5 py-0.5 text-[7.5px] font-semibold text-[#6B8199]">{s('available')}</span>
                </div>
                <p className="mt-2 text-[8px] font-bold text-[#6B8199]">{s('establish')} · Yaoundé</p>
                <div className="mt-1 space-y-1.5">
                  {DOCTORS.map((doctor, index) => {
                    const selected = step === 2 && index === 1
                    return (
                      <motion.button
                        key={doctor.name}
                        type="button"
                        animate={{ opacity: step >= 1 && !doctor.online ? 0.55 : 1, scale: selected ? 1.02 : 1 }}
                        className={`flex w-full items-start gap-2 border p-2 text-left ${selected ? 'border-[#1E7A93] bg-[#F5FAFB]' : 'border-[#E4EAF0] bg-white'}`}
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden bg-emerald-100 text-[10px] font-bold text-emerald-800">
                          {doctor.name.replace('Dr ', '').split(' ').map((n) => n[0]).join('').slice(0, 2)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[9px] font-bold text-[#102237]">{doctor.name}</span>
                          <span className="block truncate text-[7.5px] font-semibold text-emerald-700">{doctor.specialty}</span>
                          <span className="block truncate text-[7px] text-[#8AA0B4]">{doctor.place}</span>
                          <span className="mt-0.5 flex items-center gap-1 text-[7px] font-semibold text-[#D9861D]">
                            <Star className="h-2 w-2 fill-current" aria-hidden="true" />{doctor.rating} ({doctor.reviews})
                          </span>
                        </span>
                        <span className={`mt-0.5 flex shrink-0 items-center gap-1 rounded-full px-1 py-0.5 text-[7px] font-bold ${doctor.online ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${doctor.online ? 'bg-emerald-500' : 'bg-slate-400'}`} aria-hidden="true" />
                          {doctor.online ? s('online') : s('offline')}
                        </span>
                      </motion.button>
                    )
                  })}
                </div>
                {step === 2 && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-2 flex items-center gap-1 text-[8px] font-bold text-[#1E7A93]">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />{s('profile')}
                  </motion.p>
                )}
              </motion.div>
            )}

            {/* 2. Profil + formulaire prérempli */}
            {step === 3 && (
              <motion.div key="formulaire" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="px-3 py-2">
                <div className="flex items-center gap-2 border-b border-[#EDF2F5] pb-2">
                  <span className="flex h-9 w-9 items-center justify-center bg-emerald-100 text-[10px] font-bold text-emerald-800">NA</span>
                  <div className="min-w-0">
                    <p className="truncate text-[9px] font-bold text-[#102237]">{s('doctor')}</p>
                    <p className="truncate text-[7.5px] font-semibold text-emerald-700">{s('doctorRole')}</p>
                  </div>
                  <span className="ml-auto flex items-center gap-1 text-[7px] font-bold text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{s('online')}</span>
                </div>
                <p className="mt-2 text-[9px] font-bold text-[#102237]">{s('formTitle')}</p>
                <div className="mt-1 border border-[#E4EAF0] bg-[#F7FAFB] p-2">
                  <p className="flex items-center gap-1 text-[7.5px] font-bold text-[#1E7A93]"><ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />{s('autofill')}</p>
                  <p className="mt-1 text-[8px] text-[#35506B]"><span className="font-semibold">{s('patient')} :</span> Marie Tegou</p>
                  <p className="text-[8px] text-[#35506B]"><span className="font-semibold">{s('reason')} :</span> {s('reasonValue')}</p>
                  <p className="text-[8px] text-[#35506B]"><span className="font-semibold">{s('type')} :</span> {s('typeValue')}</p>
                </div>
                {step === 3 && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-2 flex items-center gap-1 text-[8px] font-bold text-[#1E7A93]">
                    <CalendarDays className="h-3 w-3" aria-hidden="true" />{s('day')} · {s('slot')}
                  </motion.p>
                )}
              </motion.div>
            )}

            {/* 3. Créneau et paiement */}
            {(step === 4 || step === 5) && (
              <motion.div key="creneau" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="px-3 py-2">
                <p className="text-[9px] font-bold text-[#102237]">{s('day')}</p>
                <div className="mt-1 flex gap-1">
                  {DAYS.map((day, index) => (
                    <span key={day} className={`flex-1 border px-1 py-1.5 text-center text-[7.5px] font-semibold ${index === selectedDay ? 'border-[#102237] bg-[#102237] text-white' : 'border-[#E4EAF0] bg-white text-[#6B8199]'}`}>{day}</span>
                  ))}
                </div>
                <p className="mt-3 text-[9px] font-bold text-[#102237]">{s('slot')}</p>
                <div className="mt-1 grid grid-cols-2 gap-1">
                  {SLOTS.map((slot, index) => (
                    <span key={slot} className={`border px-1 py-1.5 text-center text-[8px] font-semibold ${index === selectedSlot ? 'border-emerald-700 bg-emerald-50 text-emerald-800' : 'border-[#E4EAF0] bg-white text-[#6B8199]'}`}>{slot}</span>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-1.5 border border-[#E4EAF0] bg-white p-2">
                  <Clock3 className="h-3.5 w-3.5 text-[#1E7A93]" aria-hidden="true" />
                  <span className="text-[8px] font-semibold text-[#35506B]">{DAYS[selectedDay]} · {SLOTS[selectedSlot]}</span>
                </div>
                <div className={`mt-2 flex items-center justify-center gap-1.5 px-2 py-2 text-[9px] font-bold text-white ${step === 5 ? 'bg-emerald-700' : 'bg-[#102237]'}`}>
                  {step === 5 ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />}
                  {step === 5 ? s('paid') : s('pay')}
                </div>
              </motion.div>
            )}

            {/* 4. Lien de réunion */}
            {step === 6 && (
              <motion.div key="lien" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="px-3 py-2">
                <div className="flex flex-col items-center border border-[#E4EAF0] bg-white p-3 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><CheckCircle2 className="h-5 w-5" aria-hidden="true" /></span>
                  <p className="mt-2 text-[9px] font-bold text-[#102237]">{s('meetSent')}</p>
                  <p className="mt-1 flex items-center gap-1 text-[8px] font-semibold text-[#1E7A93]"><MessageSquareText className="h-3 w-3" aria-hidden="true" />meet.google.com/abc-defg-hij</p>
                  <p className="mt-2 flex items-center gap-1 bg-[#102237] px-3 py-1.5 text-[8px] font-bold text-white"><Video className="h-3 w-3" aria-hidden="true" />{s('meet')}</p>
                </div>
              </motion.div>
            )}

            {/* 5. Visioconférence */}
            {step >= 7 && (
              <motion.div key="visio" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="px-2 py-2">
                <div className="relative h-[420px] overflow-hidden bg-[#0B1929]">
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-[18px] font-bold text-emerald-800">NA</span>
                    <p className="mt-2 text-[10px] font-bold text-white">{s('doctor')}</p>
                    <p className="text-[8px] text-white/60">{s('live')}</p>
                  </div>
                  <div className="absolute bottom-2 right-2 h-[110px] w-[78px] overflow-hidden border border-white/30 bg-[#1E3A5F]">
                    <div className="flex h-full flex-col items-center justify-center">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#3085A2] text-[10px] font-bold text-white">MT</span>
                      <span className="mt-1 text-[7px] text-white/70">Vous</span>
                    </div>
                  </div>
                  <div className="absolute left-2 top-2 flex items-center gap-1 bg-[#E33745] px-1.5 py-0.5 text-[7px] font-bold text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" aria-hidden="true" />{s('live')}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </PhoneShell>
      </div>

      <DemoControls
        step={step}
        labels={labels}
        playing={playing}
        onToggle={toggle}
        onReplay={replay}
        onStep={selectStep}
        pauseLabel={t('visitor.landing.v3.features.pause')}
        playLabel={t('visitor.landing.v3.features.play')}
        replayLabel={t('visitor.landing.v3.features.replay')}
        stepLabel={t('visitor.landing.v3.features.step')}
        ofLabel={t('visitor.landing.v3.features.of')}
      />
    </>
  )
}
