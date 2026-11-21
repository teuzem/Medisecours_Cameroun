'use client'

import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, CheckCircle2, MapPin, Navigation, Radio } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }

/** Le véhicule avance de l'hôpital jusqu'au patient, puis repart avec lui. */
const POSITIONS = [
  { x: 600, y: 360, opacity: 0 },
  { x: 600, y: 360, opacity: 0 },
  { x: 600, y: 360, opacity: 1 },
  { x: 558, y: 356, opacity: 1 },
  { x: 430, y: 350, opacity: 1 },
  { x: 230, y: 384, opacity: 1 },
  { x: 230, y: 384, opacity: 1 },
  { x: 470, y: 318, opacity: 1 },
  { x: 650, y: 350, opacity: 1 },
  { x: 650, y: 350, opacity: 1 },
]

const SUIVI = [0, 1, 2, 3, 3, 3, 3, 3, 3, 4]

/**
 * Passant dessiné dans ses coordonnées d'origine (204, 296). `x` et `y`
 * décalent le groupe entier. Sur mobile il rejoint le point de prise en charge
 * au moment de l'embarquement, sur tablette il est ramené dans la zone visible.
 */
function Passant({
  pulse = false,
  x = 0,
  y = 0,
  scale = 1,
}: {
  pulse?: boolean
  x?: number
  y?: number
  scale?: number
}) {
  return (
    <motion.g
      initial={false}
      animate={{ x, y, scale }}
      transition={{ type: 'spring', stiffness: 55, damping: 18 }}
      style={{ transformOrigin: '204px 360px' }}
    >
      {pulse && (
        <motion.circle
          cx="204"
          cy="356"
          r="40"
          fill="none"
          stroke="#E33745"
          strokeWidth="2"
          initial={{ opacity: 0.65, scale: 0.7 }}
          animate={{ opacity: 0, scale: 1.5 }}
          transition={{ duration: 1.6, repeat: Infinity }}
          style={{ transformOrigin: '204px 356px' }}
        />
      )}
      <ellipse cx="204" cy="432" rx="34" ry="7" fill="#102237" opacity="0.1" />
      <path d="M191 382 L188 428 h13 l6 -46 Z" fill="#1A3958" />
      <path d="M209 382 L214 428 h13 l-8 -46 Z" fill="#1A3958" />
      <rect x="184" y="426" width="20" height="7" rx="3" fill="#102237" />
      <rect x="208" y="426" width="20" height="7" rx="3" fill="#102237" />
      <path d="M186 320 q18 -10 36 0 l8 64 h-52 Z" fill="#3085A2" />
      <path d="M188 328 q-14 16 -10 42" fill="none" stroke="#3085A2" strokeWidth="11" strokeLinecap="round" />
      <path d="M220 328 q16 10 14 32" fill="none" stroke="#3085A2" strokeWidth="11" strokeLinecap="round" />
      <rect x="199" y="308" width="10" height="13" fill="#E8BE9E" />
      <circle cx="204" cy="296" r="17" fill="#E8BE9E" />
      <path d="M188 294 a16 16 0 0 1 32 -3 l-7 -10 -22 4 Z" fill="#27394A" />
      <g transform="rotate(-16 238 358)">
        <rect x="230" y="342" width="17" height="30" rx="4" fill="#102237" />
        <rect x="233" y="346" width="11" height="22" rx="2" fill="#EAF5F8" />
        <circle cx="238.5" cy="357" r="3.2" fill="#E33745" />
      </g>
    </motion.g>
  )
}

