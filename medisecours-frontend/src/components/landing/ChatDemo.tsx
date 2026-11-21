'use client'

import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  BadgeCheck,
  CheckCheck,
  Home,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Phone,
  Search,
  Send,
  Siren,
  User,
  Video,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }
type Message = { from: 'me' | 'doctor'; text?: string; time: string; photo?: boolean; seen?: boolean }

const DOCTOR_PHOTO = '/images/landing/hero-consultation.jpg'
const PATIENT_PHOTO = '/images/landing/terrain-consultation.jpg'

/** Fond WhatsApp fait de petits motifs géométriques discrets, en transparence. */
function ChatWallpaper() {
  return (
    <svg className="absolute inset-0 h-full w-full opacity-[0.16]" aria-hidden="true">
      <defs>
        <pattern id="waDoodles" width="60" height="60" patternUnits="userSpaceOnUse">
          <circle cx="12" cy="12" r="2.5" fill="none" stroke="#1E7A93" strokeWidth="1" />
          <path d="M40 8 l6 6 -6 6 -6 -6 Z" fill="none" stroke="#1E7A93" strokeWidth="1" />
          <path d="M16 38 q8 -10 16 0 q-8 10 -16 0 Z" fill="none" stroke="#1E7A93" strokeWidth="1" />
          <path d="M46 44 v10 M41 49 h10" stroke="#1E7A93" strokeWidth="1" strokeLinecap="round" />
          <path d="M30 20 l3 5 h-6 Z" fill="none" stroke="#1E7A93" strokeWidth="1" />
          <circle cx="52" cy="26" r="1.5" fill="#1E7A93" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#waDoodles)" />
    </svg>
  )
}

/** Cercles de statut vérifié à la WhatsApp. */
function VerifiedBadge({ className = '' }: { className?: string }) {
  return (
    <span className={`relative inline-flex items-center justify-center ${className}`} aria-label="Profil vérifié">
      <BadgeCheck className="h-full w-full fill-[#25D366] text-white" aria-hidden="true" />
    </span>
  )
}

