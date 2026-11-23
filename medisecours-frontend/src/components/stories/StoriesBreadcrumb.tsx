import Link from 'next/link'
import { ChevronRight, Home } from 'lucide-react'

/** Fil d'Ariane des pages du système de témoignages, placé juste sous le
 *  header global. Visible et lisible sur mobile comme sur desktop. */
export default function StoriesBreadcrumb({
  current,
  section = 'Témoignages',
  sectionHref = '/stories',
}: {
  current?: string
  section?: string
  sectionHref?: string
}) {
  return (
    <nav
      aria-label="Fil d’Ariane"
      className="border-b border-[#E7E4DD] bg-white px-4 py-2.5 dark:border-white/10 dark:bg-[#0a1622] sm:px-8 lg:px-14"
    >
      <ol className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#6B8199] dark:text-white/60 sm:text-[12px]">
        <li className="flex items-center gap-1.5">
          <Link href="/" className="inline-flex items-center gap-1.5 hover:text-[#3085A2] hover:underline">
            <Home className="h-3.5 w-3.5" aria-hidden="true" /> Accueil
          </Link>
        </li>
        <li aria-hidden="true" className="text-[#B9C9D6]"><ChevronRight className="h-3 w-3" /></li>
        <li className="flex items-center gap-1.5">
          <Link href={sectionHref} className="hover:text-[#3085A2] hover:underline">{section}</Link>
        </li>
        {current && (
          <>
            <li aria-hidden="true" className="text-[#B9C9D6]"><ChevronRight className="h-3 w-3" /></li>
            <li className="min-w-0 max-w-full truncate font-semibold text-[#102237] dark:text-white" aria-current="page" title={current}>
              {current}
            </li>
          </>
        )}
      </ol>
    </nav>
  )
}
