'use client'

import { motion } from 'framer-motion'

export type SceneKind = 'home' | 'clinic' | 'delivery' | 'vaccine'

/* Personnages et décors dessinés à la main en SVG : la femme enceinte dont le
 * ventre grossit, la sage-femme en tenue de soin, et le bébé qui grandit au
 * fil des phases. Palette : bleu nuit #102237, teal #1E7A93, mint #25D366. */

const SKIN = '#C98A64'
const SKIN_SHADE = '#AE6E4D'
const HAIR = '#2C211C'
const DRESS = '#1E7A93'
const DRESS_SHADE = '#16596D'
const STAFF_SKIN = '#8C5A3C'
const STAFF_UNIFORM = '#EAF3F6'
const BABY_SKIN = '#E8B394'
const BABY_CLOTH = '#F3D6E1'

function Face({ x = 0, y = 0, skin = SKIN }: { x?: number; y?: number; skin?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cx="0" cy="0" r="12" fill={skin} />
      <path d="M-12 -2 Q-10 -14 0 -14 Q10 -14 12 -2 Q8 -9 0 -8 Q-8 -9 -12 -2Z" fill={HAIR} />
      <circle cx="-4" cy="0" r="1.15" fill="#2B211D" />
      <circle cx="4" cy="0" r="1.15" fill="#2B211D" />
      <path d="M-3 5 Q0 8 3 5" stroke="#8A4A3A" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <circle cx="-7" cy="3" r="1.8" fill="#E08E84" opacity="0.45" />
      <circle cx="7" cy="3" r="1.8" fill="#E08E84" opacity="0.45" />
    </g>
  )
}

/** Femme enceinte. `belly` (0→1) fait grandir le ventre et déplace la main. */
export function PregnantWoman({
  x = 0,
  y = 0,
  scale = 1,
  belly = 0,
  seated = false,
  phone = false,
}: {
  x?: number
  y?: number
  scale?: number
  belly?: number
  seated?: boolean
  phone?: boolean
}) {
  const bump = 13 + belly * 17
  return (
    <g transform={`translate(${x} ${y})`}>
    <motion.g animate={{ scale }} transition={{ type: 'spring', stiffness: 70, damping: 16 }} style={{ transformOrigin: '0px 0px' }}>
      {/* jambes */}
      {seated ? (
        <>
          <path d="M-14 96 L-30 132 L-16 135 L4 104Z" fill="#24425E" />
          <path d="M2 100 L18 132 L32 130 L16 94Z" fill="#2E5273" />
          <path d="M-34 132 L-14 132 L-14 138 L-36 138Z" fill="#102237" />
          <path d="M18 130 L36 128 L38 134 L18 136Z" fill="#102237" />
        </>
      ) : (
        <>
          <path d="M-11 96 L-13 148 L-2 148 L1 98Z" fill="#24425E" />
          <path d="M3 98 L7 148 L18 148 L14 94Z" fill="#2E5273" />
          <path d="M-15 146 L0 146 L0 152 L-16 152Z" fill="#102237" />
          <path d="M6 146 L20 146 L21 152 L6 152Z" fill="#102237" />
        </>
      )}
      {/* robe / buste */}
      <path d="M-17 32 Q0 26 17 32 L24 98 Q0 104 -24 98Z" fill={DRESS} />
      <path d="M-17 32 Q-26 46 -24 98 L-16 98 Q-16 52 -10 34Z" fill={DRESS_SHADE} />
      {/* ventre qui grandit */}
      <motion.ellipse
        cx="2"
        cy={72 - belly * 4}
        rx={bump}
        ry={bump * 0.92}
        fill={DRESS}
        initial={{ rx: bump, ry: bump * 0.92 }}
        animate={{ rx: bump, ry: bump * 0.92 }}
        transition={{ type: 'spring', stiffness: 60, damping: 15 }}
      />
      <path
        d={`M${-bump + 3} ${64 - belly * 4} Q2 ${74 - belly * 4} ${bump + 1} ${64 - belly * 4}`}
        fill="none"
        stroke={DRESS_SHADE}
        strokeWidth="1.4"
      />
      {/* cou + tête */}
      <rect x="-4" y="24" width="8" height="8" fill={SKIN_SHADE} />
      <Face x={0} y={13} />
      {/* chignon */}
      <circle cx="-13" cy="6" r="6.5" fill={HAIR} />
      <path d="M-11 10 Q-22 20 -18 36" stroke={HAIR} strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* bras : une main posée sur le ventre */}
      <path d={`M-15 38 Q-24 58 -14 ${70 - belly * 2}`} stroke={SKIN} strokeWidth="6" fill="none" strokeLinecap="round" />
      <motion.circle
        cx={-2 + belly * 4}
        cy={70 - belly * 2}
        r="4"
        fill={SKIN}
        initial={{ cx: -2 + belly * 4 }}
        animate={{ cx: -2 + belly * 4 }}
        transition={{ type: 'spring', stiffness: 60, damping: 15 }}
      />
      <path d="M16 38 Q26 56 18 70" stroke={SKIN} strokeWidth="6" fill="none" strokeLinecap="round" />
      {phone && (
        <g transform="translate(20 62) rotate(-12)">
          <rect x="-5" y="-8" width="10" height="16" rx="2" fill="#102237" />
          <rect x="-3.5" y="-6" width="7" height="12" rx="1" fill="#D7ECF2" />
        </g>
      )}
    </motion.g>
    </g>
  )
}

