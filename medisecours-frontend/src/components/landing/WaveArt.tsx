/**
 * Panneau décoratif médical — « Swoosh MediSecours » :
 * grand balayage curviligne concentrique, façon page d'accueil Stripe
 * (arabesses satinées du bord supérieur jusqu'au coin inférieur droit),
 * retracé avec la palette multicolore du logo MediSecours
 * (turquoise clair → teal #3085A2 → navy #1A3958 → corail #E33745 →
 * rose saumon). La composition reste épurée : rubans satinés, reflets
 * sur les arêtes et tracé ECG animé le long de l'arabesque.
 *
 * Rendu uniquement sur desktop xl — masqué sur tablette et mobile.
 * Animation CSS douce (OFF sous prefers-reduced-motion).
 */

type Pt = { x: number; y: number }
const pt = (x: number, y: number): Pt => ({ x, y })

/* Spline « colonne vertébrale » du balayage : entre par le bord supérieur,
   au plus près du texte à gauche, ressort par le bord droit / le coin
   inférieur droit (arabesque convexe vers le bas-gauche). */
const P0 = pt(-46, -110)
const P1 = pt(74, 124)
const P2 = pt(202, 420)
const P3 = pt(531, 852)

const add = (a: Pt, b: Pt): Pt => pt(a.x + b.x, a.y + b.y)
const mul = (a: Pt, k: number): Pt => pt(a.x * k, a.y * k)

