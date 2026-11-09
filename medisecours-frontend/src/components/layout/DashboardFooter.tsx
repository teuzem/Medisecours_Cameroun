'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'

const CREDITS = [
  { name: 'YEIAYEL TEUZEM', href: 'https://yeiayel.batirlepays.com' },
  { name: 'ROSTAND NGABA', href: null },
  { name: 'BRENDA KAMSU', href: 'https://brenda.batirlepays.com' },
] as const

/**
 * Pied de page commun aux espaces de travail.
 *
 * Il reste volontairement sobre : la marque, le domaine officiel et les
 * crédits de conception. Les écrans publics conservent leur propre footer.
 */
export default function DashboardFooter() {
  const { t } = useTranslation()
  const year = new Date().getFullYear()

  return (
    <footer className="mt-auto border-t border-[#E5E0D5] bg-[#FBFAF6] px-4 py-5 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-2 text-[11px] leading-5 text-[#718096] sm:flex-row sm:items-center sm:justify-between">
        <p>
          © {year} MediSecours. {t('personnel.layout.footerDroits')}{' '}
          <a
            href="https://medisecours.batirlepays.com"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#1E3A5F] underline-offset-2 hover:underline"
          >
            medisecours.batirlepays.com
          </a>
        </p>
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span>{t('personnel.layout.footerConcu')}</span>
          {CREDITS.map((credit, index) => (
            <span key={credit.name} className="inline-flex items-center gap-1.5">
              {index > 0 ? <span aria-hidden="true" className="text-[#B8C0CC]">,</span> : null}
              {credit.href ? (
                <Link
                  href={credit.href}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#1E3A5F] underline-offset-2 hover:underline"
                >
                  {credit.name}
                </Link>
              ) : (
                <span className="font-semibold text-[#1E3A5F]">{credit.name}</span>
              )}
            </span>
          ))}
        </p>
      </div>
    </footer>
  )
}