/** Sage-femme en tenue de soin, avec stéthoscope et accessoire contextuel. */
export function Midwife({
  x = 0,
  y = 0,
  scale = 1,
  tool = 'clipboard',
}: {
  x?: number
  y?: number
  scale?: number
  tool?: 'clipboard' | 'probe' | 'syringe'
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-10 92 L-12 146 L-1 146 L2 94Z" fill="#37607E" />
      <path d="M3 94 L7 146 L18 146 L13 90Z" fill="#2C4F6B" />
      <path d="M-2 144 L10 144 L11 150 L-3 150Z" fill="#102237" />
      {/* blouse */}
      <path d="M-16 32 Q0 26 16 32 L22 98 Q0 104 -22 98Z" fill={STAFF_UNIFORM} />
      <path d="M-4 28 L0 40 L4 28 L8 32 L0 52 L-8 32Z" fill="#2E8BA0" />
      <path d="M-16 34 L-22 84 L-14 86 L-9 42Z" fill="#DCE9EE" />
      {/* stéthoscope */}
      <path d="M-7 34 Q-9 58 0 60 Q9 58 7 34" stroke="#37607E" strokeWidth="2" fill="none" />
      <circle cx="0" cy="61" r="3.5" fill="#7FAFC0" stroke="#37607E" strokeWidth="1" />
      {/* badge */}
      <rect x="9" y="48" width="9" height="12" rx="1" fill="white" stroke="#9DBBD3" />
      <rect x="11" y="51" width="5" height="2" fill="#1E7A93" />
      <rect x="11" y="55" width="4" height="1.5" fill="#9DBBD3" />
      <rect x="-4" y="24" width="8" height="8" fill={STAFF_SKIN} />
      <g transform="translate(0 13)">
        <circle cx="0" cy="0" r="11.5" fill={STAFF_SKIN} />
        <path d="M-12 -1 Q-10 -14 0 -14 Q10 -14 12 -1 L12 -5 Q6 -10 0 -9 Q-6 -10 -12 -5Z" fill="#33241D" />
        <path d="M-14 -3 Q0 -18 14 -3 L14 -8 Q0 -20 -14 -8Z" fill="#2E8BA0" />
        <circle cx="-4" cy="0" r="1.1" fill="#2B211D" />
        <circle cx="4" cy="0" r="1.1" fill="#2B211D" />
        <path d="M-3 5 Q0 7.5 3 5" stroke="#6B3B29" strokeWidth="1.1" fill="none" strokeLinecap="round" />
      </g>
      {/* bras + outil */}
      <path d="M-16 40 Q-28 58 -14 70" stroke={STAFF_SKIN} strokeWidth="6" fill="none" strokeLinecap="round" />
      <path d="M16 40 Q28 56 18 68" stroke={STAFF_SKIN} strokeWidth="6" fill="none" strokeLinecap="round" />
      {tool === 'clipboard' && (
        <g transform="translate(-16 66) rotate(-8)">
          <rect x="-11" y="-14" width="22" height="28" rx="2" fill="#F7FAFB" stroke="#9DBBD3" />
          <rect x="-7" y="-17" width="14" height="5" rx="1.5" fill="#1E7A93" />
          <path d="M-7 -6 H7 M-7 0 H7 M-7 6 H4" stroke="#B9C9D6" strokeWidth="1.5" />
        </g>
      )}
      {tool === 'probe' && (
        <g transform="translate(-16 66) rotate(-24)">
          <rect x="-3" y="-4" width="7" height="20" rx="3" fill="#DCE9EE" stroke="#7FAFC0" />
          <rect x="-4" y="-8" width="9" height="6" rx="2" fill="#1E7A93" />
        </g>
      )}
      {tool === 'syringe' && (
        <g transform="translate(-16 66) rotate(-30)">
          <rect x="-2" y="-2" width="3" height="22" fill="#E8F1F5" stroke="#7FAFC0" />
          <path d="M-1 -2 L-1 -8 L1 -8 L1 -2Z" fill="#7FAFC0" />
          <rect x="-5" y="16" width="9" height="2.5" fill="#7FAFC0" />
        </g>
      )}
    </g>
  )
}

