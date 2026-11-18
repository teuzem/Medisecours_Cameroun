'use client'

import { FormEvent, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Loader2,
  Mail,
  MailCheck,
  MapPin,
  Phone,
  Send,
  TriangleAlert,
  UserRound,
  BellRing,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { buildIdentityLines, resolveIdentitySpace } from '@/lib/identity'

import SocialIcon, { SOCIAL_PROFILES } from '@/components/brand/SocialIcons'

const SUPPORT_EMAIL = 'contact@medisecours.batirlepays.com'
const WHATSAPP_NUMBER = '237686487271'
const WHATSAPP_LABEL = '+237 686 487 271'
const PHONES = [
  { label: '+237 671 766 621', href: 'tel:+237671766621' },
  { label: '+237 692 752 517', href: 'tel:+237692752517' },
] as const
const MIN_MESSAGE = 10
const MAX_MESSAGE = 5000
const MOTIFS = ['general', 'compte', 'medecin', 'personnel', 'etablissement', 'donnees', 'signalement', 'partenariat', 'presse', 'tech'] as const
type Motif = (typeof MOTIFS)[number]

const MOTIF_KEYS: Record<Motif, string> = {
  general: 'visitor.contact.motifGeneral',
  compte: 'visitor.contact.motifAccount',
  medecin: 'visitor.contact.motifMedecin',
  personnel: 'visitor.contact.motifPersonnel',
  etablissement: 'visitor.contact.motifEstablishment',
  donnees: 'visitor.contact.motifData',
  signalement: 'visitor.contact.motifReport',
  partenariat: 'visitor.contact.motifPartenariat',
  presse: 'visitor.contact.motifPress',
  tech: 'visitor.contact.motifTech',
}

// Glyphe officiel WhatsApp (Simple Icons, CC0).
const WHATSAPP_GLYPH =
  'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z'

function WhatsappGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d={WHATSAPP_GLYPH} />
    </svg>
  )
}

