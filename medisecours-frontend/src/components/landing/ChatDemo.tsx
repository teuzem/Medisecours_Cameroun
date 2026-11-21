'use client'

import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCheck, Home, Paperclip, Search, Send, ShieldCheck, User, Video, MessageCircle, Phone, MoreHorizontal, ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import DemoControls from './DemoControls'
import { useDemoPlayback } from './useDemoPlayback'

type Step = { label: string; title: string; text: string }
type Message = { from: 'me' | 'doctor'; text?: string; time: string; photo?: boolean; seen?: boolean }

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
          {/* Fenêtre façon application de messagerie */}
          <div className="flex items-center gap-1.5 bg-[#F0F0F0] px-4 py-2" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DDDDDD]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#DDDDDD]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#DDDDDD]" />
          </div>

          <div className="flex items-center justify-between border-b border-[#E4EAF0] bg-white px-4 py-2.5">
            <div className="flex items-center gap-2">
              <ArrowLeft className="h-3.5 w-3.5 text-[#6B8199]" aria-hidden="true" />
              <Image src="/brand/medisecours-logo.png" width={64} height={22} alt="MediSecours+" />
            </div>
            <span className="text-[9px] font-semibold text-[#8AA0B4]">MESSAGES</span>
            <div className="flex items-center gap-2.5 text-[#1E7A93]">
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              <Video className="h-3.5 w-3.5" aria-hidden="true" />
              <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
          </div>

          <div className="flex h-[460px] sm:h-[480px]">
            {/* Liste des conversations */}
            <div className="hidden w-[168px] shrink-0 flex-col border-r border-[#E4EAF0] bg-white sm:flex">
              <div className="flex items-center gap-1.5 border-b border-[#EEF1F3] px-3 py-2">
                <Search className="h-3 w-3 text-[#9DB1C8]" aria-hidden="true" />
                <span className="text-[8px] text-[#9DB1C8]">Rechercher</span>
              </div>
              <div className="flex items-center gap-2 bg-primary-500 px-3 py-3 text-white">
                <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full bg-emerald-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/landing/hero-consultation.jpg" alt={s('doctor')} className="h-full w-full object-cover" />
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#4CAF50]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[9px] font-bold">{s('doctor')}</p>
                  <p className="truncate text-[8px] text-white/80">{s('m6')}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 px-3 py-3 opacity-50">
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
            <div className="flex min-w-0 flex-1 flex-col bg-[#FAFAFA]">
              <div className="flex items-center gap-2 border-b border-[#E4EAF0] bg-white px-3 py-2">
                <span className="relative h-8 w-8 overflow-hidden rounded-full bg-emerald-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/landing/hero-consultation.jpg" alt={s('doctor')} className="h-full w-full object-cover" />
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#4CAF50]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[9px] font-bold text-[#102237]">{s('doctor')}</p>
                  <p className="text-[8px] font-semibold text-emerald-700">{step === 0 ? s('lastSeen') : s('online')} · {s('specialty')}</p>
                </div>
                <ShieldCheck className="ml-auto h-3.5 w-3.5 text-[#1E7A93]" aria-hidden="true" />
              </div>

              <div className="flex-1 overflow-hidden px-3 py-3">
                <div className="my-2 flex items-center gap-2">
                  <span className="h-px flex-1 bg-[#E4EAF0]" />
                  <span className="text-[8px] font-semibold text-[#9DB1C8]">{s('today')}</span>
                  <span className="h-px flex-1 bg-[#E4EAF0]" />
                </div>

                <AnimatePresence initial={false}>
                  {shown.map((message, index) => (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.25, ease: 'easeOut' }}
                      className={`flex items-end gap-1.5 ${message.from === 'me' ? 'justify-end' : 'justify-start'} mb-2.5`}
                    >
                      {message.from === 'doctor' && (
                        <span className="h-6 w-6 shrink-0 overflow-hidden rounded-full bg-emerald-100">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src="/images/landing/hero-consultation.jpg" alt={s('doctor')} className="h-full w-full object-cover" />
                        </span>
                      )}
                      <div className={`max-w-[82%] ${message.from === 'me' ? 'order-1' : ''}`}>
                        {message.photo ? (
                          <div className="h-[86px] w-[124px] overflow-hidden rounded-lg bg-[#DCE9EF]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src="/images/landing/soins-ophtalmologie.jpg" alt={s('photo')} className="h-full w-full object-cover" />
                          </div>
                        ) : (
                          <div className={`px-3 py-2 text-[10px] leading-4 ${
                            message.from === 'me'
                              ? 'rounded-lg rounded-br-[4px] bg-primary-500 text-white'
                              : 'rounded-lg rounded-bl-[4px] bg-gray-100 text-slate-900'
                          }`}>
                            {message.text}
                          </div>
                        )}
                        <div className={`mt-0.5 flex items-center gap-1 ${message.from === 'me' ? 'justify-end' : 'justify-start'}`}>
                          <span className="text-[8px] text-[#9DB1C8]">{message.time}</span>
                          {message.from === 'me' && (
                            message.seen
                              ? <CheckCheck className="h-3 w-3 text-cyan-400" aria-label={s('seen')} />
                              : <CheckCheck className="h-3 w-3 text-[#9DB1C8]" aria-label={s('sent')} />
                          )}
                        </div>
                      </div>
                      {message.from === 'me' && (
                        <span className="h-6 w-6 shrink-0 overflow-hidden rounded-full bg-[#1E7A93]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src="/images/landing/terrain-consultation.jpg" alt="Vous" className="h-full w-full object-cover" />
                        </span>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>

                {step >= 2 && step <= 3 && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-1 rounded-lg rounded-bl-[4px] bg-[#EDEDED] px-3 py-2">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: '0ms' }} />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: '150ms' }} />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 border-t border-[#E4EAF0] bg-white px-3 py-2.5">
                <Paperclip className="h-3.5 w-3.5 text-[#8AA0B4]" aria-hidden="true" />
                <span className="flex-1 text-[9px] text-[#9DB1C8]">{s('typeHere')}</span>
                <span className="flex h-6 w-6 items-center justify-center rounded bg-primary-500 text-white">
                  <Send className="h-3 w-3" aria-hidden="true" />
                </span>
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