/** Bébé ; `months` fait varier taille et posture (0 = nouveau-né, 18 mois = debout). */
export function Baby({
  x = 0,
  y = 0,
  months = 0,
}: {
  x?: number
  y?: number
  months?: number
}) {
  const growth = Math.min(Math.max(months, 0), 18)
  const scale = 0.5 + (growth / 18) * 0.6
  const standing = growth >= 12
  const sitting = growth >= 5 && !standing
  return (
    <g transform={`translate(${x} ${y})`}>
    <motion.g animate={{ scale }} transition={{ type: 'spring', stiffness: 50, damping: 14 }} style={{ transformOrigin: '0px 0px' }}>
      {standing ? (
        <>
          <path d="M-6 26 L-7 46 L-2 46 L-1 28Z" fill={BABY_CLOTH} />
          <path d="M2 28 L4 46 L9 46 L7 26Z" fill={BABY_CLOTH} />
          <ellipse cx="0" cy="14" rx="12" ry="14" fill={BABY_CLOTH} />
          <path d="M-11 10 Q-20 20 -16 30" stroke={BABY_SKIN} strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d="M11 10 Q20 20 16 30" stroke={BABY_SKIN} strokeWidth="5" fill="none" strokeLinecap="round" />
        </>
      ) : sitting ? (
        <>
          <path d="M-12 30 Q-22 34 -18 42 L-4 38Z" fill={BABY_CLOTH} />
          <path d="M12 30 Q22 34 18 42 L4 38Z" fill={BABY_CLOTH} />
          <ellipse cx="0" cy="20" rx="13" ry="14" fill={BABY_CLOTH} />
        </>
      ) : (
        <>
          <path d="M-12 20 Q-24 26 -20 34 L-4 30Z" fill={BABY_CLOTH} />
          <path d="M12 20 Q24 26 20 34 L4 30Z" fill={BABY_CLOTH} />
          <ellipse cx="0" cy="16" rx="14" ry="11" fill={BABY_CLOTH} />
        </>
      )}
      {/* tête et cheveux */}
      <circle cx="0" cy={sitting || standing ? -2 : -2} r="10" fill={BABY_SKIN} />
      <path d="M-9 -6 Q-6 -14 0 -13 Q7 -14 9 -6 Q4 -10 0 -9 Q-4 -10 -9 -6Z" fill="#5A3A2A" />
      <circle cx="-3.5" cy="-2" r="1" fill="#33241D" />
      <circle cx="3.5" cy="-2" r="1" fill="#33241D" />
      <path d="M-2.5 3 Q0 5.5 2.5 3" stroke="#B06A5A" strokeWidth="1" fill="none" strokeLinecap="round" />
      <circle cx="-6.5" cy="1.5" r="2" fill="#E99292" opacity="0.4" />
      <circle cx="6.5" cy="1.5" r="2" fill="#E99292" opacity="0.4" />
      {/* couche / fromage */}
      <rect x="-11" y={sitting ? 31 : standing ? 25 : 24} width="22" height="7" rx="3" fill="#F7FAFB" />
    </motion.g>
    </g>
  )
}

