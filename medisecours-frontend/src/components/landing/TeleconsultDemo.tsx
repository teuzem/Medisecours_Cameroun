'use client'

import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ChevronDown,
  Clock3,
  CreditCard,
  Home,
  MessageSquareText,
  Mic,
  MousePointer2,
  PhoneOff,
  Search,
  Siren,
  Star,
  User,
  Video,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }
type Tab = { label: string; icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }> }

/** Jeu de données réaliste : spécialités, établissements, services, disponibilités. */
const DOCTORS = [
  { name: 'Dr Roger Ngono', spec: 'general', facility: 'central', service: 'consult', online: false, photo: '/images/home-doctor-visit.jpg', rating: '4,8', reviews: '128' },
  { name: 'Dr Ngaïdé Amina', spec: 'dental', facility: 'central', service: 'emergency', online: true, photo: '/images/landing/hero-consultation.jpg', rating: '4,9', reviews: '96' },
  { name: 'Dr Léa Fogue', spec: 'cardio', facility: 'general', service: 'consult', online: false, photo: '/images/landing/soins-ophtalmologie.jpg', rating: '4,7', reviews: '74' },
  { name: 'Dr Paul Mbarga', spec: 'dental', facility: 'general', service: 'hygiene', online: false, photo: '/images/landing/terrain-consultation.jpg', rating: '4,6', reviews: '52' },
  { name: 'Dr Clarisse Ewane', spec: 'dermato', facility: 'chu', service: 'consult', online: true, photo: '/images/landing/soins-infirmiere.jpg', rating: '4,8', reviews: '61' },
  { name: 'Dr Jean-Pierre Fotso', spec: 'dental', facility: 'chu', service: 'emergency', online: false, photo: '/images/landing/hero-equipes.jpg', rating: '4,5', reviews: '39' },
  { name: 'Dr Madeleine Etoundi', spec: 'pediatric', facility: 'central', service: 'maternity', online: true, photo: '/images/landing/soins-kangourou.jpg', rating: '4,9', reviews: '88' },
  { name: 'Dr Aristide Nkoulou', spec: 'surgery', facility: 'chu', service: 'consult', online: false, photo: '/images/doctor_illustration.png', rating: '4,6', reviews: '43' },
]

const DAYS = ['Mer. 18 nov.', 'Jeu. 19 nov.', 'Ven. 20 nov.']
const SLOTS = ['09:00', '10:00', '14:30', '16:00']

function Cursor({ x, y }: { x: string; y: string }) {
  return (
    <motion.div className="pointer-events-none absolute z-40" initial={false} animate={{ left: x, top: y }} transition={{ type: 'spring', stiffness: 110, damping: 18 }}>
      <MousePointer2 className="h-4 w-4 -rotate-12 fill-white text-[#102237] drop-shadow" aria-hidden="true" />
    </motion.div>
  )
}

function DoctorPhoto({ src, name, className = '' }: { src: string; name: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={name} className={`h-full w-full object-cover ${className}`} />
  )
}

