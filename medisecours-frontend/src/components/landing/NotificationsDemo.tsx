'use client'

import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Baby,
  Bell,
  BellRing,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Home,
  Mail,
  Smartphone,
  Syringe,
  UserRound,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }
type Kind = 'anc' | 'calendar' | 'baby' | 'syringe' | 'email'
type Channel = 'push' | 'email' | 'app'
type Notice = {
  id: string
  kind: Kind
  channel: Channel
  at: number
  titleKey: string
  bodyKey: string
  time: string
  late?: boolean
}

/* Chaque notification correspond à un canal réel du produit :
 * - push : charge « MediSecours+ : rappel », vibration, actions Ouvrir / Ignorer ;
 * - email : miroir Brevo/Resend dans la boîte in-app (type « email ») ;
 * - app : notification in-app « MATERNITE » / « VACCINATION ».
 * Les icônes sont celles de la production (Bébé, Calendrier, Seringue, Mail). */
const NOTICES: Notice[] = [
  { id: 'anc3', kind: 'anc', channel: 'push', at: 1, titleKey: 'ancTitle', bodyKey: 'ancBody', time: '09:00' },
  { id: 'email-anc3', kind: 'email', channel: 'email', at: 2, titleKey: 'emailAncTitle', bodyKey: 'emailAncBody', time: '09:01' },
  { id: 'j7', kind: 'anc', channel: 'push', at: 3, titleKey: 'j7Title', bodyKey: 'j7Body', time: '09:02' },
  { id: 'j3', kind: 'anc', channel: 'push', at: 3, titleKey: 'j3Title', bodyKey: 'j3Body', time: '09:03' },
  { id: 'j1', kind: 'anc', channel: 'push', at: 3, titleKey: 'j1Title', bodyKey: 'j1Body', time: '09:04' },
  { id: 'dpa', kind: 'calendar', channel: 'push', at: 4, titleKey: 'dpaTitle', bodyKey: 'dpaBody', time: '09:05' },
  { id: 'birth', kind: 'baby', channel: 'app', at: 5, titleKey: 'birthTitle', bodyKey: 'birthBody', time: '11:42' },
  { id: 'email-birth', kind: 'email', channel: 'email', at: 5, titleKey: 'emailBirthTitle', bodyKey: 'emailBirthBody', time: '11:43' },
  { id: 'carnet', kind: 'syringe', channel: 'app', at: 6, titleKey: 'carnetTitle', bodyKey: 'carnetBody', time: '11:44' },
  { id: 'penta', kind: 'syringe', channel: 'push', at: 7, titleKey: 'pentaTitle', bodyKey: 'pentaBody', time: '09:00' },
  { id: 'late', kind: 'syringe', channel: 'push', at: 8, titleKey: 'lateTitle', bodyKey: 'lateBody', time: '09:00', late: true },
  { id: 'done', kind: 'syringe', channel: 'email', at: 9, titleKey: 'doneTitle', bodyKey: 'doneBody', time: '10:18' },
]

