'use client'

import { useState } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Copy, Home, LifeBuoy, Mail, RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import BrandLogo from '../layout/BrandLogo'

export type ErrorKind = 'notFound' | 'serverError' | 'forbidden' | 'unauthorized' | 'unavailable'

/**
 * Écrans d'erreur de la plateforme.
 *
 * Composition éditoriale assumée : photo d'établissement sous voile navy à
 * gauche, contenu calme à droite. Un seul titre porte le message ; aucun
 * sur-titre decoratif. Le geste "détail technique" ouvre un panneau de
 * diagnostic copiable tel quel pour le support. Aucun numéro d'aide non
 * opérationnel n'est affiché ; le support lit chaque message.
 */
export default function ErrorShell({
  kind,
  digest,
  retry,
  homeHref = '/',
  error,
}: {
  kind: ErrorKind
  digest?: string
  retry?: () => void
  homeHref?: string
  error?: (Error & { digest?: string }) | null
}) {
  const { t, i18n } = useTranslation()
  const reducedMotion = useReducedMotion()
  const [copied, setCopied] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)

  const code = t(`common.errors.${kind}.code`)
  const title = t(`common.errors.${kind}.title`)
  const description = t(`common.errors.${kind}.description`)
  const incidentDigest = digest ?? error?.digest

  const buildReport = () => {
    const lines = [
      'MediSecours+ - Rapport technique',
      `Date : ${new Date().toISOString()}`,
      `URL : ${typeof window !== 'undefined' ? window.location.href : 'serveur'}`,
      `Langue : ${i18n.language}`,
      `Incident : ${error?.name ?? 'Error'}${error?.message ? ` - ${error.message}` : ''}`,
      incidentDigest ? `Digest : ${incidentDigest}` : null,
      typeof navigator !== 'undefined' ? `Navigateur : ${navigator.userAgent}` : null,
      error?.stack ? `\nPile :\n${error.stack.slice(0, 2000)}` : null,
    ].filter((line): line is string => Boolean(line))

    return lines.join('\n')
  }

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(buildReport())
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  const fade = (delay: number) => ({
    initial: reducedMotion ? false : { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] as const },
  })

  const showLog = Boolean(error || incidentDigest)

  return (
    <div className="relative isolate flex min-h-dvh w-full bg-sable text-primary-600 dark:bg-primary-900 dark:text-primary-100">
      <div className="grid w-full lg:grid-cols-[0.92fr_1.08fr]">
        {/* Panneau photo : l'établissement au travail, voile navy */}
        <aside className="relative isolate flex min-h-[240px] flex-col overflow-hidden bg-[#0d2340] text-white sm:min-h-[280px] lg:min-h-dvh">
          {/* Image par balise img, volontairement : la page de secours doit s'afficher même si l'optimiseur next/image est cassé */}
          <img
            src="/images/landing/hero-consultation.jpg"
            alt={t('common.errors.photoCaption')}
            className="absolute inset-0 -z-10 h-full w-full object-cover object-[62%_28%]"
          />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#0c1f38] via-[#12294a]/60 to-[#0c1f38]/30" />

          <div className="relative flex items-center p-6 sm:p-9 lg:p-12">
            <BrandLogo size="md" priority variant="on-dark" />
          </div>

          <div className="relative flex flex-1 flex-col items-start justify-end p-6 sm:p-9 lg:p-12">
            <motion.p
              {...fade(0.05)}
              aria-hidden="true"
              className="select-none font-display text-[6.5rem] font-extrabold leading-[0.82] tracking-[-0.05em] text-white/95 sm:text-[9rem] lg:text-[11rem]"
            >
              {code.replace(/\D/g, '') || '!'}
            </motion.p>
            <motion.p {...fade(0.14)} className="mt-6 whitespace-nowrap text-[11px] font-medium text-white/80 sm:text-[13px] lg:text-[15px]">
              {t('common.errors.photoLine')}
            </motion.p>
            <p className="mt-7 whitespace-nowrap text-[9px] leading-4 text-white/40 sm:text-[10px]">
              {t('common.errors.photoCaption')}
            </p>
          </div>
        </aside>

        {/* Panneau contenu */}
        <main className="relative flex min-w-0 flex-col justify-center bg-white px-6 py-12 sm:px-10 lg:px-16 dark:bg-primary-800">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 top-10 h-64 w-64 rounded-full bg-mint-100/50 blur-3xl dark:bg-mint-500/10"
          />
          <div className="relative mx-auto w-full max-w-[640px]">
            <motion.h1
              {...fade(0.12)}
              className="error-display text-center text-primary-500 dark:text-white"
            >
              {title}
            </motion.h1>

            <motion.p {...fade(0.18)} className="mt-5 text-center text-base leading-7 text-primary-400 dark:text-primary-200">
              {description}
            </motion.p>

            <motion.div {...fade(0.24)} className="mt-8 flex flex-wrap items-center justify-center gap-3">
              {kind === 'unauthorized' ? (
                <>
                  <Link
                    href="/login"
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary-900 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-800 focus:outline-none focus:ring-4 focus:ring-mint-400/40"
                  >
                    {t('common.errors.unauthorized.primary')}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/register"
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#F5F2EA] px-6 text-sm font-semibold text-[#0F2C52] transition hover:bg-[#EDE9DD] focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:bg-primary-700 dark:text-white dark:hover:bg-white/10"
                  >
                    {t('common.errors.unauthorized.secondary')}
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href={homeHref}
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary-900 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-800 focus:outline-none focus:ring-4 focus:ring-mint-400/40"
                  >
                    <Home className="h-4 w-4" aria-hidden="true" />
                    {t('common.errors.home')}
                  </Link>
                  {retry ? (
                    <button
                      type="button"
                      onClick={retry}
                      className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#F5F2EA] px-6 text-sm font-semibold text-[#0F2C52] transition hover:bg-[#EDE9DD] focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:bg-primary-700 dark:text-white dark:hover:bg-white/10"
                    >
                      <RotateCw className="h-4 w-4" aria-hidden="true" />
                      {t('common.errors.retry')}
                    </button>
                  ) : kind === 'unavailable' ? (
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#F5F2EA] px-6 text-sm font-semibold text-[#0F2C52] transition hover:bg-[#EDE9DD] focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:bg-primary-700 dark:text-white dark:hover:bg-white/10"
                    >
                      <RotateCw className="h-4 w-4" aria-hidden="true" />
                      {t('common.errors.retry')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => window.history.back()}
                      className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#F5F2EA] px-6 text-sm font-semibold text-[#0F2C52] transition hover:bg-[#EDE9DD] focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:bg-primary-700 dark:text-white dark:hover:bg-white/10"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      {t('common.errors.back')}
                    </button>
                  )}
                </>
              )}
            </motion.div>

            {/* Détail technique : visible uniquement quand une erreur est transmise */}
            {showLog ? (
              <div className="mt-7 flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => setDetailsOpen((value) => !value)}
                  aria-expanded={detailsOpen}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#51617A] underline decoration-[#D8D2C2] decoration-2 underline-offset-4 transition hover:text-[#0F2C52] dark:text-primary-200 dark:hover:text-white"
                >
                  {detailsOpen ? t('common.errors.detailsHide') : t('common.errors.detailsShow')}
                  <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${detailsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>

                {detailsOpen ? (
                  <div className="mt-3 w-full overflow-hidden rounded-2xl bg-[#0B1220] shadow-lg shadow-[#0B1220]/20">
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-mint-300/90">
                        {t('common.errors.detailsTitle')}
                      </p>
                      <button
                        type="button"
                        onClick={copyReport}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-mono text-[10px] font-semibold text-white/70 transition hover:bg-white/10 hover:text-white"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-mint-400" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                        {copied ? t('common.errors.copied') : t('common.errors.copyReport')}
                      </button>
                    </div>
                    <pre className="max-h-56 overflow-auto px-4 pb-4 font-mono text-[11px] leading-5 text-[#C9D6F2]">{buildReport()}</pre>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Support : bloc d'aide pleinement visible */}
            <div className="mt-8 flex flex-col gap-5 rounded-2xl bg-[#EEF4EC] p-5 sm:flex-row sm:items-center dark:bg-mint-500/10">
              <span className="mx-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#DCEBDD] text-[#0E7A5F] sm:mx-0 dark:bg-mint-500/20 dark:text-mint-300">
                <LifeBuoy className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 text-center sm:text-left">
                <p className="text-[15px] font-semibold text-[#0F2C52] dark:text-white">{t('common.errors.supportTitle')}</p>
                <p className="mt-0.5 text-[13px] leading-5 text-[#3F5245] dark:text-mint-100/80">{t('common.errors.supportBody')}</p>
              </div>
              <a
                href="mailto:support@medisecours.batirlepays.com"
                className="mx-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-primary-900 px-5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-primary-800 sm:mx-0"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                {t('common.errors.supportCta')}
              </a>
            </div>

            {/* Signature de la plateforme : nom et devise sur la même ligne */}
            <div className="mt-8 flex items-center justify-center gap-3 whitespace-nowrap">
              <svg viewBox="0 0 44 24" width="38" height="21" aria-hidden="true" className="shrink-0">
                <path
                  d="M2 12h9l3.5-8 4.5 16 3.5-10 3 4.5H42"
                  fill="none"
                  stroke="#0E7A5F"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="dark:stroke-mint-400"
                />
              </svg>
              <p className="flex items-baseline gap-2">
                <span className="font-display text-[14px] font-extrabold leading-none text-primary-500 sm:text-[15px] dark:text-white">MediSecours+</span>
                <span aria-hidden="true" className="text-[#B9C4CB]">·</span>
                <span className="text-[10px] leading-none text-[#51617A] sm:text-[11px] dark:text-primary-200">
                  {t('common.errors.tagline')}
                </span>
              </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