const shifted = (t: Pt): [Pt, Pt, Pt, Pt] => [add(P0, t), add(P1, t), add(P2, t), add(P3, t)]
const spineD = (t: Pt): string => {
  const [a, b, c, d] = shifted(t)
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} C ${b.x.toFixed(1)} ${b.y.toFixed(1)}, ${c.x.toFixed(1)} ${c.y.toFixed(1)}, ${d.x.toFixed(1)} ${d.y.toFixed(1)}`
}
/** Ruban fermé entre les splines traduites par `a` et `b`. */
const bandD = (a: Pt, b: Pt): string => {
  const [a0, a1, a2, a3] = shifted(a)
  const [b0, b1, b2, b3] = shifted(b)
  return [
    `M ${a0.x.toFixed(1)} ${a0.y.toFixed(1)}`,
    `C ${a1.x.toFixed(1)} ${a1.y.toFixed(1)}, ${a2.x.toFixed(1)} ${a2.y.toFixed(1)}, ${a3.x.toFixed(1)} ${a3.y.toFixed(1)}`,
    `L ${b3.x.toFixed(1)} ${b3.y.toFixed(1)}`,
    `C ${b2.x.toFixed(1)} ${b2.y.toFixed(1)}, ${b1.x.toFixed(1)} ${b1.y.toFixed(1)}, ${b0.x.toFixed(1)} ${b0.y.toFixed(1)}`,
    'Z',
  ].join(' ')
}
const STEP = pt(108, 98)
const stepAt = (i: number): Pt => mul(STEP, i)
const SILHOUETTE_D = `${spineD(stepAt(0))} L ${(P3.x + 170).toFixed(1)} ${(P3.y + 260).toFixed(1)} L ${(P3.x + 170).toFixed(1)} -160 Z`
const ECG_D = spineD(stepAt(3.35))

const BANDS: Array<{ d: string; fill: string }> = [
  { d: bandD(stepAt(0), stepAt(1)), fill: 'url(#msW-aqua)' },
  { d: bandD(stepAt(1), stepAt(2)), fill: 'url(#msW-teal)' },
  { d: bandD(stepAt(2), stepAt(3)), fill: 'url(#msW-navy)' },
  { d: bandD(stepAt(3), stepAt(4)), fill: 'url(#msW-salmon)' },
  { d: bandD(stepAt(4), stepAt(5)), fill: 'url(#msW-coral)' },
  { d: bandD(stepAt(5), stepAt(6)), fill: 'url(#msW-rose)' },
]
const GLEAM_TEAL = spineD(stepAt(2))
const GLEAM_CORAL = spineD(stepAt(4))

export default function WaveArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 560 940"
      preserveAspectRatio="xMaxYMin slice"
      aria-hidden="true"
      className={`ms-wave-drift ${className ?? ''}`}
    >
      <defs>
        {/* Dégradés satinés — palette multicolore du logo */}
        <linearGradient id="msW-aqua" x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#B4E9EF" />
          <stop offset="0.38" stopColor="#5FBCCC" />
          <stop offset="0.78" stopColor="#3085A2" />
          <stop offset="1" stopColor="#25617C" />
        </linearGradient>
        <linearGradient id="msW-teal" x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#3E91AC" />
          <stop offset="0.42" stopColor="#2B6E88" />
          <stop offset="0.82" stopColor="#1D4557" />
          <stop offset="1" stopColor="#122A3C" />
        </linearGradient>
        <linearGradient id="msW-navy" x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#2A4E6F" />
          <stop offset="0.45" stopColor="#1A3958" />
          <stop offset="1" stopColor="#0D1F30" />
        </linearGradient>
        <linearGradient id="msW-salmon" x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#FFA08E" />
          <stop offset="0.32" stopColor="#F56A6B" />
          <stop offset="0.72" stopColor="#E33745" />
          <stop offset="1" stopColor="#B92C3D" />
        </linearGradient>
        <linearGradient id="msW-coral" x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#F2564F" />
          <stop offset="0.34" stopColor="#E33745" />
          <stop offset="0.78" stopColor="#C42B3E" />
          <stop offset="1" stopColor="#8F1F31" />
        </linearGradient>
        <linearGradient id="msW-rose" x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#FFC6BD" />
          <stop offset="0.36" stopColor="#F49B93" />
          <stop offset="0.76" stopColor="#DE6E78" />
          <stop offset="1" stopColor="#A8435A" />
        </linearGradient>

        {/* Reflets satinés sur les arêtes */}
        <linearGradient id="msW-gleamTeal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#E8FEFF" stopOpacity="0" />
          <stop offset="0.18" stopColor="#E8FEFF" stopOpacity="0.9" />
          <stop offset="0.55" stopColor="#E8FEFF" stopOpacity="0.35" />
          <stop offset="0.9" stopColor="#E8FEFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="msW-gleamCoral" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFEDEB" stopOpacity="0" />
          <stop offset="0.18" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="0.55" stopColor="#FFD9D4" stopOpacity="0.4" />
          <stop offset="0.9" stopColor="#FFD9D4" stopOpacity="0" />
        </linearGradient>

        {/* Tracé ECG : corail lumineux */}
        <linearGradient id="msW-ecg" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#FFD3CE" stopOpacity="0" />
          <stop offset="0.14" stopColor="#FFD3CE" />
          <stop offset="0.5" stopColor="#FFFFFF" />
          <stop offset="0.86" stopColor="#FFD3CE" />
          <stop offset="1" stopColor="#FFD3CE" stopOpacity="0" />
        </linearGradient>

        <filter id="msW-soft" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      {/* ===== Base du swoosh : arabesque rose saumon (coin haut-droit) ===== */}
      <path d={SILHOUETTE_D} fill="url(#msW-rose)" />

      {/* ===== Rubans curvilignes concentriques (multicolore logo) ===== */}
      {BANDS.map((band, index) => (
        <path key={index} d={band.d} fill={band.fill} />
      ))}

      {/* Reflets satinés (halo doux + filet net) */}
      <path d={GLEAM_TEAL} fill="none" stroke="#BFF4FA" strokeWidth="9" strokeLinecap="round" opacity="0.28" filter="url(#msW-soft)" />
      <path d={GLEAM_TEAL} fill="none" stroke="url(#msW-gleamTeal)" strokeWidth="2.6" strokeLinecap="round" opacity="0.9" />
      <path d={GLEAM_CORAL} fill="none" stroke="#FFD9D2" strokeWidth="11" strokeLinecap="round" opacity="0.32" filter="url(#msW-soft)" />
      <path d={GLEAM_CORAL} fill="none" stroke="url(#msW-gleamCoral)" strokeWidth="2.8" strokeLinecap="round" opacity="0.95" />

      {/* ===== Tracé ECG qui pulse le long de l'arabesque ===== */}
      <path
        d={ECG_D}
        fill="none"
        stroke="url(#msW-ecg)"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeDasharray="90 340"
        className="ms-ecg-trace"
        opacity="0.95"
      />
    </svg>
  )
}
