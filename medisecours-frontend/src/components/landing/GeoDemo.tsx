'use client'

import Image from 'next/image'
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Building2,
  Home,
  MapPin,
  Menu,
  Navigation,
  Phone,
  Search,
  ShieldCheck,
  User,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }

/** Logo officiel de l'établissement tel qu'enregistré dans notre base,
 *  avec repli discret si l'hôte externe refuse l'affichage. */
function FacilityLogo({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#DCE6EE] bg-[#F7FAFB] text-[#1E7A93]">
        <Building2 className="h-4 w-4" aria-hidden="true" />
      </span>
    )
  }
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#DCE6EE] bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={name}
        className="h-8 w-8 object-contain"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </span>
  )
}

/**
 * Démonstration de la carte des établissements dans le téléphone. Les écrans
 * reprennent ceux de la production : barre de recherche, puces de filtres,
 * carte avec repères, liste de résultats, fiche et itinéraire.
 */
export default function GeoDemo() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features'
  const raw = t(`${base}.geo.steps`, { returnObjects: true })
  const steps = (Array.isArray(raw) ? raw : []) as Step[]
  const labels = steps.map((s) => s.label)
  const { step, selectStep, playing, toggle, replay } = useDemoPlayback(steps.length || 4, 4200)
  const scene = (suffix: string) => t(`${base}.geo.scene.${suffix}`)

  const facilities = [
    { name: scene('f1'), type: scene('f1Type'), address: scene('f1Address'), logo: scene('f1Logo'), hours: scene('f1Hours'), detail: scene('f1Extra') },
    { name: scene('f2'), type: scene('f2Type'), address: scene('f2Address'), logo: scene('f2Logo'), hours: scene('f2Hours'), detail: scene('f2Detail') },
    { name: scene('f3'), type: scene('f3Type'), address: scene('f3Address'), logo: scene('f3Logo'), hours: scene('f3Hours'), detail: scene('f3Detail') },
  ]

  return (
    <>
      <div className="relative flex min-h-[400px] flex-1 items-center justify-center overflow-hidden bg-[linear-gradient(165deg,#EAF2F5_0%,#F8FAFB_48%,#F7EDE9_100%)] px-3 py-5 dark:bg-[#0b1a29] sm:min-h-[460px] sm:px-5 xl:min-h-[500px]">
        <div className="absolute -right-14 -top-16 h-56 w-56 rounded-full bg-[#3085A2]/10 blur-2xl" aria-hidden="true" />
        <div className="absolute -bottom-16 -left-12 h-56 w-56 rounded-full bg-[#E33745]/10 blur-2xl" aria-hidden="true" />

        <div className="relative z-10 w-[244px] rounded-[30px] border-[7px] border-[#102237] bg-white shadow-[0_30px_70px_-30px_rgba(16,34,55,0.75)] sm:w-[264px] dark:border-[#1b3048]">
          <div className="absolute left-1/2 top-1.5 z-20 h-1.5 w-12 -translate-x-1/2 rounded-full bg-white/25" aria-hidden="true" />
          <div className="overflow-hidden rounded-[22px] bg-[#F7FAFB]">
            <div className="flex items-center justify-between px-3 pb-1 pt-2.5 text-[8px] font-bold text-[#1A3958] dark:text-white/80">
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
              <span className="text-[8px] font-semibold text-[#8AA0B4]">{scene('city')}</span>
            </div>

            <div className="flex items-center gap-1.5 rounded-full border border-[#DCE3E8] bg-white px-2 py-1.5 shadow-sm">
              <Menu className="h-3 w-3 shrink-0 text-[#5F6B76]" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[8.5px] text-[#8AA0B4]">{scene('search')}</span>
              <Search className="h-3 w-3 shrink-0 text-[#1A3958]" aria-hidden="true" />
            </div>

            <div className="mt-2 flex gap-1 overflow-hidden px-3">
              {[scene('filterUrgent'), scene('filterOpen'), 'Hôpital', 'Pharmacie'].map((chip, index) => (
                <span
                  key={chip}
                  className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[7.5px] font-semibold ${
                    index === 0
                      ? 'border-[#1E7A93] bg-[#EAF5F8] text-[#1A3958]'
                      : 'border-[#DCE3E8] bg-white text-[#6B8199]'
                  }`}
                >
                  {chip}
                </span>
              ))}
            </div>

            <div className="relative mx-3 mt-2 h-[126px] overflow-hidden rounded-lg bg-[#EAF2F5] sm:h-[138px]">
              <svg viewBox="0 0 230 130" className="absolute inset-0 h-full w-full" aria-hidden="true">
                <rect width="230" height="130" fill="#EAF2F5" />
                <g stroke="#FFFFFF" strokeWidth="8" fill="none">
                  <path d="M-10 34 H240 M-10 92 H240 M54 -10 V140 M168 -10 V140" />
                </g>
                <g stroke="#D5E2E8" strokeWidth="1" fill="none">
                  <path d="M-10 34 H240 M-10 92 H240 M54 -10 V140 M168 -10 V140" />
                </g>
                <path d="M20 108 Q 90 76 150 38" fill="none" stroke="#DCE9EE" strokeWidth="10" />
                <AnimatePresence>
                  {step === 3 && (
                    <motion.path
                      d="M60 104 Q 96 70 152 32"
                      fill="none"
                      stroke="#E33745"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 1 }}
                    />
                  )}
                </AnimatePresence>
              </svg>

              <div className="absolute left-[26%] top-[62%]">
                <span className="absolute inset-0 animate-ping rounded-full bg-[#1A73E8]/25" />
                <span className="relative block h-3.5 w-3.5 rounded-full border-2 border-white bg-[#1A73E8] shadow" />
              </div>
              <div className="absolute left-[62%] top-[22%] flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#EA4335] text-white shadow">
                <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
              </div>
              <div className="absolute left-[40%] top-[48%] h-3 w-3 rounded-full border-2 border-white bg-[#00897B] shadow" />
              <div className="absolute right-2 top-[46%] h-3 w-3 rounded-full border-2 border-white bg-[#34A853] shadow" />

              {step === 0 && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="absolute bottom-2 left-2 right-2 rounded bg-white/95 px-2 py-1 text-[8px] font-semibold text-[#1A3958] shadow-sm"
                >
                  {scene('detected')}
                </motion.div>
              )}
            </div>

            <div className="mt-2 h-[182px] overflow-hidden bg-white sm:h-[196px]">
              <div className="flex items-center justify-between border-b border-[#EEF1F3] px-3 py-2">
                <h4 className="text-[9px] font-bold text-[#102237]">{scene('results')}</h4>
                <span className="text-[8px] font-semibold text-[#8AA0B4]">{facilities.length}</span>
              </div>
              <AnimatePresence mode="wait">
                {step < 3 && (
                  <motion.div key="liste" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="px-2 py-1.5">
                    {facilities.map((facility, index) => {
                      const selected = step === 2 && index === 0
                      return (
                        <div
                          key={facility.name}
                          className={`mb-1.5 flex items-start gap-2 rounded-lg border px-2 py-1.5 ${
                            selected ? 'border-[#1E7A93] bg-[#F5FAFB]' : 'border-transparent'
                          }`}
                        >
                          <FacilityLogo src={facility.logo} name={facility.name} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[9px] font-bold text-[#102237]">{facility.name}</p>
                            <p className="truncate text-[7.5px] font-semibold text-[#1E7A93]">{facility.type}</p>
                            <p className="truncate text-[7.5px] text-[#8AA0B4]">{facility.address}</p>
                            {selected && (
                              <motion.p
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                className="mt-1 text-[7.5px] leading-3 text-[#35506B]"
                              >
                                {facility.detail}
                              </motion.p>
                            )}
                          </div>
                          <span className="shrink-0 border border-[#BFE6D2] bg-[#ECF9F2] px-1 py-0.5 text-[7px] font-bold text-[#226B4C]">
                            {facility.hours}
                          </span>
                        </div>
                      )
                    })}
                    {step === 2 && (
                      <div className="flex items-center justify-between border-t border-[#EEF1F3] px-2 pt-1.5">
                        <span className="text-[8px] font-semibold text-[#2F8663]">{scene('compared')}</span>
                        <span className="flex items-center gap-1 text-[8px] font-bold text-[#1A3958]">
                          <Phone className="h-2.5 w-2.5" aria-hidden="true" />
                          {scene('call')}
                        </span>
                      </div>
                    )}
                  </motion.div>
                )}

                {step === 3 && (
                  <motion.div key="trajet" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="px-3 py-2">
                    <p className="text-[9px] font-bold text-[#102237]">{scene('f1')}</p>
                    <div className="mt-1 flex items-center gap-1 text-[8px] font-semibold text-[#6B8199]">
                      <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                      {scene('f1Address')}
                    </div>
                    <div className="mt-2 flex items-center justify-center gap-1.5 rounded-md bg-[#102237] py-1.5 text-[8px] font-bold text-white">
                      <Navigation className="h-2.5 w-2.5" aria-hidden="true" />
                      {scene('routeBtn')}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex items-center justify-around border-t border-[#E4EAF0] bg-white px-2 py-1.5 dark:border-white/10 dark:bg-white/5">
              {[
                { icon: Home, label: scene('tabHome') },
                { icon: Search, label: scene('tabSearch') },
                { icon: ShieldCheck, label: scene('tabSos') },
                { icon: User, label: scene('tabProfile') },
              ].map((item, index) => {
                const Icon = item.icon
                const active = index === 1
                return (
                  <div
                    key={item.label}
                    className={`flex flex-col items-center gap-0.5 text-[7px] font-semibold ${active ? 'text-[#1E7A93]' : 'text-[#9DB1C8]'}`}
                  >
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    {item.label}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      <DemoControls
        step={step}
        labels={labels}
        playing={playing}
        onToggle={toggle}
        onReplay={replay}
        onStep={selectStep}
        pauseLabel={t(`${base}.pause`)}
        playLabel={t(`${base}.play`)}
        replayLabel={t(`${base}.replay`)}
        stepLabel={t(`${base}.step`)}
        ofLabel={t(`${base}.of`)}
      />
    </>
  )
}
