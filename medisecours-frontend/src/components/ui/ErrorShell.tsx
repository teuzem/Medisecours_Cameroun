'use client'

import { useState } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Check, Copy, Home, Mail, RotateCw, Siren } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import BrandLogo from '../layout/BrandLogo'

export type ErrorKind = 'notFound' | 'serverError' | 'forbidden' | 'unauthorized'

/**
 * Écrans d'erreur de la plateforme.
 *
 * La composition reprend l'exigence visuelle de l'application : photo
 * d'établissement voile navy, logo, et contenu en pleine page dans le panneau
 * clair. Aucun texte décoratif creux : une phrase claire pour dire ce qui se
 * passe, des actions utilisables, un accès direct au support et au 119 en
 * cas d'urgence vitale. Le bouton copier la référence transmet l'erreur au
 * support sans ressaisie.
 */
export default function ErrorShell({
  kind,
  digest,
  retry,
  homeHref = '/',
}: {
  kind: ErrorKind
  digest?: string
  retry?: () => void
  homeHref?: string
}) {
  const { t } = useTranslation()
  const reducedMotion = useReducedMotion()
  const [copied, setCopied] = useState(false)

  const code = t(`common.errors.${kind}.code`)
  const chip = t(`common.errors.${kind}.chip`)
  const title = t(`common.errors.${kind}.title`)
  const description = t(`common.errors.${kind}.description`)

  const copyDigest = async () => {
    if (!digest) return
    try {
      await navigator.clipboard.writeText(digest)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  const fade = (delay: number) => ({
    initial: reducedMotion ? false : { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] as const },
  })

  return (
    <div className="relative isolate flex min-h-dvh w-full bg-sable text-primary-600 dark:bg-primary-900 dark:text-primary-100">
      <div className="grid w-full lg:grid-cols-[1.05fr_1fr]">
        {/* Panneau photo : l'établissement au travail, voile navy */}
        <aside className="relative isolate flex min-h-[220px] flex-col overflow-hidden bg-primary-500 text-white sm:min-h-[260px] lg:min-h-dvh dark:bg-primary-700">
          {/* Image par balise img, volontairement : la page de secours doit s'afficher même si l'optimiseur next/image est cassé */}
          <img
            src="/images/landing/hero-consultation.jpg"
            alt={t('common.errors.photoCaption')}
            className="absolute inset-0 -z-10 h-full w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-gradient-to-b from-[#0d2340]/90 via-[#1e3a5f]/55 to-[#0d2340]/92"
          />
          <div className="relative flex items-center justify-between gap-4 p-6 sm:p-9 lg:p-12">
            <BrandLogo size="md" priority variant="on-dark" />
            <span className="hidden items-center gap-2 border border-white/30 bg-black/20 px-3 py-1.5 text-[11px] font-semibold text-white/90 sm:inline-flex">
              <Siren className="h-3.5 w-3.5 text-mint-300" aria-hidden="true" />
              MediSecours+ · 24/7
            </span>
          </div>
          <div className="relative flex flex-1 flex-col items-start justify-end p-6 sm:p-9 lg:p-12">
            <motion.p
              {...fade(0.05)}
              aria-hidden="true"
              className="font-display text-[7rem] font-black leading-[0.85] tracking-tight text-white/90 sm:text-[10rem] lg:text-[12rem]"
            >
              {code.replace(/\D/g, '') || '4'}
            </motion.p>
            <p className="mt-4 hidden max-w-[26rem] text-xs leading-5 text-white/55 sm:block">
              {t('common.errors.photoCaption')} · {t('common.errors.photoCredit')}
            </p>
          </div>
        </aside>

        {/* Panneau contenu */}
        <main className="flex min-w-0 flex-col justify-center bg-white px-6 py-10 dark:bg-primary-800 sm:px-10 lg:px-16">
          <div className="mx-auto w-full max-w-[480px]">
            <motion.p
              {...fade(0.12)}
              className="inline-flex w-fit items-center gap-2 border border-[#E4DED0] bg-[#FBFAF6] px-3 py-1.5 font-mono text-[11px] font-semibold tracking-[0.08em] text-[#51617A] dark:border-white/15 dark:bg-white/5 dark:text-primary-200"
            >
              {chip}
            </motion.p>

            <motion.h1
              {...fade(0.18)}
              className="mt-5 font-display text-3xl font-semibold leading-[1.12] tracking-[-0.015em] text-primary-500 sm:text-4xl dark:text-white"
            >
              {title}
            </motion.h1>
            <motion.p {...fade(0.24)} className="mt-4 text-base leading-7 text-primary-400 dark:text-primary-200">
              {description}
            </motion.p>

            {digest ? (
              <motion.div {...fade(0.3)} className="mt-5 flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-[#8A97A8] dark:text-primary-300">
                  {t('common.errors.reference')}
                </span>
                <code className="border border-[#E4DED0] bg-[#FBFAF6] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#0F2C52] dark:border-white/15 dark:bg-white/5 dark:text-white">
                  {digest}
                </code>
                <button
                  type="button"
                  onClick={copyDigest}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#51617A] transition hover:bg-[#F3F0E8] hover:text-[#0F2C52] dark:text-primary-200 dark:hover:bg-white/10"
                  aria-label={t('common.errors.copyReference')}
                  title={t('common.errors.copyReference')}
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                </button>
              </motion.div>
            ) : null}

            <motion.div {...fade(0.32)} className="mt-7 flex flex-wrap items-center gap-3">
              {kind === 'unauthorized' ? (
                <>
                  <Link
                    href="/login"
                    className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-primary-900 px-5 text-sm font-semibold text-white transition hover:bg-primary-800 focus:outline-none focus:ring-4 focus:ring-mint-400/40"
                  >
                    {t('common.errors.unauthorized.primary')}
                  </Link>
                  <Link
                    href="/register"
                    className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-[#E4DED0] bg-white px-5 text-sm font-semibold text-[#0F2C52] transition hover:bg-[#F3F0E8] focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:border-white/15 dark:bg-primary-800 dark:text-white dark:hover:bg-white/5"
                  >
                    {t('common.errors.unauthorized.secondary')}
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href={homeHref}
                    className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-primary-900 px-5 text-sm font-semibold text-white transition hover:bg-primary-800 focus:outline-none focus:ring-4 focus:ring-mint-400/40"
                  >
                    <Home className="h-4 w-4" aria-hidden="true" />
                    {t('common.errors.home')}
                  </Link>
                  {retry ? (
                    <button
                      type="button"
                      onClick={retry}
                      className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-[#E4DED0] bg-white px-5 text-sm font-semibold text-[#0F2C52] transition hover:bg-[#F3F0E8] focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:border-white/15 dark:bg-primary-800 dark:text-white dark:hover:bg-white/5"
                    >
                      <RotateCw className="h-4 w-4" aria-hidden="true" />
                      {t('common.errors.serverError.retry')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => window.history.back()}
                      className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-[#E4DED0] bg-white px-5 text-sm font-semibold text-[#0F2C52] transition hover:bg-[#F3F0E8] focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:border-white/15 dark:bg-primary-800 dark:text-white dark:hover:bg-white/5"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      {t('common.errors.serverError.back')}
                    </button>
                  )}
                </>
              )}
            </motion.div>

            <div className="mt-8 border-t border-[#EDE9DF] pt-6 dark:border-white/10">
              <p className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('common.errors.supportPrompt')}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <a
                  href="mailto:contact@medisecours.batirlepays.com"
                  className="inline-flex items-center gap-2 font-semibold text-[#1E3A5F] underline decoration-mint-400 decoration-2 underline-offset-4 transition hover:text-primary-700 dark:text-mint-200 dark:hover:text-mint-300"
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  {t('common.errors.supportEmail')}
                </a>
                <a
                  href="/sos"
                  className="inline-flex items-center gap-2 font-semibold text-red-700 underline decoration-red-300 decoration-2 underline-offset-4 transition hover:text-red-800 dark:text-red-300 dark:decoration-red-500/40"
                >
                  <Siren className="h-4 w-4" aria-hidden="true" />
                  {t('common.errors.emergencyLink')}
                </a>
              </div>
              <p className="mt-4 text-[11px] leading-4 text-[#8A97A8] dark:text-primary-300">
                MediSecours+ · services médicaux d’urgence et de proximité · Cameroun
              </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