/** Salle d'accueil : brancard et deux soignants avancent ensemble. */
function HospitalRoom({ inside }: { inside: boolean }) {
  return (
    <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
      <rect x="378" y="182" width="430" height="298" fill="#F8FBFC" stroke="#DCE8EE" strokeWidth="2" />
      <rect x="378" y="182" width="430" height="14" fill="#EAF5F8" />
      <path d="M378 402 H808 V480 H378 Z" fill="#E4EDF2" />
      <path d="M378 402 H808" stroke="#CBDCE6" strokeWidth="2" />

      <rect x="404" y="214" width="76" height="64" rx="3" fill="#EAF5F8" stroke="#CBDCE6" strokeWidth="2" />
      <path d="M442 214 V278 M404 246 H480" stroke="#FFFFFF" strokeWidth="3" />
      <rect x="548" y="188" width="92" height="6" rx="3" fill="#FFFFFF" />

      <path d="M790 200 V402" stroke="#CBDCE6" strokeWidth="3" strokeDasharray="6 6" />
      <path d="M792 214 h-14 M792 262 h-14" stroke="#9DB1C8" strokeWidth="2" />
      <rect x="744" y="300" width="28" height="40" rx="3" fill="#FFFFFF" stroke="#CBDCE6" strokeWidth="1.5" />
      <path d="M758 300 v-16 M752 284 h12" stroke="#3085A2" strokeWidth="2" />
      <rect x="736" y="308" width="8" height="12" rx="2" fill="#E33745" />

      <motion.g
        initial={{ x: 700, y: 330 }}
        animate={{ x: inside ? 452 : 596, y: 330 }}
        transition={{ type: 'spring', stiffness: 46, damping: 16 }}
      >
        <g>
          <ellipse cx="-34" cy="76" rx="15" ry="4" fill="#102237" opacity="0.08" />
          <path d="M-44 34 q10 -7 20 0 l5 38 h-30 Z" fill="#FFFFFF" stroke="#CBDCE6" strokeWidth="1.5" />
          <motion.path d="M-40 72 l-3 8 M-29 72 l3 8" stroke="#6B8199" strokeWidth="4" strokeLinecap="round"
            animate={{ rotate: [-12, 12, -12] }} transition={{ duration: 0.85, repeat: Infinity }} style={{ transformOrigin: '-34px 72px' }} />
          <circle cx="-34" cy="24" r="10" fill="#E8BE9E" />
          <path d="M-44 22 a10 10 0 0 1 20 -2 l-6 -7 -14 3 Z" fill="#27394A" />
          <path d="M-38 44 h8 v3 h3 v8 h-3 v3 h-8 v-3 h-3 v-8 h3 Z" fill="#E33745" />
        </g>

        <g>
          <rect x="0" y="44" width="118" height="10" rx="3" fill="#CBDCE6" />
          <rect x="8" y="36" width="102" height="10" rx="5" fill="#FFFFFF" stroke="#9DB1C8" strokeWidth="1.5" />
          <circle cx="20" cy="40" r="7" fill="#E8BE9E" />
          <path d="M30 36 h72 v10 h-72 Z" fill="#EAF5F8" />
          <path d="M60 38 h8 v3 h3 v4 h-3 v3 h-8 v-3 h-3 v-4 h3 Z" fill="#E33745" />
          <path d="M14 54 v14 M104 54 v14" stroke="#6B8199" strokeWidth="4" strokeLinecap="round" />
          <circle cx="14" cy="70" r="5" fill="#27394A" />
          <circle cx="104" cy="70" r="5" fill="#27394A" />
        </g>

        <g>
          <ellipse cx="146" cy="76" rx="15" ry="4" fill="#102237" opacity="0.08" />
          <path d="M136 34 q10 -7 20 0 l5 38 h-30 Z" fill="#FFFFFF" stroke="#CBDCE6" strokeWidth="1.5" />
          <motion.path d="M140 72 l-3 8 M151 72 l3 8" stroke="#6B8199" strokeWidth="4" strokeLinecap="round"
            animate={{ rotate: [12, -12, 12] }} transition={{ duration: 0.85, repeat: Infinity }} style={{ transformOrigin: '146px 72px' }} />
          <circle cx="146" cy="24" r="10" fill="#E8BE9E" />
          <path d="M136 22 a10 10 0 0 1 20 -2 l-6 -7 -14 3 Z" fill="#27394A" />
          <path d="M142 44 h8 v3 h3 v8 h-3 v3 h-8 v-3 h-3 v-8 h3 Z" fill="#E33745" />
        </g>
      </motion.g>
    </motion.g>
  )
}

/**
 * Scénario SOS complet, identique sur tous les écrans. Les positions du
 * passant sont ajustées par palier (mobile, tablette, desktop) pour rester
 * dans la fenêtre visible du SVG selon le preserveAspectRatio.
 */
