'use client'

import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BadgeCheck,
  CheckCheck,
  MoreVertical,
  Mic,
  Plus,
  Phone,
  Search,
  Smile,
  Video,
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }
type Message = { from: 'me' | 'doctor'; text?: string; time: string; photo?: boolean; seen?: boolean }

const DOCTOR_PHOTO = '/images/landing/hero-consultation.jpg'
const PATIENT_PHOTO = '/images/landing/terrain-consultation.jpg'

/** Le vrai fond WhatsApp, appliqué en tuile sur toute la zone de conversation. */
function ChatWallpaper() {
  return (
    <div
      className="absolute inset-0"
      style={{
        backgroundImage: 'url(/images/whatsapp-bg.webp)',
        backgroundSize: '760px 1396px',
        backgroundRepeat: 'repeat',
        backgroundPosition: 'top center',
      }}
      aria-hidden="true"
    />
  )
}

function VerifiedBadge({ className = '' }: { className?: string }) {
  return <BadgeCheck className={`${className} fill-[#25D366] text-white`} aria-label="Profil vérifié" />
}

export default function ChatDemo() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features.chat'
  const raw = t(`${base}.steps`, { returnObjects: true })
  const steps = (Array.isArray(raw) ? raw : []) as Step[]
  const labels = steps.map((s) => s.label)
  const { step, selectStep, playing, toggle, replay } = useDemoPlayback(steps.length || 5)
  const s = (key: string) => t(`${base}.scene.${key}`)
  const scrollRef = useRef<HTMLDivElement>(null)

  const all: Message[] = [
    { from: 'me', text: s('m1'), time: '09:32', seen: true },
    { from: 'doctor', text: s('m2'), time: '09:33' },
    { from: 'me', text: s('m3'), time: '09:35', seen: true },
    { from: 'doctor', text: s('m4'), time: '09:36' },
    { from: 'me', text: s('m5'), time: '09:37', seen: true },
    { from: 'doctor', text: s('m6'), time: '09:38' },
    { from: 'me', photo: true, text: s('photo'), time: '09:39', seen: true },
    { from: 'doctor', text: s('m8'), time: '09:41' },
    { from: 'me', text: s('m9'), time: '09:42', seen: true },
    { from: 'doctor', text: s('m10'), time: '09:44' },
    { from: 'me', text: s('m11'), time: '09:45', seen: true },
    { from: 'doctor', text: s('m12'), time: '09:46' },
    { from: 'me', text: s('m13'), time: '09:47', seen: false },
    { from: 'doctor', text: s('m14'), time: '09:48' },
    { from: 'me', text: s('m15'), time: '09:49', seen: false },
    { from: 'doctor', text: s('m16'), time: '09:50' },
  ]

  // 5 étapes : on révèle la conversation progressivement, puis tout à la fin.
  const visibleCount = step === 0 ? 4 : step === 1 ? 8 : step === 2 ? 12 : step === 3 ? 14 : all.length
  const shown = all.slice(0, visibleCount)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const timer = window.setTimeout(() => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }), 120)
    return () => window.clearTimeout(timer)
  }, [visibleCount])

  return (
    <>
      <div className="relative flex min-h-[620px] flex-1 items-center justify-center overflow-hidden bg-[linear-gradient(165deg,#EAF2F5_0%,#F8FAFB_48%,#F7EDE9_100%)] px-3 py-5 sm:min-h-[660px]">
        <div className="absolute -right-14 -top-16 h-56 w-56 rounded-full bg-[#3085A2]/10 blur-2xl" aria-hidden="true" />
        <div className="absolute -bottom-16 -left-12 h-56 w-56 rounded-full bg-[#E33745]/10 blur-2xl" aria-hidden="true" />

        <div className="relative z-10 w-full max-w-[560px] overflow-hidden rounded-[10px] border border-[#E2E9EF] bg-white shadow-[0_30px_70px_-34px_rgba(16,34,55,0.45)]">
          <div className="flex items-center gap-1.5 bg-[#F0F0F0] px-4 py-2" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DDDDDD]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#DDDDDD]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#DDDDDD]" />
          </div>

          <div className="flex h-[460px] sm:h-[480px]">
            <div className="hidden w-[168px] shrink-0 flex-col border-r border-[#E4EAF0] bg-white sm:flex">
              <div className="bg-[#075E54] px-3 py-2">
                <div className="flex items-center gap-2 rounded-full bg-white/15 px-2 py-1.5">
                  <Search className="h-3 w-3 text-white/80" aria-hidden="true" />
                  <span className="text-[8px] text-white/70">{s('search')}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 bg-[#ECEDED] px-3 py-3">
                <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full bg-emerald-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={DOCTOR_PHOTO} alt={s('doctor')} className="h-full w-full object-cover" />
                  <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#ECEDED] bg-[#25D366]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-0.5 truncate text-[9px] font-bold text-[#102237]">{s('doctor')}<VerifiedBadge className="h-2.5 w-2.5" /></p>
                  <p className="truncate text-[8px] text-[#6B8199]">{s('m16')}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 border-b border-[#EEF1F3] px-3 py-3">
                <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-[#DDA0DD]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/landing/soins-infirmiere.jpg" alt={s('colleague')} className="h-full w-full object-cover" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[9px] font-bold text-[#102237]">{s('colleague')}</p>
                  <p className="truncate text-[8px] text-[#8AA0B4]">{s('colleagueRole')}</p>
                </div>
              </div>
            </div>

            <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
              <ChatWallpaper />
              <div className="relative z-10 flex shrink-0 items-center gap-2 bg-[#F0F0F0] px-3 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.08)]">
                <span className="relative h-8 w-8 overflow-hidden rounded-full bg-emerald-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={DOCTOR_PHOTO} alt={s('doctor')} className="h-full w-full object-cover" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-0.5 truncate text-[9px] font-bold text-[#102237]">{s('doctor')}<VerifiedBadge className="h-2.5 w-2.5" /></p>
                  <p className="text-[8px] font-medium text-[#6B8199]">{step === 0 ? s('lastSeen') : s('online')}</p>
                </div>
                <button type="button" className="flex h-6 w-6 items-center justify-center rounded text-[#54656F] hover:bg-black/5" aria-label={s('search')}>
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button type="button" className="flex h-6 w-6 items-center justify-center rounded text-[#54656F] hover:bg-black/5" aria-label="Vidéo">
                  <Video className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button type="button" className="flex h-6 w-6 items-center justify-center rounded text-[#54656F] hover:bg-black/5" aria-label="Appel">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button type="button" className="flex h-6 w-6 items-center justify-center rounded text-[#54656F] hover:bg-black/5" aria-label="Menu">
                  <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div ref={scrollRef} className="relative z-10 flex-1 overflow-y-auto px-3 py-3 scroll-smooth">
                <div className="mx-auto my-2 w-fit rounded bg-[#E1F2FA] px-2 py-0.5 text-[8px] font-semibold text-[#54656F] shadow-sm">{s('today')}</div>
                <AnimatePresence initial={false}>
                  {shown.map((message, index) => (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.22, ease: 'easeOut' }}
                      className={`mb-2 flex items-end gap-1.5 ${message.from === 'me' ? 'justify-end' : 'justify-start'}`}
                    >
                      {message.from === 'doctor' && (
                        <span className="h-5 w-5 shrink-0 overflow-hidden rounded-full bg-emerald-100">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={DOCTOR_PHOTO} alt={s('doctor')} className="h-full w-full object-cover" />
                        </span>
                      )}
                      <div className={`relative max-w-[80%] ${message.from === 'me' ? 'order-1' : ''}`}>
                        {message.photo ? (
                          <div className="relative h-[86px] w-[124px] overflow-hidden rounded-lg bg-[#DCE9EF] shadow-sm">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src="/images/landing/soins-ophtalmologie.jpg" alt={s('photo')} className="h-full w-full object-cover" />
                            <span className="absolute bottom-0.5 right-1.5 flex items-center gap-0.5 rounded-full bg-black/35 px-1 text-[8px] text-white">
                              {message.time}
                              {message.seen && <CheckCheck className="h-3 w-3 text-[#53BDEB]" aria-label={s('seen')} />}
                            </span>
                          </div>
                        ) : (
                          <div className={`relative min-w-[96px] rounded-lg px-2.5 pb-3 pt-1.5 text-[10px] leading-4 shadow-sm ${
                            message.from === 'me' ? 'rounded-tr-none bg-[#DCF8C6] text-[#102237]' : 'rounded-tl-none bg-white text-[#102237]'
                          }`}>
                            <span className="block pr-12">{message.text}</span>
                            <span className="absolute bottom-0.5 right-1.5 flex items-center gap-0.5 text-[8px] text-[#667781]">
                              {message.time}
                              {message.from === 'me' && (
                                message.seen
                                  ? <CheckCheck className="h-3 w-3 text-[#53BDEB]" aria-label={s('seen')} />
                                  : <CheckCheck className="h-3 w-3 text-[#667781]" aria-label={s('sent')} />
                              )}
                            </span>
                          </div>
                        )}
                        <span className={`absolute top-0 h-0 w-0 border-t-[6px] border-t-transparent ${
                          message.from === 'me' ? 'right-[-5px] border-l-[6px] border-l-[#DCF8C6]' : 'left-[-5px] border-r-[6px] border-r-white'
                        }`} aria-hidden="true" />
                      </div>
                      {message.from === 'me' && (
                        <span className="h-5 w-5 shrink-0 overflow-hidden rounded-full bg-[#1E7A93]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={PATIENT_PHOTO} alt="Vous" className="h-full w-full object-cover" />
                        </span>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>
                {step >= 1 && step <= 2 && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-1 rounded-lg rounded-tl-none bg-white px-3 py-2 shadow-sm">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#667781]" style={{ animationDelay: '0ms' }} />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#667781]" style={{ animationDelay: '150ms' }} />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#667781]" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                )}
              </div>

              <div className="relative z-10 flex items-center gap-2 bg-[#F0F0F0] px-2.5 py-2">
                <button type="button" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#54656F] hover:bg-black/5" aria-label="Ajouter">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#54656F] hover:bg-black/5" aria-label="Emoji">
                  <Smile className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="flex-1 rounded-full bg-white px-3 py-1.5 text-[9px] text-[#9DB1C8]">{s('typeHere')}</span>
                <button type="button" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#54656F] hover:bg-black/5" aria-label="Message vocal">
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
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
      />
    </>
  )
}
