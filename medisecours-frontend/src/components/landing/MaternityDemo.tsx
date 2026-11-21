'use client'

import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  Baby,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  HeartPulse,
  Home,
  MousePointer2,
  Ruler,
  Stethoscope,
  Syringe,
  Thermometer,
  TrendingUp,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import SceneArt, { type SceneKind } from './MaternityArt'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string; place: string; role: string }
type Extra = { scene: SceneKind; week: number; baby: number; cursor: { x: string; y: string } | null }

/* Le même fil se déroule dans le temps : domicile → cabinet → salle de
 * naissance → salle de vaccination. Chaque phase montre la vue réelle de
 * l'application, du côté de la patiente ou de la sage-femme. */
const EXTRAS: Extra[] = [
  { scene: 'home', week: 6, baby: 0, cursor: { x: '64%', y: '30%' } },
  { scene: 'clinic', week: 8, baby: 0, cursor: { x: '62%', y: '44%' } },
  { scene: 'clinic', week: 12, baby: 0, cursor: { x: '54%', y: '58%' } },
  { scene: 'home', week: 20, baby: 0, cursor: { x: '48%', y: '34%' } },
  { scene: 'clinic', week: 26, baby: 0, cursor: { x: '58%', y: '62%' } },
  { scene: 'home', week: 34, baby: 0, cursor: { x: '54%', y: '48%' } },
  { scene: 'home', week: 40, baby: 0, cursor: { x: '50%', y: '32%' } },
  { scene: 'delivery', week: 40, baby: 0, cursor: { x: '66%', y: '54%' } },
  { scene: 'vaccine', week: 0, baby: 0, cursor: { x: '60%', y: '68%' } },
  { scene: 'home', week: 0, baby: 0.3, cursor: { x: '56%', y: '46%' } },
  { scene: 'home', week: 0, baby: 1.5, cursor: { x: '52%', y: '52%' } },
  { scene: 'vaccine', week: 0, baby: 3.5, cursor: { x: '62%', y: '64%' } },
  { scene: 'home', week: 0, baby: 6, cursor: { x: '58%', y: '58%' } },
  { scene: 'vaccine', week: 0, baby: 18, cursor: null },
]

function Cursor({ x, y }: { x: string; y: string }) {
  return (
    <motion.div className="pointer-events-none absolute z-30" initial={false} animate={{ left: x, top: y }} transition={{ type: 'spring', stiffness: 110, damping: 18 }}>
      <MousePointer2 className="h-4 w-4 -rotate-12 fill-white text-[#102237] drop-shadow" aria-hidden="true" />
    </motion.div>
  )
}

function MiniIcon({ children, tone = 'teal' }: { children: React.ReactNode; tone?: 'teal' | 'mint' | 'amber' }) {
  const bg = tone === 'mint' ? 'bg-emerald-100 text-emerald-700' : tone === 'amber' ? 'bg-amber-100 text-amber-700' : 'bg-[#E7F2F5] text-[#1E7A93]'
  return <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded ${bg}`}>{children}</span>
}

function Field({ label, value, icon, warn }: { label: string; value: string; icon?: React.ReactNode; warn?: boolean }) {
  return (
    <div className="flex items-center gap-1.5 border border-[#E6EDF1] bg-white px-2 py-1.5">
      {icon && <MiniIcon tone={warn ? 'amber' : 'teal'}>{icon}</MiniIcon>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[6.5px] font-semibold uppercase tracking-wide text-[#8AA0B4]">{label}</span>
        <span className={`block truncate text-[8.5px] font-bold ${warn ? 'text-amber-700' : 'text-[#102237]'}`}>{value}</span>
      </span>
    </div>
  )
}

function Done({ label, done = true }: { label: string; done?: boolean }) {
  return (
    <div className="flex items-center gap-1.5 py-[3px]">
      <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-full ${done ? 'bg-emerald-500 text-white' : 'border border-[#CBD8E0] bg-white'}`}>
        {done && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
      </span>
      <span className={`text-[8px] ${done ? 'font-semibold text-[#35506B]' : 'text-[#8AA0B4]'}`}>{label}</span>
    </div>
  )
}