function PhoneShell({ children, tab, tabs }: { children: React.ReactNode; tab: number; tabs: Tab[] }) {
  return (
    <div className="relative z-10 w-[244px] rounded-[30px] border-[7px] border-[#102237] bg-white shadow-[0_30px_70px_-30px_rgba(16,34,55,0.75)] sm:w-[264px]">
      <div className="absolute left-1/2 top-1.5 z-20 h-1.5 w-12 -translate-x-1/2 rounded-full bg-white/25" aria-hidden="true" />
      <div className="overflow-hidden rounded-[22px] bg-[#F7FAFB]">
        <div className="flex items-center justify-between px-3 pb-1 pt-2.5 text-[8px] font-bold text-[#1A3958]">
          <span>09:41</span>
          <svg width="18" height="8" viewBox="0 0 18 8" fill="currentColor" aria-hidden="true">
            <rect x="0" y="5" width="3" height="3" rx="0.5" /><rect x="5" y="3" width="3" height="5" rx="0.5" />
            <rect x="10" y="1" width="3" height="7" rx="0.5" /><rect x="15" y="0" width="3" height="8" rx="0.5" opacity="0.35" />
          </svg>
        </div>
        <div className="flex items-center justify-between px-3 pb-2 pt-1">
          <Image src="/brand/medisecours-logo.png" width={74} height={26} alt="MediSecours+" />
          <span className="text-[8px] font-semibold text-[#8AA0B4]">Yaoundé</span>
        </div>
        <div className="relative h-[400px] overflow-y-auto sm:h-[450px]">{children}</div>
        <div className="flex items-center justify-around border-t border-[#E4EAF0] bg-white px-2 py-1.5">
          {tabs.map((item, index) => {
            const Icon = item.icon
            return (
              <div key={item.label} className={`flex flex-col items-center gap-0.5 text-[7px] font-semibold ${tab === index ? 'text-[#1E7A93]' : 'text-[#9DB1C8]'}`}>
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
  const { step, selectStep, playing, toggle, replay } = useDemoPlayback(steps.length || 10)
  const s = (key: string) => t(`${base}.scene.${key}`)
  const tabs: Tab[] = [
    { label: s('tabHome'), icon: Home },
    { label: s('tabSearch'), icon: Search },
    { label: s('tabSos'), icon: Siren },
    { label: s('tabProfile'), icon: User },
  ]

  // Filtres cumulatifs, appliqués un par un au fil des étapes.
  const specFilter = step >= 1 ? 'dental' : null
  const facilityFilter = step >= 2 ? 'central' : null
  const serviceFilter = step >= 3 ? 'emergency' : null
  const onlineFilter = step >= 4
  const results = DOCTORS.filter((d) =>
    (!specFilter || d.spec === specFilter) &&
    (!facilityFilter || d.facility === facilityFilter) &&
    (!serviceFilter || d.service === serviceFilter) &&
    (!onlineFilter || d.online),
  )

  const selectedDay = step >= 6 ? (step >= 7 ? 1 : 0) : -1
  const selectedSlot = step >= 6 ? 1 : -1
  const cursor: { x: string; y: string } | null =
    step === 0 ? { x: '48%', y: '18%' }
      : step === 1 ? { x: '66%', y: '30%' }
        : step === 2 ? { x: '64%', y: '40%' }
          : step === 3 ? { x: '62%', y: '50%' }
            : step === 4 ? { x: '52%', y: '60%' }
              : step === 5 ? { x: '58%', y: '66%' }
                : step === 6 ? { x: '54%', y: '52%' }
                  : step === 7 ? { x: '58%', y: '82%' }
                    : null

  const specLabel = (key: string) => s(key)

  return (
    <>
      <div className="relative flex min-h-[560px] flex-1 items-center justify-center overflow-hidden bg-[linear-gradient(165deg,#EAF2F5_0%,#F8FAFB_48%,#F7EDE9_100%)] px-3 py-5 sm:min-h-[600px]">
        <div className="absolute -right-14 -top-16 h-56 w-56 rounded-full bg-[#3085A2]/10 blur-2xl" aria-hidden="true" />
        <div className="absolute -bottom-16 -left-12 h-56 w-56 rounded-full bg-[#E33745]/10 blur-2xl" aria-hidden="true" />

        <PhoneShell tab={step === 0 ? 1 : step >= 9 ? 2 : 3} tabs={tabs}>
          <AnimatePresence mode="wait">
            {/* Annuaire et filtres cumulatifs */}
            {step <= 4 && (
              <motion.div key="annuaire" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} className="px-3 py-2">
                <div className="flex items-center gap-1.5 rounded-full border border-[#DCE3E8] bg-white px-2 py-1.5">
                  <Search className="h-3 w-3 text-[#1A3958]" aria-hidden="true" />
                  <span className="truncate text-[8.5px] text-[#8AA0B4]">{s('search')}</span>
                </div>

                <div className="mt-2 border border-[#E4EAF0] bg-white p-2">
                  <p className="text-[8px] font-bold text-[#102237]">{s('specialtyLabel')}</p>
                  <div className={`mt-1 flex items-center justify-between border px-2 py-1 ${step >= 1 ? 'border-[#1E7A93] bg-[#F5FAFB]' : 'border-[#DCE6EE]'}`}>
                    <span className="truncate text-[8px] font-semibold text-[#1E7A93]">{step >= 1 ? specLabel('dentiste') : s('allServices')}</span>
                    <ChevronDown className="h-3 w-3 text-[#6B8199]" aria-hidden="true" />
                  </div>
                  {step >= 1 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1 border-l-2 border-[#1E7A93] pl-2">
                      {['generalMed', 'dentiste', 'cardio', 'dermato', 'pediatric', 'surgery'].map((key) => (
                        <p key={key} className={`text-[7.5px] ${key === 'dentiste' ? 'font-bold text-[#1E7A93]' : 'text-[#35506B]'}`}>{specLabel(key)}</p>
                      ))}
                    </motion.div>
                  )}

                  <p className="mt-2 text-[8px] font-bold text-[#102237]">{s('facilityLabel')}</p>
                  <div className={`mt-1 flex items-center justify-between border px-2 py-1 ${step >= 2 ? 'border-[#1E7A93] bg-[#F5FAFB]' : 'border-[#DCE6EE]'}`}>
                    <span className="truncate text-[8px] font-semibold text-[#35506B]">{step >= 2 ? s('hospital') : s('allFacilities')}</span>
                    <ChevronDown className="h-3 w-3 text-[#6B8199]" aria-hidden="true" />
                  </div>
                  {step >= 2 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1 border-l-2 border-[#1E7A93] pl-2">
                      {[s('allFacilities'), s('hospital'), s('hospitalGeneral'), s('chu')].map((label) => (
                        <p key={label} className={`text-[7.5px] ${label === s('hospital') ? 'font-bold text-[#1E7A93]' : 'text-[#35506B]'}`}>{label}</p>
                      ))}
                    </motion.div>
                  )}

                  <p className="mt-2 text-[8px] font-bold text-[#102237]">{s('serviceLabel')}</p>
                  <div className={`mt-1 flex items-center justify-between border px-2 py-1 ${step >= 3 ? 'border-[#1E7A93] bg-[#F5FAFB]' : 'border-[#DCE6EE]'}`}>
                    <span className="truncate text-[8px] font-semibold text-[#35506B]">{step >= 3 ? s('emergencyService') : s('allServices')}</span>
                    <ChevronDown className="h-3 w-3 text-[#6B8199]" aria-hidden="true" />
                  </div>
                  {step >= 3 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1 border-l-2 border-[#1E7A93] pl-2">
                      {[s('allServices'), s('consultService'), s('emergencyService'), s('hygieneService'), s('maternityService')].map((label) => (
                        <p key={label} className={`text-[7.5px] ${label === s('emergencyService') ? 'font-bold text-[#1E7A93]' : 'text-[#35506B]'}`}>{label}</p>
                      ))}
                    </motion.div>
                  )}

                  <label className="mt-2 flex items-center gap-1.5 text-[8px] font-semibold text-[#35506B]">
                    <span className={`flex h-3 w-3 items-center justify-center border ${onlineFilter ? 'border-[#1E7A93] bg-[#1E7A93]' : 'border-[#DCE6EE]'}`}>
                      {onlineFilter && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
                    </span>
                    {s('availableLabel')}
                  </label>
                </div>

                <p className="mt-2 text-[8px] font-bold text-[#6B8199]">{results.length} {s('results')}</p>
                <div className="mt-1 space-y-1.5">
                  <AnimatePresence initial={false}>
                    {results.map((doctor) => (
                      <motion.div
                        key={doctor.name}
                        layout
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                        transition={{ duration: 0.28 }}
                        className="flex items-start gap-2 overflow-hidden border border-[#E4EAF0] bg-white p-2"
                      >
                        <span className="h-10 w-10 shrink-0 overflow-hidden bg-emerald-100"><DoctorPhoto src={doctor.photo} name={doctor.name} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[9px] font-bold text-[#102237]">{doctor.name}</span>
                          <span className="block truncate text-[7.5px] font-semibold text-emerald-700">{specLabel(doctor.spec)}</span>
                          <span className="block truncate text-[7px] text-[#8AA0B4]">{doctor.facility === 'central' ? s('hospital') : doctor.facility === 'general' ? s('hospitalGeneral') : s('chu')}</span>
                          <span className="mt-0.5 flex items-center gap-1 text-[7px] font-semibold text-[#D9861D]"><Star className="h-2 w-2 fill-current" aria-hidden="true" />{doctor.rating} ({doctor.reviews})</span>
                        </span>
                        <span className={`mt-0.5 flex shrink-0 items-center gap-1 rounded-full px-1 py-0.5 text-[7px] font-bold ${doctor.online ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${doctor.online ? 'bg-emerald-500' : 'bg-slate-400'}`} aria-hidden="true" />
                          {doctor.online ? s('online') : s('offline')}
                        </span>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {results.length === 0 && <p className="text-[8px] text-[#8AA0B4]">Aucun résultat</p>}
                </div>
              </motion.div>
            )}

            {/* Profil */}
            {step === 5 && (
              <motion.div key="profil" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="px-3 py-2">
                <div className="flex items-center gap-2 border-b border-[#EDF2F5] pb-2">
                  <span className="h-14 w-14 shrink-0 overflow-hidden bg-emerald-100"><DoctorPhoto src={DOCTORS[1].photo} name={DOCTORS[1].name} /></span>
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-bold text-[#102237]">{s('doctor')}</p>
                    <p className="truncate text-[8px] font-semibold text-emerald-700">{s('doctorRole')}</p>
                    <p className="truncate text-[7px] text-[#8AA0B4]">{s('hospital')}</p>
                  </div>
                  <span className="ml-auto flex items-center gap-1 text-[7px] font-bold text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{s('online')}</span>
                </div>
                <p className="mt-2 text-[9px] font-bold text-[#102237]">{s('formTitle')}</p>
                <div className="mt-1 border border-[#E4EAF0] bg-[#F7FAFB] p-2">
                  <p className="flex items-center gap-1 text-[7.5px] font-bold text-[#1E7A93]"><ClipboardCheck className="h-2.5 w-2.5" aria-hidden="true" />{s('autofill')}</p>
                  <p className="mt-1 text-[8px] text-[#35506B]"><span className="font-semibold">{s('patient')} :</span> Marie Tegou</p>
                  <p className="text-[8px] text-[#35506B]"><span className="font-semibold">{s('reason')} :</span> {s('reasonValue')}</p>
                  <p className="text-[8px] text-[#35506B]"><span className="font-semibold">{s('type')} :</span> {s('typeValue')}</p>
                </div>
              </motion.div>
            )}

            {/* Créneau */}
            {step === 6 && (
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
              </motion.div>
            )}

            {/* Paiement */}
            {step === 7 && (
              <motion.div key="paiement" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="px-3 py-2">
                <p className="text-[9px] font-bold text-[#102237]">{s('pay')}</p>
                <div className="mt-2 border border-[#E4EAF0] bg-white p-3 text-center">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><CheckCircle2 className="h-6 w-6" aria-hidden="true" /></span>
                  <p className="mt-2 text-[9px] font-bold text-[#102237]">{s('paid')}</p>
                  <p className="mt-1 text-[8px] text-[#35506B]">5 000 FCFA · Orange Money</p>
                </div>
              </motion.div>
            )}

            {/* Lien Meet */}
            {step === 8 && (
              <motion.div key="lien" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="px-3 py-2">
                <div className="flex flex-col items-center border border-[#E4EAF0] bg-white p-3 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><CheckCircle2 className="h-5 w-5" aria-hidden="true" /></span>
                  <p className="mt-2 text-[9px] font-bold text-[#102237]">{s('meetSent')}</p>
                  <p className="mt-1 flex items-center gap-1 text-[8px] font-semibold text-[#1E7A93]"><MessageSquareText className="h-3 w-3" aria-hidden="true" />meet.google.com/abc-defg-hij</p>
                  <p className="mt-2 flex items-center gap-1 bg-[#102237] px-3 py-1.5 text-[8px] font-bold text-white"><Video className="h-3 w-3" aria-hidden="true" />{s('meet')}</p>
                </div>
              </motion.div>
            )}

            {/* Visioconférence Google Meet : salle d'attente, connexion, appel */}
            {step >= 9 && (
              <motion.div key="visio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="px-2 py-2">
                <div className="relative h-[380px] overflow-hidden rounded bg-[#202124] sm:h-[420px]">
                  {/* SALLE D'ATTENTE */}
                  <AnimatePresence>
                    {step === 9 && (
                      <motion.div
                        key="waiting"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, scale: 1.04 }}
                        className="absolute inset-0 flex flex-col items-center justify-center bg-[#202124] px-4 text-center"
                      >
                        <motion.div
                          className="flex h-20 w-20 items-center justify-center rounded-full bg-[#3C4043] text-[24px] font-bold text-white"
                          animate={{ scale: [1, 1.06, 1] }}
                          transition={{ duration: 2, repeat: Infinity }}
                        >
                          NA
                        </motion.div>
                        <p className="mt-3 text-[11px] font-bold text-white">{s('doctor')}</p>
                        <p className="mt-1 text-[8px] text-white/60">{s('waitingRoom')}</p>
                        <div className="mt-4 flex items-center gap-1.5 rounded-full bg-[#3C4043] px-3 py-1.5">
                          <motion.span className="h-1.5 w-1.5 rounded-full bg-[#25D366]" animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 1.2, repeat: Infinity }} />
                          <span className="text-[8px] font-semibold text-white">{s('connected')}</span>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* APPLI EN COURS */}
                  {step >= 10 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }} className="absolute inset-0">
                      <motion.div
                        className="absolute inset-0"
                        initial={{ scale: 1.12, opacity: 0.4, filter: 'blur(8px)' }}
                        animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
                        transition={{ duration: 1.6, ease: 'easeOut' }}
                      >
                        <DoctorPhoto src={DOCTORS[1].photo} name={DOCTORS[1].name} />
                      </motion.div>
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/35" aria-hidden="true" />

                      <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.8 }}
                        className="absolute left-2 top-2 flex items-center gap-1 bg-[#E33745] px-1.5 py-0.5 text-[7px] font-bold text-white"
                      >
                        <motion.span className="h-1.5 w-1.5 rounded-full bg-white" animate={{ opacity: [1, 0.25, 1] }} transition={{ duration: 1, repeat: Infinity }} />
                        {s('live')}
                      </motion.div>

                      {/* Ondes vocales du médecin qui parle */}
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 1.1 }}
                        className="absolute bottom-[86px] left-3 flex items-end gap-[3px] rounded bg-black/40 px-2 py-1.5"
                      >
                        {[9, 15, 22, 13, 18, 26, 12, 20, 14, 24, 16, 10].map((h, i) => (
                          <motion.span
                            key={i}
                            className="w-[3px] rounded-full bg-[#25D366]"
                            animate={{ height: [4, h, 6] }}
                            transition={{ duration: 0.8 + (i % 3) * 0.2, repeat: Infinity, delay: i * 0.06 }}
                          />
                        ))}
                      </motion.div>

                      <motion.div
                        initial={{ x: 40, opacity: 0, scale: 0.9 }}
                        animate={{ x: 0, opacity: 1, scale: 1 }}
                        transition={{ delay: 0.5, duration: 0.6, type: 'spring', stiffness: 120 }}
                        className="absolute bottom-[74px] right-2 h-[104px] w-[76px] overflow-hidden rounded border border-white/40 bg-[#3C4043] shadow-lg"
                      >
                        <DoctorPhoto src="/images/landing/terrain-consultation.jpg" name="Vous" />
                        <span className="absolute bottom-0 left-0 right-0 bg-black/50 px-1 py-0.5 text-center text-[7px] font-semibold text-white">{s('you')}</span>
                      </motion.div>

                      <div className="absolute bottom-2 left-0 right-0 flex items-center justify-center gap-2">
                        <motion.button whileTap={{ scale: 0.88 }} type="button" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white" aria-label={s('mic')}><Mic className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                        <motion.button whileTap={{ scale: 0.88 }} type="button" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white" aria-label={s('camera')}><Video className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                        <motion.button whileTap={{ scale: 0.88 }} type="button" className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E33745] text-white" aria-label={s('hangup')}><PhoneOff className="h-3.5 w-3.5" aria-hidden="true" /></motion.button>
                      </div>
                    </motion.div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {cursor && <Cursor {...cursor} />}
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