export default function SosDemo() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features'
  const raw = t(`${base}.sos.steps`, { returnObjects: true })
  const steps = (Array.isArray(raw) ? raw : []) as Step[]
  const labels = steps.map((s) => s.label)
  const followUp = (t(`${base}.sos.followUp`, { returnObjects: true }) as string[] | string) ?? []
  const { step, selectStep, playing, toggle, replay } = useDemoPlayback(steps.length || 10)
  const scene = (suffix: string) => t(`${base}.sos.scene.${suffix}`)
  const position = POSITIONS[step] ?? POSITIONS[0]
  const suivi = SUIVI[step] ?? 0

  const phoneText =
    step === 0
      ? scene('phonePos')
      : step === 1
        ? scene('phoneTriage')
        : step === 5
          ? scene('onSite')
          : step === 6
            ? scene('firstAid')
            : step === 7
              ? scene('aboard')
              : step === 8
                ? scene('done')
                : step === 9
                  ? scene('phoneDone')
                  : scene('phoneTeam')

  const event =
    step === 2
      ? { text: scene('dispatch'), icon: Navigation }
      : step === 3
        ? { text: scene('accepted'), icon: CheckCircle2 }
        : step === 4
          ? { text: scene('depart'), icon: Navigation }
          : step === 5
            ? { text: scene('onSite'), icon: CheckCircle2 }
            : step === 6
              ? { text: scene('firstAid'), icon: CheckCircle2 }
              : step === 7
                ? { text: scene('aboard'), icon: CheckCircle2 }
                : null
  const EventIcon = event?.icon

  const passantVisible = step <= 6
  const passantMobile = step >= 7 ? { x: 240, y: -20 } : { x: 250, y: -10 }
  const passantTablet = { x: 250, y: -10 }

  return (
    <>
      <div className="relative min-h-[380px] flex-1 overflow-hidden bg-[linear-gradient(160deg,#F7FAFB_0%,#EAF2F5_45%,#F7EDE9_100%)] dark:bg-[#0b1a29] sm:min-h-[440px] xl:min-h-[500px]">
        <svg
          viewBox="0 0 900 520"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="sosSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#F8FBFC" />
              <stop offset="0.55" stopColor="#E9F1F5" />
              <stop offset="1" stopColor="#F7EDE9" />
            </linearGradient>
            <linearGradient id="sosRoad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#D9E6EC" />
              <stop offset="1" stopColor="#C9DAE4" />
            </linearGradient>
            <linearGradient id="sosPane" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#D3E3EB" />
              <stop offset="1" stopColor="#E4EDF2" />
            </linearGradient>
          </defs>

          <g className="ms-sos-scene-adjust">
            <rect width="900" height="520" fill="url(#sosSky)" />
            <circle cx="790" cy="86" r="52" fill="#FFFFFF" opacity="0.45" />
            <path d="M0 300 Q 150 268 290 292 T 580 280 T 900 268 V 520 H 0 Z" fill="#E4EEF1" opacity="0.7" />

            <g fill="#E6EEF3">
              <rect x="24" y="76" width="118" height="244" rx="6" />
              <rect x="156" y="36" width="98" height="284" rx="6" opacity="0.86" />
              <rect x="270" y="94" width="132" height="226" rx="6" opacity="0.8" />
              <rect x="430" y="54" width="110" height="266" rx="6" opacity="0.84" />
              <rect x="558" y="106" width="94" height="214" rx="6" opacity="0.76" />
            </g>
            <g fill="url(#sosPane)" opacity="0.9">
              {[104, 148, 192, 236, 280].map((y) =>
                [46, 84, 116].map((x) => <rect key={`a${x}-${y}`} x={x} y={y} width="16" height="20" rx="2" />),
              )}
              {[76, 126, 176, 226, 276].map((y) =>
                [176, 216].map((x) => <rect key={`b${x}-${y}`} x={x} y={y} width="16" height="20" rx="2" />),
              )}
              {[126, 174, 222, 270].map((y) =>
                [292, 334, 376].map((x) => <rect key={`c${x}-${y}`} x={x} y={y} width="16" height="20" rx="2" />),
              )}
              {[90, 142, 194, 246, 298].map((y) =>
                [450, 494].map((x) => <rect key={`d${x}-${y}`} x={x} y={y} width="16" height="20" rx="2" />),
              )}
            </g>

            <g opacity="0.8">
              <path d="M612 330 q-14 -70 4 -128" fill="none" stroke="#A8C0B6" strokeWidth="9" strokeLinecap="round" />
              <path d="M616 202 q-44 -26 -70 4 M616 202 q42 -30 70 2 M616 202 q-22 -42 -8 -62 M616 202 q22 -38 44 -44 M616 202 q-2 -46 -34 -54" fill="none" stroke="#9DBFB3" strokeWidth="7" strokeLinecap="round" />
              <path d="M456 350 q-8 -46 2 -86" fill="none" stroke="#A8C0B6" strokeWidth="7" strokeLinecap="round" />
              <path d="M458 266 q-30 -18 -48 4 M458 266 q30 -20 50 2 M458 266 q-14 -30 -4 -46 M458 266 q16 -26 34 -30" fill="none" stroke="#9DBFB3" strokeWidth="6" strokeLinecap="round" />
            </g>

            <path d="M-40 468 C 240 414, 520 434, 940 356" fill="none" stroke="url(#sosRoad)" strokeWidth="112" />
            <path d="M-40 468 C 240 414, 520 434, 940 356" fill="none" stroke="#FFFFFF" strokeOpacity="0.78" strokeWidth="3" strokeDasharray="24 24" />

            <g transform="translate(-60 100)">
              <rect x="690" y="98" width="162" height="198" rx="8" fill="#FFFFFF" stroke="#CBDCE6" strokeWidth="2" />
              <rect x="690" y="98" width="162" height="30" rx="8" fill="#EAF5F8" />
              <text x="771" y="118" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#1A3958" fontFamily="Archivo, Arial, sans-serif">
                {scene('sign')}
              </text>
              <path d="M765 150 h13 v11 h11 v13 h-11 v11 h-13 v-11 h-11 v-13 h11 Z" fill="#E33745" />
              {[156, 196, 236].map((y) =>
                [708, 738, 796, 826].map((x) => <rect key={`h${x}-${y}`} x={x} y={y} width="20" height="22" rx="3" fill="#E4EDF2" />),
              )}
              <rect x="740" y="244" width="64" height="52" rx="4" fill="#EAF5F8" />
              <path d="M732 244 h80 l-10 -12 h-60 Z" fill="#D3E3EB" />
              <rect x="758" y="258" width="28" height="38" rx="2" fill="#C8DFE9" />
            </g>

            {passantVisible && (
              <>
                <g className="ms-sos-passant-desktop">
                  <Passant pulse={step === 0} />
                </g>
                <g className="ms-sos-passant-tablet">
                  <Passant pulse={step === 0} {...passantTablet} scale={0.84} />
                </g>
                <g className="ms-sos-passant-mobile">
                  <Passant pulse={step === 0} {...passantMobile} scale={0.9} />
                </g>
              </>
            )}

            {step === 6 && (
              <g className="ms-sos-sign-position">
                <ellipse cx="258" cy="430" rx="16" ry="5" fill="#102237" opacity="0.1" />
                <path d="M248 372 q10 -7 20 0 l6 54 h-32 Z" fill="#FFFFFF" stroke="#CBDCE6" strokeWidth="1.5" />
                <circle cx="258" cy="360" r="10" fill="#E8BE9E" />
                <path d="M249 358 a10 10 0 0 1 20 -2 l-6 -7 -14 3 Z" fill="#27394A" />
                <path d="M254 390 h8 v4 h4 v8 h-4 v4 h-8 v-4 h-4 v-8 h4 Z" fill="#E33745" />
              </g>
            )}

            <motion.path
              d="M682 350 C 520 360, 360 384, 230 388"
              fill="none"
              stroke="#3085A2"
              strokeWidth="3"
              strokeDasharray="7 7"
              strokeLinecap="round"
              initial={false}
              animate={{ pathLength: step >= 3 ? 1 : 0, opacity: step >= 3 ? 0.6 : 0 }}
              transition={{ duration: 1.1, ease: 'easeOut' }}
            />

            <motion.g
              initial={false}
              animate={{ x: position.x, y: position.y, opacity: position.opacity }}
              transition={{
                x: { type: 'spring', stiffness: 55, damping: 18 },
                y: { type: 'spring', stiffness: 55, damping: 18 },
                opacity: { duration: 0.4 },
              }}
            >
              <rect x="0" y="0" width="82" height="36" rx="9" fill="#FFFFFF" stroke="#3085A2" strokeWidth="2" />
              <rect x="48" y="7" width="26" height="17" rx="4" fill="#EAF5F8" />
              {step >= 7 && <circle cx="61" cy="12" r="4.5" fill="#E8BE9E" />}
              <path d="M18 12 h9 v5 h5 v9 h-5 v5 h-9 v-5 h-5 v-9 h5 Z" fill="#E33745" />
              <motion.rect x="32" y="-7" width="18" height="7" rx="3" fill="#E33745" animate={{ opacity: [1, 0.2, 1] }} transition={{ duration: 0.75, repeat: Infinity }} />
              <circle cx="17" cy="37" r="7" fill="#27394A" />
              <circle cx="64" cy="37" r="7" fill="#27394A" />
              <circle cx="17" cy="37" r="2.5" fill="#9DB1C8" />
              <circle cx="64" cy="37" r="2.5" fill="#9DB1C8" />
            </motion.g>

            {step >= 8 && <HospitalRoom inside={step === 9} />}

            <g opacity="0.9">
              <circle cx="204" cy="440" r="8" fill="#E33745" opacity="0.18" />
              <circle cx="204" cy="440" r="3.5" fill="#E33745" />
              <circle cx="711" cy="400" r="8" fill="#3085A2" opacity="0.18" />
              <circle cx="711" cy="400" r="3.5" fill="#3085A2" />
            </g>
          </g>
        </svg>

        {/* Téléphone du demandeur */}
        <div className="absolute left-[3%] top-[19%] w-[126px] border-[5px] border-[#102237] bg-white p-2 shadow-[0_18px_40px_-18px_rgba(16,34,55,0.65)] sm:left-[4%] sm:top-[11%] sm:w-[164px] lg:w-[182px]">
          <div className="bg-[#F7FAFB] px-2 pb-2 pt-2.5 text-center">
            <div className="flex items-center justify-center">
              <Image src="/brand/medisecours-logo.png" width={68} height={24} alt="MediSecours+" />
            </div>
            <div className="relative mx-auto my-2.5 flex h-[50px] w-[50px] items-center justify-center sm:h-[62px] sm:w-[62px]">
              {step === 0 && <span className="absolute inset-0 animate-ping rounded-full bg-[#E33745]/25" />}
              <span className="relative flex h-full w-full items-center justify-center rounded-full bg-[#E33745] text-[13px] font-extrabold tracking-tight text-white shadow-[0_10px_24px_-8px_rgba(227,55,69,0.8)]">
                SOS
              </span>
            </div>
            <p className="mx-auto max-w-[130px] text-[8px] leading-[1.5] text-[#35506B] sm:text-[9px] sm:leading-4">{phoneText}</p>
            <div className="mt-2 flex items-center justify-center gap-1 rounded border border-[#DCE6EE] bg-white py-1 text-[8px] font-semibold text-[#1A3958]">
              <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
              {scene('phoneGps')}
            </div>
          </div>
        </div>

        {/* Preuve photo */}
        <AnimatePresence>
          {step === 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="absolute left-[36%] top-[10%] w-[112px] border border-[#E4EAF0] bg-white p-1.5 shadow-sm sm:left-[38%] sm:w-[132px]"
            >
              <div className="flex h-[54px] items-center justify-center bg-[linear-gradient(135deg,#DCE9EF,#EADFD9)] sm:h-[64px]">
                <Camera className="h-5 w-5 text-[#1A3958]" aria-hidden="true" />
              </div>
              <p className="mt-1 text-center text-[8px] font-semibold text-[#35506B]">{scene('phoneProof')}</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Suivi réel de l'alerte */}
        <div className="ms-sos-coordination absolute right-[3%] top-[20%] w-[150px] border border-[#E4EAF0] bg-white/95 p-2.5 shadow-[0_16px_36px_-24px_rgba(16,34,55,0.7)] backdrop-blur-sm dark:border-white/10 dark:bg-[#102237]/90 sm:top-[12%] sm:w-[206px] sm:p-3">
          <div className="flex items-center gap-2">
            <Radio className="h-3.5 w-3.5 shrink-0 text-[#3085A2] dark:text-mint-300" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-[#102237] dark:text-white sm:text-[11px]">{scene('coord')}</p>
              <p className="truncate text-[8px] text-[#8AA0B4] dark:text-white/50 sm:text-[9px]">{scene('coordFile')}</p>
            </div>
          </div>
          <ul className="mt-2.5 space-y-1.5">
            {(Array.isArray(followUp) ? followUp : []).map((label, index) => (
              <li
                key={label}
                className={`ms-sos-step ${index === suivi ? 'ms-sos-step-active' : ''} flex items-center gap-1.5 text-[8px] sm:text-[9px] ${
                  index === suivi
                    ? 'font-bold text-[#102237] dark:text-white'
                    : index < suivi
                      ? 'text-[#2F8663] dark:text-mint-300'
                      : 'text-[#9DB1C8] dark:text-white/40'
                }`}
              >
                <span
                  className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[8px] ${
                    index < suivi
                      ? 'bg-[#E4F5ED] text-[#2F8663] dark:bg-mint-400/20 dark:text-mint-300'
                      : index === suivi
                        ? 'bg-[#102237] text-white dark:bg-mint-400 dark:text-[#0B1A33]'
                        : 'bg-[#EEF2F5] text-[#9DB1C8] dark:bg-white/10 dark:text-white/40'
                  }`}
                >
                  {index < suivi ? '✓' : index + 1}
                </span>
                <span className="truncate">{label}</span>
              </li>
            ))}
          </ul>
          {step === 1 && (
            <p className="mt-2 border-t border-[#EDF2F5] pt-2 text-[9px] font-bold text-[#C62E3B] dark:border-white/10">{scene('gravity')}</p>
          )}
        </div>

        {/* Événement du parcours */}
        <AnimatePresence mode="wait">
          {event && EventIcon && (
            <motion.div
              key={step}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className={`absolute flex items-center gap-1.5 border border-[#E4EAF0] bg-white/95 px-2.5 py-1.5 text-[9px] font-semibold text-[#1A3958] shadow-sm dark:border-white/10 dark:bg-[#102237]/95 dark:text-white sm:text-[10px] ${
                step === 5 || step === 6 ? 'left-[30%] top-[62%]' : 'left-[46%] top-[30%] sm:left-[52%]'
              }`}
            >
              <EventIcon className="h-3.5 w-3.5 shrink-0 text-[#1E7A93] dark:text-mint-300" aria-hidden="true" />
              {event.text}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Fiche établissement */}
        <AnimatePresence>
          {step >= 8 && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="absolute bottom-3 right-3 w-[36%] border border-[#E4EAF0] bg-white/95 p-2.5 shadow-[0_16px_36px_-24px_rgba(16,34,55,0.7)] dark:border-white/10 dark:bg-[#102237]/90 sm:bottom-[18%] sm:right-[3%] sm:w-[196px]"
            >
              <p className="text-[10px] font-bold text-[#102237] dark:text-white sm:text-[11px]">{scene('hospital')}</p>
              <div className="mt-1 flex items-center gap-1 text-[8px] font-semibold text-[#2F8663] dark:text-mint-300 sm:text-[9px]">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                {step === 9 ? scene('done') : scene('hospitalReady')}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Clôture */}
        <div className="pointer-events-none absolute left-1/2 top-[5%] flex w-full max-w-[92%] -translate-x-1/2 justify-center px-2">
          <AnimatePresence mode="wait">
            {step === 9 && (
              <motion.div
                key="fin"
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="flex items-center gap-2 border border-[#BFE6D2] bg-[#ECF9F2]/95 px-3 py-2 text-[9px] font-semibold text-[#226B4C] shadow-sm sm:text-[10px]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2F8663]" aria-hidden="true" />
                <span className="text-center">{scene('phoneDone')}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="absolute bottom-3 left-3 w-[58%] sm:bottom-4 sm:left-4 sm:w-auto sm:max-w-[58%]" aria-live="polite">
          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28 }}
              className="border border-[#E4EAF0] bg-white/95 px-3 py-2.5 shadow-[0_16px_36px_-28px_rgba(16,34,55,0.8)] backdrop-blur-sm dark:border-white/10 dark:bg-[#102237]/95"
            >
              <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#C62E3B] dark:text-rose-300">{steps[step]?.label}</p>
              <p className="mt-0.5 font-display text-[13px] font-bold text-[#102237] dark:text-white sm:text-[15px]">{steps[step]?.title}</p>
              <p className="mt-1 text-[10px] leading-4 text-[#35506B] dark:text-white/70 sm:text-[11px] sm:leading-5">{steps[step]?.text}</p>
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
        onStep={selectStep}
        tone="sos"
        pauseLabel={t(`${base}.pause`)}
        playLabel={t(`${base}.play`)}
        replayLabel={t(`${base}.replay`)}
        stepLabel={t(`${base}.step`)}
        ofLabel={t(`${base}.of`)}
      />
    </>
  )
}
