'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Clock3, Compass, MapPin, Navigation, Search, ShieldCheck, Stethoscope } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }

const FACILITIES = [
  { name: 'CHU de Yaoundé', detail: 'Urgences · 24 h/24', distance: '1,2 km' },
  { name: 'Hôpital Central', detail: 'Consultations · 07 h – 18 h', distance: '2,8 km' },
  { name: 'Hôpital de l’Amitié', detail: 'Maternité · 24 h/24', distance: '4,1 km' },
]

/** Démonstration verticale : localisation, recherche, comparaison,
 *  puis itinéraire vers le centre de santé choisi. */
export default function GeoDemo() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features'
  const raw = t(`${base}.geo.steps`, { returnObjects: true })
  const steps = (Array.isArray(raw) ? raw : []) as unknown as Step[]
  const labels = steps.map((s) => s.label)
  const { step, setStep, playing, toggle, replay } = useDemoPlayback(steps.length || 4, 4200)

  return (
    <>
      <div className="relative flex h-[430px] items-center justify-center overflow-hidden bg-[linear-gradient(165deg,#EAF4F8_0%,#F8FAFB_46%,#FDEEEB_100%)] sm:h-[500px] dark:bg-[#0b1a29]">
        {/* halo doux */}
        <div className="absolute -right-16 top-10 h-56 w-56 rounded-full bg-[#3085A2]/10 blur-2xl" />
        <div className="absolute -bottom-16 -left-10 h-56 w-56 rounded-full bg-[#E33745]/10 blur-2xl" />

        {/* Téléphone */}
        <div className="relative w-[228px] rounded-[30px] border-[7px] border-[#102237] bg-white shadow-[0_30px_70px_-30px_rgba(16,34,55,0.75)] sm:w-[244px]">
          <div className="absolute left-1/2 top-1.5 z-10 h-1.5 w-14 -translate-x-1/2 rounded-full bg-white/25" />
          <div className="overflow-hidden rounded-[22px] bg-[#F7FAFB]">
            {/* en-tête */}
            <div className="flex items-center justify-between px-3 pb-2 pt-4">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#EAF5F8] text-[#3085A2]"><ShieldCheck className="h-3 w-3" /></span>
                <span className="text-[10px] font-bold text-[#102237]">MediSecours+</span>
              </div>
              <span className="rounded-full bg-[#E4F5ED] px-1.5 py-0.5 text-[8px] font-bold text-[#2F8663]">EN LIGNE</span>
            </div>

            {/* barre de recherche */}
            <div className="mx-3 flex items-center gap-2 rounded-lg border border-[#DCE6EE] bg-white px-2 py-1.5 shadow-sm">
              <Search className="h-3 w-3 text-[#8AA0B4]" aria-hidden="true" />
              <span className="truncate text-[9px] text-[#35506B]">Centre de santé · Yaoundé</span>
            </div>

            {/* carte / liste / itinéraire */}
            <div className="relative h-[286px] overflow-hidden px-3 pb-3 pt-3 sm:h-[306px]">
              <AnimatePresence mode="wait">
                {step === 0 && (
                  <motion.div key="map" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative h-full overflow-hidden rounded-xl bg-[#EAF2F5]">
                    <svg viewBox="0 0 220 280" className="absolute inset-0 h-full w-full" aria-hidden="true">
                      <rect width="220" height="280" fill="#EAF2F5" />
                      <g stroke="#FFFFFF" strokeWidth="9" fill="none">
                        <path d="M-10 60 H230 M-10 150 H230 M-10 240 H230 M50 -10 V290 M160 -10 V290" />
                      </g>
                      <g stroke="#D6E4EA" strokeWidth="1.5" fill="none">
                        <path d="M-10 60 H230 M-10 150 H230 M-10 240 H230 M50 -10 V290 M160 -10 V290" />
                      </g>
                      <path d="M28 196 Q90 150 148 108" fill="none" stroke="#3085A2" strokeWidth="3" strokeDasharray="6 6" opacity="0.55" />
                    </svg>
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                      <span className="absolute inset-0 animate-ping rounded-full bg-[#3085A2]/25" />
                      <span className="relative block h-4 w-4 rounded-full border-[3px] border-white bg-[#3085A2] shadow" />
                    </div>
                    <div className="absolute bottom-3 left-3 right-3 rounded-lg bg-white/95 px-2.5 py-2 text-[9px] font-semibold text-[#102237] shadow-sm">
                      Position détectée · quartier Centre
                    </div>
                  </motion.div>
                )}

                {(step === 1 || step === 2) && (
                  <motion.div key="list" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="h-full space-y-2 overflow-hidden">
                    {FACILITIES.map((f, i) => (
                      <motion.div
                        key={f.name}
                        animate={{ opacity: step === 2 && i !== 0 ? 0.45 : 1, scale: step === 2 && i === 0 ? 1.02 : 1 }}
                        className={`rounded-xl border bg-white p-2.5 shadow-sm ${step === 2 && i === 0 ? 'border-[#3085A2]' : 'border-[#E4EAF0]'}`}
                      >
                        <div className="flex items-start gap-2">
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#EAF5F8] text-[#3085A2]"><Stethoscope className="h-3.5 w-3.5" /></span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[10px] font-bold text-[#102237]">{f.name}</p>
                            <p className="text-[8px] text-[#8AA0B4]">{f.detail}</p>
                          </div>
                          <span className="shrink-0 text-[8px] font-bold text-[#E33745]">{f.distance}</span>
                        </div>
                        {step === 2 && i === 0 && (
                          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-2 border-t border-[#EDF2F5] pt-2 text-[8px] leading-4 text-[#35506B]">
                            Urgences · imagerie · laboratoire — ouvert en continu
                          </motion.div>
                        )}
                      </motion.div>
                    ))}
                    {step === 2 && (
                      <div className="flex items-center gap-1.5 rounded-lg bg-[#E4F5ED] px-2 py-1.5 text-[9px] font-semibold text-[#226B4C]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Fiche du centre ouverte
                      </div>
                    )}
                  </motion.div>
                )}

                {step === 3 && (
                  <motion.div key="route" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="relative h-full overflow-hidden rounded-xl bg-[#EAF2F5]">
                    <svg viewBox="0 0 220 280" className="absolute inset-0 h-full w-full" aria-hidden="true">
                      <rect width="220" height="280" fill="#EAF2F5" />
                      <g stroke="#FFFFFF" strokeWidth="9" fill="none">
                        <path d="M-10 70 H230 M-10 190 H230 M60 -10 V290 M170 -10 V290" />
                      </g>
                      <motion.path d="M42 230 Q70 150 148 72" fill="none" stroke="#E33745" strokeWidth="4" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1 }} />
                    </svg>
                    <div className="absolute left-[16%] top-[78%] flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#3085A2] shadow" />
                    <div className="absolute right-[22%] top-[20%] flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#E33745] text-white shadow"><MapPin className="h-3 w-3" /></div>
                    <div className="absolute bottom-3 left-3 right-3 rounded-lg bg-white/95 p-2.5 shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-[#102237]">CHU de Yaoundé</span>
                        <span className="flex items-center gap-1 text-[10px] font-bold text-[#2F8663]"><Clock3 className="h-3 w-3" /> 8 min</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5 rounded-md bg-[#102237] px-2 py-1.5 text-[9px] font-bold text-white">
                        <Navigation className="h-3 w-3" aria-hidden="true" /> Ouvrir l’itinéraire
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* repères flottants */}
        <div className="absolute left-[6%] top-[16%] hidden items-center gap-1.5 rounded-lg border border-[#E4EAF0] bg-white/95 px-2.5 py-1.5 text-[10px] font-semibold text-[#1A3958] shadow-sm sm:flex">
          <Compass className="h-3.5 w-3.5 text-[#3085A2]" aria-hidden="true" /> Position précise
        </div>
        <div className="absolute bottom-[14%] right-[5%] hidden items-center gap-1.5 rounded-lg border border-[#E4EAF0] bg-white/95 px-2.5 py-1.5 text-[10px] font-semibold text-[#1A3958] shadow-sm sm:flex">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#2F8663]" aria-hidden="true" /> Centre vérifié
        </div>
      </div>

      <DemoControls
        step={step}
        labels={labels}
        playing={playing}
        onToggle={toggle}
        onReplay={replay}
        onStep={setStep}
        pauseLabel={t(`${base}.pause`)}
        playLabel={t(`${base}.play`)}
        replayLabel={t(`${base}.replay`)}
        stepLabel={t(`${base}.step`)}
        ofLabel={t(`${base}.of`)}
      />
    </>
  )
}