const MAPS_QUERY = 'Saint Jean Ingénieur Etok-Koss Simbock Yaoundé'
const MAP_EMBED_SRC = `https://www.google.com/maps?q=${encodeURIComponent(MAPS_QUERY)}&z=15&output=embed`
const MAPS_LINK = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(MAPS_QUERY)}`

type FaqEntry = { q: string; a: string }

function faqGroup(t: (key: string, options?: Record<string, unknown>) => unknown, key: string): FaqEntry[] {
  const raw = t(key, { returnObjects: true })
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (entry): entry is FaqEntry => Boolean(entry) && typeof entry === 'object' &&
      typeof (entry as FaqEntry).q === 'string' && typeof (entry as FaqEntry).a === 'string',
  )
}

function FaqItem({ q, a, open, onToggle }: { q: string; a: string; open: boolean; onToggle: () => void }) {
  return (
    <div className="border-b border-primary-500/10 last:border-b-0 dark:border-white/10">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="group flex w-full items-center justify-between gap-6 py-4 text-left"
      >
        <span className="text-[15px] font-semibold leading-6 text-primary-900 transition-colors group-hover:text-primary-600 dark:text-white dark:group-hover:text-mint-300">
          {q}
        </span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={`shrink-0 text-[#8A97A8] transition-transform duration-300 group-hover:text-mint-600 dark:text-primary-300 dark:group-hover:text-mint-300 ${open ? 'rotate-180 text-mint-600 dark:text-mint-300' : ''}`}
        />
      </button>
      <div
        className={`grid transition-all duration-300 ease-out ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <p className="max-w-[72ch] pb-5 pr-2 text-[14px] leading-7 text-primary-800/90 dark:text-primary-100/85">
            {a}
          </p>
        </div>
      </div>
    </div>
  )
}

export default function ContactContent() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [motif, setMotif] = useState<Motif>('general')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [consent, setConsent] = useState(false)
  const [website, setWebsite] = useState('') // honeypot
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [openFaq, setOpenFaq] = useState<string | null>('account-0')
  // Pré-remplissage depuis le compte, ajusté pendant le rendu (pas d'effet) :
  // Dès que le profil est connu, les champs vides reçoivent les valeurs du compte.
  const [lastUser, setLastUser] = useState(user)
  if (user && user !== lastUser) {
    setLastUser(user)
    const full = [user?.prenom, user?.nom].filter((p) => typeof p === 'string').join(' ').trim()
    const mail = typeof user?.email === 'string' ? user.email : ''
    if (full) setName((current) => (current.trim() ? current : full))
    if (mail) setEmail((current) => (current.trim() ? current : mail))
  }

  const displayName = useMemo(
    () => [user?.prenom, user?.nom].filter((p) => typeof p === 'string').join(' ').trim(),
    [user?.prenom, user?.nom],
  )

  const identityLines = useMemo(() => buildIdentityLines(t, user), [t, user])
  // Corps complet de la demande : identification + motif + objet + message saisi.
  const identityText = useMemo(() => {
    const motifLabel = t(MOTIF_KEYS[motif])
    const demand = [
      t('visitor.contact.mailDemandIntro'),
      t('visitor.contact.mailMotif', { motif: motifLabel }),
      ...(subject.trim() ? [t('visitor.contact.mailSubjectLine', { subject: subject.trim() })] : []),
      '',
      t('visitor.contact.mailDetails'),
      message.trim() !== '' ? message.trim() : t('visitor.contact.mailDetailsEmpty'),
    ]
    return [...identityLines, '', t('visitor.contact.identityOutro'), '', ...demand].join('\n')
  }, [t, identityLines, motif, subject, message])
  const spaceLabel = t(`dashboardFooter.whatsappSpace${(() => { const s = resolveIdentitySpace(user?.roles); return s.charAt(0).toUpperCase() + s.slice(1) })()}`)
  const mailHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t('visitor.contact.mailSubject', { space: spaceLabel }))}&body=${encodeURIComponent(identityText)}`
  const whatsappHref = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(identityText)}`

  const faqGroups = [
    { id: 'account', title: t('visitor.contact.faqGroupAccount'), items: faqGroup(t, 'visitor.contact.faqAccount') },
    { id: 'pros', title: t('visitor.contact.faqGroupPros'), items: faqGroup(t, 'visitor.contact.faqPros') },
    { id: 'data', title: t('visitor.contact.faqGroupData'), items: faqGroup(t, 'visitor.contact.faqData') },
    { id: 'contact', title: t('visitor.contact.faqGroupContact'), items: faqGroup(t, 'visitor.contact.faqContact') },
  ]

  const reset = () => {
    setName('')
    setEmail('')
    setMotif('general')
    setSubject('')
    setMessage('')
    setConsent(false)
    setWebsite('')
    setStatus('idle')
    setErrorMessage(null)
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (status === 'submitting') return

    const trimmedMessage = message.trim()
    if (trimmedMessage.length < MIN_MESSAGE) {
      setStatus('error')
      setErrorMessage(t('visitor.contact.messageTooShort'))
      return
    }
    if (!consent) {
      setStatus('error')
      setErrorMessage(t('visitor.contact.consentRequired'))
      return
    }

    setStatus('submitting')
    setErrorMessage(null)

    try {
      const locale = i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'fr'
      await api.post('/api/contact', {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        motif,
        subject: subject.trim(),
        message: trimmedMessage,
        locale,
        consent: true,
        website,
      })
      setStatus('success')
    } catch (error: unknown) {
      const statusCode = (error as { response?: { status?: number; data?: { message?: string } } })?.response?.status
      const serverMessage = (error as { response?: { data?: { message?: string } } })?.response?.data?.message
      setErrorMessage(
        statusCode === 422 && serverMessage ? serverMessage : t('visitor.contact.errorGeneric'),
      )
      setStatus('error')
    }
  }

  const inputClass =
    'h-11 w-full border border-primary-500/25 bg-white px-3 text-sm text-primary-900 outline-none transition-all placeholder:text-primary-400 focus:border-mint-500 focus:ring-2 focus:ring-mint-500/25 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-primary-300'
  const labelClass =
    'mb-1.5 block text-[11px] font-bold uppercase tracking-[0.07em] text-primary-500 dark:text-primary-100'

  if (status === 'success') {
    return (
      <div className="ms-page">
        <div className="mx-auto flex w-full max-w-2xl flex-col items-center px-5 py-20 text-center sm:py-28">
          <span
            className="grid h-20 w-20 place-items-center rounded-2xl bg-mint-100 text-mint-700 dark:bg-mint-500/15 dark:text-mint-300"
            aria-hidden="true"
          >
            <MailCheck size={38} strokeWidth={1.6} />
          </span>
          <h1 className="ms-display mt-7 text-3xl text-primary-900 sm:text-4xl dark:text-white">
            {t('visitor.contact.successTitle')}
          </h1>
          <p className="mt-4 max-w-md text-base leading-7 text-primary-700 dark:text-primary-100/85">
            {t('visitor.contact.successDesc')}
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-5">
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-12 items-center bg-[#0F2C52] px-7 text-sm font-bold text-white transition-colors hover:bg-[#0B1A33] dark:bg-mint-400 dark:text-[#0F2C52] dark:hover:bg-mint-300"
            >
              {t('visitor.contact.sendAnother')}
            </button>
            <Link
              href="/"
              className="inline-flex h-12 items-center gap-2 text-sm font-semibold text-primary-600 underline underline-offset-4 hover:text-mint-700 dark:text-mint-300 dark:hover:text-mint-200"
            >
              {t('common.errors.home')}
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="ms-page">
      {/* ══════════════ HERO — navy profond, constellation discrète ══════════════ */}
      <header className="relative overflow-hidden bg-[#0B1A33] text-white">
        {/* Halo coloré en coin (comme les sections produit de Stripe/Linear) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-40 -top-40 h-[560px] w-[560px] rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(52,211,153,0.22) 0%, rgba(52,211,153,0.07) 40%, transparent 70%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-48 top-40 h-[520px] w-[520px] rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(70,111,153,0.38) 0%, rgba(70,111,153,0.1) 45%, transparent 72%)' }}
        />
        {/* Grille de points fine */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.075) 1px, transparent 1.3px)',
            backgroundSize: '22px 22px',
            WebkitMaskImage: 'radial-gradient(ellipse 90% 80% at 50% 20%, black 55%, transparent 100%)',
            maskImage: 'radial-gradient(ellipse 90% 80% at 50% 20%, black 55%, transparent 100%)',
          }}
        />
        {/* Tréfrile ECG en bas */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 h-20 w-full"
          viewBox="0 0 1440 80"
          preserveAspectRatio="none"
        >
          <path
            className="ecg-line"
            d="M0 44 H340 L362 20 L386 64 L410 8 L436 44 H560 L578 30 L596 52 L612 44 H760 L784 16 L806 66 L830 28 L852 44 H1000 L1018 34 L1036 54 L1052 44 H1210 L1234 22 L1256 62 L1280 36 L1300 44 H1440"
            fill="none"
            stroke="#34D399"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
        </svg>

        <div className="relative mx-auto grid w-full max-w-[1180px] gap-14 px-5 pb-24 pt-14 sm:px-8 sm:pb-28 sm:pt-16 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:items-center lg:pb-32 lg:pt-20">
          {/* ── Texte hero ── */}
          <div>
            <p className="inline-flex items-center gap-2.5 text-[11px] font-extrabold uppercase tracking-[0.22em] text-mint-300">
              <span className="h-1.5 w-1.5 rounded-full bg-mint-400" aria-hidden="true" />
              {t('visitor.contact.heroEyebrow')}
            </p>
            <h1 className="ms-display mt-5 max-w-[13ch] text-4xl font-semibold leading-[1.06] text-white sm:text-6xl sm:leading-[1.02]">
              {t('visitor.contact.heroTitle')}
            </h1>
            <p className="mt-6 max-w-[54ch] text-[17px] leading-8 text-white/80">
              {t('visitor.contact.heroLede')}
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <a
                href="#formulaire"
                className="group inline-flex h-13 min-h-[52px] items-center justify-center gap-2.5 bg-mint-400 px-7 text-[15px] font-bold text-[#0B1A33] transition-colors hover:bg-mint-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-200"
              >
                {t('visitor.contact.heroCtaMessage')}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </a>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[52px] items-center justify-center gap-2.5 border border-white/20 bg-white/5 px-6 text-[15px] font-semibold text-white backdrop-blur-sm transition-colors hover:border-white/35 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-200"
              >
                <WhatsappGlyph className="h-5 w-5 text-[#25D366]" />
                {t('visitor.contact.heroCtaWhatsapp')}
              </a>
            </div>

            {/* Coordonnées brutes — aucun cadre, aucun pilule */}
            <div className="mt-10 space-y-2.5 text-[13px] leading-6 text-white/75">
              <p className="flex items-start gap-2.5">
                <MapPin size={16} className="mt-0.5 shrink-0 text-mint-300" aria-hidden="true" />
                {t('visitor.contact.heroMetaAddress')}
              </p>
              <p className="flex items-center gap-2.5">
                <Phone size={16} className="shrink-0 text-mint-300" aria-hidden="true" />
                <span className="tabular-nums">{t('visitor.contact.heroMetaPhones')}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Mail size={16} className="shrink-0 text-mint-300" aria-hidden="true" />
                <a href={`mailto:${SUPPORT_EMAIL}`} className="underline-offset-4 transition-colors hover:text-white hover:underline">
                  {SUPPORT_EMAIL}
                </a>
              </p>
            </div>
          </div>

          {/* ── Visuel « dispatch » : une vraie demande qui arrive ── */}
          <div aria-hidden="true" className="relative mx-auto hidden h-[400px] w-full max-w-[440px] select-none lg:block">
            {/* carte demande entrante */}
            <div
              className="float-slow absolute left-0 top-0 w-[330px] rounded-2xl border border-white/10 bg-white p-5 text-primary-900 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.55)]"
              style={{ ['--float-rotate' as string]: '-2deg', transform: 'rotate(-2deg)' }}
            >
              <div className="flex items-center gap-2 border-b border-primary-500/10 pb-3">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
                <span className="ml-2 font-mono text-[10px] uppercase tracking-widest text-primary-400">medisecours · contact</span>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#0F2C52] text-white">
                  <UserRound size={22} strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[14px] font-bold leading-5 text-primary-900">{t('visitor.contact.heroVisualTitle')}</span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-primary-500">{t('visitor.contact.heroVisualMotif')}</span>
                </span>
              </div>
              <p className="mt-4 rounded-xl bg-[#F4F2EE] p-3.5 text-[12.5px] leading-6 text-primary-800">
                {t('visitor.contact.heroVisualBody')}
              </p>
              <div className="mt-4 flex items-center justify-between text-[11px] text-primary-500">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Clock3 size={12} aria-hidden="true" /> 14:32
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0E7A5F]">
                  <Check size={13} strokeWidth={3} aria-hidden="true" />
                  {t('visitor.contact.heroVisualSupport')}
                </span>
              </div>
            </div>

            {/* toast admin notifié */}
            <div
              className="float-slow absolute right-0 top-[218px] w-[290px] rounded-2xl border border-mint-400/25 bg-[#0F2C52]/95 p-4 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.6)] backdrop-blur"
              style={{ ['--float-rotate' as string]: '2.4deg', animationDelay: '-3.5s', transform: 'rotate(2.4deg)' }}
            >
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-mint-400/15 text-mint-300">
                  <BellRing size={19} strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-bold leading-5 text-mint-300">{t('visitor.contact.heroVisualAdmin')}</span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-white/75">{t('visitor.contact.heroVisualAdminText')}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Légende sous le hero */}
        <p className="relative mx-auto flex w-full max-w-[1180px] items-center justify-center gap-3 border-t border-white/10 bg-[#0B1A33]/80 px-5 py-4 text-[12px] leading-6 text-white/55 backdrop-blur-sm sm:px-8 sm:text-center">
          {t('visitor.contact.heroVisualCaption')}
        </p>
      </header>

      {/* ══════════════ CANAUX ══════════════ */}
      <section aria-labelledby="contact-channels-title" className="mx-auto w-full max-w-none px-3 pt-14 sm:px-4 sm:pt-16">
        <div className="w-full">
          <h2 id="contact-channels-title" className="ms-display text-2xl font-semibold text-primary-900 sm:text-3xl dark:text-white">
            {t('visitor.contact.channelsTitle')}
          </h2>
          <p className="mt-2 w-full whitespace-nowrap overflow-x-auto text-[15px] leading-7 text-primary-600 dark:text-primary-100/80">{t('visitor.contact.channelsLede')}</p>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* Email pré-identifié */}
          <a
            href={mailHref}
            className="group relative flex min-h-[180px] flex-col border border-primary-500/12 bg-white p-5 shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-1 hover:border-mint-500/50 hover:shadow-[var(--shadow-lift)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-500 dark:border-white/10 dark:bg-primary-800"
          >
            <ArrowUpRight size={17} className="absolute right-4 top-4 text-primary-300 transition-colors group-hover:text-mint-600 dark:text-primary-400 dark:group-hover:text-mint-300" aria-hidden="true" />
            <Mail size={30} strokeWidth={1.6} className="text-[#0F2C52] dark:text-mint-300" aria-hidden="true" />
            <span className="mt-4 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#8A97A8] dark:text-primary-300">
              {t('visitor.contact.channelsEmailKicker')}
            </span>
            <span className="mt-1 break-all text-[13px] font-bold leading-6 text-primary-900 underline-offset-4 group-hover:underline dark:text-white">
              {SUPPORT_EMAIL}
            </span>
            <span className="mt-2 text-[12px] leading-5 text-primary-500 dark:text-primary-200">{t('visitor.contact.channelsEmailText')}</span>
          </a>

          {/* WhatsApp pré-identifié */}
          <a
            href={whatsappHref}
            target="_blank"
            rel="noreferrer"
            className="group relative flex min-h-[180px] flex-col border border-primary-500/12 bg-white p-5 shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-1 hover:border-mint-500/50 hover:shadow-[var(--shadow-lift)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-500 dark:border-white/10 dark:bg-primary-800"
          >
            <ArrowUpRight size={17} className="absolute right-4 top-4 text-primary-300 transition-colors group-hover:text-mint-600 dark:text-primary-400 dark:group-hover:text-mint-300" aria-hidden="true" />
            <WhatsappGlyph className="h-[30px] w-[30px] text-[#25D366]" />
            <span className="mt-4 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#8A97A8] dark:text-primary-300">
              {t('visitor.contact.channelsWhatsappKicker')}
            </span>
            <span className="mt-1 text-[14px] font-bold leading-6 text-primary-900 tabular-nums underline-offset-4 group-hover:underline dark:text-white">
              {WHATSAPP_LABEL}
            </span>
            <span className="mt-2 text-[12px] leading-5 text-primary-500 dark:text-primary-200">{t('visitor.contact.channelsWhatsappText')}</span>
          </a>

          {/* Téléphones cliquables */}
          <div className="relative flex min-h-[180px] flex-col border border-primary-500/12 bg-white p-5 shadow-[var(--shadow-card)] dark:border-white/10 dark:bg-primary-800">
            <Phone size={30} strokeWidth={1.6} className="text-[#0F2C52] dark:text-mint-300" aria-hidden="true" />
            <span className="mt-4 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#8A97A8] dark:text-primary-300">
              {t('visitor.contact.channelsPhoneKicker')}
            </span>
            <span className="mt-1 flex flex-col gap-1">
              {PHONES.map((phone) => (
                <a
                  key={phone.href}
                  href={phone.href}
                  className="text-[14px] font-bold leading-6 text-primary-900 tabular-nums underline-offset-4 transition-colors hover:text-mint-700 hover:underline dark:text-white dark:hover:text-mint-300"
                >
                  {phone.label}
                </a>
              ))}
            </span>
            <span className="mt-2 text-[12px] leading-5 text-primary-500 dark:text-primary-200">{t('visitor.contact.channelsPhoneText')}</span>
          </div>

          {/* Adresse + itinéraire */}
          <a
            href={MAPS_LINK}
            target="_blank"
            rel="noreferrer"
            className="group relative flex min-h-[180px] flex-col border border-primary-500/12 bg-white p-5 shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-1 hover:border-mint-500/50 hover:shadow-[var(--shadow-lift)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-500 dark:border-white/10 dark:bg-primary-800"
          >
            <ArrowUpRight size={17} className="absolute right-4 top-4 text-primary-300 transition-colors group-hover:text-mint-600 dark:text-primary-400 dark:group-hover:text-mint-300" aria-hidden="true" />
            <MapPin size={30} strokeWidth={1.6} className="text-[#0F2C52] dark:text-mint-300" aria-hidden="true" />
            <span className="mt-4 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#8A97A8] dark:text-primary-300">
              {t('visitor.contact.channelsAddressKicker')}
            </span>
            <span className="mt-1 text-[14px] font-bold leading-6 text-primary-900 dark:text-white">
              {t('visitor.contact.channelsAddressText')}
            </span>
            <span className="mt-2 text-[12px] font-medium leading-5 text-mint-700 dark:text-mint-300">{t('visitor.contact.channelsAddressCta')} →</span>
          </a>
        </div>
      </section>

      {/* ══════════════ FORMULAIRE + ASIDE ══════════════ */}
      <section id="formulaire" className="mx-auto grid w-full max-w-[1180px] scroll-mt-24 gap-6 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-8">
        {/* Formulaire */}
        <form
          className="border border-primary-500/12 bg-white p-6 shadow-[var(--shadow-lift)] sm:p-9 dark:border-white/10 dark:bg-primary-800"
          onSubmit={submit}
          noValidate
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-primary-900 sm:text-2xl dark:text-white">{t('visitor.contact.formTitle')}</h2>
            {displayName ? (
              <span className="hidden shrink-0 items-center gap-1.5 text-[11px] font-semibold text-mint-700 sm:inline-flex dark:text-mint-300">
                <Check size={13} strokeWidth={3} aria-hidden="true" />
                {t('visitor.contact.formAutofill', { name: displayName })}
              </span>
            ) : null}
          </div>
          {displayName ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-mint-700 sm:hidden dark:text-mint-300">
              <Check size={13} strokeWidth={3} aria-hidden="true" />
              {t('visitor.contact.formAutofill', { name: displayName })}
            </p>
          ) : null}

          {/* Honeypot */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label htmlFor="contact-website">Website</label>
            <input
              id="contact-website"
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
            />
          </div>

          {status === 'error' && errorMessage && (
            <p
              className="mt-5 flex items-start gap-2 border border-urgence-200 bg-urgence-50 p-3 text-[13px] font-medium leading-6 text-urgence-900 dark:border-urgence-500/30 dark:bg-urgence-500/10 dark:text-urgence-200"
              role="alert"
            >
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {errorMessage}
            </p>
          )}

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="contact-name" className={labelClass}>{t('visitor.contact.nameLabel')}</label>
              <input
                id="contact-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                autoComplete="name"
                disabled={status === 'submitting'}
                placeholder={t('visitor.contact.namePlaceholder')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="contact-email" className={labelClass}>{t('visitor.contact.emailLabel')}</label>
              <input
                id="contact-email"
                type="email"
                required
                maxLength={180}
                autoComplete="email"
                inputMode="email"
                disabled={status === 'submitting'}
                placeholder="nom@exemple.cm"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="contact-motif" className={labelClass}>{t('visitor.contact.motifLabel')}</label>
              <select
                id="contact-motif"
                value={motif}
                disabled={status === 'submitting'}
                onChange={(e) => setMotif(e.target.value as Motif)}
                className={inputClass}
              >
                {MOTIFS.map((value) => (
                  <option key={value} value={value}>{t(MOTIF_KEYS[value])}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="contact-subject" className={labelClass}>{t('visitor.contact.subjectLabel')}</label>
              <input
                id="contact-subject"
                type="text"
                maxLength={160}
                disabled={status === 'submitting'}
                placeholder={t('visitor.contact.subjectPlaceholder')}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="mt-5">
            <label htmlFor="contact-message" className={labelClass}>{t('visitor.contact.messageLabel')}</label>
            <textarea
              id="contact-message"
              required
              minLength={MIN_MESSAGE}
              maxLength={MAX_MESSAGE}
              rows={5}
              disabled={status === 'submitting'}
              placeholder={t('visitor.contact.messagePlaceholder')}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full border border-primary-500/25 bg-white px-3 py-3 text-sm leading-6 text-primary-900 outline-none transition-all placeholder:text-primary-400 focus:border-mint-500 focus:ring-2 focus:ring-mint-500/25 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-primary-300"
            />
            <p className="mt-1 text-right text-[11px] tabular-nums text-primary-400 dark:text-primary-300">
              {message.trim().length}/{MAX_MESSAGE}
            </p>
          </div>

          <div className="mt-2 flex items-start gap-3">
            <input
              id="contact-consent"
              type="checkbox"
              checked={consent}
              disabled={status === 'submitting'}
              onChange={(e) => {
                setConsent(e.target.checked)
                if (e.target.checked && status === 'error') {
                  setStatus('idle')
                  setErrorMessage(null)
                }
              }}
              className="mt-0.5 h-5 w-5 accent-[#0F2C52] dark:accent-[#34D399]"
            />
            <label htmlFor="contact-consent" className="text-[12px] leading-6 text-primary-600 dark:text-primary-200">
              {t('visitor.contact.consent')}{' '}
              <Link href="/confidentialite" className="font-semibold underline underline-offset-2 hover:text-mint-700 dark:hover:text-mint-300">
                {t('visitor.legal.privacy.title')}
              </Link>
            </label>
          </div>

          <button
            type="submit"
            disabled={status === 'submitting'}
            className="mt-6 inline-flex h-13 min-h-[52px] w-full items-center justify-center gap-2.5 bg-[#0F2C52] px-8 text-[15px] font-bold text-white transition-all hover:bg-[#0B1A33] disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto dark:bg-mint-400 dark:text-[#0F2C52] dark:hover:bg-mint-300"
          >
            {status === 'submitting'
              ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              : <Send className="h-5 w-5" aria-hidden="true" />}
            {status === 'submitting' ? t('visitor.contact.sending') : t('visitor.contact.submit')}
          </button>
        </form>

        {/* Aside : carte, réseaux */}
        <div className="flex flex-col gap-6">
          {/* Carte */}
          <div className="overflow-hidden border border-primary-500/12 bg-white shadow-[var(--shadow-card)] dark:border-white/10 dark:bg-primary-800">
            <iframe
              src={MAP_EMBED_SRC}
              title={t('visitor.contact.mapEmbedTitle')}
              className="h-96 w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
            <div className="p-5 sm:p-6">
              <h3 className="text-[15px] font-bold leading-6 text-primary-900 dark:text-white">{t('visitor.contact.mapTitle')}</h3>
              <p className="mt-1.5 text-[13px] leading-6 text-primary-600 dark:text-primary-100/80">{t('visitor.contact.mapText')}</p>
              <a
                href={MAPS_LINK}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-bold text-mint-700 underline-offset-4 hover:text-mint-600 hover:underline dark:text-mint-300 dark:hover:text-mint-200"
              >
                {t('visitor.contact.mapCta')}
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Réseaux sociaux — icônes cliquables uniquement */}
          <div className="border border-primary-500/12 bg-white p-6 shadow-[var(--shadow-card)] dark:border-white/10 dark:bg-primary-800">
            <h3 className="text-center text-[15px] font-bold text-primary-900 dark:text-white">
              {t('visitor.contact.socialCardTitle')}
            </h3>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-4 py-1 sm:gap-5">
              {SOCIAL_PROFILES.map((profile) => (
                <a
                  key={profile.network}
                  href={profile.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t('visitor.contact.socialOpenAria', { network: profile.label })}
                  title={profile.label}
                  className="rounded-2xl transition-transform duration-200 hover:-translate-y-1 hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-500"
                >
                  <SocialIcon network={profile.network} className="h-11 w-11 sm:h-12 sm:w-12" />
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════ FAQ ══════════════ */}
      <section aria-labelledby="contact-faq-title" className="border-t border-primary-500/10 bg-[#EDEFF3] dark:border-white/5 dark:bg-primary-900/60">
        <div className="mx-auto w-full max-w-[1180px] px-5 py-14 sm:px-8 sm:py-16">
          <div className="max-w-2xl">
            <h2 id="contact-faq-title" className="ms-display text-2xl font-semibold text-primary-900 sm:text-3xl dark:text-white">
              {t('visitor.contact.faqTitle')}
            </h2>
            <p className="mt-2 text-[15px] leading-7 text-primary-600 dark:text-primary-100/80">{t('visitor.contact.faqLede')}</p>
          </div>

          <div className="mt-9 grid gap-x-10 gap-y-10 md:grid-cols-2">
            {faqGroups.map((group) =>
              group.items.length === 0 ? null : (
                <div key={group.id}>
                  <h3 className="border-l-[3px] border-mint-500 pl-3 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#0E7A5F] dark:text-mint-300">
                    {group.title}
                  </h3>
                  <div className="mt-3 divide-y divide-primary-500/10 dark:divide-white/10">
                    {group.items.map((item, index) => (
                      <FaqItem
                        key={`${group.id}-${index}`}
                        q={item.q}
                        a={item.a}
                        open={openFaq === `${group.id}-${index}`}
                        onToggle={() => setOpenFaq(openFaq === `${group.id}-${index}` ? null : `${group.id}-${index}`)}
                      />
                    ))}
                  </div>
                </div>
              ),
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
