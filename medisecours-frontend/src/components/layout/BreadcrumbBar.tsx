'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronRight, House } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const STATIC_SEGMENTS = new Set(['premiers-soins', 'maladies', 'categories', 'medecins', 'medecin', 'personnels', 'personnel', 'carte', 'centres', 'profil', 'messages', 'consultations', 'login', 'register', 'contact', 'a-propos', 'faq', 'recherche', 'newsletter'])

export default function BreadcrumbBar({ items }: { items?: { label: string; href: string }[] }) {
  const pathname = usePathname()
  const { t } = useTranslation()
  const parts = pathname.split('/').filter(Boolean)
  if (!items && (!parts.length || parts.some((part) => !STATIC_SEGMENTS.has(part)))) return null
  const crumbs = items ?? parts.map((segment, index) => ({ href: `/${parts.slice(0, index + 1).join('/')}`, label: t(`visitor.breadcrumb.${segment}`) }))

  return <nav aria-label={t('visitor.breadcrumb.aria')} className="w-full text-primary-600 dark:text-primary-200">
    <ol className={`mx-auto flex min-h-11 w-full max-w-[1200px] flex-wrap items-center gap-x-1.5 py-2 text-[13px] ${items ? '' : 'px-4 sm:px-6 lg:px-8'}`}>
      <li><Link href="/" className="inline-flex min-h-8 items-center gap-1.5 hover:underline"><House size={14} aria-hidden="true" />{t('visitor.breadcrumb.home')}</Link></li>
      {crumbs.map((crumb, index) => <li key={crumb.href} className="flex min-w-0 items-center gap-1">
        <ChevronRight size={12} className="shrink-0" aria-hidden="true" />
        {index === crumbs.length - 1 ? <span aria-current="page" className="max-w-[60vw] truncate font-semibold text-primary-900 dark:text-white">{crumb.label}</span> : <Link href={crumb.href} className="inline-flex min-h-8 items-center hover:underline">{crumb.label}</Link>}
      </li>)}
    </ol>
  </nav>
}