export default function MaternityDemo() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features.maternity'
  const raw = t(`${base}.steps`, { returnObjects: true })
  const steps = (Array.isArray(raw) ? raw : []) as Step[]
  const labels = steps.map((x) => x.label)
  const { step, selectStep, playing, toggle, replay } = useDemoPlayback(steps.length || 14)
  const s = (key: string) => t(`${base}.scene.${key}`)
  const extra = EXTRAS[Math.min(step, EXTRAS.length - 1)]
  const current = steps[Math.min(step, steps.length - 1)]
  const cursor = extra?.cursor
  // La sage-femme est présente dans la pièce quand c'est son intervention.
  const withMidwife = step === 9 || step === 12
  const phaseLabel = extra?.week
    ? `${extra.week} ${s('sa')}`
    : extra?.baby >= 18 ? `18 ${s('months')}`
      : extra?.baby >= 6 ? `6 ${s('months')}`
        : extra?.baby >= 3 ? `14 ${s('weeks')}`
          : extra?.baby >= 1 ? `6 ${s('weeks')}`
            : s('birth')

  return (
    <>
      <div className="relative flex h-[560px] flex-col overflow-hidden bg-[linear-gradient(160deg,#EEF5F3_0%,#F8F8F3_55%,#F6EFE6_100%)] px-2.5 pb-3 pt-3 sm:h-[600px] sm:px-4 sm:pb-4 sm:pt-4">
        {/* Décor : pleine largeur sur mobile, fond complet sur grand écran */}
        <div className="relative h-[180px] w-full shrink-0 overflow-hidden rounded bg-white/70 sm:absolute sm:inset-0 sm:h-full sm:rounded-none sm:bg-transparent">
          <SceneArt scene={extra.scene} week={extra.week} babyMonths={extra.baby} weekLabel={phaseLabel} withMidwife={withMidwife} />
        </div>

        {/* Ruban de phase */}
        <div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-1.5 sm:left-5 sm:top-5">
          <span className="flex items-center gap-1 rounded-full bg-[#102237]/90 px-2 py-1 text-[8px] font-bold text-white shadow">
            {extra.scene === 'home' ? <Home className="h-2.5 w-2.5" aria-hidden="true" /> : extra.scene === 'clinic' ? <Stethoscope className="h-2.5 w-2.5" aria-hidden="true" /> : extra.scene === 'delivery' ? <HeartPulse className="h-2.5 w-2.5" aria-hidden="true" /> : <Syringe className="h-2.5 w-2.5" aria-hidden="true" />}
            {current?.place}
          </span>
          <span className="rounded-full bg-white/85 px-2 py-1 text-[8px] font-bold text-[#1E7A93] shadow">{current?.role}</span>
        </div>

        {/* Écran de l'application : dessous sur mobile, flottant à droite sur desktop */}
        <div className="relative z-10 mx-1 -mt-5 sm:absolute sm:right-4 sm:top-10 sm:mx-0 sm:mt-0 sm:w-[252px]">
          <div className="relative overflow-hidden rounded-[16px] border-[5px] border-[#102237] bg-white shadow-[0_24px_60px_-28px_rgba(16,34,55,0.7)]">
            <div className="flex items-center justify-between bg-white px-2.5 pb-1 pt-1.5 text-[7px] font-bold text-[#102237]">
              <span>09:00</span>
              <span className="flex items-center gap-0.5"><span className="h-1.5 w-2.5 rounded-sm bg-[#102237]" /><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /></span>
            </div>
            <div className="flex items-center gap-1.5 border-b border-[#EAF0F3] bg-[#F7FAFB] px-2.5 py-1.5">
              <Image src="/brand/medisecours-logo.png" width={54} height={19} alt="MediSecours+" />
              <span className="ml-auto text-[7px] font-semibold text-[#6B8199]">Maternité</span>
            </div>

            <div className="relative h-[318px] overflow-hidden bg-[#F4F8FA]">
              <AnimatePresence mode="wait">
                <motion.div
                  key={step}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.32 }}
                  className="h-full overflow-y-auto px-2 py-2"
                >
                  {step === 0 && (
                    <>
                      <p className="text-[9px] font-bold text-[#102237]">{s('myPregnancy')}</p>
                      <p className="mt-1 text-[7.5px] leading-3 text-[#6B8199]">{s('declareIntro')}</p>
                      <div className="mt-2 border border-[#E4EAF0] bg-white p-2">
                        <p className="text-[7px] font-bold uppercase tracking-wide text-[#8AA0B4]">{s('ddr')}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-[#102237]"><CalendarDays className="h-3 w-3 text-[#1E7A93]" aria-hidden="true" />14 janv. 2026</p>
                        <div className="my-1.5 flex justify-center"><span className="text-[10px] text-[#1E7A93]">↓</span></div>
                        <p className="text-[7px] font-bold uppercase tracking-wide text-[#8AA0B4]">{s('dpa')}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[12px] font-extrabold text-[#1E7A93]"><Baby className="h-3.5 w-3.5" aria-hidden="true" />21 oct. 2026</p>
                        <p className="mt-1 text-[7px] font-semibold text-emerald-700">✓ {s('dpaCalc')}</p>
                      </div>
                      <p className="mt-2 flex items-center justify-center gap-1 rounded bg-[#102237] py-1.5 text-[8px] font-bold text-white"><Check className="h-3 w-3" aria-hidden="true" />{s('saveDeclaration')}</p>
                    </>
                  )}

                  {step === 1 && (
                    <>
                      <p className="text-[9px] font-bold text-[#102237]">{s('openTracking')}</p>
                      <div className="mt-2 flex items-center gap-2 border border-[#E4EAF0] bg-white p-2">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E7F2F5] text-[10px] font-bold text-[#1E7A93]">MT</span>
                        <span><span className="block text-[9px] font-bold text-[#102237]">Marie Tegou</span><span className="block text-[7px] text-[#8AA0B4]">29 ans · D-2048</span></span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                        <Field label={s('parity')} value="0" />
                        <Field label={s('risk')} value={s('riskNone')} icon={<CheckCircle2 className="h-3 w-3" aria-hidden="true" />} />
                      </div>
                      <p className="mt-2 text-[7px] font-bold uppercase tracking-wide text-[#8AA0B4]">{s('history')}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <span className="rounded-full bg-[#EDF4F6] px-1.5 py-0.5 text-[7px] font-semibold text-[#1E7A93]">{s('primiparous')}</span>
                        <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[7px] font-semibold text-emerald-700">{s('noHistory')}</span>
                      </div>
                      <p className="mt-2 flex items-center justify-center gap-1 rounded bg-[#1E7A93] py-1.5 text-[8px] font-bold text-white"><ClipboardList className="h-3 w-3" aria-hidden="true" />{s('createTracking')}</p>
                    </>
                  )}

                  {step === 2 && (
                    <>
                      <p className="flex items-center gap-1 text-[9px] font-bold text-[#102237]"><Stethoscope className="h-3 w-3 text-[#1E7A93]" aria-hidden="true" />{s('anc')} n°1 · 12 SA</p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <Field label={s('weight')} value="58 kg" icon={<TrendingUp className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('bp')} value="110 / 70" icon={<Activity className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('hu')} value="12 cm" icon={<Ruler className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('bcf')} value="142 bpm" icon={<HeartPulse className="h-3 w-3" aria-hidden="true" />} />
                      </div>
                      <div className="mt-1.5 border border-[#E4EAF0] bg-white p-2">
                        <Done label={`${s('movements')} : ${s('present')}`} />
                        <Done label={`${s('vat')} : VAT 1`} />
                        <Done label={`${s('sp')} : ${s('sp0')}`} />
                        <Done label={`${s('iron')} : ${s('taken')}`} />
                      </div>
                      <p className="mt-1.5 flex items-center gap-1 text-[7px] font-bold text-emerald-700"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />{s('noAlert')}</p>
                      <p className="mt-1 rounded bg-[#EDF4F6] px-2 py-1 text-[7.5px] font-semibold text-[#1E7A93]">{s('nextVisit')} : 20 SA</p>
                    </>
                  )}

                  {step === 3 && (
                    <>
                      <p className="text-[9px] font-bold text-[#102237]">{s('ancCalendar')}</p>
                      <p className="text-[7.5px] text-[#6B8199]">{s('oms8')}</p>
                      <div className="mt-2 border border-[#E4EAF0] bg-white px-2 py-1.5">
                        {[12, 20, 26, 30, 34, 36, 38, 40].map((sa, i) => (
                          <div key={sa} className="flex items-center gap-2 border-b border-[#F0F4F6] py-[5px] last:border-0">
                            <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[7px] font-bold ${i < 1 ? 'bg-emerald-500 text-white' : i === 1 ? 'bg-[#1E7A93] text-white' : 'bg-[#EDF2F5] text-[#8AA0B4]'}`}>{i < 1 ? <Check className="h-2.5 w-2.5" aria-hidden="true" /> : i + 1}</span>
                            <span className={`text-[8px] font-semibold ${i === 1 ? 'text-[#1E7A93]' : 'text-[#35506B]'}`}>{s('contact')} n°{i + 1}</span>
                            <span className="ml-auto text-[7.5px] font-bold text-[#6B8199]">{sa} {s('sa')}</span>
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 flex items-center gap-1 rounded bg-[#EDF4F6] px-2 py-1.5 text-[7.5px] font-semibold text-[#1E7A93]"><BellRing className="h-3 w-3" aria-hidden="true" />{s('reminders')}</p>
                    </>
                  )}

                  {step === 4 && (
                    <>
                      <p className="flex items-center gap-1 text-[9px] font-bold text-[#102237]"><Stethoscope className="h-3 w-3 text-[#1E7A93]" aria-hidden="true" />{s('anc')} n°3 · 26 SA</p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <Field label={s('weight')} value="64 kg" icon={<TrendingUp className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('bp')} value="138 / 88" icon={<Activity className="h-3 w-3" aria-hidden="true" />} warn />
                        <Field label={s('hu')} value="26 cm" icon={<Ruler className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('bcf')} value="146 bpm" icon={<HeartPulse className="h-3 w-3" aria-hidden="true" />} />
                      </div>
                      <div className="mt-1.5 border border-amber-200 bg-amber-50 p-2">
                        <p className="flex items-center gap-1 text-[7.5px] font-bold text-amber-800"><Activity className="h-3 w-3" aria-hidden="true" />{s('bpLimit')}</p>
                        <p className="mt-0.5 text-[7px] leading-3 text-amber-700">{s('watch')}</p>
                      </div>
                      <div className="mt-1.5 border border-[#E4EAF0] bg-white p-2">
                        <Done label={`${s('vat')} : VAT 2`} />
                        <Done label={`${s('sp')} : ${s('sp2')}`} />
                        <Done label={`${s('iron')} : ${s('taken')}`} />
                      </div>
                    </>
                  )}

                  {step === 5 && (
                    <>
                      <p className="text-[9px] font-bold text-[#102237]">{s('thirdTrim')} · 34 SA</p>
                      <p className="mt-1 text-[7.5px] leading-3 text-[#6B8199]">{s('thirdIntro')}</p>
                      <div className="mt-2 space-y-1">
                        {[34, 36, 38, 40].map((sa, i) => (
                          <div key={sa} className="flex items-center gap-2 border border-[#E4EAF0] bg-white px-2 py-1.5">
                            <span className={`h-2 w-2 rounded-full ${i === 0 ? 'bg-emerald-500' : 'bg-[#CBD8E0]'}`} aria-hidden="true" />
                            <span className="text-[8px] font-semibold text-[#35506B]">{s('contact')} n°{i + 5}</span>
                            <span className="ml-auto text-[7.5px] font-bold text-[#6B8199]">{sa} {s('sa')}</span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-2 flex items-center gap-1 rounded bg-[#E7F2F5] px-2 py-1.5 text-[7.5px] font-bold text-[#1E7A93]"><BellRing className="h-3 w-3" aria-hidden="true" />{s('dpaIn')} : 42 {s('days')}</div>
                    </>
                  )}

                  {step === 6 && (
                    <>
                      <p className="text-[9px] font-bold text-[#102237]">{s('dpaTitle')}</p>
                      <div className="mt-2 border border-[#E4EAF0] bg-white p-3 text-center">
                        <CalendarDays className="mx-auto h-7 w-7 text-[#1E7A93]" aria-hidden="true" />
                        <p className="mt-1 text-[15px] font-extrabold text-[#102237]">21 oct. 2026</p>
                        <p className="text-[7.5px] font-semibold text-[#6B8199]">40 {s('sa')} · {s('dpaTitle')}</p>
                      </div>
                      <p className="mt-2 text-[7px] font-bold uppercase tracking-wide text-[#8AA0B4]">{s('prepare')}</p>
                      <div className="mt-1 border border-[#E4EAF0] bg-white px-2 py-1">
                        <Done label={s('bag')} />
                        <Done label={s('notebook')} />
                        <Done label={s('fatherDocs')} done={false} />
                      </div>
                    </>
                  )}

                  {step === 7 && (
                    <>
                      <p className="flex items-center gap-1 text-[8.5px] font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />{s('deliveryDone')}</p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <Field label={s('route')} value={s('vaginal')} />
                        <Field label={s('apgar')} value="8 / 9 / 10" icon={<HeartPulse className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('birthWeight')} value="3 240 g" />
                        <Field label={s('size')} value="50 cm" icon={<Ruler className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('headCirc')} value="34 cm" />
                        <Field label={s('sex')} value={s('female')} icon={<Baby className="h-3 w-3" aria-hidden="true" />} />
                      </div>
                      <p className="mt-2 flex items-center gap-1 text-[7px] font-bold uppercase tracking-wide text-[#8AA0B4]"><Syringe className="h-3 w-3" aria-hidden="true" />{s('birthVaccines')}</p>
                      <p className="mt-0.5 text-[7.5px] font-semibold text-emerald-700">BCG · Polio 0 · Hépatite B ✓</p>
                    </>
                  )}

                  {step === 8 && (
                    <>
                      <p className="text-[9px] font-bold text-[#102237]">{s('birthVaccines')}</p>
                      <div className="mt-2 flex items-center gap-2 border border-[#E4EAF0] bg-white p-2">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3D6E1]"><Baby className="h-4 w-4 text-[#B76180]" aria-hidden="true" /></span>
                        <span><span className="block text-[8.5px] font-bold text-[#102237]">{s('babyCard')}</span><span className="block text-[7px] text-[#8AA0B4]">21.10.2026 · 3 240 g</span></span>
                      </div>
                      <div className="mt-1.5 border border-[#E4EAF0] bg-white p-2">
                        {['BCG (tuberculose)', 'Polio oral dose 0', 'Hépatite B (naissance)'].map((v) => (
                          <div key={v} className="flex items-center gap-1.5 border-b border-[#F0F4F6] py-1.5 last:border-0">
                            <MiniIcon><Syringe className="h-3 w-3" aria-hidden="true" /></MiniIcon>
                            <span className="flex-1 text-[8px] font-semibold text-[#35506B]">{v}</span>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 rounded bg-emerald-50 px-2 py-1.5 text-[7.5px] font-bold text-emerald-700">3 / 21 {s('doses')} · {s('carnetOpen')}</p>
                    </>
                  )}

                  {step === 9 && (
                    <>
                      <p className="flex items-center gap-1 text-[9px] font-bold text-[#102237]"><HeartPulse className="h-3.5 w-3.5 text-[#1E7A93]" aria-hidden="true" />{s('visit')} 48h</p>
                      <div className="mt-2 border border-[#E4EAF0] bg-white p-2">
                        <div className="flex items-center gap-1.5 border-b border-[#F0F4F6] py-1.5"><MiniIcon><Baby className="h-3 w-3" aria-hidden="true" /></MiniIcon><span className="text-[7px] font-semibold text-[#8AA0B4]">{s('breastfeeding')}</span><span className="ml-auto text-[8px] font-bold text-[#102237]">{s('exclusive')}</span></div>
                        <div className="flex items-center gap-1.5 border-b border-[#F0F4F6] py-1.5"><MiniIcon><Activity className="h-3 w-3" aria-hidden="true" /></MiniIcon><span className="text-[7px] font-semibold text-[#8AA0B4]">{s('involution')}</span><span className="ml-auto text-[8px] font-bold text-emerald-700">{s('good')}</span></div>
                        <div className="flex items-center gap-1.5 border-b border-[#F0F4F6] py-1.5"><MiniIcon><Thermometer className="h-3 w-3" aria-hidden="true" /></MiniIcon><span className="text-[7px] font-semibold text-[#8AA0B4]">{s('temperature')}</span><span className="ml-auto text-[8px] font-bold text-[#102237]">36,8 °C</span></div>
                        <div className="flex items-center gap-1.5 py-1.5"><MiniIcon><HeartPulse className="h-3 w-3" aria-hidden="true" /></MiniIcon><span className="text-[7px] font-semibold text-[#8AA0B4]">{s('losses')}</span><span className="ml-auto text-[8px] font-bold text-emerald-700">{s('normal')}</span></div>
                      </div>
                      <p className="mt-2 rounded bg-[#EDF4F6] px-2 py-1.5 text-[7.5px] font-semibold text-[#1E7A93]">{s('nextVisit')} : J7</p>
                    </>
                  )}

                  {step === 10 && (
                    <>
                      <p className="text-[9px] font-bold text-[#102237]">{s('postnatalTitle')}</p>
                      <div className="mt-2 border border-[#E4EAF0] bg-white px-2 py-1">
                        {[['48h', true], ['J7', true], ['J42', true], ['J180', false]].map(([label, ok]) => (
                          <div key={label as string} className="flex items-center gap-2 border-b border-[#F0F4F6] py-2 last:border-0">
                            <span className={`flex h-4 w-4 items-center justify-center rounded-full ${ok ? 'bg-emerald-500 text-white' : 'bg-[#EDF2F5]'}`}>{ok ? <Check className="h-2.5 w-2.5" aria-hidden="true" /> : <span className="h-1.5 w-1.5 rounded-full bg-[#CBD8E0]" />}</span>
                            <span className="text-[8px] font-semibold text-[#35506B]">{s('visit')} {label}</span>
                            {ok && <CheckCircle2 className="ml-auto h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />}
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 text-[7.5px] leading-3 text-[#6B8199]">{s('recoverTitle')}</p>
                      <div className="mt-2 flex items-center gap-1.5 rounded bg-emerald-50 px-2 py-1.5"><Baby className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" /><span className="text-[7.5px] font-bold text-emerald-700">6 {s('weeks')} · {s('growing')}</span></div>
                    </>
                  )}

                  {step === 12 && (
                    <>
                      <p className="flex items-center gap-1 text-[9px] font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />{s('visit')} J180</p>
                      <p className="mt-1 text-[7.5px] text-[#6B8199]">6 {s('months')} · {s('postnatalDone')}</p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <Field label={s('weight')} value="7,2 kg" icon={<TrendingUp className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('temperature')} value="36,9 °C" icon={<Thermometer className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('breastfeeding')} value={s('mixed')} icon={<Baby className="h-3 w-3" aria-hidden="true" />} />
                        <Field label={s('involution')} value={s('good')} icon={<Activity className="h-3 w-3" aria-hidden="true" />} />
                      </div>
                      <p className="mt-2 rounded bg-emerald-50 px-2 py-1.5 text-[8px] font-bold text-emerald-700">4 / 4 {s('postnatalVisits')} ✓</p>
                      <p className="mt-1.5 flex items-center gap-1 text-[7.5px] font-semibold text-[#1E7A93]"><Syringe className="h-3 w-3" aria-hidden="true" />{s('vitaminADone')}</p>
                    </>
                  )}

                  {step === 11 && (
                    <>
                      <p className="text-[9px] font-bold text-[#102237]">{s('pevTitle')}</p>
                      <div className="mt-2 flex items-center justify-between"><span className="text-[8px] font-bold text-[#35506B]">15 / 21 {s('doses')}</span><span className="text-[7.5px] font-bold text-[#1E7A93]">71 %</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#E6EDF1]"><motion.div className="h-full rounded-full bg-[#25D366]" initial={{ width: 0 }} animate={{ width: '71%' }} transition={{ duration: 0.7 }} /></div>
                      <div className="mt-2 border border-[#E4EAF0] bg-white px-2 py-1">
                        {['BCG', 'OPV 0', 'Hép. B', 'PENTA 1-2-3', 'PCV 1-2-3', 'OPV 1-2-3', 'ROTA 1-2', 'IPV 1'].map((v) => (
                          <div key={v} className="flex items-center gap-1.5 border-b border-[#F0F4F6] py-[5px] last:border-0">
                            <Syringe className="h-2.5 w-2.5 text-[#1E7A93]" aria-hidden="true" />
                            <span className="flex-1 text-[7.5px] font-semibold text-[#35506B]">{v}</span>
                            <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 flex items-center gap-1 rounded bg-[#E7F2F5] px-2 py-1.5 text-[7.5px] font-semibold text-[#1E7A93]"><BellRing className="h-3 w-3" aria-hidden="true" />{s('nextDose')} : Vitamine A · 6 {s('months')}</p>
                    </>
                  )}

                  {step === 13 && (
                    <div className="flex h-full flex-col items-center justify-center text-center">
                      <motion.span
                        className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"
                        initial={{ scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 160, damping: 12 }}
                      >
                        <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
                      </motion.span>
                      <p className="mt-3 text-[12px] font-extrabold text-[#102237]">{s('carnetComplete')}</p>
                      <p className="mt-1 text-[8.5px] font-bold text-emerald-700">21 / 21 {s('doses')}</p>
                      <p className="mt-2 text-[7.5px] leading-3 text-[#6B8199]">{s('finalNote')}</p>
                      <div className="mt-3 flex gap-1.5">
                        {['#25D366', '#F5C451', '#1E7A93', '#E8879B', '#25D366'].map((c, i) => (
                          <motion.span key={i} className="h-1.5 w-1.5 rounded-full" style={{ background: c }} initial={{ y: 0, opacity: 0 }} animate={{ y: -10 - (i % 3) * 6, opacity: [0, 1, 0] }} transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.18 }} />
                        ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
              {cursor && <Cursor {...cursor} />}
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
        pauseLabel={t('visitor.landing.v3.features.pause')}
        playLabel={t('visitor.landing.v3.features.play')}
        replayLabel={t('visitor.landing.v3.features.replay')}
        stepLabel={t('visitor.landing.v3.features.step')}
        ofLabel={t('visitor.landing.v3.features.of')}
        tone="maternity"
      />
    </>
  )
}
