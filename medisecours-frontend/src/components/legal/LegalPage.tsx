'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, FileCheck2, Mail } from 'lucide-react'

/**
 * Coque des pages légales (mentions légales, confidentialité, conditions,
 * données de santé).
 *
 * Héro navy plein avec motif d'électrocardiogramme discret, sommaire ancré
 * à gauche, contenu aéré à droite, bandeau de fin invitant à écrire au
 * support. Tout le texte vient de l'i18n : aucune chaîne en dur.
 */
function sectionParagraphes(
  slug: string,
  sectionId: string,
  t: ReturnType<typeof useTranslation>['t'],
): string[] {
  const contenu = t(`visitor.legal.${slug}.sections.${sectionId}`, {
    returnObjects: true,
  }) as unknown

  return Array.isArray(contenu) ? contenu.map((paragraphe) => String(paragraphe)) : []
}

export default function LegalPage({
  slug,
  sections,
  updatedAt,
}: {
  /** Identifiant de la page dans l'i18n : visitor.legal.<slug>. */
  slug: string
  /** Sommaire affiché : identifiants de section et titres traduits. */
  sections: Array<{ id: string; label: string }>
  /** Date de dernière révision (chaîne traduite). */
  updatedAt: string
}) {
  const { t } = useTranslation()

  const sommaire = useMemo(
    () => sections.map((section, index) => ({ ...section, label: t(section.label), numero: String(index + 1).padStart(2, '0') })),
    [sections, t],
  )

  return (
    <div className="ms-page bg-[#FBFAF6] dark:bg-primary-900">
      <div className="mx-auto w-full max-w-[1200px] px-5 py-10 sm:px-8 sm:py-14 lg:py-16">
        {/* Retour */}
        <Link
          href="/"
          className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[#51617A] underline-offset-4 transition hover:text-[#0F2C52] hover:underline dark:text-primary-200 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('visitor.legal.back')}
        </Link>

        {/* Héro navy */}
        <header className="relative mt-6 overflow-hidden rounded-3xl bg-[#0F2C52] px-6 py-10 text-white sm:px-10 sm:py-12">
          {/* Courbe ECG discrète */}
          <svg
            aria-hidden="true"
            viewBox="0 0 320 80"
            className="pointer-events-none absolute bottom-6 right-6 hidden h-20 w-72 opacity-25 sm:block"
            fill="none"
          >
            <path
              d="M2 42h44l9-18 11 32 12-44 11 46 9-24h55l9-14 11 26 12-36 10 38h69"
              stroke="#34D399"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {/* Halo mint subtil */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-mint-400/10 blur-3xl"
          />

          <div className="relative max-w-3xl">
            <h1 className="font-display text-2xl font-black leading-[1.14] tracking-[-0.02em] text-white sm:text-3xl lg:text-4xl">
              {t(`visitor.legal.${slug}.title`)}
            </h1>
            <p className="mt-5 max-w-2xl text-[15px] leading-7 text-white/85 sm:text-base sm:leading-8">
              {t(`visitor.legal.${slug}.intro`)}
            </p>
            <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-[12px] font-semibold text-mint-300">
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              {updatedAt}
            </p>
          </div>
        </header>

        {/* Contenu */}
        <div className="mt-10 grid gap-10 lg:mt-12 lg:grid-cols-[280px_minmax(0,1fr)]">
          {/* Sommaire */}
          <nav aria-label={t('visitor.legal.summary')} className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-[14px] font-extrabold uppercase tracking-[0.14em] text-[#0F2C52] dark:text-white">
              {t('visitor.legal.summary')}
            </p>
            <ol className="mt-3 space-y-1 border-l border-[#EDE9DF] pl-4 dark:border-white/10">
              {sommaire.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="group flex items-baseline gap-2.5 rounded-lg px-2 py-1.5 text-[14px] leading-6 text-[#51617A] transition hover:bg-white hover:text-[#0F2C52] dark:text-primary-200 dark:hover:bg-white/5 dark:hover:text-white"
                  >
                    <span className="font-mono text-lg font-black tabular-nums text-[#0F2C52] dark:text-white">
                      {section.numero}
                    </span>
                    <span className="font-medium">{section.label}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          {/* Article */}
          <article className="min-w-0">
            {sections.map((section, index) => (
              <section key={section.id} id={section.id} className="scroll-mt-24 border-t border-[#EDE9DF] py-7 first:border-t-0 first:pt-0 dark:border-white/10">
                <h2 className="flex items-center gap-4 font-display text-xl font-black leading-tight tracking-[-0.02em] text-[#0F2C52] sm:text-2xl dark:text-white">
                  <span className="font-mono text-3xl font-black tabular-nums leading-none text-[#0F2C52] sm:text-4xl dark:text-white">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {t(section.label)}
                </h2>
                <div className="mt-4 space-y-4 text-[15px] leading-7 text-[#26313F] sm:text-[16px] sm:leading-8 dark:text-primary-100/90">
                  {sectionParagraphes(slug, section.id, t).map((paragraphe, i) => (
                    <p key={i}>{paragraphe}</p>
                  ))}
                </div>
              </section>
            ))}
          </article>
        </div>

        {/* Bandeau support */}
        <div className="mt-12 flex flex-col gap-5 rounded-3xl bg-[#0F2C52] px-6 py-7 sm:flex-row sm:items-center sm:gap-8 sm:px-10">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-extrabold text-white">
              {t('visitor.legal.supportTitle')}
            </h2>
            <p className="mt-1.5 text-[14px] leading-6 text-white/75">
              {t('visitor.legal.supportBody')}
            </p>
          </div>
          <a
            href="mailto:contact@medisecours.batirlepays.com"
            className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-mint-500 px-6 text-[14px] font-bold text-[#0F2C52] transition hover:bg-mint-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint-300"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            {t('visitor.legal.supportCta')}
          </a>
        </div>
      </div>
    </div>
  )
}