function HeartLine({ color = '#25D366' }: { color?: string }) {
  return (
    <motion.path
      d="M0 16 H16 L21 16 L25 6 L30 26 L35 12 L39 16 H56"
      stroke={color}
      strokeWidth="1.8"
      fill="none"
      strokeLinecap="round"
      initial={{ pathLength: 0, opacity: 0.4 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={{ duration: 1.6, repeat: Infinity, repeatType: 'loop', ease: 'linear' }}
    />
  )
}

function Monitor({ x, y, label }: { x: number; y: number; label?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="0" y="0" width="94" height="72" rx="4" fill="#102237" />
      <rect x="6" y="6" width="82" height="52" rx="2" fill="#0C2A26" />
      <g transform="translate(10 18)"><HeartLine /></g>
      <g transform="translate(10 42)"><HeartLine color="#59C3D9" /></g>
      <rect x="28" y="62" width="38" height="4" rx="2" fill="#2C4A60" />
      {label && <text x="47" y="86" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="9" fill="#35506B" fontWeight="bold">{label}</text>}
    </g>
  )
}

function HomeBackdrop({ weekLabel }: { weekLabel: string }) {
  return (
    <>
      <rect width="520" height="380" fill="#F6EFE6" />
      <rect y="286" width="520" height="94" fill="#E9DCCB" />
      <path d="M0 286 H520" stroke="#D8C8B4" strokeWidth="2" />
      {/* fenêtre */}
      <rect x="36" y="34" width="116" height="126" rx="3" fill="#DCEAF1" stroke="#B7C9D4" strokeWidth="4" />
      <rect x="40" y="38" width="108" height="118" fill="#CDE7F2" />
      <circle cx="122" cy="64" r="14" fill="#F5D484" />
      <path d="M40 132 Q70 104 100 132 Q124 112 148 134 V156 H40Z" fill="#A8C8A0" />
      <path d="M94 40 V156 M40 98 H148" stroke="#F7FAFB" strokeWidth="3" />
      {/* calendrier mural */}
      <g transform="translate(212 30)">
        <rect x="0" y="0" width="78" height="72" rx="2" fill="#F7FAFB" stroke="#C9D6DE" strokeWidth="2" />
        <rect x="0" y="0" width="78" height="18" fill="#1E7A93" />
        <text x="39" y="13" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="10" fill="white" fontWeight="bold">{weekLabel}</text>
        {[0, 1, 2].map((r) => [0, 1, 2, 3, 4].map((c) => (
          <rect key={`${r}-${c}`} x={6 + c * 13.5} y={24 + r * 15} width="10" height="11" rx="1" fill={r === 0 && c === 2 ? '#DCF3E6' : '#EDF2F5'} stroke="#D6E0E7" />
        )))}
      </g>
      {/* plante */}
      <g transform="translate(452 232)">
        <path d="M0 46 L-4 8 H16 L12 46Z" fill="#C78462" />
        <path d="M6 10 Q-18 -10 -22 16 Q-4 20 6 10Z" fill="#4E9A6B" />
        <path d="M6 10 Q28 -14 34 12 Q16 22 6 10Z" fill="#3F8059" />
        <path d="M6 8 Q4 -22 20 -26 Q18 -4 6 8Z" fill="#5CAD78" />
      </g>
      {/* tapis + fauteuil */}
      <ellipse cx="262" cy="340" rx="148" ry="18" fill="#DFD0BE" opacity="0.7" />
      <g transform="translate(360 222)">
        <rect x="0" y="20" width="86" height="56" rx="12" fill="#CBD9D6" />
        <rect x="8" y="0" width="70" height="34" rx="12" fill="#B9CFCB" />
        <rect x="-6" y="26" width="16" height="42" rx="7" fill="#AFC7C3" />
        <rect x="76" y="26" width="16" height="42" rx="7" fill="#AFC7C3" />
      </g>
    </>
  )
}

function ClinicBackdrop({ probe }: { probe: boolean }) {
  return (
    <>
      <rect width="520" height="380" fill="#E9F2F5" />
      <rect y="292" width="520" height="88" fill="#D8E6EB" />
      <path d="M0 292 H520" stroke="#C6D8E0" strokeWidth="2" />
      {/* affiche anatomique */}
      <g transform="translate(38 34)">
        <rect x="0" y="0" width="66" height="84" rx="2" fill="#F7FAFB" stroke="#BDD2DC" strokeWidth="2" />
        <path d="M33 18 Q20 26 22 44 Q24 60 33 64 Q42 60 44 44 Q46 26 33 18Z" fill="#E6C9D6" stroke="#C99AAC" />
        <circle cx="33" cy="42" r="5" fill="#C98A9F" />
        <text x="33" y="76" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="7" fill="#6B8199">OMS · 8 CPN</text>
      </g>
      {/* étagère */}
      <g transform="translate(430 78)">
        <rect x="0" y="0" width="76" height="6" fill="#B7C9D4" />
        <rect x="0" y="52" width="76" height="6" fill="#B7C9D4" />
        <rect x="6" y="-26" width="12" height="26" fill="#DCE7EE" />
        <rect x="20" y="-22" width="12" height="22" fill="#EBD9D9" />
        <rect x="34" y="-28" width="12" height="28" fill="#D7E8E4" />
        <rect x="10" y="26" width="14" height="26" fill="#E7DCCF" />
        <rect x="28" y="30" width="14" height="22" fill="#DCE7EE" />
      </g>
      {/* table d'examen */}
      <g transform="translate(122 238)">
        <rect x="-6" y="0" width="216" height="14" rx="4" fill="#E8F1F5" stroke="#9FBCC9" />
        <rect x="4" y="14" width="196" height="7" rx="2" fill="#CBDCE4" />
        <rect x="6" y="21" width="7" height="52" fill="#9FBCC9" />
        <rect x="192" y="21" width="7" height="52" fill="#9FBCC9" />
        <rect x="150" y="0" width="54" height="10" rx="3" fill="#F7FAFB" stroke="#BDD2DC" />
      </g>
      {probe && <Monitor x={352} y={116} label="BCF · 142 bpm" />}
    </>
  )
}

function DeliveryBackdrop() {
  return (
    <>
      <rect width="520" height="380" fill="#E7F0F3" />
      <rect y="296" width="520" height="84" fill="#D5E4E9" />
      <path d="M0 296 H520" stroke="#C2D6DE" strokeWidth="2" />
      {/* rideaux */}
      <rect x="0" y="0" width="60" height="300" fill="#D6E6EB" />
      <path d="M8 0 V300 M22 0 V300 M36 0 V300 M50 0 V300" stroke="#C4D9E0" strokeWidth="2" />
      <rect x="466" y="0" width="54" height="300" fill="#D6E6EB" />
      {/* lampe chirurgicale */}
      <g transform="translate(258 8)">
        <rect x="-3" y="0" width="6" height="46" fill="#9FBCC9" />
        <ellipse cx="0" cy="52" rx="34" ry="12" fill="#E8F1F5" stroke="#9FBCC9" strokeWidth="2" />
        <ellipse cx="0" cy="55" rx="24" ry="6" fill="#F7FAFB" />
      </g>
      {/* lit d'accouchement */}
      <g transform="translate(96 244)">
        <rect x="0" y="0" width="250" height="20" rx="5" fill="#EAF2F5" stroke="#9FBCC9" />
        <rect x="8" y="20" width="234" height="10" rx="3" fill="#CBDCE4" />
        <rect x="14" y="30" width="8" height="46" fill="#9FBCC9" />
        <rect x="228" y="30" width="8" height="46" fill="#9FBCC9" />
        <rect x="196" y="-16" width="46" height="16" rx="5" fill="#DCE9EE" stroke="#9FBCC9" />
      </g>
      <Monitor x={372} y={112} label="Apgar 8 · 9 · 10" />
    </>
  )
}

function VaccineBackdrop() {
  return (
    <>
      <rect width="520" height="380" fill="#EAF5EF" />
      <rect y="292" width="520" height="88" fill="#DBEBE1" />
      <path d="M0 292 H520" stroke="#C8DFD0" strokeWidth="2" />
      {/* affiche PEV */}
      <g transform="translate(34 32)">
        <rect x="0" y="0" width="74" height="98" rx="3" fill="#F7FAFB" stroke="#B9D6C5" strokeWidth="2" />
        <rect x="0" y="0" width="74" height="20" fill="#1E7A93" />
        <text x="37" y="14" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="11" fill="white" fontWeight="bold">PEV</text>
        <path d="M37 30 L37 60 M25 44 H49" stroke="#25D366" strokeWidth="6" strokeLinecap="round" />
        <text x="37" y="80" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="8" fill="#35506B">21 doses</text>
        <text x="37" y="91" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="7" fill="#6B8199">0 → 18 mois</text>
      </g>
      {/* réfrigérateur à vaccins */}
      <g transform="translate(414 104)">
        <rect x="0" y="0" width="82" height="190" rx="5" fill="#F7FAFB" stroke="#AFC9BC" strokeWidth="2" />
        <rect x="0" y="0" width="82" height="26" fill="#DCEBE2" />
        <path d="M8 40 V178" stroke="#D8E7DE" strokeWidth="2" />
        <rect x="14" y="44" width="56" height="28" rx="2" fill="#E4F1EA" stroke="#BFD9CA" />
        <rect x="14" y="80" width="56" height="28" rx="2" fill="#E4F1EA" stroke="#BFD9CA" />
        <rect x="14" y="116" width="56" height="28" rx="2" fill="#E4F1EA" stroke="#BFD9CA" />
        <text x="41" y="18" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="9" fill="#1E7A93" fontWeight="bold">VACCINS</text>
      </g>
      {/* table de vaccination */}
      <g transform="translate(118 250)">
        <rect x="-8" y="0" width="228" height="16" rx="4" fill="#F7FAFB" stroke="#AFC9BC" />
        <rect x="0" y="16" width="212" height="8" rx="2" fill="#D6E7DC" />
        <rect x="8" y="24" width="8" height="48" fill="#AFC9BC" />
        <rect x="196" y="24" width="8" height="48" fill="#AFC9BC" />
        {/* plateau de flacons */}
        <g transform="translate(126 -12)">
          <rect x="0" y="0" width="54" height="12" rx="2" fill="#E4EDEF" stroke="#9FBCC9" />
          <rect x="5" y="-12" width="8" height="12" rx="2" fill="#CFE3EA" stroke="#7FAFC0" />
          <rect x="18" y="-12" width="8" height="12" rx="2" fill="#CFE3EA" stroke="#7FAFC0" />
          <rect x="31" y="-12" width="8" height="12" rx="2" fill="#CFE3EA" stroke="#7FAFC0" />
          <rect x="44" y="-12" width="8" height="12" rx="2" fill="#CFE3EA" stroke="#7FAFC0" />
        </g>
      </g>
    </>
  )
}

export default function SceneArt({
  scene,
  week,
  babyMonths,
  weekLabel,
  withMidwife = false,
}: {
  scene: SceneKind
  week: number
  babyMonths: number
  weekLabel: string
  withMidwife?: boolean
}) {
  const belly = scene === 'delivery' ? 1 : Math.min(week / 40, 1)
  return (
    <svg viewBox="0 0 520 380" className="h-full w-full" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Scène de suivi de maternité">
      <defs>
        <linearGradient id="softLight" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <AnimatedBackdrop scene={scene} weekLabel={weekLabel} />
      <motion.g
        key={scene}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        {scene === 'home' && (
          <>
            <PregnantWoman x={196} y={138} scale={1.12} belly={belly} phone />
            {babyMonths > 0 && (
              <>
                {/* Berceau : le bébé reste visible et grandit pendant les visites à domicile. */}
                <g transform="translate(250 238)">
                  <path d="M-34 6 Q0 -12 34 6 L30 30 Q0 40 -30 30Z" fill="#F7FAFB" stroke="#B9C9D6" strokeWidth="2" />
                  <path d="M-30 30 L-34 48 M30 30 L34 48" stroke="#9DBBD3" strokeWidth="3" />
                  <path d="M-34 6 Q0 -12 34 6" fill="none" stroke="#9DBBD3" strokeWidth="2" />
                </g>
                <g transform="translate(250 226)"><Baby months={babyMonths} /></g>
              </>
            )}
            {withMidwife && <Midwife x={318} y={136} scale={0.78} tool="clipboard" />}
          </>
        )}
        {scene === 'clinic' && (
          <>
            <PregnantWoman x={186} y={142} scale={0.92} belly={belly} seated />
            <Midwife x={330} y={124} scale={0.92} tool={week >= 12 ? 'probe' : 'clipboard'} />
          </>
        )}
        {scene === 'delivery' && (
          <>
            <g transform="translate(118 188)">
              <path d="M0 44 Q10 8 44 8 Q78 8 90 44 L92 56 H-2Z" fill="#DCE9EE" />
              <PregnantWoman x={46} y={-4} scale={0.86} belly={1} seated />
            </g>
            <Midwife x={318} y={116} scale={0.94} tool="clipboard" />
            <g transform="translate(340 198)"><Baby months={0} /></g>
          </>
        )}
        {scene === 'vaccine' && (
          <>
            <Midwife x={312} y={126} scale={0.96} tool="syringe" />
            <g transform="translate(184 226)"><Baby months={babyMonths} /></g>
          </>
        )}
      </motion.g>
      <rect width="520" height="380" fill="url(#softLight)" pointerEvents="none" />
    </svg>
  )
}

function AnimatedBackdrop({ scene, weekLabel }: { scene: SceneKind; weekLabel: string }) {
  return (
    <motion.g key={`bg-${scene}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }}>
      {scene === 'home' && <HomeBackdrop weekLabel={weekLabel} />}
      {scene === 'clinic' && <ClinicBackdrop probe={true} />}
      {scene === 'delivery' && <DeliveryBackdrop />}
      {scene === 'vaccine' && <VaccineBackdrop />}
    </motion.g>
  )
}
