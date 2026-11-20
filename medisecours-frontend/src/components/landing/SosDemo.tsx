'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Building2, CheckCircle2, MapPin, Radio, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }

const POSITIONS = [
  { x: 292, y: 388 },
  { x: 356, y: 382 },
  { x: 548, y: 322 },
  { x: 688, y: 224 },
]

/** Démonstration live du parcours SOS : un passé à Yaoundé déclenche
 *  l'alerte, la plateforme coordonne, un conflit de disponibilité est
 *  résolu, puis l'équipe du CHU accueille le patient. */
export default function SosDemo() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features'
  const raw = t(`${base}.sos.steps`, { returnObjects: true })
  const steps = (Array.isArray(raw) ? raw : []) as unknown as Step[]
  const labels = steps.map((s) => s.label)
  const { step, setStep, playing, toggle, replay } = useDemoPlayback(steps.length || 4)

  return (
    <>
      <div className="relative h-[430px] overflow-hidden bg-[linear-gradient(160deg,#F7FAFC_0%,#EAF4F8_42%,#FDEEEB_100%)] sm:h-[500px] dark:bg-[#0b1a29]">
        {/* ===== Décor : quartier de Yaoundé, route, établissement ===== */}
        <svg viewBox="0 0 900 560" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="msF-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#F8FBFC" />
              <stop offset="1" stopColor="#E8F1F5" />
            </linearGradient>
            <linearGradient id="msF-road" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#DCE8EE" />
              <stop offset="1" stopColor="#CBDCE5" />
            </linearGradient>
          </defs>
          <rect width="900" height="560" fill="url(#msF-sky)" />

          {/* Bâtiments du quartier */}
          <g fill="#E4EDF2">
            <rect x="40" y="60" width="130" height="250" rx="10" />
            <rect x="190" y="20" width="100" height="300" rx="10" opacity="0.8" />
            <rect x="310" y="80" width="150" height="235" rx="10" opacity="0.7" />
            <rect x="500" y="40" width="120" height="250" rx="10" opacity="0.75" />
          </g>
          <g fill="#CBDCE6" opacity="0.75">
            {[70, 110, 150].map((y) => [70, 115, 148].map((x) => <rect key={`a${x}-${y}`} x={x} y={y} width="18" height="22" rx="3" />))}
            {[70, 120, 170, 220].map((y) => [220, 258].map((x) => <rect key={`b${x}-${y}`} x={x} y={y} width="18" height="22" rx="3" />))}
          </g>

          {/* Route et marquage */}
          <path d="M-30 455 C 220 405, 520 420, 930 350" fill="none" stroke="url(#msF-road)" strokeWidth="118" />
          <path d="M-30 455 C 220 405, 520 420, 930 350" fill="none" stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="3" strokeDasharray="26 26" />

          {/* Arbre */}
          <circle cx="470" cy="330" r="34" fill="#BFD9D2" opacity="0.7" />
          <rect x="464" y="345" width="12" height="60" rx="5" fill="#9FB9B2" opacity="0.8" />

          {/* Établissement de santé */}
          <g>
            <rect x="688" y="92" width="150" height="190" rx="12" fill="#FFFFFF" stroke="#CBDCE6" strokeWidth="2" />
            <rect x="704" y="108" width="118" height="40" rx="8" fill="#EAF5F8" />
            <text x="763" y="134" textAnchor="middle" fontSize="16" fontWeight="700" fill="#1A3958" fontFamily="sans-serif">CHU DE YAOUNDÉ</text>
            <path d="M756 176 h14 v12 h12 v14 h-12 v12 h-14 v-12 h-12 v-14 h12 Z" fill="#E33745" />
            <rect x="714" y="232" width="24" height="34" rx="3" fill="#DCE8EE" />
            <rect x="758" y="232" width="24" height="34" rx="3" fill="#DCE8EE" />
            <rect x="802" y="232" width="24" height="34" rx="3" fill="#DCE8EE" />
          </g>

          {/* Passé à pied, téléphone en main */}
          <g>
            <motion.circle cx="196" cy="330" r="28" fill="#3085A2" opacity="0.16" initial={{ r: 28 }} animate={{ r: step === 0 ? 34 : 28 }} transition={{ duration: 1.2, repeat: Infinity, repeatType: 'reverse' }} />
            <circle cx="196" cy="312" r="16" fill="#E8BE9E" />
            <path d="M180 308 a16 16 0 0 1 32 -2 l-6 -9 -20 3 Z" fill="#27394A" />
            <path d="M180 334 q16 -10 32 0 l8 58 h-48 Z" fill="#3085A2" />
            <path d="M188 392 l-4 42 h10 l8 -42 Z M212 392 l4 42 h10 l-8 -42 Z" fill="#1A3958" />
            <rect x="218" y="338" width="15" height="26" rx="3" fill="#102237" transform="rotate(-18 218 338)" />
          </g>

          {/* Ambulance en mouvement */}
          <motion.g animate={{ x: POSITIONS[step]?.x ?? 292, y: POSITIONS[step]?.y ?? 388 }} transition={{ type: 'spring', stiffness: 70, damping: 18 }}>
            <rect x="0" y="0" width="78" height="34" rx="9" fill="#FFFFFF" stroke="#3085A2" strokeWidth="2" />
            <rect x="46" y="6" width="24" height="16" rx="4" fill="#EAF5F8" />
            <path d="M18 11 h8 v5 h5 v8 h-5 v5 h-8 v-5 h-5 v-8 h5 Z" fill="#E33745" />
            <motion.rect x="30" y="-6" width="16" height="6" rx="3" fill="#E33745" animate={{ opacity: [1, 0.25, 1] }} transition={{ duration: 0.8, repeat: Infinity }} />
            <circle cx="16" cy="35" r="7" fill="#27394A" />
            <circle cx="62" cy="35" r="7" fill="#27394A" />
          </motion.g>

          {/* Repères géographiques */}
          <g opacity="0.85">
            <circle cx="763" cy="300" r="8" fill="#E33745" opacity="0.2" />
            <circle cx="763" cy="300" r="3.5" fill="#E33745" />
            <circle cx="620" cy="318" r="8" fill="#9DB1C8" opacity="0.3" />
            <circle cx="620" cy="318" r="3.5" fill="#9DB1C8" />
          </g>
        </svg>

        {/* ===== Téléphone de la personne ===== */}
        <div className="absolute left-[4%] top-[6%] w-[150px] rounded-[22px] border-[5px] border-[#102237] bg-white p-2.5 shadow-[0_18px_40px_-18px_rgba(16,34,55,0.6)] sm:w-[184px]">
          <div className="rounded-[14px] bg-[#F7FAFB] px-2 pb-2 pt-3 text-center">
            <div className="mx-auto flex h-7 w-7 items-center justify-center rounded-lg bg-[#EAF5F8] text-[#3085A2]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="mt-1 text-[9px] font-semibold text-[#6B8199] sm:text-[10px]">MediSecours+</p>
            <div className="relative mx-auto my-3 flex h-[62px] w-[62px] items-center justify-center sm:h-[74px] sm:w-[74px]">
              {step === 0 && <span className="absolute inset-0 animate-ping rounded-full bg-[#E33745]/25" />}
              <span className="relative flex h-full w-full items-center justify-center rounded-full bg-[#E33745] text-[15px] font-extrabold tracking-tight text-white shadow-[0_10px_24px_-8px_rgba(227,55,69,0.8)]">SOS</span>
            </div>
            <p className="mx-auto max-w-[130px] text-[9px] leading-4 text-[#35506B] sm:text-[10px]">
              {step === 0 ? 'Position · Yaoundé, Centre' : step === 3 ? 'Prise en charge confirmée' : 'Dossier transmis en direct'}
            </p>
            <div className="mt-2 flex items-center justify-center gap-1 rounded-md bg-[#EAF5F8] py-1 text-[9px] font-semibold text-[#1A3958]">
              <MapPin className="h-2.5 w-2.5" aria-hidden="true" /> GPS actif
            </div>
          </div>
        </div>

        {/* ===== Centre de coordination ===== */}
        <div className="absolute right-[3%] top-[7%] w-[172px] rounded-xl border border-[#E4EAF0] bg-white/95 p-3 shadow-[0_16px_36px_-24px_rgba(16,34,55,0.7)] backdrop-blur-sm sm:w-[216px]">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#EAF5F8] text-[#3085A2]">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-bold text-[#102237] sm:text-[11px]">Coordination</p>
              <p className="text-[9px] text-[#8AA0B4]">Dossier #SOS-2048</p>
            </div>
          </div>
          <ul className="mt-2.5 space-y-1.5">
            {labels.map((label, i) => (
              <li key={i} className={`flex items-center gap-1.5 text-[9px] sm:text-[10px] ${i === step ? 'font-bold text-[#102237]' : i < step ? 'text-[#2F8663]' : 'text-[#9DB1C8]'}`}>
                <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-full text-[8px] ${i < step ? 'bg-[#E4F5ED] text-[#2F8663]' : i === step ? 'bg-[#102237] text-white' : 'bg-[#EEF2F5] text-[#9DB1C8]'}`}>
                  {i < step ? '✓' : i + 1}
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>

        {/* ===== Conflit résolu / confirmation ===== */}
        <AnimatePresence mode="wait">
          {step === 2 && (
            <motion.div key="conflict" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="absolute left-1/2 top-[8%] flex max-w-[86%] -translate-x-1/2 items-center gap-2 rounded-lg border border-[#E8CDA0] bg-[#FFF8EA]/95 px-3 py-2 text-[10px] font-semibold text-[#8A5B12] shadow-sm sm:text-[11px]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D9861D]" aria-hidden="true" />
              Hôpital Central saturé → réacheminement automatique
            </motion.div>
          )}
          {step === 3 && (
            <motion.div key="success" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="absolute left-1/2 top-[8%] flex max-w-[86%] -translate-x-1/2 items-center gap-2 rounded-lg border border-[#BFE6D2] bg-[#ECF9F2]/95 px-3 py-2 text-[10px] font-semibold text-[#226B4C] shadow-sm sm:text-[11px]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2F8663]" aria-hidden="true" />
              CHU de Yaoundé confirme · équipe alertée
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===== Fiche établissement ===== */}
        <AnimatePresence>
          {step >= 2 && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} className="absolute bottom-[22%] right-[3%] w-[150px] rounded-xl border border-[#E4EAF0] bg-white/95 p-2.5 shadow-[0_16px_36px_-24px_rgba(16,34,55,0.7)] sm:w-[196px]">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#EAF5F8] text-[#3085A2]"><Building2 className="h-3.5 w-3.5" /></span>
                <div>
                  <p className="text-[10px] font-bold leading-tight text-[#102237] sm:text-[11px]">CHU de Yaoundé</p>
                  <p className="text-[9px] text-[#8AA0B4]">{step === 3 ? 'Équipe mobilisée' : 'Lit disponible'}</p>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-1 text-[9px] font-semibold text-[#2F8663]">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                {step === 3 ? 'Arrivée enregistrée' : 'Disponibilité confirmée'}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===== Statut de l'étape (voix off visuelle) ===== */}
        <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-auto sm:max-w-[56%]" aria-live="polite">
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28 }} className="rounded-xl border border-[#E4EAF0] bg-white/95 px-3 py-2.5 shadow-[0_16px_36px_-28px_rgba(16,34,55,0.8)] backdrop-blur-sm">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#E33745]">{steps[step]?.label}</p>
              <p className="mt-0.5 font-display text-[13px] font-bold text-[#102237] sm:text-[15px]">{steps[step]?.title}</p>
              <p className="mt-1 text-[10px] leading-4 text-[#35506B] sm:text-[11px] sm:leading-5">{steps[step]?.text}</p>
            </motion.div>
          </AnimatePresence>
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
