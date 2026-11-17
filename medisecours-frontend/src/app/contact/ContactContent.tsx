'use client'

import { FormEvent, useState } from 'react'
import Link from 'next/link'
import {
  CheckCircle2,
  ChevronRight,
  Loader2,
  Mail,
  MapPin,
  Send,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { emergencyCallHref, EMERGENCY_NUMBER } from '@/config/firstAid'

const SUPPORT_EMAIL = 'contact@medisecours.batirlepays.com'
const MIN_MESSAGE = 10
const MAX_MESSAGE = 5000
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const MOTIFS = ['general', 'compte', 'donnees', 'signalement', 'etablissement', 'presse'] as const
type Motif = (typeof MOTIFS)[number]

// Les valeurs envoyées au backend sont stables ; seules les étiquettes changent de langue.
const MOTIF_KEYS: Record<Motif, string> = {
  general: 'visitor.contact.motifGeneral',
  compte: 'visitor.contact.motifAccount',
  donnees: 'visitor.contact.motifData',
  signalement: 'visitor.contact.motifReport',
  etablissement: 'visitor.contact.motifEstablishment',
  presse: 'visitor.contact.motifPress',
}

export default function ContactContent() {
  const { t, i18n } = useTranslation()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [motif, setMotif] = useState<Motif>('general')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [consent, setConsent] = useState(false)
  const [website, setWebsite] = useState('') // honeypot
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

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
        statusCode === 422 && serverMessage
          ? serverMessage
          : t('visitor.contact.errorGeneric'),
      )
      setStatus('error')
    }
  }

  const inputClass =
    'h-11 w-full border border-primary-500/30 bg-white px-3 text-sm text-primary-900 outline-none transition-colors placeholder:text-primary-400 focus:border-primary-500 focus:ring-1 focus:ring-primary-500 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-primary-300'
  const labelClass = 'mb-1.5 block text-xs font-bold uppercase tracking-[0.04em] text-primary-500 dark:text-primary-100'

  if (status === 'success') {
    return (
      <div className="ms-page">
        <div className="mx-auto flex w-full max-w-2xl flex-col items-center px-5 py-20 text-center">
          <span
            className="grid h-16 w-16 place-items-center rounded-md bg-mint-100 text-mint-700 dark:bg-mint-500/15 dark:text-mint-300"
            aria-hidden="true"
          >
            <CheckCircle2 size={34} strokeWidth={1.8} />
          </span>
          <h1 className="ms-display mt-6 text-3xl sm:text-4xl">{t('visitor.contact.successTitle')}</h1>
          <p className="ms-lede mt-4">{t('visitor.contact.successDesc')}</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-11 items-center border-2 border-primary-500 px-6 text-sm font-semibold text-primary-600 transition-colors hover:bg-primary-500 hover:text-white dark:border-white/25 dark:text-white dark:hover:bg-white/10"
            >
              {t('visitor.contact.sendAnother')}
            </button>
            <Link
              href="/"
              className="inline-flex h-11 items-center gap-2 text-sm font-semibold text-mint-700 underline underline-offset-4 hover:text-mint-600 dark:text-mint-400"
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
      <div className="mx-auto w-full max-w-[1180px] px-5 py-12 sm:py-16 lg:py-20">
        <header className="max-w-3xl">
          <h1 className="ms-display text-3xl sm:text-5xl">{t('visitor.contact.title')}</h1>
          <p className="ms-lede mt-4">{t('visitor.contact.intro')}</p>
        </header>

        <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
          {/* ── Coordonnées ─────────────────────────────────────── */}
          <div className="space-y-5">
            <ul className="divide-y divide-primary-500/10 border border-primary-500/15 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-white/5">
              <li className="flex items-start gap-4 p-5">
                <span
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-md bg-[var(--color-ms-100)] text-primary-500 dark:bg-white/10 dark:text-primary-100"
                  aria-hidden="true"
                >
                  <Mail size={20} strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-primary-500 dark:text-white">
                    {t('visitor.contact.supportEmailLabel')}
                  </span>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="mt-1 block break-all text-sm font-semibold text-primary-900 underline underline-offset-2 hover:text-mint-700 dark:text-white dark:hover:text-mint-400"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  <span className="mt-1 block text-xs text-primary-400 dark:text-primary-300">
                    {t('visitor.contact.supportEmailNote')}
                  </span>
                </span>
              </li>
              <li className="flex items-start gap-4 p-5">
                <span
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-md bg-[var(--color-ms-100)] text-primary-500 dark:bg-white/10 dark:text-primary-100"
                  aria-hidden="true"
                >
                  <MapPin size={20} strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-primary-500 dark:text-white">
                    {t('visitor.legal.mentions.title')}
                  </span>
                  <span className="mt-1 block text-sm text-primary-900 dark:text-primary-100">
                    {t('visitor.footer.addressLine')}
                  </span>
                </span>
              </li>
            </ul>

            {/* Bandeau urgence - le rouge est réservé à ça, sur ce site. */}
            <div
              className="flex items-start gap-3 border border-urgence-200 bg-urgence-50 p-4 dark:border-urgence-500/30 dark:bg-urgence-500/10"
              role="note"
            >
              <ShieldAlert
                className="mt-0.5 h-5 w-5 shrink-0 text-urgence-600 dark:text-urgence-400"
                aria-hidden="true"
              />
              <p className="text-xs leading-6 text-urgence-900 dark:text-urgence-200">
                {t('visitor.contact.emergencyNote', { number: EMERGENCY_NUMBER })}{' '}
                <a href={emergencyCallHref()} className="font-bold underline underline-offset-2">
                  {t('visitor.footer.emergencyItem', { number: EMERGENCY_NUMBER })}
                </a>
              </p>
            </div>
          </div>

          {/* ── Formulaire ─────────────────────────────────────── */}
          <form
            className="border border-primary-500/15 bg-white p-6 shadow-[var(--shadow-card)] sm:p-8 dark:border-white/10 dark:bg-white/5"
            onSubmit={submit}
            noValidate
          >
            <h2 className="font-display text-lg font-semibold text-primary-500 dark:text-white">
              {t('visitor.contact.formTitle')}
            </h2>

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
                className="mt-4 flex items-start gap-2 border border-urgence-200 bg-urgence-50 p-3 text-xs font-medium leading-5 text-urgence-900 dark:border-urgence-500/30 dark:bg-urgence-500/10 dark:text-urgence-200"
                role="alert"
              >
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {errorMessage}
              </p>
            )}

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="contact-name" className={labelClass}>
                  {t('visitor.contact.nameLabel')}
                </label>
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
                  onChange={(event) => setName(event.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="contact-email" className={labelClass}>
                  {t('visitor.contact.emailLabel')}
                </label>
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
                  onChange={(event) => setEmail(event.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="contact-motif" className={labelClass}>
                  {t('visitor.contact.motifLabel')}
                </label>
                <select
                  id="contact-motif"
                  value={motif}
                  disabled={status === 'submitting'}
                  onChange={(event) => setMotif(event.target.value as Motif)}
                  className={inputClass}
                >
                  {MOTIFS.map((value) => (
                    <option key={value} value={value}>
                      {t(MOTIF_KEYS[value])}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="contact-subject" className={labelClass}>
                  {t('visitor.contact.subjectLabel')}
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  maxLength={160}
                  disabled={status === 'submitting'}
                  placeholder={t('visitor.contact.subjectPlaceholder')}
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="mt-5">
              <label htmlFor="contact-message" className={labelClass}>
                {t('visitor.contact.messageLabel')}
              </label>
              <textarea
                id="contact-message"
                required
                minLength={MIN_MESSAGE}
                maxLength={MAX_MESSAGE}
                rows={5}
                disabled={status === 'submitting'}
                placeholder={t('visitor.contact.messagePlaceholder')}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                className="w-full border border-primary-500/30 bg-white px-3 py-3 text-sm leading-6 text-primary-900 outline-none transition-colors placeholder:text-primary-400 focus:border-primary-500 focus:ring-1 focus:ring-primary-500 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-primary-300"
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
                onChange={(event) => {
                  setConsent(event.target.checked)
                  if (event.target.checked && status === 'error') {
                    setStatus('idle')
                    setErrorMessage(null)
                  }
                }}
                className="mt-0.5 h-5 w-5 accent-[#1E3A5F] dark:accent-[#34D399]"
              />
              <label htmlFor="contact-consent" className="text-xs leading-6 text-primary-500 dark:text-primary-200">
                {t('visitor.contact.consent')}{' '}
                <Link
                  href="/confidentialite"
                  className="font-semibold underline underline-offset-2 hover:text-mint-700 dark:hover:text-mint-400"
                >
                  {t('visitor.legal.privacy.title')}
                </Link>
              </label>
            </div>

            <button
              type="submit"
              disabled={status === 'submitting'}
              className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 bg-primary-500 text-sm font-bold text-white transition-colors hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-70 dark:bg-mint-500 dark:text-primary-900 dark:hover:bg-mint-400 sm:w-auto sm:px-10"
            >
              {status === 'submitting'
                ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                : <Send className="h-4 w-4" aria-hidden="true" />}
              {status === 'submitting' ? t('visitor.contact.sending') : t('visitor.contact.submit')}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