function NoticeIcon({ kind }: { kind: Kind }) {
  const map = {
    anc: <Baby className="h-3.5 w-3.5" aria-hidden="true" />,
    calendar: <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />,
    baby: <Baby className="h-3.5 w-3.5" aria-hidden="true" />,
    syringe: <Syringe className="h-3.5 w-3.5" aria-hidden="true" />,
    email: <Mail className="h-3.5 w-3.5" aria-hidden="true" />,
  }
  const tone = kind === 'syringe' ? 'bg-emerald-100 text-emerald-700' : kind === 'calendar' ? 'bg-[#E7F2F5] text-[#1E7A93]' : kind === 'email' ? 'bg-[#E8EDF4] text-[#3A5573]' : 'bg-[#FCEAEC] text-[#C62E3B]'
  return <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${tone}`}>{map[kind]}</span>
}

export default function NotificationsDemo() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features.notifications'
  const raw = t(`${base}.steps`, { returnObjects: true })
  const steps = (Array.isArray(raw) ? raw : []) as Step[]
  const labels = steps.map((x) => x.label)
  const { step, selectStep, playing, toggle, replay } = useDemoPlayback(steps.length || 11)
  const s = (key: string) => t(`${base}.scene.${key}`)
  const [marked, setMarked] = useState(false)

  const arrived = NOTICES.filter((n) => n.at <= step)
  const unread = marked ? 0 : arrived.length
  const lastPush = [...arrived].reverse().find((n) => n.channel === 'push' && n.at === step)

  // À la dernière étape, l'action « Tout marquer comme lu » se joue d'elle-même
  // après un court délai, comme si l'utilisateur avait touché le bouton.
  useEffect(() => {
    if (step < 10) {
      setMarked(false)
      return
    }
    const id = window.setTimeout(() => setMarked(true), 850)
    return () => window.clearTimeout(id)
  }, [step])

  return (
    <>
      <div className="relative flex h-[560px] items-center justify-center overflow-hidden bg-[linear-gradient(165deg,#EAF2F5_0%,#F8FAFB_48%,#EDF4F0_100%)] px-3 py-5 sm:h-[600px]">
        <div className="absolute -right-12 -top-14 h-52 w-52 rounded-full bg-[#25D366]/10 blur-2xl" aria-hidden="true" />
        <div className="absolute -bottom-14 -left-10 h-52 w-52 rounded-full bg-[#3085A2]/10 blur-2xl" aria-hidden="true" />

        <div className="relative z-10 w-[244px] rounded-[30px] border-[7px] border-[#102237] bg-white shadow-[0_30px_70px_-30px_rgba(16,34,55,0.75)] sm:w-[264px]">
          <div className="absolute left-1/2 top-1.5 z-20 h-1.5 w-12 -translate-x-1/2 rounded-full bg-white/25" aria-hidden="true" />
          <div className="overflow-hidden rounded-[22px] bg-[#F4F7F9]">
            <div className="flex items-center justify-between px-3 pb-1 pt-2.5 text-[8px] font-bold text-[#1A3958]">
              <span>09:00</span>
              <span className="flex items-center gap-0.5">
                <span className="h-2 w-2.5 rounded-sm border border-[#1A3958]" aria-hidden="true" />
                <Bell className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
            </div>

            {/* En-tête : cloche avec badge réel, bouton tout marquer comme lu */}
            <div className="flex items-center gap-2 border-b border-[#E4EAF0] bg-white px-3 pb-2 pt-1">
              <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-[#E7F2F5] text-[#1E7A93]">
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <AnimatePresence>
                  {unread > 0 && (
                    <motion.span
                      key={unread}
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.4, opacity: 0 }}
                      className="absolute -right-1 -top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#E33745] px-0.5 text-[7px] font-bold text-white"
                    >
                      {unread}
                    </motion.span>
                  )}
                </AnimatePresence>
                {unread === 0 && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#25D366] ring-2 ring-white" aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] font-extrabold text-[#102237]">{s('title')}</span>
                <span className="block text-[7px] font-semibold text-[#6B8199]">{unread > 0 ? `${unread} ${s('unread')}` : s('upToDate')}</span>
              </span>
              <motion.button
                type="button"
                onClick={() => setMarked(true)}
                disabled={unread === 0}
                whileTap={unread > 0 ? { scale: 0.9 } : undefined}
                className={`flex h-6 items-center gap-1 rounded-full px-2 text-[7px] font-bold transition ${unread > 0 ? 'bg-[#102237] text-white' : 'bg-[#EDF2F5] text-[#9DB1C8]'}`}
                aria-label={s('markAll')}
              >
                {marked ? <CheckCircle2 className="h-3 w-3 text-[#25D366]" aria-hidden="true" /> : <CheckCheck className="h-3 w-3" aria-hidden="true" />}
                {marked ? s('doneShort') : s('markShort')}
              </motion.button>
            </div>

            <div className="relative h-[400px] overflow-hidden sm:h-[450px]">
              {/* Activation push : première étape */}
              <AnimatePresence mode="wait">
                {step === 0 && (
                  <motion.div key="gate" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="px-3 py-3">
                    <p className="text-[9px] font-bold text-[#102237]">{s('pushTitle')}</p>
                    <p className="mt-1 text-[8px] leading-4 text-[#6B8199]">{s('pushIntro')}</p>
                    <div className="mt-3 border border-[#E4EAF0] bg-white p-3 text-center">
                      <motion.span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#E7F2F5] text-[#1E7A93]" animate={{ scale: [1, 1.06, 1] }} transition={{ duration: 1.8, repeat: Infinity }}>
                        <BellRing className="h-5 w-5" aria-hidden="true" />
                      </motion.span>
                      <p className="mt-2 text-[8.5px] font-bold text-[#102237]">{s('gateTitle')}</p>
                      <p className="mt-1 text-[7.5px] leading-3.5 text-[#6B8199]">{s('gateBody')}</p>
                      <p className="mt-2 flex items-center justify-center gap-1 rounded bg-[#1E7A93] py-1.5 text-[8px] font-bold text-white"><Check className="h-3 w-3" aria-hidden="true" />{s('gateEnable')}</p>
                      <p className="mt-1 text-[7px] font-semibold text-emerald-700">✓ {s('subscribed')}</p>
                    </div>
                    <p className="mt-3 flex items-center gap-1 text-[7px] font-semibold text-[#8AA0B4]"><Smartphone className="h-3 w-3" aria-hidden="true" />{s('deviceHint')}</p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Bandeau push qui tombe du haut, comme sur le téléphone */}
              <AnimatePresence>
                {lastPush && step < 10 && (
                  <motion.div
                    key={`banner-${lastPush.id}`}
                    initial={{ y: -80, opacity: 0 }}
                    animate={{ y: 6, opacity: 1 }}
                    exit={{ y: -80, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 240, damping: 20 }}
                    className="absolute left-2 right-2 z-20 rounded-lg border border-white/60 bg-white/95 p-2 shadow-[0_10px_24px_-10px_rgba(16,34,55,0.5)] backdrop-blur"
                  >
                    <div className="flex items-center gap-1.5">
                      <Image src="/icons/icon-192.png" width={14} height={14} alt="MediSecours+" className="rounded-sm" />
                      <span className="text-[7px] font-bold text-[#35506B]">MediSecours+ : rappel</span>
                      <span className="ml-auto text-[6.5px] text-[#9DB1C8]">{lastPush.time}</span>
                    </div>
                    <p className="mt-1 text-[8px] font-extrabold text-[#102237]">{s(lastPush.titleKey)}</p>
                    <p className="mt-0.5 line-clamp-2 text-[7px] leading-3 text-[#6B8199]">{s(lastPush.bodyKey)}</p>
                    <div className="mt-1.5 flex gap-1.5">
                      <span className="rounded bg-[#E7F2F5] px-2 py-0.5 text-[6.5px] font-bold text-[#1E7A93]">{s('open')}</span>
                      <span className="rounded bg-[#F1F4F6] px-2 py-0.5 text-[6.5px] font-bold text-[#6B8199]">{s('ignore')}</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Liste des notifications */}
              {step > 0 && (
                <div className="h-full overflow-y-auto px-2 pb-3 pt-2">
                  <div className="mb-2 flex items-center gap-1">
                    <span className="rounded-full bg-[#102237] px-2 py-0.5 text-[7px] font-bold text-white">{s('allTab')}</span>
                    <span className="rounded-full px-2 py-0.5 text-[7px] font-semibold text-[#8AA0B4]">{s('unreadTab')}</span>
                  </div>
                  <AnimatePresence initial={false}>
                    {[...arrived].reverse().map((n) => {
                      const isUnread = !marked
                      return (
                        <motion.div
                          key={n.id}
                          layout
                          initial={{ opacity: 0, y: -14, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                          className={`relative mb-1.5 overflow-hidden rounded-lg border px-2 py-2 ${isUnread ? 'border-[#DCE9F0] bg-[#F0F4FF]/70' : 'border-[#E8EDF1] bg-white'}`}
                        >
                          {isUnread && <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r bg-[#1E7A93]" aria-hidden="true" />}
                          <div className="flex gap-2">
                            <NoticeIcon kind={n.kind} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start gap-1">
                                <p className={`min-w-0 flex-1 text-[8.5px] leading-3 ${isUnread ? 'font-bold text-[#102237]' : 'font-semibold text-[#35506B]'}`}>{s(n.titleKey)}</p>
                                {isUnread && <motion.span layout className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#25D366]" aria-hidden="true" />}
                              </div>
                              <p className="mt-1 line-clamp-2 text-[7px] leading-3 text-[#6B8199]">{s(n.bodyKey)}</p>
                              <div className="mt-1 flex items-center gap-1">
                                <span className={`flex items-center gap-0.5 rounded-full px-1 py-0.5 text-[6px] font-bold ${n.channel === 'push' ? 'bg-[#E7F2F5] text-[#1E7A93]' : n.channel === 'email' ? 'bg-[#E8EDF4] text-[#3A5573]' : 'bg-emerald-50 text-emerald-700'}`}>
                                  {n.channel === 'push' ? <BellRing className="h-2 w-2" aria-hidden="true" /> : n.channel === 'email' ? <Mail className="h-2 w-2" aria-hidden="true" /> : <Smartphone className="h-2 w-2" aria-hidden="true" />}
                                  {n.channel === 'push' ? s('pushLabel') : n.channel === 'email' ? s('emailLabel') : s('appLabel')}
                                </span>
                                {n.late && <span className="rounded-full bg-amber-100 px-1 py-0.5 text-[6px] font-bold text-amber-700">{s('lateTag')}</span>}
                                <span className="ml-auto flex items-center gap-0.5 text-[6px] font-semibold text-[#9DB1C8]"><Clock3 className="h-2 w-2" aria-hidden="true" />{n.time}</span>
                              </div>
                              {n.channel === 'email' && <p className="mt-1 truncate text-[6px] text-[#9DB1C8]">{s('from')} · {s('openInbox')} <ChevronRight className="inline h-2 w-2" aria-hidden="true" /></p>}
                            </div>
                          </div>
                        </motion.div>
                      )
                    })}
                  </AnimatePresence>
                </div>
              )}

              {/* Confirmation « tout marqué comme lu » */}
              <AnimatePresence>
                {marked && (
                  <motion.div
                    key="allread"
                    initial={{ opacity: 0, y: 14, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 14 }}
                    transition={{ type: 'spring', stiffness: 200, damping: 18 }}
                    className="absolute inset-x-3 bottom-3 z-30 flex items-center gap-2 rounded-lg bg-[#102237] px-3 py-2.5 shadow-lg"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#25D366]/20 text-[#25D366]"><CheckCheck className="h-4 w-4" aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[8.5px] font-bold text-white">{s('allReadToast')}</span>
                      <span className="block text-[7px] text-white/70">{s('upToDate')}</span>
                    </span>
                    <X className="h-3 w-3 text-white/60" aria-hidden="true" />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex items-center justify-around border-t border-[#E4EAF0] bg-white px-2 py-1.5">
              {([
                { icon: Home, label: s('tabHome') },
                { icon: Bell, label: s('tabAlerts') },
                { icon: Baby, label: s('tabMaternity') },
                { icon: UserRound, label: s('tabDevice') },
              ] as const).map((item, i) => {
                const Icon = item.icon
                return (
                  <span key={i} className={`flex flex-col items-center gap-0.5 text-[7px] font-semibold ${i === 1 ? 'text-[#1E7A93]' : 'text-[#9DB1C8]'}`}>
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    {item.label}
                  </span>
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
        pauseLabel={t('visitor.landing.v3.features.pause')}
        playLabel={t('visitor.landing.v3.features.play')}
        replayLabel={t('visitor.landing.v3.features.replay')}
        stepLabel={t('visitor.landing.v3.features.step')}
        ofLabel={t('visitor.landing.v3.features.of')}
        tone="notifications"
      />
    </>
  )
}