export default function ChatDemo() {
  const { t } = useTranslation()
  const base = 'visitor.landing.v3.features.chat'
  const raw = t(`${base}.steps`, { returnObjects: true })
  const steps = (Array.isArray(raw) ? raw : []) as Step[]
  const labels = steps.map((s) => s.label)
  const { step, selectStep, playing, toggle, replay } = useDemoPlayback(steps.length || 5)
  const s = (key: string) => t(`${base}.scene.${key}`)

  const messages: Message[] = [
    { from: 'me', text: s('m1'), time: '09:32', seen: true },
    { from: 'doctor', text: s('m2'), time: '09:34' },
    { from: 'me', text: s('m3'), time: '09:35', seen: true },
    { from: 'doctor', text: s('m4'), time: '09:36' },
    { from: 'me', photo: true, text: s('photo'), time: '09:38', seen: step >= 3 },
    { from: 'doctor', text: s('m6'), time: '09:41' },
    { from: 'me', text: s('m7'), time: '09:43', seen: step >= 4 },
  ]

  const visible = step === 0 ? 1 : step === 1 ? 3 : step === 2 ? 4 : step === 3 ? 5 : 7
  const shown = messages.slice(0, visible)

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

          <div className="flex items-center justify-between bg-[#075E54] px-4 py-2.5 text-white">
            <div className="flex items-center gap-2.5">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <Image src="/brand/medisecours-logo-dark.png" width={64} height={22} alt="MediSecours+" />
            </div>
            <span className="text-[9px] font-semibold text-white/90">MESSAGES</span>
            <div className="flex items-center gap-3">
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              <Video className="h-3.5 w-3.5" aria-hidden="true" />
              <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
          </div>

          <div className="flex h-[460px] sm:h-[480px]">
            {/* Liste des conversations */}
            <div className="hidden w-[168px] shrink-0 flex-col border-r border-[#E4EAF0] bg-white sm:flex">
              <div className="bg-[#075E54] px-3 py-2">
                <div className="flex items-center gap-2 rounded-full bg-white/15 px-2 py-1.5">
                  <Search className="h-3 w-3 text-white/80" aria-hidden="true" />
                  <span className="text-[8px] text-white/70">Rechercher</span>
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
                  <p className="truncate text-[8px] text-[#6B8199]">{s('m6')}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 border-b border-[#EEF1F3] px-3 py-3">
                <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-[#DDA0DD]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/landing/soins-infirmiere.jpg" alt="Dr Solange F." className="h-full w-full object-cover" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[9px] font-bold text-[#102237]">Dr Solange F.</p>
                  <p className="truncate text-[8px] text-[#8AA0B4]">Sage-femme</p>
                </div>
              </div>
            </div>

            {/* Conversation */}
            <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#E5DDD3]">
              <ChatWallpaper />

              <div className="relative z-10 flex shrink-0 items-center gap-2 bg-[#F0F0F0] px-3 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.08)]">
                <span className="relative h-8 w-8 overflow-hidden rounded-full bg-emerald-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={DOCTOR_PHOTO} alt={s('doctor')} className="h-full w-full object-cover" />
                  <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#F0F0F0] bg-[#25D366]" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-0.5 truncate text-[9px] font-bold text-[#102237]">{s('doctor')}<VerifiedBadge className="h-2.5 w-2.5" /></p>
                  <p className="text-[8px] font-medium text-[#6B8199]">{step === 0 ? s('lastSeen') : s('online')} · {s('specialty')}</p>
                </div>
                <Video className="h-3.5 w-3.5 text-[#6B8199]" aria-hidden="true" />
                <MoreHorizontal className="h-3.5 w-3.5 text-[#6B8199]" aria-hidden="true" />
              </div>

              <div className="relative z-10 flex-1 overflow-hidden px-3 py-3">
                <div className="mx-auto my-2 w-fit rounded bg-[#E1F2FA] px-2 py-0.5 text-[8px] font-semibold text-[#54656F] shadow-sm">{s('today')}</div>

                <AnimatePresence initial={false}>
                  {shown.map((message, index) => (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.25, ease: 'easeOut' }}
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
                          <div className="h-[86px] w-[124px] overflow-hidden rounded-lg bg-[#DCE9EF] shadow-sm">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src="/images/landing/soins-ophtalmologie.jpg" alt={s('photo')} className="h-full w-full object-cover" />
                          </div>
                        ) : (
                          <div className={`rounded-lg px-2.5 py-1.5 text-[10px] leading-4 shadow-sm ${
                            message.from === 'me'
                              ? 'rounded-tr-none bg-[#DCF8C6] text-[#102237]'
                              : 'rounded-tl-none bg-white text-[#102237]'
                          }`}>
                            {message.text}
                          </div>
                        )}
                        <div className={`mt-0.5 flex items-center gap-1 px-0.5 ${message.from === 'me' ? 'justify-end' : 'justify-start'}`}>
                          <span className="text-[8px] text-[#667781]">{message.time}</span>
                          {message.from === 'me' && (
                            message.seen
                              ? <CheckCheck className="h-3 w-3 text-[#53BDEB]" aria-label={s('seen')} />
                              : <CheckCheck className="h-3 w-3 text-[#667781]" aria-label={s('sent')} />
                          )}
                        </div>
                        <span
                          className={`absolute top-0 h-2.5 w-2.5 ${
                            message.from === 'me'
                              ? 'right-[-5px] border-l-[6px] border-l-[#DCF8C6] border-t-[6px] border-t-transparent'
                              : 'left-[-5px] border-r-[6px] border-r-white border-t-[6px] border-t-transparent'
                          }`}
                          style={{ width: 0, height: 0 }}
                          aria-hidden="true"
                        />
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

                {step >= 2 && step <= 3 && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-1 rounded-lg rounded-tl-none bg-white px-3 py-2 shadow-sm">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#667781]" style={{ animationDelay: '0ms' }} />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#667781]" style={{ animationDelay: '150ms' }} />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#667781]" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                )}
              </div>

              <div className="relative z-10 flex items-center gap-2 bg-[#F0F0F0] px-3 py-2">
                <button type="button" className="flex h-6 w-6 items-center justify-center rounded-full text-[#54656F]" aria-label="Joindre">
                  <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="flex-1 rounded-full bg-white px-3 py-1.5 text-[9px] text-[#9DB1C8]">{s('typeHere')}</span>
                <button type="button" className="flex h-6 w-6 items-center justify-center rounded-full bg-[#075E54] text-white" aria-label={t('visitor.landing.v3.features.chat.scene.send', 'Envoyer')}>
                  <Send className="h-3 w-3" aria-hidden="true" />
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
