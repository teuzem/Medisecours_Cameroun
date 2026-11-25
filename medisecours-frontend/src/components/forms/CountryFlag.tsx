'use client'

import { useState } from 'react'

type Props = {
  code: string
  className?: string
}

/**
 * Drapeau national réel, servi depuis le CDN public flagcdn en SVG.
 * Le repli textuel reste lisible si le CDN est indisponible (hors ligne).
 * Aucun emoji n'est utilisé comme icône.
 */
export default function CountryFlag({ code, className = '' }: Props) {
  const [failed, setFailed] = useState(false)
  const iso = code.toLowerCase()

  if (failed) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-6 shrink-0 items-center justify-center rounded-[2px] border border-slate-300 bg-slate-100 text-[8px] font-bold uppercase text-slate-600 dark:border-white/20 dark:bg-white/10 dark:text-white/70 ${className}`}
      >
        {code}
      </span>
    )
  }

  return (
    <img
      src={`https://flagcdn.com/w40/${iso}.svg`}
      alt=""
      aria-hidden="true"
      width={24}
      height={16}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`h-4 w-6 shrink-0 rounded-[2px] border border-slate-200 object-cover dark:border-white/15 ${className}`}
    />
  )
}
